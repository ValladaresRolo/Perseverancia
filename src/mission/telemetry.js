// Mini "API de telemetría" con el mismo patrón que Open MCT:
//  - cada dato es un objeto con metadatos: key, nombre, unidad, formato y qué eje es (hints)
//      (Open MCT: telemetry.values con hints.domain / hints.range)
//  - los proveedores se registran con addProvider() y declaran qué datos saben dar
//      (Open MCT: src/api/telemetry/TelemetryAPI.js:167)
//  - request() trae el historial; subscribe() entrega valores en vivo
//      (Open MCT: TelemetryAPI.js:470 y :529)

export function createTelemetryAPI() {
  const objects = new Map(); // key → definición del dato
  const providers = [];

  return {
    /** Registra un dato (equivale a un objeto con `telemetry.values` en Open MCT). */
    addObject(def) {
      objects.set(def.key, def);
    },
    getObject(key) {
      return objects.get(key);
    },
    listObjects() {
      return [...objects.values()];
    },

    /** Registra un proveedor. El más nuevo tiene prioridad, como en Open MCT. */
    addProvider(provider) {
      providers.unshift(provider);
    },

    /** Historial completo de un dato: [{ sol, value }, …] */
    async request(key) {
      const obj = objects.get(key);
      const p = providers.find((pr) => pr.supportsRequest?.(obj));
      if (!p) throw new Error(`Ningún proveedor sabe dar "${key}"`);
      return p.request(obj);
    },

    /** Valores en vivo. Devuelve una función para cancelar la suscripción. */
    subscribe(key, callback) {
      const obj = objects.get(key);
      const p = providers.find((pr) => pr.supportsSubscribe?.(obj));
      return p ? p.subscribe(obj, callback) : () => {};
    },
  };
}
