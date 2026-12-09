import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import './styles.css';
import {
  beltSummaryText,
  CANVAS_PRESETS,
  controlsMarkup,
  CUSTOM_PRESET,
  DEFAULT_INPUT,
  distanceText,
  presetFor,
  randomPlanet,
  readControls,
  ringSummaryText,
  type RawSceneControls,
} from './controls';
import { createPlanetDialogController } from './dialog';
import { downloadSvg } from './download';
import { renderErrors } from './errors';
import { icon } from './icons';
import { createOrbitOverlay } from './overlay';
import {
  applyPlayback,
  playbackActionLabel,
  prefersReducedMotion,
  type PlaybackState,
} from './playback';
import { decodeSceneHash, encodeSceneHash, SCENE_PRESETS, scenePresetFor } from './share';
import { createSceneStore } from './store';
import type { RawSceneInput } from './validation';

/**
 * Test seam. The interaction suite drives the production bundle, where module
 * internals are unreachable, so a narrow generator-counter hook is exposed:
 *
 *  - `__solarsysGenerationCount` reads the generator call counter without
 *    exposing mutable store state.
 */
declare global {
  interface Window {
    __solarsysGenerationCount?: () => number;
  }
}

/** Scene identity is intentionally fixed until a future seed-control change. */
const FIXED_SCENE_SEED = 20_260_826;

function withFixedSeed(controls: RawSceneControls): RawSceneInput {
  return { ...controls, seed: String(FIXED_SCENE_SEED) };
}

/**
 * Application shell (CTL-001, CTL-002, CTL-007).
 *
 * The generator stays DOM-free (D-18, D-21); this module owns the DOM. It
 * mounts the control surface, submits raw values to the store on every change,
 * and renders whatever the store decides — including leaving the preview alone
 * when a submission was rejected.
 */
