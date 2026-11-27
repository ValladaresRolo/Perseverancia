# Plan: Pedido 1 — Paisaje de Marte con Vite + Three.js

## Contexto
Carpeta casi vacía (`CLAUDE.md`, `.git`). Node 24 y Chrome ya instalados. Objetivo: escena de Marte cinematográfica visible en el navegador en menos de 2 min, más un `npm run check` que revisa con Chrome headless (sin descargar navegadores) y guarda una captura junto con los errores de consola.

## Pasos
1. **Proyecto mínimo, escrito a mano** (más rápido que `npm create vite` en una carpeta no vacía):
   - `package.json` con los scripts `dev`, `build` y `check`
   - Dependencias `three` y `vite`; de desarrollo, `puppeteer-core` (usa el Chrome instalado y no descarga nada)
   - `index.html`, `src/main.js`, `.gitignore`
2. **`npm install` y arrancar `npm run dev` en segundo plano** (puerto 5173) apenas exista una primera escena básica: terreno con color y cielo. La verás en http://localhost:5173, en Chrome o en el Simple Browser de VS Code.
3. **Escena de película** (`src/main.js`):
   - Terreno: plano grande con ruido (dunas) y colores óxido por vértice
   - Dunas: ondulaciones senoidales suaves
   - Rocas: una roca protagonista y varias pequeñas (icosaedro deformado con ruido)
   - Cielo caramelo: `Sky` de three/examples con turbidez alta y tinte, más un degradado
   - Polvo: niebla exponencial color caramelo y partículas de polvo flotando
   - Sol de tarde: `DirectionalLight` bajo y cálido, `PCFSoftShadowMap` con sombras suaves, más luz hemisférica
   - Look cinematográfico: `ACESFilmicToneMapping`, sRGB, cámara baja, `OrbitControls` y movimiento lento
4. **`scripts/check.mjs`**:
   - Arranca un servidor de vista previa de Vite
   - Abre la página con `puppeteer-core` usando `executablePath` de Chrome en modo headless con WebGL activado (`--use-angle=swiftshader`)
   - Junta `console.error`, `pageerror` y requests fallidos, espera unos 3 s y guarda `screenshots/check.png`
   - Imprime los errores y sale con código 1 si hay alguno
5. **Ciclo de revisión** (máximo 3 rondas): `npm run check`, miro la captura y corrijo lo que falte (colores, sombras, roca, polvo, dunas).

## Archivos
`package.json`, `index.html`, `src/main.js`, `scripts/check.mjs`, `.gitignore`

## Verificación
Está listo cuando `npm run check` termina con 0 errores de consola y la captura muestra el cielo caramelo con polvo, el sol bajo con sombras suaves, la roca y las dunas.

Supuesto: interpreto "dolma" como "dunas".
