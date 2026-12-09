import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { controlsMarkup, type RawSceneControls } from '../../ts/app/controls';
import { CONTROL_FOR_FIELD, renderErrors } from '../../ts/app/errors';
import { BOUNDS, type ValidationField } from '../../ts/app/validation';

function parseMarkup(markup: string): {
  document: Document;
  form: HTMLFormElement;
  errorList: HTMLElement;
} {
  const { document } = parseHTML(
    `<html><body><form id="controls">${markup}</form><ul data-role="errors"></ul></body></html>`,
  );
  const doc = document as unknown as Document;

  return {
    document: doc,
    form: doc.querySelector<HTMLFormElement>('#controls')!,
    errorList: doc.querySelector<HTMLElement>('[data-role="errors"]')!,
  };
}

const ALL_CONTROLS_SCENE: RawSceneControls = {
  canvasWidth: '1000',
  canvasHeight: '1000',
  palette: 'Aurora',
  sunType: 'YellowDwarf',
  planets: [
    {
      size: '4',
      distance: { mode: 'scalar', value: '37' },
      moon: { size: '28', distance: '180', period: '15' },
      ring: { type: 'Banded', sizePercent: '210', inclinationDegrees: '16' },
    },
    {
      size: '6',
      distance: { mode: 'custom', left: '50', top: '40', right: '50', bottom: '40' },
      moon: false,
      ring: false,
    },
  ],
  asteroidBelt: {
    type: 'rocky',
    count: '130',
    sizePercent: '0.7',
    centrePercent: '84',
    thicknessPercent: '6',
    period: '163',
  },
};

const ALL_VALIDATION_FIELDS: readonly Exclude<ValidationField, 'seed'>[] = [
  ...(Object.keys(BOUNDS) as (keyof typeof BOUNDS)[]).filter(
    (field): field is Exclude<keyof typeof BOUNDS, 'seed'> => field !== 'seed',
  ),
  'palette',
  'sunType',
  'distanceForm',
  'ringType',
  'beltType',
];

describe('CONTROL_FOR_FIELD', () => {
  it('maps every ValidationField except seed', () => {
    for (const field of ALL_VALIDATION_FIELDS) {
      expect(CONTROL_FOR_FIELD[field]).toBeTypeOf('string');
      expect(CONTROL_FOR_FIELD[field].length).toBeGreaterThan(0);
    }

    expect(Object.keys(CONTROL_FOR_FIELD).sort()).toEqual([...ALL_VALIDATION_FIELDS].sort());
  });

  it('maps every entry to an actual control emitted by controlsMarkup', () => {
    const { form } = parseMarkup(controlsMarkup(ALL_CONTROLS_SCENE));

    for (const [field, control] of Object.entries(CONTROL_FOR_FIELD)) {
      const element = form.querySelector(`[data-control="${control}"]`);

      expect(element, `missing [data-control="${control}"] for field "${field}"`).not.toBeNull();
    }
  });
});

describe('renderErrors', () => {
  it('renders summary items safely via DOM textContent without HTML interpolation', () => {
    const { form, errorList } = parseMarkup(controlsMarkup(ALL_CONTROLS_SCENE));
    const collapsedPlanets = new Set<number>([1]);
    const ringOpenPlanets = new Set<number>();
    let beltOpen = false;
    const message = '<img src=x onerror=alert(1)> Canvas width must be 1000 to 2500.';

    renderErrors({
      form,
      errorList,
      errors: [{ field: 'canvasWidth', message }],
      collapsedPlanets,
      ringOpenPlanets,
      setBeltOpen: (open) => {
        beltOpen = open;
      },
    });

    const items = errorList.querySelectorAll('li');
    expect(items).toHaveLength(1);
    expect(items[0]!.getAttribute('data-field')).toBe('canvasWidth');
    expect(items[0]!.textContent).toBe(message);
    expect(items[0]!.querySelector('img')).toBeNull();
    expect(beltOpen).toBe(false);
  });

  it('marks proportional belt errors invalid and opens the belt disclosure in state and DOM', () => {
    const { form, errorList } = parseMarkup(
      controlsMarkup(ALL_CONTROLS_SCENE, { beltOpen: false }),
    );
    const collapsedPlanets = new Set<number>([1]);
    const ringOpenPlanets = new Set<number>();
    let beltOpen = false;

    const erroring = renderErrors({
      form,
      errorList,
      errors: [
        {
          field: 'asteroidCentre',
          message: 'Belt centre radius must be from 20 to 110.',
        },
        {
          field: 'asteroidThickness',
          message: 'Belt thickness must be from 1 to 40.',
        },
      ],
      collapsedPlanets,
      ringOpenPlanets,
      setBeltOpen: (open) => {
        beltOpen = open;
      },
    });

    expect(erroring.size).toBe(0);
    expect(beltOpen).toBe(true);
    expect(form.querySelector('.belt-body')?.hasAttribute('hidden')).toBe(false);

    const chevron = form.querySelector('[data-action="toggle-belt-details"]');
    expect(chevron?.getAttribute('aria-expanded')).toBe('true');
    expect(chevron?.textContent).toBe('▾');

    const centre = form.querySelector('[data-control="asteroidCentre"]');
    const thickness = form.querySelector('[data-control="asteroidThickness"]');
    expect(centre?.getAttribute('aria-invalid')).toBe('true');
    expect(thickness?.getAttribute('aria-invalid')).toBe('true');
    expect(form.querySelector('#asteroid-centre-error')?.textContent).toContain('20 to 110');
    expect(form.querySelector('#asteroid-thickness-error')?.textContent).toContain('1 to 40');
  });

  it('opens both planet and ring disclosures in state and live DOM on ring error', () => {
    const { form, errorList } = parseMarkup(
      controlsMarkup(ALL_CONTROLS_SCENE, {
        collapsed: new Set([0]),
        ringOpen: new Set(),
      }),
    );
    const collapsedPlanets = new Set<number>([0]);
    const ringOpenPlanets = new Set<number>();

    const erroring = renderErrors({
      form,
      errorList,
      errors: [
        {
          field: 'ringSize',
          index: 0,
          message: 'Ring size for planet 1 must be from 140 to 300.',
        },
      ],
      collapsedPlanets,
      ringOpenPlanets,
      setBeltOpen: () => {},
    });

    expect(erroring.has(0)).toBe(true);
    expect(collapsedPlanets.has(0)).toBe(false);
    expect(ringOpenPlanets.has(0)).toBe(true);
    expect(form.querySelector('[data-planet="0"]')?.hasAttribute('open')).toBe(true);
    expect(
      form.querySelector('[data-planet="0"] details.authored-group')?.hasAttribute('open'),
    ).toBe(true);
    expect(
      form
        .querySelector('[data-planet="0"] [data-control="ringSize"]')
        ?.getAttribute('aria-invalid'),
    ).toBe('true');
    expect(form.querySelector('#planet-0-ring-size-error')?.textContent).toContain('140 to 300');
  });
});
