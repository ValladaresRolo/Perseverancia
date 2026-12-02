import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { rigWheels, calibrate, updateWheels } from './wheels.js';

// Medidas reales de Perseverance (NASA): 3.0 m de largo, 2.7 m de ancho, 2.2 m de alto.
const REAL_HEIGHT = 2.2;
const MAX_SPEED = 7; // m/s (el real va a ~0.04 m/s; aquí lo aceleramos para que sea jugable)
const ACCEL = 5.0; // m/s², para que llegue rápido a la velocidad máxima
const TURN_RATE = 1.1; // rad/s
const CAMERA_PART = /cam|watson|lens/i;
const NOT_CAMERA = /cover|wiring|bracket/i;

/**
 * Carga el rover oficial de la NASA, lo pone a tamaño real sobre el terreno
 * y lo maneja con WASD, dejando huellas.
 */
export async function createRover({ scene, heightAt, obstacles = [], start = { x: 0, z: 0, yaw: 0 } }) {
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const gltf = await loader.loadAsync('/models/perseverance.glb');
  draco.dispose();

  const model = gltf.scene;
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  // Escala a tamaño real usando la altura (2.2 m, hasta la cabeza del mástil).
  let box = new THREE.Box3().setFromObject(model);
  const raw = box.getSize(new THREE.Vector3());
  model.scale.multiplyScalar(REAL_HEIGHT / raw.y);
  box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z)); // ruedas en y=0, centrado
  const size = box.getSize(new THREE.Vector3());
  console.log(`Perseverance a escala: ${size.x.toFixed(2)} m ancho × ${size.y.toFixed(2)} m alto × ${size.z.toFixed(2)} m largo (incluye brazo y antenas)`);

  // Piezas que son cámaras (se usarán al final)
  const cameraParts = [];
  model.traverse((o) => {
    if (o.name && CAMERA_PART.test(o.name) && !NOT_CAMERA.test(o.name)) cameraParts.push(o.name);
  });
  console.log('Cámaras del rover:', cameraParts.join(', '));

  const rover = new THREE.Group();
  rover.name = 'Perseverance';
  rover.add(model);
  scene.add(rover);

  // Ruedas: separa las 6 ruedas para que rueden y doblen
  const wheels = rigWheels(model);
  if (wheels) {
    calibrate(wheels, rover);
    console.log(
      'Ruedas separadas: ' +
        wheels.map((w) => `${w.slot} ${w.side} (r=${w.radius.toFixed(2)} m${w.corner ? ', dobla' : ''})`).join(' · ')
    );
  } else {
    console.warn('No se pudieron separar las ruedas; quedarán fijas.');
  }

  // Distancias para muestrear el terreno (inclinación) y ubicar las huellas
  const halfLen = size.z * 0.4;
  const halfTrack = wheels
    ? wheels.reduce((s, w) => s + Math.abs(w.x), 0) / wheels.length
    : size.x * 0.5 - 0.3;
  const rearWheelZ = wheels ? Math.min(...wheels.map((w) => w.z)) : -size.z * 0.38;

  // ---------- Huellas (InstancedMesh como buffer circular) ----------
  const MAX_PRINTS = 5000;
  const printGeo = new THREE.PlaneGeometry(0.4, 0.26);
  printGeo.rotateX(-Math.PI / 2);
  const prints = new THREE.InstancedMesh(
    printGeo,
    new THREE.MeshStandardMaterial({
      color: '#4a2416',
      roughness: 1,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    MAX_PRINTS
  );
  prints.receiveShadow = true;
  prints.count = 0;
  prints.frustumCulled = false;
  scene.add(prints);
  let printIndex = 0;
  let travelled = 0;
  const STEP = 0.3; // marca cada 30 cm: se lee como la huella con grousers de la rueda

  const m4 = new THREE.Matrix4();
  const v = new THREE.Vector3();
  function stampPrints() {
    for (const side of [-1, 1]) {
      v.set(side * halfTrack, 0, rearWheelZ);
      rover.localToWorld(v);
      v.y = heightAt(v.x, v.z) + 0.02;
      m4.compose(v, rover.quaternion, new THREE.Vector3(1, 1, 1));
      prints.setMatrixAt(printIndex, m4);
      printIndex = (printIndex + 1) % MAX_PRINTS;
      prints.count = Math.min(prints.count + 1, MAX_PRINTS);
    }
    prints.instanceMatrix.needsUpdate = true;
  }

  // ---------- Controles WASD ----------
  const keys = new Set();
  window.addEventListener('keydown', (e) => keys.add(e.code));
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  const state = { x: start.x, z: start.z, yaw: start.yaw, speed: 0, yawRate: 0 };
  const forward = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const targetQ = new THREE.Quaternion();
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();

  function blocked(x, z) {
    return obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + size.z * 0.5);
  }

  function placeOnTerrain(dt, snap = false) {
    const fx = Math.sin(state.yaw), fz = Math.cos(state.yaw);
    const lx = fz, lz = -fx; // +x local (lado izquierdo del rover)
    const hF = heightAt(state.x + fx * halfLen, state.z + fz * halfLen);
    const hB = heightAt(state.x - fx * halfLen, state.z - fz * halfLen);
    const hL = heightAt(state.x + lx * halfTrack, state.z + lz * halfTrack);
    const hR = heightAt(state.x - lx * halfTrack, state.z - lz * halfTrack);

    az.set(fx * 2 * halfLen, hF - hB, fz * 2 * halfLen).normalize();
    ax.set(lx * 2 * halfTrack, hL - hR, lz * 2 * halfTrack).normalize();
    ay.crossVectors(az, ax).normalize();
    ax.crossVectors(ay, az).normalize();
    targetQ.setFromRotationMatrix(basis.makeBasis(ax, ay, az));

    const y = (hF + hB + hL + hR) / 4;
    if (snap) {
      rover.position.set(state.x, y, state.z);
      rover.quaternion.copy(targetQ);
    } else {
      const k = 1 - Math.exp(-10 * dt);
      rover.position.set(state.x, THREE.MathUtils.lerp(rover.position.y, y, k), state.z);
      rover.quaternion.slerp(targetQ, k);
    }
  }
  placeOnTerrain(0, true);

  function update(dt) {
    const throttle = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const steer = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);

    const target = throttle * MAX_SPEED * (throttle < 0 ? 0.5 : 1);
    const diff = target - state.speed;
    state.speed += Math.sign(diff) * Math.min(Math.abs(diff), ACCEL * dt * (throttle === 0 ? 1.5 : 1));

    // Gira en el lugar o mientras avanza (en reversa el giro se invierte, como un auto)
    const dir = state.speed < -0.05 ? -1 : 1;
    state.yawRate = steer * TURN_RATE * dir;
    state.yaw += state.yawRate * dt;

    const step = state.speed * dt;
    const nx = state.x + Math.sin(state.yaw) * step;
    const nz = state.z + Math.cos(state.yaw) * step;
    if (!blocked(nx, nz)) {
      state.x = nx;
      state.z = nz;
      travelled += Math.abs(step);
    } else {
      state.speed = 0;
    }
    if (wheels) updateWheels(wheels, state.speed, state.yawRate, dt);
    if (steer !== 0 && Math.abs(state.speed) < 0.05) travelled += Math.abs(TURN_RATE * dt) * halfTrack;

    placeOnTerrain(dt);

    if (travelled >= STEP) {
      travelled -= STEP; // conserva el resto para que el espaciado sea parejo
      stampPrints();
    }
  }

  function getForward() {
    return forward.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
  }

  return { object: rover, update, state, getForward, cameraParts, size, wheels };
}
