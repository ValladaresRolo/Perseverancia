// Posiciones aproximadas de la Tierra y Marte (elementos keplerianos del JPL,
// "Approximate Positions of the Planets", válidos 1800–2050, error de minutos de arco).
// Con eso calculamos la distancia Tierra–Marte y cuánto tarda la luz (una orden de radio).

const DEG = Math.PI / 180;
const AU_KM = 149597870.7;
const C_KM_S = 299792.458;

// [valor en J2000, cambio por siglo] para a (UA), e, I, L, ϖ, Ω (grados)
const ELEMENTS = {
  earth: {
    a: [1.00000261, 0.00000562], e: [0.01671123, -0.00004392], I: [-0.00001531, -0.01294668],
    L: [100.46457166, 35999.37244981], w: [102.93768193, 0.32327364], O: [0, 0],
  },
  mars: {
    a: [1.52371034, 0.00001847], e: [0.0933941, 0.00007882], I: [1.84969142, -0.00813131],
    L: [-4.55343205, 19140.30268499], w: [-23.94362959, 0.44441088], O: [49.55953891, -0.29257343],
  },
};

function heliocentric(planet, T) {
  const el = ELEMENTS[planet];
  const v = (k) => el[k][0] + el[k][1] * T;
  const a = v('a'), e = v('e'), I = v('I') * DEG, L = v('L'), varpi = v('w'), O = v('O') * DEG;
  const w = (varpi - v('O')) * DEG;
  let M = ((L - varpi) % 360) * DEG;
  // Ecuación de Kepler: M = E − e·sin E
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
  return [
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  ];
}

/** Distancia Tierra–Marte en km para una fecha. */
export function earthMarsKm(date) {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525;
  const p = heliocentric('earth', T), q = heliocentric('mars', T);
  return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * AU_KM;
}

/** Segundos que tarda la luz (o una señal de radio) entre la Tierra y Marte. */
export function lightTimeSeconds(date) {
  return earthMarsKm(date) / C_KM_S;
}

// Reloj de la misión: sol 0 = aterrizaje de Perseverance en Jezero (18 feb 2021, 20:55 UTC)
export const LANDING = Date.UTC(2021, 1, 18, 20, 55, 0);
export const SOL_MS = 88775244; // un día marciano dura 24 h 39 min 35 s
export const dateToSol = (date) => (date.getTime() - LANDING) / SOL_MS;
export const solToDate = (sol) => new Date(LANDING + sol * SOL_MS);
