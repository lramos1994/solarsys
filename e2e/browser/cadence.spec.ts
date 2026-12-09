import { expect, test, type Page } from '@playwright/test';

const DEFAULT_CANVAS = 1000;
const MAXIMUM_CANVAS = 2500;
const SAMPLE_DURATION_MS = 2_000;
import { BELT_RENDER_CAP } from '../../ts/app/validation';

const MINIMUM_FPS = 50;
const BELT_TYPES = ['rocky', 'icy', 'metallic'] as const;

// Cadence is the measured user-visible signal, so the two performance-budget
// checks in this file must not compete with each other for the same runner CPU.
// Playwright's fullyParallel mode otherwise schedules them concurrently within
// the file, which perturbs the exact FPS budget this spec is asserting.
test.describe.configure({ mode: 'serial' });

type BeltType = (typeof BELT_TYPES)[number];

type RgbChannels = [number, number, number];

type ChannelContrast = {
  red: number;
  green: number;
  blue: number;
  max: number;
};

async function setValue(control: import('@playwright/test').Locator, value: string): Promise<void> {
  await control.fill(value);
  await control.blur();
}

function rgbChannels(color: string): RgbChannels {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);

  if (match === null) {
    throw new Error(`cannot parse color: ${color}`);
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function channelContrast(a: string, b: string): ChannelContrast {
  const [ar, ag, ab] = rgbChannels(a);
  const [br, bg, bb] = rgbChannels(b);
  const red = Math.abs(ar - br);
  const green = Math.abs(ag - bg);
  const blue = Math.abs(ab - bb);

  return {
    red,
    green,
    blue,
    max: Math.max(red, green, blue),
  };
}

async function requireDenseBeltDetail(page: Page): Promise<{
  selectedType: string;
  asteroidCount: number;
  clusterCount: number;
  toneOrder: string[];
  silhouetteFill: string;
  highlightFill: string;
  shadowFill: string;
  sampleBodies: Array<{ x: number; y: number; width: number; height: number }>;
}> {
  return page.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('[data-control="beltType"]');
    const belt = document.querySelector<SVGGElement>('#preview [data-role="asteroid-belt"]');
    // Baked form (GEN-026): rocks are silhouette subpaths in opacity clusters.
    const clusters = [
      ...document.querySelectorAll<SVGGElement>('#preview [data-role="asteroid-cluster"]'),
    ];

    if (select === null) {
      throw new Error('Cannot inspect belt detail: the belt type control is missing.');
    }

    if (belt === null) {
      throw new Error('Cannot inspect belt detail: the asteroid belt did not render.');
    }

    if (clusters.length === 0) {
      throw new Error('Cannot inspect belt detail: no asteroid clusters rendered.');
    }

    const subpathCount = (path: Element | null): number =>
      (path?.getAttribute('d') ?? '').split('M').length - 1;

    const asteroidCount = clusters.reduce(
      (sum, cluster) =>
        sum + subpathCount(cluster.querySelector('[data-role="asteroid-silhouettes"]')),
      0,
    );

    if (asteroidCount === 0) {
      throw new Error('Cannot inspect belt detail: no asteroid bodies rendered.');
    }

    const stamped = Number(belt.getAttribute('data-count'));

    if (stamped !== asteroidCount) {
      throw new Error(
        `Cannot trust belt detail: data-count=${stamped} but ${asteroidCount} silhouettes rendered.`,
      );
    }

    const first = clusters[0]!;
    const silhouettes = first.querySelector<SVGPathElement>('[data-role="asteroid-silhouettes"]');
    const highlights = first.querySelector<SVGPathElement>('[data-role="asteroid-highlights"]');
    const shadows = first.querySelector<SVGPathElement>('[data-role="asteroid-shadows"]');

    if (silhouettes === null || highlights === null || shadows === null) {
      throw new Error('Cannot inspect belt detail: the first cluster is missing a tone path.');
    }

    const silhouetteFill = getComputedStyle(silhouettes).fill;
    const highlightFill = getComputedStyle(highlights).fill;
    const shadowFill = getComputedStyle(shadows).fill;
    const toneOrder = [...first.children].map(
      (node) => node.getAttribute('data-role') ?? node.tagName,
    );

    const sampleBodies = clusters.slice(0, 3).map((node) => {
      const box = node.getBoundingClientRect();

      return { x: box.x, y: box.y, width: box.width, height: box.height };
    });

    if (sampleBodies.some((box) => box.width <= 0 || box.height <= 0)) {
      throw new Error(
        `Cannot inspect belt detail: representative clusters did not render measurable geometry (${JSON.stringify(sampleBodies)}).`,
      );
    }

    return {
      selectedType: select.value,
      asteroidCount,
      clusterCount: clusters.length,
      toneOrder,
      silhouetteFill,
      highlightFill,
      shadowFill,
      sampleBodies,
    };
  });
}

