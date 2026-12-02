import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRover } from './rover.js';
import { createMissionControl } from './mission/panel.js';
import { createCameraShots } from './cameras/shots.js';

createMissionControl(); // panel de telemetría real de Percy (tecla T)

// ---------------------------------------------------------------
// Paisaje marciano "de película": cielo caramelo con polvo,
// sol de tarde bajo, sombras suaves, dunas y una roca protagonista.
// ---------------------------------------------------------------

const SKY_HORIZON = new THREE.Color('#e2a874');
const SKY_ZENITH = new THREE.Color('#7a4a33');
const FOG_COLOR = new THREE.Color('#d39a68');
const SUN_DIR = new THREE.Vector3(-0.82, 0.2, -0.52).normalize();

// ---------- Renderer ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0095);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.position.set(9, 2.6, 14);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.4, 0);
controls.enableDamping = true;
controls.enablePan = false;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 4;
controls.maxDistance = 40;

// ---------- Ruido (value noise + fbm) ----------
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz);
  const c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, ux), THREE.MathUtils.lerp(c, d, ux), uz) * 2 - 1;
}
function fbm(x, z, oct = 5) {
  let v = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += amp * noise(x * f, z * f); f *= 2.03; amp *= 0.5; }
  return v;
}
const smooth = (e0, e1, x) => THREE.MathUtils.smoothstep(x, e0, e1);

// Altura del terreno: llano cerca de la cámara, dunas en el medio, cerros al fondo.
function heightAt(x, z) {
  const r = Math.hypot(x, z);
  let h = fbm(x * 0.03, z * 0.03) * 1.4 + fbm(x * 0.25, z * 0.25, 3) * 0.12;

  // Campo de dunas (crestas marcadas, orientadas por el viento)
  const warp = fbm(x * 0.015, z * 0.015, 3) * 5;
  const phase = x * 0.2 + z * 0.09 + warp;
  const crest = Math.pow(1 - Math.abs(Math.sin(phase)), 2.5);
  const duneMask = smooth(9, 26, r) * (0.75 + 0.25 * fbm(x * 0.02 + 7, z * 0.02 - 3, 2));
  h += crest * 2.8 * duneMask;

  // Cerros / borde de cráter lejanos
  h += Math.max(0, fbm(x * 0.006 + 3, z * 0.006 + 9, 4) + 0.15) * 70 * smooth(140, 320, r);
  return h;
}

// ---------- Cielo (domo con gradiente caramelo y halo del sol) ----------
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(900, 48, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uHorizon: { value: SKY_HORIZON },
      uZenith: { value: SKY_ZENITH },
      uSunDir: { value: SUN_DIR },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w; // siempre al fondo
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHorizon, uZenith, uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(1.0, 0.72, 0.45) * pow(s, 8.0) * 0.4;     // resplandor amplio
        col += vec3(0.98, 0.88, 0.72) * pow(s, 90.0) * 0.7;   // halo pálido
        col += vec3(1.0, 0.97, 0.9) * smoothstep(0.9993, 0.9997, s) * 2.0; // disco solar
        col = mix(col, uHorizon * 1.05, smoothstep(0.12, -0.02, d.y)); // bruma en el horizonte
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
);
scene.add(sky);

// ---------- Luces ----------
scene.add(new THREE.HemisphereLight('#f0c191', '#7a3a22', 1.0));

const sun = new THREE.DirectionalLight('#ffcf9a', 3.2);
sun.position.copy(SUN_DIR).multiplyScalar(80);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.camera.left = -45;
sun.shadow.camera.right = 45;
sun.shadow.camera.top = 45;
sun.shadow.camera.bottom = -45;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 220;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
sun.shadow.radius = 4;
scene.add(sun);
scene.add(sun.target);

// ---------- Terreno ----------
const SIZE = 900, SEG = 360;
const groundGeo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
groundGeo.rotateX(-Math.PI / 2);
const pos = groundGeo.attributes.position;
for (let i = 0; i < pos.count; i++) {
  pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
}
groundGeo.computeVertexNormals();

const colors = new Float32Array(pos.count * 3);
const cDust = new THREE.Color('#c0703f');
const cRust = new THREE.Color('#8e4424');
const cDark = new THREE.Color('#5c2e1c');
const cLight = new THREE.Color('#d99a66');
const nrm = groundGeo.attributes.normal;
const tmp = new THREE.Color();
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
  const slope = 1 - nrm.getY(i);
  const n = fbm(x * 0.08, z * 0.08, 3) * 0.5 + 0.5;
  tmp.copy(cRust).lerp(cDust, n);
  tmp.lerp(cLight, THREE.MathUtils.clamp(y * 0.08, 0, 0.45)); // crestas más claras
  tmp.lerp(cDark, THREE.MathUtils.clamp(slope * 3.5, 0, 0.6)); // laderas más oscuras
  colors.set([tmp.r, tmp.g, tmp.b], i * 3);
}
groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

const ground = new THREE.Mesh(
  groundGeo,
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 })
);
ground.receiveShadow = true;
scene.add(ground);

// ---------- Rocas ----------
function makeRockGeometry(seed, detail = 4, rough = 0.35) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = 1
      + fbm(v.x * 1.3 + seed, v.z * 1.3 + v.y * 0.7 - seed, 4) * rough
      + noise(v.x * 5 + seed, v.y * 5 - seed) * 0.05;
    v.multiplyScalar(d);
    if (v.y < -0.3) v.y = -0.3 + (v.y + 0.3) * 0.3; // base aplanada
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

