# Perseverance en Marte

Simulación 3D en el navegador del rover **Perseverance** ("Percy") de la NASA explorando la superficie de Marte. Se maneja como un juego y está conectada a **datos reales de la misión**: la telemetría de sus manejos y las fotos que sacan sus cámaras.

La idea es que se sienta mágico y, a la vez, verdadero: el paisaje es inventado, pero el rover es el modelo oficial de la NASA y todo número o foto que aparece en pantalla viene de una fuente real.

## Qué hay en la experiencia

- **Paisaje de Marte con look de película.** Cielo caramelo con polvo, un sol de tarde bajo con sombras suaves, dunas, cerros a lo lejos, una roca protagonista y polvo flotando.
- **Rover oficial de la NASA** (`public/models/perseverance.glb`, comprimido con Draco) a escala real: 3,0 m de largo y 2,2 m de alto.
  - Se maneja con **WASD** o con las flechas.
  - Se inclina según el terreno y deja huellas.
  - La cámara lo sigue, y el mouse orbita alrededor.
- **Ruedas animadas (rocker‑bogie).** Las 6 ruedas giran sobre su eje. Las 4 de las esquinas doblan y las 2 del medio no, como en el rover real; para girar en el lugar se ponen en diagonal.
- **Control de misión (tecla T).** Panel con 4 datos reales de Percy, cada uno con la gráfica de toda la misión:
  - distancia recorrida, altura del terreno e inclinación, sacadas de los waypoints de la NASA;
  - cuánto tarda una orden de radio en llegar desde la Tierra, calculado en vivo con las órbitas del JPL.
- **Cámaras que toman fotos reales.** Cuatro puntos brillan sobre Mastcam‑Z, NavCams, Hazcams y WATSON.
  - Al hacer clic suena el obturador, salta el flash y la foto llega "desde Marte", línea por línea.
  - Cada foto muestra la cámara, el sol y hace cuántos días se tomó.
  - Teclas del visor: clic para ampliar, **← →** para ver más fotos de esa cámara y **Esc** para volver al juego.

## Cómo correrlo

```bash
npm install
npm run dev     # http://localhost:5173 (con --host también se abre desde otros equipos de la red)
npm run check   # prueba automática en Chrome headless; debe terminar con "0 errores de consola"
npm run build   # versión estática en dist/
```

Requisitos: Node 24 y Google Chrome (o Edge) instalado. `puppeteer-core` usa el navegador que ya está en el equipo y no descarga nada. Si no lo encuentra, define `CHROME_PATH`.

## Estructura

| Archivo | Qué hace |
|---|---|
| `index.html` | Página, HUD con las instrucciones y punto de entrada |
| `src/main.js` | Escena: renderer, cielo, luces, terreno (`heightAt`), rocas, polvo, cámara que sigue al rover y bucle principal |
| `src/rover.js` | Carga el GLB, lo escala, maneja con WASD (velocidad, giro, inclinación sobre el terreno) y estampa las huellas |
| `src/wheels.js` | Separa las 6 ruedas, que vienen fusionadas en `Wheels_objs`, y las anima: giro sobre el eje y dirección |
| `src/mission/panel.js` | Panel del control de misión: tarjetas, gráficas y tecla T |
| `src/mission/telemetry.js` | Mini API de telemetría con el mismo patrón que Open MCT (`addProvider`, `request`, `subscribe`) |
| `src/mission/providers.js` | Los 4 datos de Percy y sus proveedores (waypoints de la NASA y tiempo de luz) |
| `src/mission/ephemeris.js` | Posiciones de la Tierra y Marte (elementos keplerianos del JPL), conversión entre fecha y sol |
| `src/cameras/photos.js` | Fotos reales escogidas a mano, con id, cámara, sol, fecha UTC, URL y crédito |
| `src/cameras/shots.js` | Puntos sobre las cámaras del modelo, obturador y flash, y el visor de fotos |
| `vite.config.js` | Middleware `/api/waypoints`: descarga los waypoints de la NASA (sin problemas de CORS) y, si la NASA no responde, usa `public/data/M20_waypoints.json` |
| `scripts/check.mjs` | Prueba de punta a punta (ver abajo) |
| `mapa-del-repo.html` | Mapa visual de Open MCT y de cómo se conectó Percy |
| `PLAN.md` | Plan del primer pedido (el paisaje), como referencia histórica |

