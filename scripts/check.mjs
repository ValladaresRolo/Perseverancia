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

  // Prueba de manejo: avanza con W y gira con A para dejar huellas
  if (hasRover) {
    // Chrome headless dibuja por software (muy pocos FPS), así que se mantiene
    // la tecla hasta que el rover avance, en lugar de esperar un tiempo fijo.
    const before = await page.evaluate(() => ({ ...window.rover.state }));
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
    await page.keyboard.up('KeyA');
    await distFrom(before, 9);
    await page.keyboard.up('KeyW');
    await sleep(3000);
    const after = await page.evaluate(() => ({ ...window.rover.state }));
    const moved = Math.hypot(after.x - before.x, after.z - before.z);
    console.log(`Manejo: recorrió ${moved.toFixed(1)} m, giro ${(((after.yaw - before.yaw) * 180) / Math.PI).toFixed(0)}°`);
    if (moved < 1) errors.push('[check] el rover no se movió con WASD');
  } else {
    errors.push('[check] el rover no cargó (window.rover no existe)');
  }

  await page.screenshot({ path: 'screenshots/check.png' });
  console.log('Capturas: screenshots/check-start.png, screenshots/check.png');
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