async function measureCadence(page: Page): Promise<{
  fps: number;
  nodes: number;
  stars: number;
  p50: number;
  p95: number;
  worst: number;
  framesOver25ms: number;
}> {
  return page.evaluate(async (duration) => {
    const svg = document.querySelector('#preview svg');

    if (svg === null) {
      throw new Error('Cannot measure cadence: the preview SVG did not render.');
    }

    const nodes = svg.querySelectorAll('*').length;
    const stars = svg.querySelectorAll('[data-role="star"]').length;

    if (nodes === 0 || stars === 0) {
      throw new Error(
        `Cannot measure cadence: rendered SVG has ${nodes} nodes and ${stars} stars.`,
      );
    }

    const startedAt = performance.now();
    let frames = 0;
    // GEN-028: a cadence claim about the starfield must report the frame-gap
    // DISTRIBUTION, never an average fps figure alone. An average is exactly
    // what hid a real defect in the belt work, and it is what made a 96%
    // node reduction look like a win here when p95 moved 0.9ms (SF-010, SF-D3).
    let previous = startedAt;
    const gaps: number[] = [];

    await new Promise<void>((resolve) => {
      const frame = () => {
        const now = performance.now();
        frames += 1;
        gaps.push(now - previous);
        previous = now;

        if (now - startedAt >= duration) {
          resolve();
        } else {
          requestAnimationFrame(frame);
        }
      };

      requestAnimationFrame(frame);
    });

    const sorted = [...gaps].sort((a, b) => a - b);
    const quantile = (q: number): number =>
      sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]!;

    return {
      fps: (frames * 1_000) / (performance.now() - startedAt),
      nodes,
      stars,
      p50: quantile(0.5),
      p95: quantile(0.95),
      worst: sorted.length === 0 ? 0 : sorted[sorted.length - 1]!,
      framesOver25ms: gaps.filter((gap) => gap > 25).length,
    };
  }, SAMPLE_DURATION_MS);
}

/** GEN-028 distribution line. Never report fps without it for the starfield. */
function cadenceLine(
  label: string,
  cadence: {
    fps: number;
    nodes: number;
    stars: number;
    p50: number;
    p95: number;
    worst: number;
    framesOver25ms: number;
  },
): string {
  return (
    `${label} rendered ${cadence.nodes} nodes / ${cadence.stars} stars at ` +
    `${cadence.fps.toFixed(1)}fps — p50 ${cadence.p50.toFixed(1)}ms, p95 ${cadence.p95.toFixed(1)}ms, ` +
    `worst ${cadence.worst.toFixed(1)}ms, ${cadence.framesOver25ms} frames over 25ms`
  );
}

test.describe('preview animation cadence (GEN-016)', () => {
  test('keeps default and maximum permitted canvases animatable', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Cadence budget is established in Chromium.');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('#preview svg')).toBeVisible();

    const defaultCadence = await measureCadence(page);
    expect(
      defaultCadence.fps,
      cadenceLine(`${DEFAULT_CANVAS}px preview`, defaultCadence),
    ).toBeGreaterThanOrEqual(MINIMUM_FPS);

    await setValue(page.locator('[data-control="canvasWidth"]'), String(MAXIMUM_CANVAS));
    await setValue(page.locator('[data-control="canvasHeight"]'), String(MAXIMUM_CANVAS));
    await expect(page.locator('#preview svg')).toHaveAttribute('viewBox', /2505 2505/);

    const maximumCadence = await measureCadence(page);

    // GEN-028: record the distribution, not just the verdict, so a future
    // starfield node-count proposal starts from measured p50/p95/worst/over-25ms
    // figures instead of an average fps number.
    testInfo.annotations.push({
      type: 'cadence distribution',
      description: `${cadenceLine(`${DEFAULT_CANVAS}px preview`, defaultCadence)}; ${cadenceLine(`${MAXIMUM_CANVAS}px preview`, maximumCadence)}`,
    });

    expect(
      maximumCadence.fps,
      cadenceLine(`${MAXIMUM_CANVAS}px preview`, maximumCadence),
    ).toBeGreaterThanOrEqual(MINIMUM_FPS);
    expect(maximumCadence.stars).toBeLessThanOrEqual(20_000);
    expect(maximumCadence.stars).toBeGreaterThan(defaultCadence.stars);
  });
});