const rockMat = new THREE.MeshStandardMaterial({ color: '#9a5432', roughness: 0.9, flatShading: true });

// Roca protagonista
const hero = new THREE.Mesh(makeRockGeometry(3.7, 5, 0.42), rockMat);
hero.scale.set(2.2, 1.6, 1.8);
hero.rotation.y = 0.6;
hero.position.set(0, heightAt(0, 0) + 0.9, 0);
hero.castShadow = hero.receiveShadow = true;
scene.add(hero);

// Rocas dispersas
const rockGeos = [1.1, 2.4, 5.9, 8.2, 11.3].map((s) => makeRockGeometry(s, 2, 0.4));
for (let i = 0; i < 140; i++) {
  const a = hash(i, 1.7) * Math.PI * 2;
  const r = 3.5 + Math.pow(hash(i, 9.1), 1.6) * 70;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  const s = 0.08 + Math.pow(hash(i, 4.4), 3) * 0.9;
  const m = new THREE.Mesh(rockGeos[i % rockGeos.length], rockMat);
  m.scale.set(s * (0.8 + hash(i, 2.2) * 0.6), s * (0.5 + hash(i, 3.3) * 0.5), s);
  m.rotation.y = hash(i, 5.5) * Math.PI * 2;
  m.position.set(x, heightAt(x, z) + s * 0.25, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
}

// ---------- Polvo en suspensión ----------
function dustTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const DUST_COUNT = 4000;
const dustPos = new Float32Array(DUST_COUNT * 3);
for (let i = 0; i < DUST_COUNT; i++) {
  dustPos[i * 3] = (Math.random() - 0.5) * 120;
  dustPos[i * 3 + 1] = Math.random() * 14;
  dustPos[i * 3 + 2] = (Math.random() - 0.5) * 120;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dust = new THREE.Points(
  dustGeo,
  new THREE.PointsMaterial({
    map: dustTexture(),
    color: '#f2c08e',
    size: 0.18,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  })
);
scene.add(dust);

// ---------- Rover Perseverance (modelo oficial NASA) ----------
let rover = null;
let shots = null; // cámaras de Percy que toman fotos reales
const lastRoverPos = new THREE.Vector3();
const camTarget = new THREE.Vector3();
const desiredCam = new THREE.Vector3();

createRover({
  scene,
  heightAt,
  obstacles: [{ x: 0, z: 0, r: 2.6 }], // la roca protagonista no se atraviesa
  start: { x: 9, z: 6, yaw: -Math.PI / 2 },
})
  .then((r) => {
    rover = r;
    const p = rover.object.position;
    lastRoverPos.copy(p);
    // Cámara inicial: detrás y a un costado del rover, con la roca y el sol de fondo
    controls.target.set(p.x, p.y + 1.3, p.z);
    camera.position.set(p.x + 7, p.y + 2.6, p.z + 5.5);
    controls.update();
    window.rover = rover; // para inspeccionar desde la consola
    shots = createCameraShots({ rover, camera });
  })
  .catch((e) => console.error('No se pudo cargar el rover:', e));

function followRover(dt) {
  const p = rover.object.position;
  // La cámara acompaña el desplazamiento (se puede seguir orbitando con el mouse)
  camera.position.add(desiredCam.subVectors(p, lastRoverPos));
  lastRoverPos.copy(p);
  camTarget.set(p.x, p.y + 1.3, p.z);
  controls.target.copy(camTarget);

  // Mientras maneja, la cámara se acomoda suavemente detrás del rover
  if (Math.abs(rover.state.speed) > 0.2) {
    const dist = camera.position.distanceTo(camTarget);
    const back = rover.getForward().clone().multiplyScalar(-1);
    back.y = 0.32;
    desiredCam.copy(camTarget).addScaledVector(back.normalize(), dist);
    camera.position.lerp(desiredCam, 1 - Math.exp(-1.8 * dt));
  }

  // El sol (y su caja de sombras) acompaña al rover
  sun.position.copy(p).addScaledVector(SUN_DIR, 80);
  sun.target.position.copy(p);
}

// ---------- Bucle ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.25);
  if (rover) {
    // Sub-pasos: el manejo es estable aunque baje la tasa de cuadros
    const steps = Math.ceil(dt / 0.05);
    for (let i = 0; i < steps; i++) rover.update(dt / steps);
    followRover(dt);
  }

  // Polvo: viento suave hacia +x, siempre alrededor de la cámara
  const p = dustGeo.attributes.position;
  const cx = camera.position.x, cz = camera.position.z;
  for (let i = 0; i < DUST_COUNT; i++) {
    let x = p.getX(i) + dt * 1.6;
    let z = p.getZ(i);
    if (x > cx + 60) x -= 120; else if (x < cx - 60) x += 120;
    if (z > cz + 60) z -= 120; else if (z < cz - 60) z += 120;
    p.setX(i, x);
    p.setZ(i, z);
  }
  p.needsUpdate = true;
  controls.update();
  renderer.render(scene, camera);
  shots?.update(); // después de mover la cámara, para que los puntos no se queden atrás
});
