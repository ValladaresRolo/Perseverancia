# Perseverancia

Simulación 3D en el navegador del rover **Perseverance** de la NASA explorando Marte, con datos reales de la misión.

## Qué puedes hacer

- Manejar el rover con **WASD** o las flechas y mirar alrededor con el mouse.
- Abrir el **control de misión** con la tecla **T**. Muestra telemetría real de Percy: distancia recorrida, altura, inclinación y cuánto demora una señal desde la Tierra.
- Hacer clic en los **puntos que brillan** sobre las cámaras del rover para ver **fotos reales de Marte** tomadas por Perseverance.

## Cómo correrlo

Necesitas [Node.js](https://nodejs.org/) instalado.

```bash
npm install
npm run dev
```

Luego abre http://localhost:5173 en el navegador.

## Hecho con

- [Three.js](https://threejs.org/) y [Vite](https://vite.dev/)
- Modelo 3D, telemetría y fotos: NASA/JPL-Caltech
