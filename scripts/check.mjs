// npm run check: abre la escena en Chrome headless (el Chrome ya instalado),
// guarda una captura y lista los errores de consola. Sale con código 1 si hay errores.
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync } from 'node:fs';

const CHROME_PATHS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].filter(Boolean);
const executablePath = CHROME_PATHS.find((p) => existsSync(p));
if (!executablePath) {
  console.error('No se encontró Chrome. Define CHROME_PATH.');
  process.exit(1);
}

const PORT = 5199;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();

const errors = [];
const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run'],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console] ${msg.text()}`);
    else if (msg.type() === 'log') console.log(`  consola> ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));
  page.on('requestfailed', (req) => errors.push(`[request] ${req.url()} ${req.failure()?.errorText ?? ''}`));

  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0', timeout: 60000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  mkdirSync('screenshots', { recursive: true });

  // Espera a que el rover cargue (si existe) y toma la captura inicial
  const hasRover = await page
    .waitForFunction(() => window.rover, { timeout: 60000 })
    .then(() => true)
    .catch(() => false);
  await sleep(2500);
  await page.screenshot({ path: 'screenshots/check-start.png' });

  // Control de misión: los 4 datos deben cargar con números reales
  const MISSION_KEYS = ['distancia', 'altura', 'inclinacion', 'luz'];
  const missionReady = await page
    .waitForFunction(
      (keys) => window.mission && keys.every((k) => window.mission.ready[k] || window.mission.errors[k]),
      { timeout: 30000, polling: 250 }, MISSION_KEYS
    )
    .then(() => true)
    .catch(() => false);
  const mission = await page.evaluate(() => window.mission && JSON.parse(JSON.stringify(window.mission)));
  if (!mission) {
    errors.push('[check] el control de misión no existe (window.mission)');
  } else {
    for (const k of MISSION_KEYS) {
      const v = mission.values[k];
      const ok = mission.ready[k] && Number.isFinite(v) && mission.points[k] > 10;
      console.log(`Misión · ${k.padEnd(11)} ${ok ? 'OK ' : 'FALLA'} valor=${Number.isFinite(v) ? v.toFixed(3) : v} puntos=${mission.points[k] ?? 0} fuente="${mission.sources[k] ?? mission.errors[k] ?? '—'}"`);
      if (!ok) errors.push(`[check] el dato "${k}" no cargó${mission.errors[k] ? ': ' + mission.errors[k] : ''}`);
    }
    if (!missionReady) errors.push('[check] el control de misión no terminó de cargar en 30 s');
  }
  await sleep(500);
  await page.screenshot({ path: 'screenshots/check-mission.png' });

  // Tecla T: oculta y vuelve a mostrar el panel
  // Espera a que el panel quede (o no) en pantalla, tras la animación de 0.35 s
  const panelIs = (shown) =>
    page
      .waitForFunction(
        (shown) => {
          const el = document.getElementById('mission');
          if (!el) return false;
          const r = el.getBoundingClientRect();
          const onScreen = !el.classList.contains('oculto') && r.left < window.innerWidth && getComputedStyle(el).opacity > 0.9;
          const offScreen = el.classList.contains('oculto') && r.left >= window.innerWidth;
          return shown ? onScreen : offScreen;
        },
        { timeout: 20000, polling: 200 }, shown
      )
      .then(() => true)
      .catch(() => false);
  await page.focus('canvas');
  await page.keyboard.press('KeyT');
  const hiddenOk = await panelIs(false);
  await page.screenshot({ path: 'screenshots/check-hidden.png' });
  await page.keyboard.press('KeyT');
  const shownOk = await panelIs(true);
  console.log(`Tecla T: oculta ${hiddenOk ? 'OK' : 'FALLA'} · vuelve a mostrar ${shownOk ? 'OK' : 'FALLA'}`);
  if (!hiddenOk) errors.push('[check] la tecla T no ocultó el control de misión');
  if (!shownOk) errors.push('[check] la tecla T no volvió a mostrar el control de misión');

  // Cámaras de Percy: clic real en cada punto que brilla → debe abrir una foto real de Marte
  const camIds = await page
    .waitForFunction(() => window.camaras?.cameras.length && window.camaras.cameras, { timeout: 30000 })
    .then((h) => h.jsonValue())
    .catch(() => []);
  if (camIds.length !== 4) errors.push(`[check] se esperaban 4 cámaras con punto y hay ${camIds.length}`);
  if (camIds.length) {
    await page.keyboard.press('KeyT'); // oculta el panel para que no tape ningún punto
    await panelIs(false);
    const photoState = () =>
      page.evaluate(() => {
        const img = document.querySelector('#foto img');
        return {
          ...window.camaras.state,
          photo: undefined,
          src: img?.currentSrc || img?.src,
          w: img?.naturalWidth || 0,
          h: img?.naturalHeight || 0,
          pie: document.querySelector('#foto .pie')?.innerText.replace(/\s+/g, ' ').trim(),
          abierto: document.getElementById('foto')?.classList.contains('abierta'),
        };
      });
    const waitRevealed = (prevSrc) =>
      page
        .waitForFunction(
          (prev) => {
            const img = document.querySelector('#foto img');
            return window.camaras.state.status === 'revelada' && img.naturalWidth > 0 && img.src !== prev;
          },
          { timeout: 60000, polling: 200 }, prevSrc ?? null
        )
        .then(() => true)
        .catch(() => false);

    for (const [n, id] of camIds.entries()) {
      const sel = `.camara[data-camara="${id}"]`;
      const onScreen = await page
        .waitForFunction((s) => { const b = document.querySelector(s); return b && !b.classList.contains('fuera'); }, { timeout: 15000, polling: 200 }, sel)
        .then(() => true)
        .catch(() => false);
      if (!onScreen) { errors.push(`[check] el punto de la cámara "${id}" no aparece en pantalla`); continue; }
      // El punto debe ser lo que hay bajo el mouse (nada lo tapa)
      const onTop = await page.evaluate((s) => {
        const b = document.querySelector(s), r = b.getBoundingClientRect();
        return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }, sel);
      if (!onTop) errors.push(`[check] algo tapa el punto de la cámara "${id}"`);
      await page.hover(sel);
      // El nombre aparece con una transición corta (headless dibuja lento: se espera a que termine)
      const tip = await page
        .waitForFunction(
          (s) => { const t = document.querySelector(`${s} span`); return getComputedStyle(t).opacity > 0.95 && t.innerText.replace(/\s+/g, ' '); },
          { timeout: 5000, polling: 100 }, sel
        )
        .then((h) => h.jsonValue())
        .catch(() => false);
      if (n === 0) await page.screenshot({ path: 'screenshots/check-camara-nombre.png' });
      if (!tip) errors.push(`[check] la cámara "${id}" no muestra su nombre al pasar el mouse`);

      await page.click(sel);
      const ok = await waitRevealed();
      const st = await photoState();
      const real = /^https:\/\/mars\.nasa\.gov\/mars2020-raw-images\//.test(st.src ?? '') && st.w >= 800;
      const pieOk = /Sol \d+/.test(st.pie ?? '') && /(hace \d+ días?|hoy)/.test(st.pie ?? '');
      console.log(`Cámara · ${id.padEnd(8)} ${ok && real && pieOk ? 'OK ' : 'FALLA'} "${tip}" → ${st.w}×${st.h} · ${st.pie}`);
      if (!ok) errors.push(`[check] la cámara "${id}" no reveló su foto (estado: ${st.status})`);
      if (!real) errors.push(`[check] la cámara "${id}" no abrió una foto real de la NASA (${st.src})`);
      if (!pieOk) errors.push(`[check] la foto de "${id}" no dice sol y hace cuántos días: "${st.pie}"`);
      await page.screenshot({ path: n === 0 ? 'screenshots/check-foto.png' : `screenshots/check-foto-${id}.png` });

      if (n === 0) {
        // Con la foto abierta, W no debe mover el rover
        const p0 = await page.evaluate(() => ({ ...window.rover.state }));
        await page.keyboard.down('KeyW');
        await sleep(1200);
        await page.keyboard.up('KeyW');
        const p1 = await page.evaluate(() => ({ ...window.rover.state }));
        if (Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.01) errors.push('[check] el rover se movió con la foto abierta');
        // Flecha derecha: otra foto de la misma cámara
        await page.keyboard.press('ArrowRight');
        const nextOk = await waitRevealed(st.src);
        const st2 = await photoState();
        console.log(`Cámara · ${id} → flecha: ${nextOk && st2.camera === id && st2.index === 1 ? 'OK' : 'FALLA'} (${st2.index + 1}ª foto · ${st2.pie})`);
        if (!nextOk || st2.index !== 1) errors.push('[check] la flecha → no mostró otra foto de la cámara');
        // Clic en la foto: ampliar
        await page.click('#foto .marco');
        await sleep(600);
        const zoomed = await page.evaluate(() => window.camaras.state.zoomed);
        await page.screenshot({ path: 'screenshots/check-foto-ampliada.png' });
        if (!zoomed) errors.push('[check] el clic en la foto no la amplió');
      }

      await page.keyboard.press('Escape');
      const closed = await page.evaluate(() => !document.getElementById('foto').classList.contains('abierta'));
      if (!closed) errors.push(`[check] Esc no cerró la foto de "${id}"`);
    }
    await page.keyboard.press('KeyT');
    await panelIs(true);
  }

  // Prueba de manejo: avanza con W y gira con A para dejar huellas
  if (hasRover) {
    // Chrome headless dibuja por software (muy pocos FPS), así que se mantiene
    // la tecla hasta que el rover avance, en lugar de esperar un tiempo fijo.
    const before = await page.evaluate(() => ({ ...window.rover.state }));
    // Estado de las ruedas: ángulo de giro acumulado y dirección de cada una (en grados)
    const wheelState = () =>
      page.evaluate(() =>
        (window.rover.wheels || []).map((w) => ({
          name: `${w.slot} ${w.side}`,
          corner: w.corner,
          spin: w.spin.rotation[w.axis],
          steer: (w.angle * 180) / Math.PI,
        }))
      );
    const wheels0 = await wheelState();
    if (wheels0.length !== 6) errors.push(`[check] se esperaban 6 ruedas animables y hay ${wheels0.length}`);
    const distFrom = (b, m) =>
      page.waitForFunction(
        (b, m) => Math.hypot(window.rover.state.x - b.x, window.rover.state.z - b.z) >= m,
        { timeout: 90000, polling: 200 }, b, m
      ).catch(() => {});
    await page.focus('canvas');
    await page.keyboard.down('KeyW');
    await distFrom(before, 4);
    await page.keyboard.down('KeyA');
    await page.waitForFunction(
      (y0) => window.rover.state.yaw - y0 > 0.45,
      { timeout: 90000, polling: 200 }, before.yaw
    ).catch(() => {});
    // En plena curva: las ruedas de las esquinas deben estar dobladas
    const turning = await wheelState();
    await page.screenshot({ path: 'screenshots/check-turn.png' });
    await page.keyboard.up('KeyA');
    await distFrom(before, 9);
    await page.keyboard.up('KeyW');
    await sleep(3000);
    const after = await page.evaluate(() => ({ ...window.rover.state }));
    const moved = Math.hypot(after.x - before.x, after.z - before.z);
    console.log(`Manejo: recorrió ${moved.toFixed(1)} m, giro ${(((after.yaw - before.yaw) * 180) / Math.PI).toFixed(0)}°`);
    if (moved < 1) errors.push('[check] el rover no se movió con WASD');

    // Giro en el lugar (solo A): las esquinas se ponen en diagonal
    const yawSpin0 = await page.evaluate(() => window.rover.state.yaw);
    await page.keyboard.down('KeyA');
    await page.waitForFunction((y0) => window.rover.state.yaw - y0 > 0.4, { timeout: 90000, polling: 200 }, yawSpin0).catch(() => {});
    const inPlace = await wheelState();
    await page.screenshot({ path: 'screenshots/check-spin.png' });
    await page.keyboard.up('KeyA');

    const wheels1 = await wheelState();
    if (wheels0.length === 6) {
      const fmt = (ws) => ws.map((w) => `${w.name}: ${w.steer.toFixed(0)}°`).join(', ');
      console.log('Ruedas · vueltas al avanzar: ' +
        wheels1.map((w, i) => `${((w.spin - wheels0[i].spin) / (2 * Math.PI)).toFixed(1)}`).join(' / '));
      console.log('Ruedas · dirección en curva: ' + fmt(turning));
      console.log('Ruedas · dirección girando en el lugar: ' + fmt(inPlace));
      if (wheels1.some((w, i) => Math.abs(w.spin - wheels0[i].spin) < 1)) errors.push('[check] alguna rueda no giró sobre su eje');
      if (!turning.filter((w) => w.corner).every((w) => Math.abs(w.steer) > 5)) errors.push('[check] las ruedas de las esquinas no doblaron en la curva');
      if (turning.filter((w) => !w.corner).some((w) => Math.abs(w.steer) > 0.5)) errors.push('[check] las ruedas del medio no deberían doblar');
    }
  } else {
    errors.push('[check] el rover no cargó (window.rover no existe)');
  }

  await page.screenshot({ path: 'screenshots/check.png' });
  console.log('Capturas: screenshots/check-start.png, check-mission.png, check-hidden.png, check-camara-nombre.png, check-foto.png (+ check-foto-*.png), check-turn.png, check-spin.png, check.png');
} catch (e) {
  errors.push(`[check] ${e.message}`);
} finally {
  await browser.close();
  await server.close();
}

if (errors.length) {
  console.log(`\n${errors.length} error(es):`);
  errors.forEach((e) => console.log('  - ' + e));
  process.exit(1);
}
console.log('0 errores de consola.');
