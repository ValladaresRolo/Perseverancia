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
  });
  page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));
  page.on('requestfailed', (req) => errors.push(`[request] ${req.url()} ${req.failure()?.errorText ?? ''}`));

  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 4000)); // deja que la escena se asiente

  mkdirSync('screenshots', { recursive: true });
  await page.screenshot({ path: 'screenshots/check.png' });
  console.log('Captura: screenshots/check.png');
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