## Fuentes de datos reales

- **Waypoints de manejo:** `https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json`, pedidos a través de `/api/waypoints`.
- **Fotos crudas:** `https://mars.nasa.gov/rss/api/?feed=raw_images&category=mars2020&feedtype=json&ver=1.2&num=100&page=0&order=sol+desc`. Para filtrar por cámara se agrega, por ejemplo, `&search=%7CNAVCAM_LEFT%7C`. Los instrumentos usados son `MCZ_LEFT`, `NAVCAM_LEFT`, `NAVCAM_RIGHT`, `FRONT_HAZCAM_LEFT_A` y `SHERLOC_WATSON`.
- **Tiempo de luz Tierra–Marte:** calculado localmente con los elementos orbitales aproximados del JPL.

La lista de fotos es **curada, no automática**. Para renovarla:

1. Descarga los candidatos de la API.
2. **Míralos** (por ejemplo, en hojas de contacto) antes de escoger.
3. Quédate con fotos a color que se sientan Marte: horizontes, el brazo sobre el suelo, rocas de cerca.
4. Descarta cielo vacío, sol, blanco de calibración, cuadros negros, fotos de WATSON con luz azul, miniaturas y recortes. Las tiras de 1280×256 son recortes.

## `npm run check`

Levanta Vite en el puerto 5199 y abre la página en Chrome headless, que dibuja por software y por eso va muy lento: las esperas son por condición, no por tiempo fijo. Revisa en orden:

1. Carga del rover.
2. Los 4 datos del control de misión, con números reales.
3. La tecla T oculta el panel y lo vuelve a mostrar.
4. Las 4 cámaras:
   - clic real en cada punto, y su nombre aparece al pasar el mouse;
   - se abre una foto de `mars.nasa.gov` de al menos 800 px de ancho;
   - el pie dice el sol y "hace N días";
   - con la foto abierta, W no mueve el rover;
   - la flecha → muestra otra foto, el clic amplía y Esc cierra.
5. Manejo con WASD y ruedas: giran y doblan las correctas.

Las capturas quedan en `screenshots/`, que está en `.gitignore`: `check-start`, `check-mission`, `check-hidden`, `check-camara-nombre`, `check-foto` (más una por cada cámara y la ampliada), `check-turn`, `check-spin` y `check`.

Para inspeccionar, la página expone `window.rover`, `window.mission` y `window.camaras`.

## Convenciones

- **Todo en español:** textos de la interfaz, comentarios y mensajes de consola. Fechas y números con formato `es-CL`.
- **Datos reales o nada.** No inventar telemetría ni usar fotos de relleno. Si una fuente falla, mostrarlo claramente (o usar la copia local, indicando la fuente).
- **Cada función nueva amplía `npm run check`** con una prueba que la ejercite como lo haría una persona (clics y teclas reales) y guarde una captura. El trabajo está listo cuando el check termina con 0 errores y las capturas se ven bien.
- **Mirar las capturas** después de cada cambio visual, no solo confiar en que el check pasó.
- **Teclas:** WASD/flechas manejan, T abre el control de misión y, con una foto abierta, el visor captura las teclas (← → Esc) para que no lleguen al rover.
- **Velocidad del rover:** `MAX_SPEED` en `src/rover.js` (hoy 7 m/s, unas 175 veces más rápido que el real, para que sea jugable).
- Three.js r187 con `three/addons/...`. Sin frameworks de UI: el HTML y el CSS de cada panel viven en su propio módulo.
