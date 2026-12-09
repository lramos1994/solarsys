import { readControls } from './controls';
import { CANVAS_MARGIN } from '../generator/document';

export interface OrbitOverlayOptions {
  form: HTMLFormElement;
  preview: HTMLElement;
  overlay: SVGSVGElement | null;
}

export interface OrbitOverlay {
  sync(): void;
  setHovered(planet: number | null, belt: boolean): void;
  clearHovered(planet: boolean, belt: boolean): void;
  setFocused(planet: number | null, belt: boolean): void;
  clearFocused(): void;
  reset(): void;
}

/**
 * Preview-only emphasis overlay (CX-016, CX-018, CX-019, UI-009, UI-010).
 *
 * Mirrors the active planet's orbit, moon orbit, and body highlight — or the
 * asteroid belt's band — into an application-owned sibling `<svg>` without ever
 * touching the generated scene or the store.
 */
export function createOrbitOverlay({ form, preview, overlay }: OrbitOverlayOptions): OrbitOverlay {
  const overlayPath =
    overlay?.querySelector<SVGPathElement>('[data-role="active-orbit-path"]') ?? null;
  const moonOrbitPath =
    overlay?.querySelector<SVGPathElement>('[data-role="active-moon-orbit-path"]') ?? null;
  const planetHighlight =
    overlay?.querySelector<SVGCircleElement>('[data-role="active-planet-highlight"]') ?? null;
  const beltBand = overlay?.querySelector<SVGGElement>('[data-role="belt-band"]') ?? null;
  const beltBandInner =
    overlay?.querySelector<SVGEllipseElement>('[data-role="belt-band-inner"]') ?? null;
  const beltBandOuter =
    overlay?.querySelector<SVGEllipseElement>('[data-role="belt-band-outer"]') ?? null;
  const beltBandCentre =
    overlay?.querySelector<SVGEllipseElement>('[data-role="belt-band-centre"]') ?? null;

  let hoveredPlanet: number | null = null;
  let focusedPlanet: number | null = null;
  let hoveredBelt = false;
  let focusedBelt = false;
  let orbitMotionFrame: number | null = null;

  function planetGroupAt(index: number): SVGGElement | null {
    return preview.querySelectorAll<SVGGElement>('[data-role="planet"]')[index] ?? null;
  }

  function stopOrbitMotion(): void {
    if (orbitMotionFrame !== null) {
      cancelAnimationFrame(orbitMotionFrame);
      orbitMotionFrame = null;
    }
  }

  function orbitActivePlanet(): number | null {
    return focusedBelt ? null : (focusedPlanet ?? hoveredPlanet);
  }

  function beltEmphasisActive(): boolean {
    return focusedBelt || (focusedPlanet === null && hoveredBelt);
  }

  /**
   * Copy the emphasized planet's current body centre into the overlay. The body
   * is animated by SMIL `animateMotion`, so its rendered position is read every
   * frame through `getBoundingClientRect()` and mapped back into overlay
   * viewBox coordinates.
   */
  function syncOrbitMotion(active: number): boolean {
    if (overlay === null) {
      return false;
    }

    const generated = preview.querySelector<SVGSVGElement>('svg');
    const planet = planetGroupAt(active);

    if (generated === null || planet === null) {
      return false;
    }

    const body = planet.querySelector<SVGCircleElement>('[data-role="planet-body"]');
    const box = (body ?? planet).getBoundingClientRect();
    const svgBox = generated.getBoundingClientRect();

    if (svgBox.width === 0 || svgBox.height === 0) {
      return false;
    }

    const fx = (box.left + box.width / 2 - svgBox.left) / svgBox.width;
    const fy = (box.top + box.height / 2 - svgBox.top) / svgBox.height;

    const viewBox = overlay.viewBox.baseVal;
    const cx = viewBox.x + fx * viewBox.width;
    const cy = viewBox.y + fy * viewBox.height;

    if (planetHighlight !== null) {
      planetHighlight.setAttribute('cx', String(cx));
      planetHighlight.setAttribute('cy', String(cy));
    }

    if (moonOrbitPath !== null && moonOrbitPath.hasAttribute('d')) {
      moonOrbitPath.setAttribute('transform', `translate(${cx} ${cy})`);
    }

    return true;
  }

  function startOrbitMotion(): void {
    if (orbitMotionFrame !== null) {
      return;
    }

    const tick = (): void => {
      orbitMotionFrame = null;

      const active = orbitActivePlanet();

      if (active !== null && syncOrbitMotion(active)) {
        orbitMotionFrame = requestAnimationFrame(tick);
      }
    };

    orbitMotionFrame = requestAnimationFrame(tick);
  }

  function clearBeltBand(): void {
    if (beltBand === null) {
      return;
    }

    beltBand.style.display = 'none';

    for (const ellipse of [beltBandInner, beltBandOuter, beltBandCentre]) {
      ellipse?.removeAttribute('cx');
      ellipse?.removeAttribute('cy');
      ellipse?.removeAttribute('rx');
      ellipse?.removeAttribute('ry');
    }
  }

  function drawBeltBand(): void {
    if (beltBand === null || beltBandInner === null || beltBandOuter === null) {
      return;
    }

    const input = readControls(form);
    const belt = input.asteroidBelt;

    if (belt === false || belt === undefined) {
      clearBeltBand();
      return;
    }

    const width = Number(input.canvasWidth) || 0;
    const height = Number(input.canvasHeight) || 0;
    const offset = CANVAS_MARGIN / 2;
    const cx = width / 2 + offset;
    const cy = height / 2 + offset;

    // Circular annulus on the drawable half-extent, matching renderAsteroidBelt (GEN-023, CX-019).
    const reference = Math.min(width, height) / 2;
    const centre = ((Number(belt.centrePercent) || 0) * reference) / 100;
    const halfThickness = ((Number(belt.thicknessPercent) || 0) * reference) / 100 / 2;
    const inner = centre - halfThickness;
    const outer = centre + halfThickness;

    for (const [ellipse, radius] of [
      [beltBandInner, inner],
      [beltBandOuter, outer],
    ] as const) {
      ellipse.setAttribute('cx', String(cx));
      ellipse.setAttribute('cy', String(cy));
      ellipse.setAttribute('rx', String(Math.max(0, radius)));
      ellipse.setAttribute('ry', String(Math.max(0, radius)));
    }

    if (beltBandCentre !== null) {
      beltBandCentre.setAttribute('cx', String(cx));
      beltBandCentre.setAttribute('cy', String(cy));
      beltBandCentre.setAttribute('rx', String(Math.max(0, centre)));
      beltBandCentre.setAttribute('ry', String(Math.max(0, centre)));
    }

    beltBand.style.display = '';
  }

  function sync(): void {
    if (overlay === null || overlayPath === null) {
      return;
    }

    const active = orbitActivePlanet();
    const showBelt = beltEmphasisActive();
    const generated = preview.querySelector<SVGSVGElement>('svg');
    const orbit =
      active === null
        ? null
        : preview.querySelector<SVGPathElement>(
            `path[data-role="orbit"][data-planet-index="${active}"]`,
          );
    const orbitInactive = orbit === null || orbit.getAttribute('d') === null;

    if (generated === null || (orbitInactive && !showBelt)) {
      overlay.style.display = 'none';
      overlayPath.removeAttribute('d');
      overlayPath.removeAttribute('transform');
      moonOrbitPath?.removeAttribute('d');
      moonOrbitPath?.removeAttribute('transform');
      planetHighlight?.removeAttribute('cx');
      planetHighlight?.removeAttribute('cy');
      planetHighlight?.removeAttribute('r');
      clearBeltBand();
      stopOrbitMotion();
      return;
    }

    const surface = overlay.parentElement!;
    const svgBox = generated.getBoundingClientRect();
    const surfaceBox = surface.getBoundingClientRect();

    overlay.style.left = `${svgBox.left - surfaceBox.left}px`;
    overlay.style.top = `${svgBox.top - surfaceBox.top}px`;
    overlay.style.width = `${svgBox.width}px`;
    overlay.style.height = `${svgBox.height}px`;

    overlay.setAttribute('viewBox', generated.getAttribute('viewBox') ?? '');
    overlay.style.display = '';

    if (showBelt) {
      overlayPath.removeAttribute('d');
      overlayPath.removeAttribute('transform');
      moonOrbitPath?.removeAttribute('d');
      moonOrbitPath?.removeAttribute('transform');
      planetHighlight?.removeAttribute('cx');
      planetHighlight?.removeAttribute('cy');
      planetHighlight?.removeAttribute('r');
      stopOrbitMotion();
      drawBeltBand();
      return;
    }

    clearBeltBand();
    overlayPath.setAttribute('transform', orbit!.parentElement?.getAttribute('transform') ?? '');
    overlayPath.setAttribute('d', orbit!.getAttribute('d')!);

    const planet = planetGroupAt(active!);
    const moonOrbit = planet?.querySelector<SVGPathElement>('[data-role="moon-orbit"]') ?? null;

    if (moonOrbitPath !== null) {
      if (moonOrbit !== null && moonOrbit.getAttribute('d') !== null) {
        moonOrbitPath.setAttribute('d', moonOrbit.getAttribute('d')!);
        moonOrbitPath.removeAttribute('transform');
      } else {
        moonOrbitPath.removeAttribute('d');
        moonOrbitPath.removeAttribute('transform');
      }
    }

    if (planetHighlight !== null) {
      const body = planet?.querySelector<SVGCircleElement>('[data-role="planet-body"]');
      const radius = Number(body?.getAttribute('r') ?? '0');
      planetHighlight.setAttribute('r', String(radius * 1.6));
    }

    if (active !== null && syncOrbitMotion(active)) {
      startOrbitMotion();
    }
  }

  return {
    sync,
    setHovered(planet, belt) {
      hoveredPlanet = planet;
      hoveredBelt = belt;
      sync();
    },
    clearHovered(planet, belt) {
      if (belt) {
        hoveredBelt = false;
      }
      if (planet) {
        hoveredPlanet = null;
      }
      sync();
    },
    setFocused(planet, belt) {
      focusedPlanet = planet;
      focusedBelt = belt;
      sync();
    },
    clearFocused() {
      focusedPlanet = null;
      focusedBelt = false;
      sync();
    },
    reset() {
      hoveredPlanet = null;
      focusedPlanet = null;
      hoveredBelt = false;
      focusedBelt = false;
      sync();
    },
  };
}
