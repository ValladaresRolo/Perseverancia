import * as THREE from 'three';
import { PHOTOS } from './photos.js';

// ---------------------------------------------------------------
// Las cámaras de Percy toman fotos reales de Marte.
// 4 puntos brillan sobre las piezas del modelo; al hacer clic suena el
// obturador, salta el flash y la foto llega "desde Marte" línea por línea.
// Clic en la foto: ampliar · ← →: más fotos de esa cámara · Esc: volver.
// ---------------------------------------------------------------

const CAMERAS = [
  { id: 'mastcam', part: 'Mastcam_Z_cams', name: 'Mastcam‑Z', role: 'Los ojos a color con zoom', anchor: 'top' },
  { id: 'navcam', part: 'NavCams', name: 'NavCams', role: 'Miran el camino para manejar', anchor: 'bottom' },
  { id: 'hazcam', part: 'hazcams_front', name: 'Hazcams', role: 'Vigilan el suelo frente a las ruedas', anchor: 'center' },
  { id: 'watson', part: 'WATSON', name: 'WATSON', role: 'La lupa en la punta del brazo', anchor: 'center' },
];

const INSTRUMENT = {
  MCZ_LEFT: 'Mastcam‑Z izquierda',
  MCZ_RIGHT: 'Mastcam‑Z derecha',
  NAVCAM_LEFT: 'NavCam izquierda',
  NAVCAM_RIGHT: 'NavCam derecha',
  FRONT_HAZCAM_LEFT_A: 'Hazcam delantera izquierda',
  FRONT_HAZCAM_RIGHT_A: 'Hazcam delantera derecha',
  SHERLOC_WATSON: 'WATSON (SHERLOC)',
};

const REVEAL_MS = 2600; // la foto "baja" desde Marte en ~2.6 s
const MIN_GAP = 34; // px mínimos entre dos puntos en pantalla