test.describe('configurable asteroid belt cadence (GEN-018)', () => {
  test('keeps a maximum configured belt at the maximum canvas animatable', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Cadence budget is established in Chromium.');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('#preview svg')).toBeVisible();

    await setValue(page.locator('[data-control="canvasWidth"]'), String(MAXIMUM_CANVAS));
    await setValue(page.locator('[data-control="canvasHeight"]'), String(MAXIMUM_CANVAS));
    await expect(page.locator('#preview svg')).toHaveAttribute('viewBox', /2505 2505/);

    await page.locator('[data-role="asteroid-belt-group"] .belt-chevron').click();
    const beltSelect = page.locator('[data-role="asteroid-belt-group"] [data-control="beltType"]');
    await setValue(page.locator('[data-control="asteroidCount"]'), '500');

    const beltEvidenceByType: Array<
      ReturnType<typeof channelContrast> & {
        type: BeltType;
        selectedType: string;
        asteroidCount: number;
        clusterCount: number;
        sampleBodies: Array<{ x: number; y: number; width: number; height: number }>;
      }
    > = [];

    for (const type of BELT_TYPES) {
      await beltSelect.selectOption(type);
      const evidence = await requireDenseBeltDetail(page);

      expect(evidence.selectedType).toBe(type);
      // The authored count is a DENSITY (GEN-024): at the maximum canvas it resolves to
      // an area-compensated effective count, so it is deliberately not 500.
      expect(evidence.asteroidCount).toBeGreaterThan(500);
      expect(evidence.clusterCount).toBeGreaterThan(0);
      expect(evidence.toneOrder).toEqual([
        'asteroid-silhouettes',
        'asteroid-highlights',
        'asteroid-shadows',
      ]);
      expect(evidence.sampleBodies.length).toBeGreaterThan(0);

      const silhouetteHighlight = channelContrast(evidence.silhouetteFill, evidence.highlightFill);
      const silhouetteShadow = channelContrast(evidence.silhouetteFill, evidence.shadowFill);
      const highlightShadow = channelContrast(evidence.highlightFill, evidence.shadowFill);

      expect(
        silhouetteHighlight.max,
        `${type} silhouette/highlight contrast: ${JSON.stringify(silhouetteHighlight)}`,
      ).toBeGreaterThan(0);
      expect(
        silhouetteShadow.max,
        `${type} silhouette/shadow contrast: ${JSON.stringify(silhouetteShadow)}`,
      ).toBeGreaterThan(0);
      expect(
        highlightShadow.max,
        `${type} highlight/shadow contrast: ${JSON.stringify(highlightShadow)}`,
      ).toBeGreaterThan(0);

      for (const body of evidence.sampleBodies) {
        expect(body.width, `${type} asteroid body width: ${JSON.stringify(body)}`).toBeGreaterThan(
          0,
        );
        expect(
          body.height,
          `${type} asteroid body height: ${JSON.stringify(body)}`,
        ).toBeGreaterThan(0);
      }

      beltEvidenceByType.push({
        type,
        selectedType: evidence.selectedType,
        asteroidCount: evidence.asteroidCount,
        clusterCount: evidence.clusterCount,
        sampleBodies: evidence.sampleBodies,
        ...silhouetteHighlight,
      });
    }

    // Baked form: the rendered rock count is the silhouette subpath total,
    // already cross-checked against data-count by requireDenseBeltDetail.
    const asteroids = await page.evaluate(() =>
      [...document.querySelectorAll('#preview [data-role="asteroid-silhouettes"]')].reduce(
        (sum, path) => sum + ((path.getAttribute('d') ?? '').split('M').length - 1),
        0,
      ),
    );

    // This is the measurement that sets BELT_RENDER_CAP (task 2.7). The count
    // must never exceed the cap, and the cap must hold the cadence budget.
    expect(asteroids).toBeLessThanOrEqual(BELT_RENDER_CAP);
    expect(asteroids).toBeGreaterThan(500);

    const cadence = await measureCadence(page);

    expect(
      cadence.fps,
      `${MAXIMUM_CANVAS}px preview with ${asteroids} asteroids rendered ${cadence.nodes} nodes at ${cadence.fps.toFixed(1)}fps`,
    ).toBeGreaterThanOrEqual(MINIMUM_FPS);
    expect(beltEvidenceByType).toHaveLength(BELT_TYPES.length);
  });
});