export function mountApp(root: HTMLElement, initial: RawSceneInput = DEFAULT_INPUT): void {
  const store = createSceneStore();

  window.__solarsysGenerationCount = () => store.getGenerationCount();

  // Presentation-only disclosure state (CD-002, CD-007, D-204, D-211).
  const collapsedPlanets = new Set<number>(
    initial.planets.map((_, index) => index).filter((index) => index > 0),
  );
  const ringOpenPlanets = new Set<number>();
  let beltOpen = false;
  const initialScenePreset = scenePresetFor(initial);

  const scenePresetOptions = [
    `<option value="${CUSTOM_PRESET}"${initialScenePreset === CUSTOM_PRESET ? ' selected' : ''}>Custom</option>`,
    ...SCENE_PRESETS.map(
      (preset) =>
        `<option value="${preset.id}"${preset.id === initialScenePreset ? ' selected' : ''}>` +
        `${preset.label}</option>`,
    ),
  ].join('');

  root.innerHTML =
    `<div class="app-shell">` +
    `<aside class="controls-pane" data-role="instrument-controls" aria-label="Instrument configuration">` +
    `<header class="pane-heading">` +
    `<div class="pane-heading-top">` +
    `<h1>SolarSys</h1>` +
    `<nav class="pane-links" aria-label="Project links">` +
    `<a href="./architecture/">${icon('layers')}<span>Architecture</span></a>` +
    `<a href="https://github.com/lramos1994/solarsys" target="_blank" rel="noopener noreferrer">` +
    `${icon('code')}<span>GitHub</span></a>` +
    `</nav>` +
    `</div>` +
    `<p class="pane-subtitle">SVG solar-system scene generator</p>` +
    `</header>` +
    `<form id="controls" novalidate>` +
    `${controlsMarkup(initial, { collapsed: collapsedPlanets })}</form>` +
    `<ul data-role="errors" aria-live="polite"></ul>` +
    `</aside>` +
    `<section class="preview-pane" data-role="instrument-stage" aria-label="Observatory preview stage">` +
    `<header class="stage-heading">` +
    `<div class="stage-heading-copy">` +
    `<h2>Scene preview</h2>` +
    `</div>` +
    `<div class="stage-actions" data-role="instrument-actions" aria-label="Scene actions">` +
    `<select data-preset="scene" aria-label="Scene preset">${scenePresetOptions}</select>` +
    `<button type="button" data-action="copy-share-link">` +
    `${icon('share')}<span data-role="share-label">Copy link</span></button>` +
    `<button type="button" data-action="reset-scene">` +
    `${icon('reset')}<span>Reset</span></button>` +
    `<button type="button" data-action="toggle-playback">` +
    `${icon('pause')}<span data-role="playback-label">Pause animation</span></button>` +
    `<button type="button" data-action="download-svg">` +
    `${icon('download')}<span>Download SVG</span></button>` +
    `</div>` +
    `</header>` +
    `<div class="preview-surface">` +
    `<div id="preview"></div>` +
    `<svg data-role="orbit-emphasis" aria-hidden="true" focusable="false">` +
    `<g data-role="belt-band">` +
    `<ellipse data-role="belt-band-inner" fill="none" />` +
    `<ellipse data-role="belt-band-outer" fill="none" />` +
    `<ellipse data-role="belt-band-centre" fill="none" />` +
    `</g>` +
    `<path data-role="active-orbit-path" fill="none" />` +
    `<path data-role="active-moon-orbit-path" fill="none" />` +
    `<circle data-role="active-planet-highlight" fill="none" />` +
    `</svg>` +
    `</div>` +
    `<p data-role="reduced-motion-notice" hidden>` +
    `Your system asks for reduced motion, so the scene starts paused. ` +
    `Downloaded files always animate.` +
    `</p>` +
    `</section>` +
    `</div>`;

  const form = root.querySelector<HTMLFormElement>('#controls');
  const preview = root.querySelector<HTMLElement>('#preview');
  const overlaySvg = root.querySelector<SVGSVGElement>('[data-role="orbit-emphasis"]');
  const errorList = root.querySelector<HTMLElement>('[data-role="errors"]');
  const scenePresetSelect = root.querySelector<HTMLSelectElement>('[data-preset="scene"]');
  const shareButton = root.querySelector<HTMLButtonElement>('[data-action="copy-share-link"]');
  const resetButton = root.querySelector<HTMLButtonElement>('[data-action="reset-scene"]');
  const downloadButton = root.querySelector<HTMLButtonElement>('[data-action="download-svg"]');
  const playbackButton = root.querySelector<HTMLButtonElement>('[data-action="toggle-playback"]');
  const notice = root.querySelector<HTMLElement>('[data-role="reduced-motion-notice"]');

  if (
    !form ||
    !preview ||
    !errorList ||
    !scenePresetSelect ||
    !shareButton ||
    !resetButton ||
    !downloadButton ||
    !playbackButton ||
    !notice
  ) {
    throw new Error('Application shell failed to mount its own markup.');
  }

  let rendered: string | null = null;
  let erroringPlanets: ReadonlySet<number> = new Set<number>();

  // Reduced motion decides only the STARTING state; the user owns it after that.
  const startsPaused = prefersReducedMotion();
  let playback: PlaybackState = startsPaused ? 'paused' : 'running';
  let explained = startsPaused;
  let controlsHovered = false;

  function effectivePlayback(): PlaybackState {
    return playback === 'paused' || controlsHovered ? 'paused' : 'running';
  }

  const overlay = createOrbitOverlay({
    form,
    preview,
    overlay: overlaySvg,
  });

  const dialog = createPlanetDialogController({
    form,
    getSeed: () => store.getState().seed,
    withFixedSeed,
    effectivePlayback,
  });

  /** Re-render the form, preserving collapse and dialog state across the rebuild. */
  function rebuild(input: RawSceneControls): void {
    dialog.prepareRebuild();
    form!.innerHTML = controlsMarkup(input, {
      collapsed: collapsedPlanets,
      ringOpen: ringOpenPlanets,
      beltOpen,
    });
    dialog.restore();
  }

  function renderPlayback(): void {
    const label = playbackButton!.querySelector<HTMLElement>('[data-role="playback-label"]');

    if (label !== null) {
      label.textContent = playbackActionLabel(playback);
    }

    const glyph = playback === 'running' ? 'pause' : 'play';
    const existing = playbackButton!.querySelector('svg');

    if (existing !== null) {
      existing.outerHTML = icon(glyph);
    }

    playbackButton!.setAttribute('aria-pressed', String(playback === 'paused'));
    notice!.hidden = !explained;
  }

  /** Refresh derived summaries and preset selectors from live control values. */
  function renderDerived(): void {
    const current = readControls(form!);

    current.planets.forEach((planet, index) => {
      const scope = form!.querySelector(`[data-planet="${index}"]`);

      if (scope === null) {
        return;
      }

      const size = scope.querySelector<HTMLElement>('[data-role="summary-size"]');
      const distance = scope.querySelector<HTMLElement>('[data-role="summary-distance"]');
      const ringSummary = scope.querySelector<HTMLElement>('[data-role="ring-summary"]');

      if (size !== null) {
        const description = `Planet size: ${planet.size}% of the scene radius`;

        size.textContent = `Size ${planet.size}%`;
        size.setAttribute('title', description);
        size.setAttribute('aria-label', description);
      }

      if (distance !== null) {
        const text = distanceText(planet.distance);
        const description = `Orbital distance: ${text}% of the scene radius`;

        distance.textContent = `Orbit ${text}%`;
        distance.setAttribute('title', description);
        distance.setAttribute('aria-label', description);
      }

      if (ringSummary !== null) {
        ringSummary.textContent = ringSummaryText(planet.ring);
      }
    });

    const beltSummary = form!.querySelector<HTMLElement>('[data-role="belt-summary"]');

    if (beltSummary !== null) {
      beltSummary.textContent = beltSummaryText(current.asteroidBelt);
    }

    const canvasPreset = form!.querySelector<HTMLSelectElement>('[data-preset="canvas"]');

    if (canvasPreset !== null) {
      canvasPreset.value = presetFor(current.canvasWidth, current.canvasHeight);
    }

    scenePresetSelect!.value = scenePresetFor(current);
  }

  function render(): void {
    const state = store.getState();

    // Compare against last WRITTEN string so rejected submissions never rewrite
    // the preview or restart SMIL timelines (CTL-007).
    if (state.svg !== null && state.svg !== rendered) {
      preview!.innerHTML = state.svg;
      rendered = state.svg;
      overlay.sync();
      requestAnimationFrame(() => applyPlayback(preview!, effectivePlayback()));
    }

    erroringPlanets = renderErrors({
      form: form!,
      errorList: errorList!,
      errors: state.errors,
      collapsedPlanets,
      ringOpenPlanets,
      setBeltOpen: (open) => {
        beltOpen = open;
      },
    });

    renderDerived();
    renderPlayback();
    dialog.renderPreview();
  }

  store.subscribe(render);

  const DEBOUNCE_MS = 150;
  let debounceTimer: number | null = null;

  function submitNow(): void {
    store.submit(withFixedSeed(readControls(form!)));
  }

  function submit(): void {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    submitNow();
  }

  function submitDebounced(): void {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }

    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      submitNow();
    }, DEBOUNCE_MS);
  }

  function applySceneControls(controls: RawSceneControls): void {
    collapsedPlanets.clear();
    controls.planets.forEach((_, index) => {
      if (index > 0) {
        collapsedPlanets.add(index);
      }
    });
    ringOpenPlanets.clear();
    beltOpen = false;
    dialog.reset();
    overlay.reset();
    rebuild(controls);
    submit();
  }

  form.addEventListener('change', (event) => {
    const target = event.target;

    if (target instanceof HTMLSelectElement && target.dataset.preset === 'canvas') {
      if (target.value === CUSTOM_PRESET) {
        return;
      }

      const preset = CANVAS_PRESETS.find((candidate) => candidate.id === target.value);

      if (preset === undefined) {
        return;
      }

      rebuild({
        ...readControls(form),
        canvasWidth: preset.width,
        canvasHeight: preset.height,
      });
      submit();

      return;
    }

    if (target instanceof HTMLInputElement && target.dataset.orbitMode !== undefined) {
      const group = target.closest<HTMLElement>('[data-planet]');
      const index = Number(group?.dataset.planet);

      if (Number.isInteger(index)) {
        const input = readControls(form);

        if (target.dataset.orbitMode === 'custom') {
          const scalar =
            group!.querySelector<HTMLInputElement>('[data-control="planetDistance"]')?.value ??
            '50';

          input.planets[index]!.distance = {
            mode: 'custom',
            left: scalar,
            top: scalar,
            right: scalar,
            bottom: scalar,
          };
        } else {
          const left =
            group!.querySelector<HTMLInputElement>('[data-control="orbitLeft"]')?.value ?? '50';

          input.planets[index]!.distance = { mode: 'scalar', value: left };
        }

        rebuild(input);
      }

      submit();
      return;
    }

    if (target instanceof HTMLInputElement && target.dataset.control === 'moonEnabled') {
      rebuild(readControls(form));
    }

    if (target instanceof HTMLInputElement && target.dataset.control === 'ringEnabled') {
      const index = Number(target.closest<HTMLElement>('[data-planet]')?.dataset.planet);

      if (target.checked) {
        ringOpenPlanets.add(index);
      } else {
        ringOpenPlanets.delete(index);
      }

      rebuild(readControls(form));
    }

    if (target instanceof HTMLInputElement && target.dataset.control === 'beltEnabled') {
      beltOpen = target.checked;
      rebuild(readControls(form));
    }

    submit();
  });

  form.addEventListener('input', (event) => {
    const target = event.target;

    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    const partnerId = target.dataset.rangeFor;

    if (partnerId !== undefined) {
      const partner = form.querySelector<HTMLInputElement>(`#${CSS.escape(partnerId)}`);

      if (partner !== null && partner.value !== target.value) {
        partner.value = target.value;
        submitDebounced();
      }

      return;
    }

    if (target.dataset.control !== undefined && target.id !== '') {
      const range = form.querySelector<HTMLInputElement>(
        `[data-range-for="${CSS.escape(target.id)}"]`,
      );

      if (range !== null) {
        range.value = target.value;
      }
    }
  });

  form.addEventListener(
    'toggle',
    (event) => {
      const group = event.target;

      if (!(group instanceof HTMLDetailsElement)) {
        return;
      }

      if (group.classList.contains('authored-group')) {
        const planet = group.closest<HTMLElement>('[data-planet]');

        if (planet !== null) {
          const planetIndex = Number(planet.dataset.planet);

          if (group.open) {
            ringOpenPlanets.add(planetIndex);
          } else {
            ringOpenPlanets.delete(planetIndex);
          }
        } else if (group.closest('[data-role="asteroid-belt-group"]') !== null) {
          beltOpen = group.open;
        }

        return;
      }

      const index = Number(group.dataset.planet);

      if (!Number.isInteger(index)) {
        return;
      }

      if (!group.open && erroringPlanets.has(index)) {
        group.open = true;

        return;
      }

      if (group.open) {
        collapsedPlanets.delete(index);
      } else {
        collapsedPlanets.add(index);
      }
    },
    true,
  );

  const EDITABLE_CONTROL = 'input, select, button, label';

  function isEditableTarget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest(EDITABLE_CONTROL) !== null;
  }

  form.addEventListener('pointerover', (event) => {
    const target = event.target as Element | null;
    const group = target?.closest?.('[data-planet]') ?? null;
    const belt = target?.closest?.('[data-role="asteroid-belt-group"]') ?? null;

    overlay.setHovered(
      group === null ? null : Number((group as HTMLElement).dataset.planet),
      belt !== null,
    );

    if (isEditableTarget(event.target)) {
      controlsHovered = true;
      applyPlayback(preview, effectivePlayback());
    }
  });

  form.addEventListener('pointerout', (event) => {
    const target = event.target as Element | null;
    const group = target?.closest?.('[data-planet]') ?? null;
    const belt = target?.closest?.('[data-role="asteroid-belt-group"]') ?? null;

    overlay.clearHovered(group !== null, belt !== null);

    if (isEditableTarget(event.target)) {
      controlsHovered = false;
      applyPlayback(preview, effectivePlayback());
    }
  });

  form.addEventListener('focusin', (event) => {
    if (!isEditableTarget(event.target)) {
      return;
    }

    const target = event.target as Element;
    const group = target.closest('[data-planet]');

    overlay.setFocused(
      group === null ? null : Number((group as HTMLElement).dataset.planet),
      target.closest('[data-role="asteroid-belt-group"]') !== null,
    );
  });

  form.addEventListener('focusout', (event) => {
    if (!isEditableTarget(event.target)) {
      return;
    }

    overlay.clearFocused();
  });

  form.addEventListener('click', (event) => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('button[data-action]')
        : null;

    if (!button) {
      return;
    }

    if (button.dataset.action === 'toggle-belt-details') {
      beltOpen = !beltOpen;
      rebuild(readControls(form));

      return;
    }

    if (button.dataset.action === 'open-planet-dialog') {
      const index = Number(button.dataset.index);

      if (Number.isInteger(index)) {
        dialog.open(index);
      }

      return;
    }

    if (button.dataset.action === 'close-planet-dialog') {
      dialog.close();

      return;
    }

    const input = readControls(form);
    let planets: readonly RawSceneControls['planets'][number][];

    if (button.dataset.action === 'add-planet') {
      planets = [...input.planets, randomPlanet()];
      collapsedPlanets.delete(planets.length - 1);
    } else if (button.dataset.action === 'remove-planet') {
      const index = Number(button.dataset.index);

      if (!Number.isInteger(index)) {
        return;
      }

      planets = input.planets.filter((_, candidate) => candidate !== index);

      const remapped = [...collapsedPlanets]
        .filter((collapsed) => collapsed !== index)
        .map((collapsed) => (collapsed < index ? collapsed : collapsed - 1));

      collapsedPlanets.clear();

      for (const collapsed of remapped) {
        collapsedPlanets.add(collapsed);
      }

      const remappedRings = [...ringOpenPlanets]
        .filter((open) => open !== index)
        .map((open) => (open < index ? open : open - 1));

      ringOpenPlanets.clear();

      for (const open of remappedRings) {
        ringOpenPlanets.add(open);
      }

      dialog.remapOnRemove(index);
    } else {
      return;
    }

    rebuild({
      ...input,
      planets,
    });
    submit();

    const addedIndex = planets.length - 1;
    const removedIndex = Number(button.dataset.index);
    const focusSelector =
      button.dataset.action === 'add-planet'
        ? `[data-planet="${addedIndex}"] [data-action="open-planet-dialog"]`
        : `[data-planet="${removedIndex}"] [data-action="toggle-planet"]`;

    requestAnimationFrame(() => {
      const target = form.querySelector<HTMLElement>(focusSelector);

      if (target !== null) {
        target.focus();

        return;
      }

      if (button.dataset.action === 'remove-planet' && planets.length > 0) {
        form
          .querySelector<HTMLElement>(
            `[data-planet="${planets.length - 1}"] [data-action="toggle-planet"]`,
          )
          ?.focus();
      } else {
        form.querySelector<HTMLElement>('[data-action="add-planet"]')?.focus();
      }
    });
  });

  scenePresetSelect.addEventListener('change', () => {
    const preset = SCENE_PRESETS.find((candidate) => candidate.id === scenePresetSelect.value);

    if (preset === undefined) {
      return;
    }

    applySceneControls(preset.controls);
  });

  const shareLabel = shareButton.querySelector<HTMLElement>('[data-role="share-label"]');
  let shareResetTimer: number | null = null;

  function showCopiedFeedback(): void {
    if (shareLabel === null) {
      return;
    }

    shareLabel.textContent = 'Link copied';

    if (shareResetTimer !== null) {
      window.clearTimeout(shareResetTimer);
    }

    shareResetTimer = window.setTimeout(() => {
      shareResetTimer = null;
      shareLabel.textContent = 'Copy link';
    }, 2_000);
  }

  shareButton.addEventListener('click', () => {
    const hash = encodeSceneHash(readControls(form));
    const url = `${window.location.origin}${window.location.pathname}${hash}`;

    const fallback = (): void => {
      window.history.replaceState(null, '', hash);
      showCopiedFeedback();
    };

    if (navigator.clipboard?.writeText) {
      try {
        navigator.clipboard.writeText(url).then(showCopiedFeedback, fallback);
      } catch {
        fallback();
      }
    } else {
      fallback();
    }
  });

  resetButton.addEventListener('click', () => {
    applySceneControls(DEFAULT_INPUT);

    if (window.location.hash.startsWith('#scene=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  });

  downloadButton.addEventListener('click', () => {
    const { seed, svg } = store.getState();

    if (svg !== null && seed !== null) {
      downloadSvg(svg, seed);
    }
  });

  playbackButton.addEventListener('click', () => {
    playback = playback === 'running' ? 'paused' : 'running';
    explained = false;
    applyPlayback(preview, effectivePlayback());
    renderPlayback();
  });

  window.addEventListener('hashchange', () => {
    const shared = decodeSceneHash(window.location.hash);

    if (shared !== null) {
      applySceneControls(shared);
    }
  });

  submit();
  render();
}

const root = document.querySelector<HTMLElement>('#app');

if (root) {
  const shared = decodeSceneHash(window.location.hash);
  mountApp(root, shared === null ? DEFAULT_INPUT : withFixedSeed(shared));
}