const CSS = `
.camara {
  position: fixed; left: 0; top: 0; z-index: 8; width: 30px; height: 30px; margin: -15px 0 0 -15px;
  padding: 0; border: 0; background: none; cursor: pointer; transition: opacity 0.25s;
}
.camara::before, .camara::after { content: ""; position: absolute; inset: 0; border-radius: 50%; }
.camara::before {
  inset: 8px; background: radial-gradient(circle, #fff 0 30%, #9ff0ff 45%, rgba(80, 220, 255, 0.0) 72%);
  box-shadow: 0 0 10px 3px rgba(120, 230, 255, 0.85), 0 0 22px 6px rgba(90, 200, 255, 0.35);
}
.camara::after { border: 2px solid rgba(160, 240, 255, 0.9); animation: pulso 1.8s ease-out infinite; }
.camara:hover::before, .camara:focus-visible::before { inset: 6px; }
.camara:focus-visible { outline: none; }
.camara.tapada { opacity: 0.4; }
.camara.tapada:hover, .camara.tapada:focus-visible { opacity: 1; }
.camara.fuera { opacity: 0; pointer-events: none; }
.camara span {
  position: absolute; left: 50%; bottom: 100%; transform: translate(-50%, 4px); margin-bottom: 6px;
  white-space: nowrap; pointer-events: none; opacity: 0; transition: opacity 0.15s, transform 0.15s;
  font: 12px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; color: #f6e9dc; text-align: center;
  background: rgba(30, 14, 9, 0.9); border: 1px solid rgba(160, 240, 255, 0.35); border-radius: 6px; padding: 5px 9px;
}
.camara span b { display: block; font: 700 12px ui-monospace, Consolas, monospace; letter-spacing: 0.06em; color: #aef3ff; }
.camara:hover span, .camara:focus-visible span { opacity: 1; transform: translate(-50%, 0); }
@keyframes pulso { 0% { transform: scale(0.45); opacity: 1; } 100% { transform: scale(1.25); opacity: 0; } }

body.foto-abierta #hud { opacity: 0; }
#foto { position: fixed; inset: 0; z-index: 20; display: none; place-items: center; background: rgba(12, 5, 2, 0.55); }
#foto.abierta { display: grid; }
#foto figure {
  margin: 0; width: min(78vw, calc((100vh - 140px) * 1.37), 1100px); display: grid; gap: 8px;
  transition: width 0.35s ease;
}
#foto .marco {
  position: relative; aspect-ratio: 4 / 3; background: #0b0503; border-radius: 6px; overflow: hidden; cursor: zoom-in;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 190, 150, 0.25);
}
#foto img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; display: block; }
#foto img.revelando { animation: revela ${REVEAL_MS}ms cubic-bezier(0.3, 0.1, 0.3, 1) both; }
#foto .barrido {
  position: absolute; left: 0; right: 0; height: 2px; top: 0; pointer-events: none; opacity: 0;
  background: linear-gradient(90deg, transparent, #bff4ff, transparent); box-shadow: 0 0 12px 2px rgba(150, 230, 255, 0.7);
}
#foto .revelando ~ .barrido { animation: barre ${REVEAL_MS}ms cubic-bezier(0.3, 0.1, 0.3, 1) both; }
#foto .espera {
  position: absolute; inset: 0; display: grid; place-items: center; text-align: center;
  font: 12px ui-monospace, Consolas, monospace; letter-spacing: 0.08em; color: #c99d80;
}
#foto .espera::before { content: ""; width: 7px; height: 7px; margin: 0 auto 8px; border-radius: 50%; background: #9ff0ff; box-shadow: 0 0 8px #9ff0ff; animation: latido-foto 1s ease-in-out infinite; display: block; }
@keyframes latido-foto { 50% { opacity: 0.3; } }
#foto .pie {
  display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 16px;
  font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: #f6e9dc;
}
#foto .pie b { font: 700 15px ui-monospace, Consolas, monospace; color: #fff4ea; }
#foto .pie .cuando { color: #ffb27a; font: 600 13px ui-monospace, Consolas, monospace; }
#foto .pie small { color: #c99d80; font-size: 11px; }
#foto .ayuda { font: 11px ui-monospace, Consolas, monospace; color: #d8b9a2; text-align: center; letter-spacing: 0.03em; }
#foto .ayuda kbd { font: inherit; padding: 0 4px; border: 1px solid rgba(255, 190, 150, 0.35); border-radius: 3px; color: #fff4ea; }

#foto.ampliada { background: rgba(5, 2, 1, 0.94); }
#foto.ampliada figure { width: min(100vw, calc(100vh * 1.33)); }
#foto.ampliada .marco { cursor: zoom-out; border-radius: 0; box-shadow: none; }
#foto.ampliada .pie, #foto.ampliada .ayuda { display: none; }

#obturador { position: fixed; inset: 0; z-index: 30; pointer-events: none; display: none; }
#obturador.dispara { display: block; }
#obturador i { position: absolute; left: 0; right: 0; height: 50%; background: #050200; }
#obturador i:first-child { top: 0; transform: translateY(-100%); }
#obturador i:last-child { bottom: 0; transform: translateY(100%); }
#obturador.dispara i:first-child { animation: hoja-arriba 0.26s ease-in-out both; }
#obturador.dispara i:last-child { animation: hoja-abajo 0.26s ease-in-out both; }
#obturador b { position: absolute; inset: 0; background: #fff; opacity: 0; }
#obturador.dispara b { animation: flash 0.7s ease-out 0.12s both; }
@keyframes hoja-arriba { 50% { transform: translateY(0); } 100% { transform: translateY(-100%); } }
@keyframes hoja-abajo { 50% { transform: translateY(0); } 100% { transform: translateY(100%); } }
@keyframes flash { 0% { opacity: 0; } 12% { opacity: 0.95; } 100% { opacity: 0; } }
@keyframes revela {
  0% { clip-path: inset(0 0 100% 0); filter: brightness(1.8) saturate(0) blur(6px); }
  70% { clip-path: inset(0 0 0 0); filter: brightness(1.1) saturate(0.6) blur(1.5px); }
  100% { clip-path: inset(0 0 0 0); filter: none; }
}
@keyframes barre { 0% { top: 0; opacity: 1; } 69% { top: 100%; opacity: 1; } 70%, 100% { top: 100%; opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .camara::after, #foto .espera::before { animation: none; }
  #foto img.revelando { animation-duration: 0.4s; }
  #obturador.dispara i, #obturador.dispara b { animation-duration: 0.01s; }
}
`;

