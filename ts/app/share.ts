import { CUSTOM_PRESET, DEFAULT_INPUT, type RawSceneControls } from './controls';
import {
  DEFAULT_BELT_TYPE,
  DEFAULT_SUN_SELECTION,
  validateScene,
  type RawAsteroidBeltConfig,
  type RawMoonInput,
  type RawOrbitInput,
  type RawPlanetInput,
  type RawRingConfig,
} from './validation';

const HASH_PREFIX = '#scene=';
const SHARE_VALIDATION_SEED = '20260826';
const MAX_SHARED_PLANETS = 32;

export interface ScenePreset {
  id: 'default' | 'aurora-classic' | 'ember-red-giant' | 'abissal-belt';
  label: string;
  controls: RawSceneControls;
}

const DEFAULT_CONTROLS: RawSceneControls = {
  canvasWidth: DEFAULT_INPUT.canvasWidth,
  canvasHeight: DEFAULT_INPUT.canvasHeight,
  palette: DEFAULT_INPUT.palette,
  ...(DEFAULT_INPUT.sunType !== undefined ? { sunType: DEFAULT_INPUT.sunType } : {}),
  planets: DEFAULT_INPUT.planets,
  ...(DEFAULT_INPUT.asteroidBelt !== undefined ? { asteroidBelt: DEFAULT_INPUT.asteroidBelt } : {}),
};

/**
 * Curated scene presets authored in proportional `RawSceneControls` units.
 * Every preset validates cleanly against `validateScene`.
 */
