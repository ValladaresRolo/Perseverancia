import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';

// Historial de manejos de Perseverance publicado por la NASA (MMGIS)
const NASA_WAYPOINTS = 'https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json';
const LOCAL_COPY = 'public/data/M20_waypoints.json';
const CACHE_MS = 10 * 60 * 1000;

// El servidor de desarrollo descarga los waypoints de la NASA (sin CORS de por medio)
// y los entrega en /api/waypoints. Si la NASA no responde, usa la copia local.
// La cabecera X-Fuente dice de dónde salió el dato: "nasa" o "local".
function nasaWaypoints() {
  let cache = null;
  return {
    name: 'nasa-waypoints',
    configureServer(server) {
      server.middlewares.use('/api/waypoints', async (_req, res) => {
        if (!cache || Date.now() - cache.at > CACHE_MS) {
          try {
            const r = await fetch(NASA_WAYPOINTS, { signal: AbortSignal.timeout(8000) });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            cache = { at: Date.now(), body: await r.text(), source: 'nasa' };
          } catch (e) {
            server.config.logger.warn(`[waypoints] NASA no respondió (${e.message}); uso la copia local`);
            cache = { at: Date.now(), body: await readFile(LOCAL_COPY, 'utf8'), source: 'local' };
          }
        }
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('X-Fuente', cache.source);
        res.end(cache.body);
      });
    },
  };
}

export default defineConfig({
  plugins: [nasaWaypoints()],
});