const DAY = 86400000;
function daysAgo(utc) {
  const d = Math.floor((Date.now() - Date.parse(utc)) / DAY);
  if (d <= 0) return 'hoy';
  if (d === 1) return 'hace 1 día';
  return `hace ${d} días`;
}
const fecha = (utc) => new Date(utc).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Click de obturador sintetizado (ruido corto), sin archivos de audio. */
let audio = null;
function shutterSound() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const len = Math.floor(audio.sampleRate * 0.09);
    const buf = audio.createBuffer(1, len, audio.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // dos "clacs": la hoja que cierra y la que abre
      const env = Math.exp(-t * 40) + (t > 0.45 ? 0.6 * Math.exp(-(t - 0.45) * 50) : 0);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = audio.createBufferSource();
    src.buffer = buf;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    const gain = audio.createGain();
    gain.gain.value = 0.35;
    src.connect(filter).connect(gain).connect(audio.destination);
    src.start();
  } catch {
    /* sin audio: no pasa nada */
  }
}

/**
 * Pone los puntos de cámara sobre el rover y maneja el visor de fotos.
 * Llamar a update() en cada cuadro.
 */
export function createCameraShots({ rover, camera }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const model = rover.object;
  model.updateMatrixWorld(true);

  // Punto de anclaje de cada cámara, en coordenadas locales del rover
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const cams = [];
  for (const def of CAMERAS) {
    const part = model.getObjectByName(def.part);
    if (!part) {
      console.warn(`No encontré la pieza "${def.part}" en el modelo`);
      continue;
    }
    box.makeEmpty();
    part.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      box.union(tmpBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    });
    const c = box.getCenter(new THREE.Vector3());
    if (def.anchor === 'top') c.y = THREE.MathUtils.lerp(c.y, box.max.y, 0.7);
    if (def.anchor === 'bottom') c.y = THREE.MathUtils.lerp(c.y, box.min.y, 0.4);
    const local = model.worldToLocal(c.clone());

    const meshes = new Set();
    part.traverse((o) => o.isMesh && meshes.add(o));

    const btn = document.createElement('button');
    btn.className = 'camara fuera';
    btn.dataset.camara = def.id;
    btn.setAttribute('aria-label', `${def.name}: ${def.role}. Tomar foto`);
    btn.innerHTML = `<span><b>${def.name}</b>${def.role}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      open(def.id);
    });
    document.body.appendChild(btn);

    cams.push({ ...def, local, meshes, btn, world: new THREE.Vector3(), sx: 0, sy: 0, visible: false, hidden: false });
  }

  // Precarga la primera foto de cada cámara para que el clic sea inmediato
  const preload = (p) => { const im = new Image(); im.src = p.url; };
  for (const c of cams) PHOTOS[c.id]?.[0] && preload(PHOTOS[c.id][0]);

  // ---------- Visor ----------
  const viewer = document.createElement('div');
  viewer.id = 'foto';
  viewer.setAttribute('role', 'dialog');
  viewer.setAttribute('aria-modal', 'true');
  viewer.innerHTML = `
    <figure>
      <div class="marco"><div class="espera">RECIBIENDO DESDE MARTE…</div><img alt=""><div class="barrido"></div></div>
      <figcaption class="pie"><span><b class="cam"></b> · <span class="sol"></span> · <span class="cuando"></span></span><small class="credito"></small></figcaption>
      <div class="ayuda">clic en la foto para ampliar · <kbd>←</kbd> <kbd>→</kbd> más fotos de esta cámara <span class="cuenta"></span> · <kbd>Esc</kbd> volver al juego</div>
    </figure>`;
  document.body.appendChild(viewer);
  const img = viewer.querySelector('img');
  const wait = viewer.querySelector('.espera');
  const marco = viewer.querySelector('.marco');
  const $ = (s) => viewer.querySelector(s);

  const shutter = document.createElement('div');
  shutter.id = 'obturador';
  shutter.innerHTML = '<i></i><b></b><i></i>';
  document.body.appendChild(shutter);

  const state = { open: false, camera: null, index: 0, status: 'cerrado', photo: null, zoomed: false };
  let token = 0;

  function fire() {
    shutter.classList.remove('dispara');
    void shutter.offsetWidth; // reinicia la animación
    shutter.classList.add('dispara');
    shutterSound();
  }
  shutter.addEventListener('animationend', (e) => {
    if (e.animationName === 'flash') shutter.classList.remove('dispara');
  });

  function show(index, { flash = true } = {}) {
    const list = PHOTOS[state.camera];
    state.index = (index + list.length) % list.length;
    const p = list[state.index];
    const def = CAMERAS.find((c) => c.id === state.camera);
    state.photo = p;
    state.status = 'recibiendo';
    const my = ++token;

    if (flash) fire();
    img.classList.remove('revelando');
    img.style.visibility = 'hidden';
    wait.style.display = '';
    $('.cam').textContent = def.name;
    $('.cam').title = INSTRUMENT[p.instrument] ?? p.instrument;
    $('.sol').textContent = `Sol ${p.sol}`;
    $('.cuando').textContent = daysAgo(p.utc);
    $('.credito').textContent = `${INSTRUMENT[p.instrument] ?? p.instrument} · ${fecha(p.utc)} · ${p.credit}`;
    $('.cuenta').textContent = `(${state.index + 1}/${list.length})`;
    img.alt = `Foto real de Marte tomada por ${INSTRUMENT[p.instrument] ?? def.name} en el sol ${p.sol}`;

    const start = performance.now();
    let revealed = false;
    const reveal = () => {
      if (my !== token || revealed) return;
      revealed = true;
      // espera a que termine el flash antes de revelar la primera foto
      const delay = flash ? Math.max(0, 420 - (performance.now() - start)) : 0;
      setTimeout(() => {
        if (my !== token) return;
        wait.style.display = 'none';
        img.style.visibility = 'visible';
        void img.offsetWidth;
        img.classList.add('revelando');
        state.status = 'revelando';
      }, delay);
    };
    img.onload = reveal;
    img.onerror = () => {
      if (my !== token) return;
      wait.textContent = 'La foto no llegó desde Marte. Prueba con ← →';
      state.status = 'error';
    };
    img.src = p.url;
    if (img.complete && img.naturalWidth) reveal();

    // Precarga las vecinas para que las flechas respondan al tiro
    preload(list[(state.index + 1) % list.length]);
    preload(list[(state.index - 1 + list.length) % list.length]);
  }

  img.addEventListener('animationend', () => {
    img.classList.remove('revelando');
    state.status = 'revelada';
  });

  function open(id) {
    if (!PHOTOS[id]?.length) return;
    state.open = true;
    state.camera = id;
    setZoom(false);
    wait.textContent = 'RECIBIENDO DESDE MARTE…';
    viewer.classList.add('abierta');
    document.body.classList.add('foto-abierta');
    show(0);
  }

  function close() {
    state.open = false;
    state.status = 'cerrado';
    token++;
    viewer.classList.remove('abierta', 'ampliada');
    document.body.classList.remove('foto-abierta');
    state.zoomed = false;
    document.querySelector('canvas')?.focus?.();
  }

  function setZoom(z) {
    state.zoomed = z;
    viewer.classList.toggle('ampliada', z);
  }

  viewer.querySelector('figure').addEventListener('click', (e) => e.stopPropagation());
  marco.addEventListener('click', (e) => {
    e.stopPropagation();
    setZoom(!state.zoomed);
  });
  // Clic fuera de la foto: si está ampliada vuelve a la tarjeta; si no, vuelve al juego
  viewer.addEventListener('click', () => (state.zoomed ? setZoom(false) : close()));

  // Mientras el visor está abierto, las teclas son del visor (no manejan el rover).
  // Se escucha en captura para que el rover y la tecla T no reciban la tecla.
  window.addEventListener(
    'keydown',
    (e) => {
      if (!state.open) return;
      e.stopPropagation();
      if (e.code === 'Escape') close();
      else if (e.code === 'ArrowRight') show(state.index + 1, { flash: false });
      else if (e.code === 'ArrowLeft') show(state.index - 1, { flash: false });
      else return;
      e.preventDefault();
    },
    true
  );

  // ---------- Puntos sobre el modelo ----------
  const raycaster = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const ndc = new THREE.Vector3();
  let frame = 0;

  function update() {
    const w = window.innerWidth, h = window.innerHeight;
    model.updateMatrixWorld();
    const checkOcclusion = frame++ % 8 === 0;

    for (const c of cams) {
      c.world.copy(c.local);
      model.localToWorld(c.world);
      ndc.copy(c.world).project(camera);
      c.visible = ndc.z < 1 && Math.abs(ndc.x) < 1.05 && Math.abs(ndc.y) < 1.05;
      c.sx = (ndc.x * 0.5 + 0.5) * w;
      c.sy = (-ndc.y * 0.5 + 0.5) * h;

      // ¿Tapada por otra parte del rover? (rayo de la cámara al punto)
      if (checkOcclusion && c.visible) {
        dir.subVectors(c.world, camera.position);
        const dist = dir.length();
        raycaster.set(camera.position, dir.normalize());
        raycaster.far = dist;
        const hit = raycaster.intersectObject(model, true).find((i) => !c.meshes.has(i.object));
        // margen de 60 cm: el punto está dentro de la carcasa de la cámara y eso no cuenta;
        // "tapada" es cuando la cámara queda al otro lado del rover
        c.hidden = !!hit && hit.distance < dist - 0.6;
      }
    }

    // Separa en pantalla los puntos que quedan encima (Mastcam‑Z y NavCams van juntas en el mástil)
    for (let i = 0; i < cams.length; i++) {
      for (let j = i + 1; j < cams.length; j++) {
        const a = cams[i], b = cams[j];
        const dx = b.sx - a.sx, dy = b.sy - a.sy;
        const d = Math.hypot(dx, dy);
        if (d < MIN_GAP) {
          // empuja en vertical, respetando cuál está más arriba en el modelo
          const up = a.world.y >= b.world.y ? 1 : -1;
          const push = (MIN_GAP - d) / 2;
          const ux = d > 1 ? dx / d : 0, uy = d > 1 ? dy / d : up;
          a.sx -= ux * push; a.sy -= uy * push;
          b.sx += ux * push; b.sy += uy * push;
        }
      }
    }

    for (const c of cams) {
      c.btn.classList.toggle('fuera', !c.visible);
      c.btn.classList.toggle('tapada', c.visible && c.hidden);
      c.btn.style.transform = `translate(${c.sx.toFixed(1)}px, ${c.sy.toFixed(1)}px)`;
    }
  }

  const api = { state, open, close, cameras: cams.map((c) => c.id), update };
  window.camaras = api; // para inspeccionar desde la consola y para npm run check
  return api;
}
