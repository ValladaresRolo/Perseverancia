import * as THREE from 'three';

// El GLB de la NASA trae las 6 ruedas fusionadas en una sola pieza ("Wheels_objs").
// Aquí las separamos en 6 mallas, cada una con su propio pivote:
//   steer (gira en Y para doblar)  →  spin (rueda sobre su eje)  →  malla
// Perseverance usa "rocker-bogie": las 4 ruedas de las esquinas doblan, las 2 del medio no.

const AXES = ['x', 'y', 'z'];
const STEER_RATE = 2.2; // rad/s, velocidad del motor de dirección

/** Separa la pieza de ruedas del modelo en 6 ruedas animables. Devuelve null si no puede. */
export function rigWheels(model) {
  const node = model.getObjectByName('Wheels_objs');
  if (!node) return null;
  model.updateMatrixWorld(true);

  const meshes = [];
  node.traverse((o) => o.isMesh && meshes.push(o));
  if (!meshes.length) return null;

  // Geometría de cada malla, sin índices y expresada en el marco del nodo
  const nodeInv = node.matrixWorld.clone().invert();
  const parts = meshes.map((m) => {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(nodeInv, m.matrixWorld));
    return { mesh: m, g };
  });

  // Centroide de cada triángulo
  const tris = [];
  let minX = Infinity, maxX = -Infinity;
  parts.forEach((p, pi) => {
    const pos = p.g.attributes.position;
    for (let t = 0; t < pos.count / 3; t++) {
      const i = t * 3;
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      tris.push({ pi, t, cx, cz, label: 0 });
      minX = Math.min(minX, cx);
      maxX = Math.max(maxX, cx);
    }
  });
  const midX = (minX + maxX) / 2;

  // Lado (izq/der por X) y posición (atrás/medio/adelante por k-means en Z)
  for (const side of [0, 1]) {
    const group = tris.filter((tr) => (tr.cx > midX ? 1 : 0) === side);
    if (group.length < 3) return null;
    const zs = group.map((tr) => tr.cz);
    const zMin = Math.min(...zs), zMax = Math.max(...zs);
    let cents = [zMin, (zMin + zMax) / 2, zMax];
    for (let it = 0; it < 15; it++) {
      const sum = [0, 0, 0], cnt = [0, 0, 0];
      for (const tr of group) {
        let k = 0;
        for (let j = 1; j < 3; j++) if (Math.abs(tr.cz - cents[j]) < Math.abs(tr.cz - cents[k])) k = j;
        tr.k = k;
        sum[k] += tr.cz;
        cnt[k]++;
      }
      cents = cents.map((c, j) => (cnt[j] ? sum[j] / cnt[j] : c));
    }
    const order = [0, 1, 2].sort((a, b) => cents[a] - cents[b]); // 0=atrás, 2=adelante
    for (const tr of group) tr.label = side * 3 + order.indexOf(tr.k);
  }

  // Construye una geometría por rueda (y por malla original, para conservar materiales)
  const buckets = Array.from({ length: 6 }, () => parts.map(() => []));
  for (const tr of tris) buckets[tr.label][tr.pi].push(tr.t);

  const container = new THREE.Group();
  container.name = 'Wheels_rig';
  container.position.copy(node.position);
  container.quaternion.copy(node.quaternion);
  container.scale.copy(node.scale);
  node.parent.add(container);
  node.parent.remove(node);

  const wheels = [];
  buckets.forEach((perPart, label) => {
    const geos = [];
    perPart.forEach((triList, pi) => {
      if (!triList.length) return;
      const src = parts[pi].g;
      const g = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(src.attributes)) {
        const n = attr.itemSize;
        const arr = new attr.array.constructor(triList.length * 3 * n);
        triList.forEach((t, j) => {
          for (let v = 0; v < 3; v++)
            for (let c = 0; c < n; c++) arr[(j * 3 + v) * n + c] = attr.array[(t * 3 + v) * n + c];
        });
        g.setAttribute(name, new THREE.BufferAttribute(arr, n, attr.normalized));
      }
      geos.push({ g, material: parts[pi].mesh.material });
    });
    if (!geos.length) return;

    const box = new THREE.Box3();
    geos.forEach(({ g }) => { g.computeBoundingBox(); box.union(g.boundingBox); });
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const axis = AXES[[size.x, size.y, size.z].indexOf(Math.min(size.x, size.y, size.z))]; // el eje es lo más angosto

    const steer = new THREE.Group();
    steer.position.copy(center);
    const spin = new THREE.Group();
    steer.add(spin);
    geos.forEach(({ g, material }) => {
      g.translate(-center.x, -center.y, -center.z);
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      spin.add(mesh);
    });
    container.add(steer);

    const slot = label % 3; // 0 atrás, 1 medio, 2 adelante
    wheels.push({
      steer, spin, axis,
      side: label < 3 ? 'der' : 'izq',
      slot: ['trasera', 'media', 'delantera'][slot],
      corner: slot !== 1,
      angle: 0, // dirección actual (rad)
      x: 0, z: 0, radius: 0.26, // se calibran en metros con calibrate()
    });
  });

  parts.forEach((p) => p.g.dispose());
  return wheels.length === 6 ? wheels : null;
}

/** Mide posición (en el marco del rover) y radio de cada rueda en metros. */
export function calibrate(wheels, rover) {
  rover.updateMatrixWorld(true);
  const inv = rover.matrixWorld.clone().invert();
  for (const w of wheels) {
    const p = w.steer.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    w.x = p.x;
    w.z = p.z;
    const s = new THREE.Box3().setFromObject(w.spin).getSize(new THREE.Vector3());
    const dims = AXES.filter((a) => a !== w.axis).map((a) => s[a]);
    w.radius = Math.max(...dims) / 2;
  }
}

/**
 * Anima las ruedas a partir del movimiento del rover.
 * Cada rueda se mueve con v = V·adelante + ω × r (marco local: +z adelante, +x izquierda).
 */
export function updateWheels(wheels, speed, yawRate, dt) {
  const moving = Math.abs(speed) > 0.01 || Math.abs(yawRate) > 1e-3;
  for (const w of wheels) {
    const vx = yawRate * w.z;
    const vz = speed - yawRate * w.x;

    let target = 0;
    if (w.corner && moving) {
      target = Math.atan2(vx, vz);
      if (target > Math.PI / 2) target -= Math.PI; // rueda hacia atrás en vez de girar 180°
      if (target < -Math.PI / 2) target += Math.PI;
    } else if (w.corner) {
      target = w.angle; // detenido: mantiene la dirección
    }
    const d = target - w.angle;
    w.angle += Math.sign(d) * Math.min(Math.abs(d), STEER_RATE * dt);
    w.steer.rotation.y = w.angle;

    // Velocidad de avance de la rueda en su propia dirección → giro sobre el eje
    const roll = vx * Math.sin(w.angle) + vz * Math.cos(w.angle);
    w.spin.rotation[w.axis] += (roll * dt) / w.radius;
  }
}
