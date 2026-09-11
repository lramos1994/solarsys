import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { generateScene, type SceneParams } from '../ts/generator/scene.ts';

const OUTPUT = new URL('../ts/app/public/og-image.png', import.meta.url);

const params: SceneParams = {
  canvas: { width: 1200, height: 630 },
  palette: 'Aurora',
  sunType: 'YellowDwarf',
  planets: [
    { size: 10, distance: 94, moon: false, ring: false },
    { size: 16, distance: 145, moon: false, ring: false },
    {
      size: 21,
      distance: 205,
      moon: { size: 6, distance: 41, period: 9 },
      ring: false,
    },
    {
      size: 36,
      distance: 305,
      moon: { size: 10, distance: 72, period: 14 },
      ring: { type: 'Banded', sizePercent: 205, inclinationDegrees: 22 },
    },
    {
      size: 23,
      distance: [400, 340, 400, 340],
      moon: { size: 7, distance: 49, period: 11 },
      ring: false,
    },
    {
      size: 29,
      distance: [475, 400, 475, 400],
      moon: false,
      ring: { type: 'Thin', sizePercent: 240, inclinationDegrees: 38 },
    },
  ],
  asteroidBelt: {
    count: 360,
    innerRadius: 230,
    outerRadius: 270,
    baseRadius: 1.5,
    period: 210,
    type: 'rocky',
  },
};

const scene = generateScene(params, 20260911);
const image = `data:image/svg+xml;base64,${Buffer.from(scene).toString('base64')}`;

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; }
      html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
      body {
        position: relative;
        background: #050a18;
        color: #f7f8ff;
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      .scene {
        display: block;
        width: 1200px;
        height: 630px;
      }
      .shade {
        position: absolute;
        inset: 0;
        background: linear-gradient(90deg, rgba(3, 8, 23, .97) 0%, rgba(3, 8, 23, .84) 29%, rgba(3, 8, 23, .2) 54%, rgba(3, 8, 23, 0) 76%);
      }
      .copy {
        position: absolute;
        left: 72px;
        bottom: 70px;
        width: 500px;
      }
      .eyebrow {
        margin: 0 0 16px;
        color: #9cc8ff;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: .16em;
      }
      h1 {
        margin: 0;
        font-size: 76px;
        font-weight: 720;
        letter-spacing: -.055em;
        line-height: .9;
      }
      p {
        max-width: 370px;
        margin: 22px 0 0;
        color: #d5deef;
        font-size: 25px;
        line-height: 1.25;
      }
      .url {
        position: absolute;
        right: 72px;
        bottom: 72px;
        color: #eff5ff;
        font-size: 18px;
        font-weight: 650;
        letter-spacing: .035em;
      }
    </style>
  </head>
  <body>
    <img class="scene" src="${image}" alt="" />
    <div class="shade"></div>
    <section class="copy">
      <p class="eyebrow">GENERATIVE SVG</p>
      <h1>SolarSys</h1>
      <p>Deterministic animated solar-system scenes, generated in your browser.</p>
    </section>
    <div class="url">solarsys.lramos.dev</div>
  </body>
</html>`;

const browser = await chromium.launch();
try {
  const pageInstance = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await pageInstance.setContent(page, { waitUntil: 'load' });
  await pageInstance.screenshot({ path: OUTPUT.pathname, type: 'png' });
} finally {
  await browser.close();
}

console.log(`Wrote ${OUTPUT.pathname} from the generated scene with seed 20260911.`);