export const SCENE_PRESETS: readonly ScenePreset[] = [
  {
    id: 'default',
    label: 'Default',
    controls: DEFAULT_CONTROLS,
  },
  {
    id: 'aurora-classic',
    label: 'Aurora Classic',
    controls: {
      canvasWidth: '1000',
      canvasHeight: '1000',
      palette: 'Aurora',
      sunType: 'YellowDwarf',
      planets: [
        { size: '3.5', distance: { mode: 'scalar', value: '28' }, moon: false, ring: false },
        {
          size: '5.5',
          distance: { mode: 'scalar', value: '46' },
          moon: { size: '24', distance: '170', period: '14' },
          ring: false,
        },
        {
          size: '8',
          distance: { mode: 'scalar', value: '68' },
          moon: { size: '20', distance: '240', period: '22' },
          ring: { type: 'Banded', sizePercent: '220', inclinationDegrees: '18' },
        },
        { size: '4', distance: { mode: 'scalar', value: '90' }, moon: false, ring: false },
      ],
      asteroidBelt: {
        type: 'icy',
        count: '110',
        sizePercent: '0.6',
        centrePercent: '57',
        thicknessPercent: '5',
        period: '180',
      },
    },
  },
  {
    id: 'ember-red-giant',
    label: 'Ember Red Giant',
    controls: {
      canvasWidth: '1000',
      canvasHeight: '1000',
      palette: 'Ember',
      sunType: 'RedGiant',
      planets: [
        {
          size: '4.5',
          distance: { mode: 'custom', left: '44', top: '34', right: '44', bottom: '34' },
          moon: false,
          ring: false,
        },
        {
          size: '7',
          distance: { mode: 'scalar', value: '66' },
          moon: { size: '26', distance: '190', period: '18' },
          ring: { type: 'Wide', sizePercent: '230', inclinationDegrees: '22' },
        },
        { size: '3.5', distance: { mode: 'scalar', value: '88' }, moon: false, ring: false },
      ],
      asteroidBelt: {
        type: 'metallic',
        count: '140',
        sizePercent: '0.8',
        centrePercent: '78',
        thicknessPercent: '7',
        period: '150',
      },
    },
  },
  {
    id: 'abissal-belt',
    label: 'Abissal Belt',
    controls: {
      canvasWidth: '1000',
      canvasHeight: '1000',
      palette: 'Abissal',
      sunType: 'WhiteDwarf',
      planets: [
        {
          size: '5',
          distance: { mode: 'scalar', value: '34' },
          moon: { size: '30', distance: '175', period: '12' },
          ring: { type: 'Thin', sizePercent: '195', inclinationDegrees: '14' },
        },
        { size: '4', distance: { mode: 'scalar', value: '56' }, moon: false, ring: false },
        {
          size: '6.5',
          distance: { mode: 'scalar', value: '92' },
          moon: { size: '22', distance: '210', period: '20' },
          ring: false,
        },
      ],
      asteroidBelt: {
        type: 'icy',
        count: '240',
        sizePercent: '0.7',
        centrePercent: '74',
        thicknessPercent: '14',
        period: '210',
      },
    },
  },
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseOrbit(value: unknown): string | RawOrbitInput | null {
  if (typeof value === 'string') {
    return value;
  }

  if (!isPlainObject(value)) {
    return null;
  }

  if (value.mode === 'scalar' && typeof value.value === 'string') {
    return { mode: 'scalar', value: value.value };
  }

  if (
    value.mode === 'custom' &&
    typeof value.left === 'string' &&
    typeof value.top === 'string' &&
    typeof value.right === 'string' &&
    typeof value.bottom === 'string'
  ) {
    return {
      mode: 'custom',
      left: value.left,
      top: value.top,
      right: value.right,
      bottom: value.bottom,
    };
  }

  return null;
}

function parseMoon(value: unknown): RawMoonInput | false | null {
  if (value === false) {
    return false;
  }

  if (
    isPlainObject(value) &&
    typeof value.size === 'string' &&
    typeof value.distance === 'string' &&
    typeof value.period === 'string'
  ) {
    return {
      size: value.size,
      distance: value.distance,
      period: value.period,
    };
  }

  return null;
}

function parseRing(value: unknown): RawRingConfig | false | undefined | null {
  if (value === undefined || value === false) {
    return value;
  }

  if (
    isPlainObject(value) &&
    typeof value.type === 'string' &&
    typeof value.sizePercent === 'string' &&
    typeof value.inclinationDegrees === 'string'
  ) {
    return {
      type: value.type,
      sizePercent: value.sizePercent,
      inclinationDegrees: value.inclinationDegrees,
    };
  }

  return null;
}

function parsePlanet(value: unknown): RawPlanetInput | null {
  if (!isPlainObject(value) || typeof value.size !== 'string') {
    return null;
  }

  const distance = parseOrbit(value.distance);
  const moon = parseMoon(value.moon);
  const ring = parseRing(value.ring);

  if (distance === null || moon === null || ring === null) {
    return null;
  }

  return {
    size: value.size,
    distance,
    moon,
    ...(ring !== undefined ? { ring } : {}),
  };
}

function parseBelt(value: unknown): RawAsteroidBeltConfig | false | undefined | null {
  if (value === undefined || value === false) {
    return value;
  }

  if (
    isPlainObject(value) &&
    (value.type === undefined || typeof value.type === 'string') &&
    typeof value.count === 'string' &&
    typeof value.sizePercent === 'string' &&
    typeof value.centrePercent === 'string' &&
    typeof value.thicknessPercent === 'string' &&
    typeof value.period === 'string'
  ) {
    return {
      ...(value.type !== undefined ? { type: value.type } : {}),
      count: value.count,
      sizePercent: value.sizePercent,
      centrePercent: value.centrePercent,
      thicknessPercent: value.thicknessPercent,
      period: value.period,
    };
  }

  return null;
}

function sanitizeControls(value: unknown): RawSceneControls | null {
  if (
    !isPlainObject(value) ||
    typeof value.canvasWidth !== 'string' ||
    typeof value.canvasHeight !== 'string' ||
    typeof value.palette !== 'string' ||
    (value.sunType !== undefined && typeof value.sunType !== 'string') ||
    !Array.isArray(value.planets) ||
    value.planets.length > MAX_SHARED_PLANETS
  ) {
    return null;
  }

  const planets: RawPlanetInput[] = [];

  for (const item of value.planets) {
    const planet = parsePlanet(item);

    if (planet === null) {
      return null;
    }

    planets.push(planet);
  }

  const asteroidBelt = parseBelt(value.asteroidBelt);

  if (asteroidBelt === null) {
    return null;
  }

  return {
    canvasWidth: value.canvasWidth,
    canvasHeight: value.canvasHeight,
    palette: value.palette,
    ...(value.sunType !== undefined ? { sunType: value.sunType } : {}),
    planets,
    ...(asteroidBelt !== undefined ? { asteroidBelt } : {}),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(encoded: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) {
    return null;
  }

  const padded =
    encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
  } catch {
    return null;
  }
}

/**
 * Encode scene controls (never the fixed seed) into a `#scene=<base64url>` hash.
 */
export function encodeSceneHash(controls: RawSceneControls): string {
  const payload = sanitizeControls(controls) ?? DEFAULT_CONTROLS;
  const bytes = new TextEncoder().encode(JSON.stringify(payload));

  return `${HASH_PREFIX}${bytesToBase64Url(bytes)}`;
}

/**
 * Decode and validate a `#scene=<base64url>` hash, returning `null` safely on
 * any missing, malformed, or out-of-range input.
 */
export function decodeSceneHash(hash: string): RawSceneControls | null {
  const trimmed = hash.trim();

  if (!trimmed.startsWith(HASH_PREFIX)) {
    return null;
  }

  const payload = trimmed.slice(HASH_PREFIX.length);

  if (payload === '') {
    return null;
  }

  const bytes = base64UrlToBytes(payload);

  if (bytes === null) {
    return null;
  }

  let parsed: unknown;

  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    parsed = JSON.parse(json);
  } catch {
    return null;
  }

  const controls = sanitizeControls(parsed);

  if (controls === null) {
    return null;
  }

  const result = validateScene({ ...controls, seed: SHARE_VALIDATION_SEED });

  return result.ok ? controls : null;
}

