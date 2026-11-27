import { createTelemetryAPI } from './telemetry.js';
import { PERCY_DATA, createWaypointsProvider, createLightTimeProvider } from './providers.js';
import { dateToSol } from './ephemeris.js';

// ---------------------------------------------------------------
// Control de misión dentro del juego: 4 datos reales de Percy.
// Cada tarjeta: nombre, valor + unidad, proveedor, gráfica de toda la misión
// y una frase simple. La tecla T lo muestra u oculta.
// ---------------------------------------------------------------

const CSS = `
#mission {
  position: fixed; top: 16px; right: 16px; width: min(340px, calc(100vw - 32px));
  max-height: calc(100% - 32px); overflow-y: auto; z-index: 10;
  font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: #f6e9dc;
  background: linear-gradient(180deg, rgba(34, 16, 10, 0.78), rgba(24, 12, 8, 0.72));
  border: 1px solid rgba(255, 170, 120, 0.25); border-radius: 10px;
  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  box-shadow: 0 10px 30px rgba(20, 6, 0, 0.35);
  transition: transform 0.35s ease, opacity 0.35s ease;
}
#mission.oculto { transform: translateX(calc(100% + 24px)); opacity: 0; pointer-events: none; }
#mission header {
  display: grid; gap: 2px;
  padding: 10px 14px 8px; border-bottom: 1px solid rgba(255, 170, 120, 0.18);
  position: sticky; top: 0; z-index: 1; background: rgba(30, 14, 9, 0.94); border-radius: 10px 10px 0 0;
}
#mission h2 { margin: 0; font: 700 12px/1.2 ui-monospace, Consolas, monospace; letter-spacing: 0.12em; color: #ffb27a; }
#mission .reloj { font: 11px ui-monospace, Consolas, monospace; color: #d8b9a2; font-variant-numeric: tabular-nums; }
#mission .dato { padding: 9px 14px 10px; display: grid; gap: 4px; border-bottom: 1px solid rgba(255, 170, 120, 0.12); }
#mission .dato:last-of-type { border-bottom: 0; }
#mission .fila { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
#mission .nombre { font-weight: 600; color: #f6e9dc; }
#mission .prov { font: 10px ui-monospace, Consolas, monospace; color: #c99d80; text-align: right; }
#mission .valor { font: 600 22px/1.1 ui-monospace, Consolas, monospace; font-variant-numeric: tabular-nums; color: #fff4ea; }
#mission .valor small { font-size: 13px; font-weight: 500; color: #ffb27a; margin-left: 4px; }
#mission .estado { font: 11px ui-monospace, Consolas, monospace; color: #c99d80; }
#mission .vivo::before { content: ""; display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: #7fe0a0; box-shadow: 0 0 6px #7fe0a0; animation: latido 1.2s ease-in-out infinite; }
@keyframes latido { 50% { opacity: 0.35; } }
#mission canvas { width: 100%; height: 46px; display: block; }
#mission p { margin: 0; color: #e3cbb8; font-size: 12px; line-height: 1.4; }
@media (prefers-reduced-motion: reduce) { #mission, #mission .vivo::before { transition: none; animation: none; } }
`;

const fmt = (v, d) => v.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });

function minSec(minutes) {
  const total = Math.round(minutes * 60);
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, '0')} s`;
}

/** Frase simple que explica el dato (con números del propio historial). */
function sentence(key, series, last) {
  const first = series[0];
  if (key === 'distancia') {
    return `Todo lo que Percy ha manejado en Marte desde que aterrizó, hasta el sol ${last.sol}. Equivale a ${fmt(last.value / 42.195, 1)} maratones.`;
  }
  if (key === 'altura') {
    const rise = last.value - first.value;
    return `Altura respecto del "nivel del mar" de Marte. Desde el fondo del cráter Jezero ha ${rise >= 0 ? 'subido' : 'bajado'} ${fmt(Math.abs(rise), 0)} m.`;
  }
  if (key === 'inclinacion') {
    const max = Math.max(...series.map((p) => p.value));
    return `Cuánto se ladea el rover en su última parada. Lo más inclinado de la misión: ${fmt(max, 1)}°. Si se vuelca, nadie puede enderezarlo.`;
  }
  return `Lo que tarda una orden en viajar de la Tierra a Percy (ida y vuelta: ${minSec(last.value * 2)}). Por eso nadie lo maneja con joystick: Percy maneja solo.`;
}

/** Gráfica de toda la misión: área, línea, grilla suave y punto final. */
function drawChart(canvas, series, live) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 300, h = canvas.clientHeight || 64;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const pts = live ? [...series, live] : series;
  const xs = pts.map((p) => p.sol), ys = pts.map((p) => p.value);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y1 - y0 < 1e-9) { y0 -= 1; y1 += 1; }
  const padL = 2, padR = 6, padT = 6, padB = 14;
  const X = (s) => padL + ((s - x0) / (x1 - x0 || 1)) * (w - padL - padR);
  const Y = (v) => padT + (1 - (v - y0) / (y1 - y0)) * (h - padT - padB);

  ctx.strokeStyle = 'rgba(255, 190, 150, 0.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 2; i++) {
    const y = padT + (i / 2) * (h - padT - padB);
    ctx.beginPath(); ctx.moveTo(padL, y + 0.5); ctx.lineTo(w - padR, y + 0.5); ctx.stroke();
  }

  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(X(p.sol), Y(p.value)) : ctx.moveTo(X(p.sol), Y(p.value))));
  const line = new Path2D();
  pts.forEach((p, i) => (i ? line.lineTo(X(p.sol), Y(p.value)) : line.moveTo(X(p.sol), Y(p.value))));
  ctx.lineTo(X(pts.at(-1).sol), h - padB);
  ctx.lineTo(X(pts[0].sol), h - padB);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, padT, 0, h - padB);
  grad.addColorStop(0, 'rgba(255, 140, 80, 0.35)');
  grad.addColorStop(1, 'rgba(255, 140, 80, 0)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#ff9a5c';
  ctx.lineWidth = 1.5;
  ctx.stroke(line);

  const end = pts.at(-1);
  ctx.fillStyle = '#fff1e4';
  ctx.beginPath(); ctx.arc(X(end.sol), Y(end.value), 3, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = 'rgba(230, 200, 180, 0.7)';
  ctx.font = '10px ui-monospace, Consolas, monospace';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(`sol ${Math.round(x0)}`, padL, h - 2);
  ctx.textAlign = 'right';
  ctx.fillText(`sol ${Math.round(x1)}`, w - padR, h - 2);
}

export function createMissionControl() {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const api = createTelemetryAPI();
  const waypoints = createWaypointsProvider();
  const light = createLightTimeProvider();
  api.addProvider(waypoints);
  api.addProvider(light);
  const providerInfo = { 'nasa-waypoints': waypoints.info, efemerides: light.info };
  PERCY_DATA.forEach((d) => api.addObject(d));

  // Estado público (lo lee npm run check)
  const status = { ready: {}, values: {}, points: {}, sources: {}, errors: {}, visible: true };
  window.mission = status;

  const panel = document.createElement('aside');
  panel.id = 'mission';
  panel.setAttribute('aria-label', 'Control de misión de Percy');
  panel.innerHTML = `
    <header><h2>CONTROL DE MISIÓN · PERCY</h2><span class="reloj">sol —</span></header>
    ${PERCY_DATA.map((d) => `
      <section class="dato" data-key="${d.key}">
        <div class="fila"><span class="nombre">${d.name}</span><span class="prov">cargando…</span></div>
        <div class="valor">—<small>${d.unit}</small></div>
        <canvas aria-hidden="true"></canvas>
        <p>Conectando con el proveedor…</p>
      </section>`).join('')}`;
  document.body.appendChild(panel);

  const reloj = panel.querySelector('.reloj');
  const tickClock = () => (reloj.textContent = `hoy: sol ${Math.floor(dateToSol(new Date()))} en Jezero · T oculta`);
  tickClock();
  setInterval(tickClock, 10000);

  const cards = {};
  for (const d of PERCY_DATA) {
    const el = panel.querySelector(`[data-key="${d.key}"]`);
    cards[d.key] = {
      el,
      prov: el.querySelector('.prov'),
      valor: el.querySelector('.valor'),
      canvas: el.querySelector('canvas'),
      text: el.querySelector('p'),
      series: null,
      live: null,
    };
  }

  function render(key) {
    const d = api.getObject(key), c = cards[key];
    if (!c.series?.length) return;
    const last = c.live ?? c.series.at(-1);
    const text = key === 'luz' ? minSec(last.value) : fmt(last.value, d.decimals);
    c.valor.innerHTML = key === 'luz' ? `${text}` : `${text}<small>${d.unit}</small>`;
    c.text.textContent = sentence(key, c.series, last);
    c.prov.innerHTML = (c.live ? '<span class="vivo"></span>' : '') + providerInfo[d.provider].source;
    drawChart(c.canvas, c.series, c.live);
    status.values[key] = last.value;
  }

  // Historial de cada dato (request) y, si el proveedor puede, valores en vivo (subscribe)
  for (const d of PERCY_DATA) {
    api
      .request(d.key)
      .then((series) => {
        cards[d.key].series = series;
        status.points[d.key] = series.length;
        status.sources[d.key] = providerInfo[d.provider].source;
        render(d.key);
        status.ready[d.key] = Number.isFinite(status.values[d.key]);
        api.subscribe(d.key, (datum) => {
          cards[d.key].live = datum;
          render(d.key);
        });
      })
      .catch((e) => {
        status.errors[d.key] = e.message;
        cards[d.key].prov.textContent = 'sin conexión';
        cards[d.key].text.textContent = `No se pudo cargar: ${e.message}`;
        console.error(`Control de misión: "${d.name}" no cargó`, e);
      });
  }

  // Tecla T: mostrar / ocultar
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyT' || e.repeat) return;
    status.visible = !status.visible;
    panel.classList.toggle('oculto', !status.visible);
  });
  window.addEventListener('resize', () => Object.keys(cards).forEach(render));

  return { api, status, panel };
}
