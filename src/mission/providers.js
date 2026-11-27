import { lightTimeSeconds, dateToSol, solToDate } from './ephemeris.js';

// ---------------------------------------------------------------
// Los 4 datos de Percy: cada uno con nombre, unidad, formato y proveedor
// ---------------------------------------------------------------
export const PERCY_DATA = [
  {
    key: 'distancia',
    name: 'Distancia recorrida',
    unit: 'km',
    decimals: 2,
    provider: 'nasa-waypoints',
    values: [
      { key: 'sol', name: 'Sol', hints: { domain: 1 } },
      { key: 'value', name: 'Distancia', unit: 'km', hints: { range: 1 } },
    ],
  },
  {
    key: 'altura',
    name: 'Altura del terreno',
    unit: 'm',
    decimals: 0,
    provider: 'nasa-waypoints',
    values: [
      { key: 'sol', name: 'Sol', hints: { domain: 1 } },
      { key: 'value', name: 'Altura', unit: 'm', hints: { range: 1 } },
    ],
  },
  {
    key: 'inclinacion',
    name: 'Inclinación',
    unit: '°',
    decimals: 1,
    provider: 'nasa-waypoints',
    values: [
      { key: 'sol', name: 'Sol', hints: { domain: 1 } },
      { key: 'value', name: 'Inclinación', unit: '°', hints: { range: 1 } },
    ],
  },
  {
    key: 'luz',
    name: 'Tiempo de luz',
    unit: 'min',
    decimals: 2,
    provider: 'efemerides',
    values: [
      { key: 'sol', name: 'Sol', hints: { domain: 1 } },
      { key: 'value', name: 'Tiempo de luz', unit: 'min', hints: { range: 1 } },
    ],
  },
];

// ---------------------------------------------------------------
// Proveedor 1: historial de manejos de la NASA (MMGIS, waypoints de Perseverance)
// ---------------------------------------------------------------
// Fuente: https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json
// En desarrollo la descarga el servidor de Vite (/api/waypoints, ver vite.config.js),
// que cae a la copia local si la NASA no responde. En un build estático se usa la copia local.
const API_URL = '/api/waypoints';
const LOCAL_URL = '/data/M20_waypoints.json';

async function fetchJSON(url, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return { json: await r.json(), fuente: r.headers.get('X-Fuente') };
  } finally {
    clearTimeout(t);
  }
}

export function createWaypointsProvider() {
  let loading = null;
  const info = { source: '', name: '' };

  function load() {
    loading ??= (async () => {
      const { json, fuente } = await fetchJSON(import.meta.env.DEV ? API_URL : LOCAL_URL, 15000);
      info.source = fuente === 'nasa' ? 'NASA · mars.nasa.gov' : 'NASA · copia local';
      info.name = json.name;
      const rows = json.features.map((f) => f.properties).filter((p) => Number.isFinite(p.sol));
      return {
        // Solo el final de cada manejo (final = "y"): las paradas a mitad de manejo traen dist_total_m = 0
        distancia: rows
          .filter((p) => p.final === 'y' && Number.isFinite(p.dist_total_m))
          .map((p) => ({ sol: p.sol, value: p.dist_total_m / 1000 })),
        altura: rows.filter((p) => Number.isFinite(p.elev_geoid)).map((p) => ({ sol: p.sol, value: p.elev_geoid })),
        inclinacion: rows.filter((p) => Number.isFinite(p.tilt)).map((p) => ({ sol: p.sol, value: p.tilt })),
      };
    })();
    return loading;
  }

  return {
    key: 'nasa-waypoints',
    info,
    supportsRequest: (obj) => obj?.provider === 'nasa-waypoints',
    async request(obj) {
      return (await load())[obj.key];
    },
  };
}

// ---------------------------------------------------------------
// Proveedor 2: tiempo de luz, calculado en vivo con efemérides
// ---------------------------------------------------------------
export function createLightTimeProvider() {
  return {
    key: 'efemerides',
    info: { source: 'en vivo · órbitas JPL' },
    supportsRequest: (obj) => obj?.provider === 'efemerides',
    async request() {
      // Toda la misión, un punto por sol desde el aterrizaje hasta hoy
      const today = Math.floor(dateToSol(new Date()));
      const out = [];
      for (let sol = 0; sol <= today; sol++) out.push({ sol, value: lightTimeSeconds(solToDate(sol)) / 60 });
      return out;
    },
    supportsSubscribe: (obj) => obj?.provider === 'efemerides',
    subscribe(obj, callback) {
      const tick = () => {
        const now = new Date();
        callback({ sol: dateToSol(now), value: lightTimeSeconds(now) / 60 });
      };
      tick();
      const id = setInterval(tick, 1000);
      return () => clearInterval(id);
    },
  };
}
