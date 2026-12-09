import type { ValidationError, ValidationField } from './validation';

/**
 * Maps every validator error field (except app-owned `seed`) to its
 * `data-control` name (CX-004). Planet distance errors carry `orbitDistance`
 * (the bound) or `distanceForm` (the arity check); both resolve to the single
 * `planetDistance` control.
 */
export const CONTROL_FOR_FIELD: Record<Exclude<ValidationField, 'seed'>, string> = {
  canvasWidth: 'canvasWidth',
  canvasHeight: 'canvasHeight',
  palette: 'palette',
  sunType: 'sunType',
  planetSize: 'planetSize',
  orbitDistance: 'planetDistance',
  distanceForm: 'planetDistance',
  orbitLeft: 'orbitLeft',
  orbitTop: 'orbitTop',
  orbitRight: 'orbitRight',
  orbitBottom: 'orbitBottom',
  moonSize: 'moonSize',
  moonDistance: 'moonDistance',
  moonPeriod: 'moonPeriod',
  ringType: 'ringType',
  ringSize: 'ringSize',
  ringInclination: 'ringInclination',
  asteroidCount: 'asteroidCount',
  asteroidCentre: 'asteroidCentre',
  asteroidThickness: 'asteroidThickness',
  asteroidSize: 'asteroidSize',
  asteroidPeriod: 'asteroidPeriod',
  beltType: 'beltType',
};

const RING_ERROR_FIELDS: ReadonlySet<ValidationField> = new Set([
  'ringType',
  'ringSize',
  'ringInclination',
]);

function isBeltError(field: ValidationField): boolean {
  return field.startsWith('asteroid') || field === 'beltType';
}

function escapeId(id: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id;
}

export interface ErrorRenderContext {
  form: HTMLFormElement;
  errorList: HTMLElement;
  errors: readonly ValidationError[];
  collapsedPlanets: Set<number>;
  ringOpenPlanets: Set<number>;
  setBeltOpen: (open: boolean) => void;
}

/**
 * Render summary and inline validation errors, opening any enclosing
 * disclosure (planet, ring, or belt) so no error is hidden inside a collapsed
 * group (CD-004, CX-004). Returns the set of erroring planet indices.
 */
export function renderErrors({
  form,
  errorList,
  errors,
  collapsedPlanets,
  ringOpenPlanets,
  setBeltOpen,
}: ErrorRenderContext): ReadonlySet<number> {
  // Clear previous inline errors and their association (CX-004).
  for (const element of form.querySelectorAll('[aria-invalid]')) {
    element.removeAttribute('aria-invalid');
  }
  for (const slot of form.querySelectorAll('.field-error')) {
    slot.textContent = '';
  }

  // Summary list (the aria-live region that announces the rejections).
  errorList.textContent = '';
  const doc = errorList.ownerDocument;

  for (const error of errors) {
    const item = doc.createElement('li');
    item.dataset.field = error.field;
    item.textContent = error.message;
    errorList.appendChild(item);
  }

  // A rejection must never be announced from inside a collapsed group (CD-004).
  const withErrors = new Set<number>();

  for (const error of errors) {
    if (error.index !== undefined) {
      withErrors.add(error.index);

      if (RING_ERROR_FIELDS.has(error.field)) {
        ringOpenPlanets.add(error.index);
        form
          .querySelector<HTMLDetailsElement>(
            `[data-planet="${error.index}"] details.authored-group`,
          )
          ?.setAttribute('open', '');
      }
    } else if (isBeltError(error.field)) {
      setBeltOpen(true);
      form.querySelector<HTMLElement>('.belt-body')?.removeAttribute('hidden');
      const chevron = form.querySelector<HTMLButtonElement>('[data-action="toggle-belt-details"]');

      if (chevron !== null) {
        chevron.setAttribute('aria-expanded', 'true');
        chevron.textContent = '▾';
      }
    }
  }

  for (const index of withErrors) {
    collapsedPlanets.delete(index);
    form.querySelector<HTMLDetailsElement>(`[data-planet="${index}"]`)?.setAttribute('open', '');
  }

  // Inline messages, programmatically associated with their control.
  for (const error of errors) {
    if (error.field === 'seed') {
      continue;
    }

    const control = CONTROL_FOR_FIELD[error.field];
    const selector =
      error.index !== undefined
        ? `[data-planet="${error.index}"] [data-control="${control}"]`
        : `[data-control="${control}"]`;
    const input = form.querySelector<HTMLElement>(selector);

    if (input === null) {
      continue;
    }

    input.setAttribute('aria-invalid', 'true');

    // `aria-describedby` is a token LIST: a proportional control also points
    // at its unit description (CX-022). Take the `-error` token specifically.
    const describedBy = input.getAttribute('aria-describedby') ?? '';
    const errorId = describedBy.split(/\s+/).find((token) => token.endsWith('-error'));
    const slot =
      errorId === undefined ? null : form.querySelector<HTMLElement>(`#${escapeId(errorId)}`);

    if (slot !== null) {
      slot.textContent = error.message;
    }
  }

  return withErrors;
}
