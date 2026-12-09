import type { Prng } from './prng';

/** Round to two-decimal precision. */
export function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Integer in `[min, max]`, drawn from the supplied seeded generator. */
export function randomInt(random: Prng, min: number, max: number): number {
  return min + Math.floor(random.next() * (max - min + 1));
}
