import { readControls, type RawSceneControls } from './controls';
import { applyPlayback, type PlaybackState } from './playback';
import { generatePlanetPreview } from '../generator/preview';
import { validateScene, type RawSceneInput } from './validation';

export interface PlanetDialogControllerOptions {
  form: HTMLFormElement;
  getSeed: () => number | null;
  withFixedSeed: (controls: RawSceneControls) => RawSceneInput;
  effectivePlayback: () => PlaybackState;
}

export interface PlanetDialogController {
  open(index: number): void;
  close(): void;
  prepareRebuild(): void;
  restore(): void;
  renderPreview(): void;
  remapOnRemove(index: number): void;
  reset(): void;
}

/**
 * Per-planet `<dialog>` lifecycle controller (CX-020, UI-012).
 *
 * Tracks the open planet index and opener outside the DOM so wholesale form
 * rebuilds can re-open the active dialog and planet removals can remap the
 * recorded index without confusing destroyed elements for a user close.
 */
export function createPlanetDialogController({
  form,
  getSeed,
  withFixedSeed,
  effectivePlayback,
}: PlanetDialogControllerOptions): PlanetDialogController {
  let openDialogIndex: number | null = null;
  let dialogOpener: Element | null = null;
  let openDialog: HTMLDialogElement | null = null;

  function dialogFor(index: number): HTMLDialogElement | null {
    return form.querySelector<HTMLDialogElement>(
      `[data-role="planet-dialog"][data-index="${index}"]`,
    );
  }

  function openerFor(index: number): Element | null {
    return form.querySelector(`[data-planet="${index}"] [data-action="open-planet-dialog"]`);
  }

  function renderPreview(): void {
    const index = openDialogIndex;

    if (index === null) {
      return;
    }

    const dialog = dialogFor(index);

    if (dialog === null) {
      return;
    }

    const container = dialog.querySelector<HTMLElement>('[data-role="planet-preview"]');

    if (container === null) {
      return;
    }

    const seed = getSeed();

    if (seed === null) {
      return;
    }

    const result = validateScene(withFixedSeed(readControls(form)));

    if (!result.ok || index >= result.params.planets.length) {
      return;
    }

    container.innerHTML = generatePlanetPreview(result.params, seed, index);
    // Defer one frame, like the main scene, so the pause lands on the resolved
    // animateMotion mpath rather than the base position (UI-012).
    requestAnimationFrame(() => applyPlayback(container, effectivePlayback()));
  }

  function onDialogClose(event: Event): void {
    if (event.target !== openDialog) {
      return;
    }

    openDialogIndex = null;
    openDialog = null;
    const opener = dialogOpener;
    dialogOpener = null;

    if (opener !== null && opener.isConnected) {
      (opener as HTMLElement).focus();
    }
  }

  function showDialog(index: number): void {
    const dialog = dialogFor(index);

    if (dialog === null || dialog.open) {
      return;
    }

    dialogOpener = openerFor(index);
    openDialog = dialog;
    dialog.addEventListener('close', onDialogClose);
    dialog.showModal();
    renderPreview();
  }

  return {
    open(index) {
      openDialogIndex = index;
      showDialog(index);
    },

    close() {
      openDialog?.close();
    },

    prepareRebuild() {
      openDialog = null;
    },

    restore() {
      if (openDialogIndex !== null) {
        showDialog(openDialogIndex);
      }
    },

    renderPreview,

    remapOnRemove(index) {
      if (openDialogIndex === null) {
        return;
      }

      if (openDialogIndex === index) {
        openDialogIndex = null;
        openDialog = null;
        dialogOpener = null;
      } else if (openDialogIndex > index) {
        openDialogIndex -= 1;
      }
    },

    reset() {
      openDialogIndex = null;
      openDialog = null;
      dialogOpener = null;
    },
  };
}