function orbitsEqual(a: RawPlanetInput['distance'], b: RawPlanetInput['distance']): boolean {
  if (typeof a === 'string' && typeof b === 'string') {
    return a === b;
  }

  if (typeof a === 'string' || typeof b === 'string') {
    return false;
  }

  if (a.mode === 'scalar' && b.mode === 'scalar') {
    return a.value === b.value;
  }

  if (a.mode === 'custom' && b.mode === 'custom') {
    return a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;
  }

  return false;
}

function controlsEqual(a: RawSceneControls, b: RawSceneControls): boolean {
  if (
    a.canvasWidth !== b.canvasWidth ||
    a.canvasHeight !== b.canvasHeight ||
    a.palette !== b.palette ||
    (a.sunType ?? DEFAULT_SUN_SELECTION) !== (b.sunType ?? DEFAULT_SUN_SELECTION) ||
    a.planets.length !== b.planets.length
  ) {
    return false;
  }

  for (let index = 0; index < a.planets.length; index += 1) {
    const pa = a.planets[index]!;
    const pb = b.planets[index]!;

    if (pa.size !== pb.size || !orbitsEqual(pa.distance, pb.distance)) {
      return false;
    }

    if ((pa.moon === false) !== (pb.moon === false)) {
      return false;
    }

    if (
      pa.moon !== false &&
      pb.moon !== false &&
      (pa.moon.size !== pb.moon.size ||
        pa.moon.distance !== pb.moon.distance ||
        pa.moon.period !== pb.moon.period)
    ) {
      return false;
    }

    const ra = pa.ring ?? false;
    const rb = pb.ring ?? false;

    if ((ra === false) !== (rb === false)) {
      return false;
    }

    if (
      ra !== false &&
      rb !== false &&
      (ra.type !== rb.type ||
        ra.sizePercent !== rb.sizePercent ||
        ra.inclinationDegrees !== rb.inclinationDegrees)
    ) {
      return false;
    }
  }

  const ba = a.asteroidBelt ?? false;
  const bb = b.asteroidBelt ?? false;

  if ((ba === false) !== (bb === false)) {
    return false;
  }

  if (
    ba !== false &&
    bb !== false &&
    ((ba.type ?? DEFAULT_BELT_TYPE) !== (bb.type ?? DEFAULT_BELT_TYPE) ||
      ba.count !== bb.count ||
      ba.sizePercent !== bb.sizePercent ||
      ba.centrePercent !== bb.centrePercent ||
      ba.thicknessPercent !== bb.thicknessPercent ||
      ba.period !== bb.period)
  ) {
    return false;
  }

  return true;
}

/** Return the matching curated scene preset ID, or `CUSTOM_PRESET`. */
export function scenePresetFor(controls: RawSceneControls): string {
  const match = SCENE_PRESETS.find((preset) => controlsEqual(controls, preset.controls));

  return match === undefined ? CUSTOM_PRESET : match.id;
}
