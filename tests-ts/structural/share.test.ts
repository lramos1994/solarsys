import { describe, expect, it } from 'vitest';
import { CUSTOM_PRESET, DEFAULT_INPUT, type RawSceneControls } from '../../ts/app/controls';
import {
  decodeSceneHash,
  encodeSceneHash,
  SCENE_PRESETS,
  scenePresetFor,
} from '../../ts/app/share';
import { validateScene } from '../../ts/app/validation';

describe('SCENE_PRESETS', () => {
  it('includes the curated preset ids in order', () => {
    expect(SCENE_PRESETS.map((preset) => preset.id)).toEqual([
      'default',
      'aurora-classic',
      'ember-red-giant',
      'abissal-belt',
    ]);
  });

  it('matches DEFAULT_INPUT for the default preset', () => {
    const defaultPreset = SCENE_PRESETS.find((preset) => preset.id === 'default');
    const { seed: _seed, ...expected } = DEFAULT_INPUT;

    expect(defaultPreset).toBeDefined();
    expect(defaultPreset!.controls).toEqual(expected);
  });

  it('validates every preset against validateScene with the fixed seed', () => {
    for (const preset of SCENE_PRESETS) {
      const result = validateScene({ ...preset.controls, seed: '20260826' });

      expect(result.ok, `preset "${preset.id}" failed validation`).toBe(true);
    }
  });

  it('identifies matching presets and falls back to custom when modified', () => {
    for (const preset of SCENE_PRESETS) {
      expect(scenePresetFor(preset.controls)).toBe(preset.id);
    }

    const modified: RawSceneControls = {
      ...SCENE_PRESETS[0]!.controls,
      canvasWidth: '1400',
    };

    expect(scenePresetFor(modified)).toBe(CUSTOM_PRESET);
  });
});

describe('encodeSceneHash / decodeSceneHash', () => {
  it('roundtrips every curated preset losslessly without exposing the seed', () => {
    for (const preset of SCENE_PRESETS) {
      const hash = encodeSceneHash(preset.controls);

      expect(hash).toMatch(/^#scene=[A-Za-z0-9_-]+$/);
      expect(decodeSceneHash(hash)).toEqual(preset.controls);
    }
  });

  it('roundtrips custom orbits, moons, rings, sunType, palette, and disabled belt', () => {
    const rich: RawSceneControls = {
      canvasWidth: '1500',
      canvasHeight: '1000',
      palette: 'Amethyst',
      sunType: 'RedGiant',
      planets: [
        {
          size: '7.5',
          distance: { mode: 'custom', left: '42', top: '28', right: '45', bottom: '30' },
          moon: { size: '35', distance: '220', period: '25' },
          ring: { type: 'Wide', sizePercent: '240', inclinationDegrees: '28' },
        },
        {
          size: '4',
          distance: { mode: 'scalar', value: '85' },
          moon: false,
          ring: false,
        },
      ],
      asteroidBelt: false,
    };

    const hash = encodeSceneHash(rich);

    expect(decodeSceneHash(hash)).toEqual(rich);
  });

  it('returns null on missing, malformed, corrupted, or out-of-range hashes', () => {
    const outOfRange = encodeSceneHash({
      ...SCENE_PRESETS[0]!.controls,
      canvasWidth: '9999',
    });
    const invalidJson = `#scene=${btoa('{not-json').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')}`;
    const wrongShape = `#scene=${btoa(JSON.stringify({ hello: 'world' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '')}`;

    expect(decodeSceneHash('')).toBeNull();
    expect(decodeSceneHash('#other=abc')).toBeNull();
    expect(decodeSceneHash('#scene=')).toBeNull();
    expect(decodeSceneHash('#scene=***invalid***')).toBeNull();
    expect(decodeSceneHash(invalidJson)).toBeNull();
    expect(decodeSceneHash(wrongShape)).toBeNull();
    expect(decodeSceneHash(outOfRange)).toBeNull();
  });
});
