import { robustnessFactors, type Prior, type Likelihood } from "./bayesfactor";

/** Which hypothesis a Bayes factor is evidence for, at a given cutoff. */
export type Support = "H0" | "inconclusive" | "H1";

/** The Bayes factor that counts as evidence for H1; its reciprocal counts for H0. */
export const DEFAULT_CUTOFF = 3;

export function supportFor(bf10: number, cutoff: number = DEFAULT_CUTOFF): Support {
  if (bf10 >= cutoff) return "H1";
  if (bf10 <= 1 / cutoff) return "H0";
  return "inconclusive";
}

export interface Range {
  lower: number;
  upper: number;
}

export interface RobustnessPoint {
  /** The value of the varied parameter. */
  value: number;
  /** Null when the Bayes factor could not be computed for this value. */
  bf10: number | null;
  support: Support | null;
  /** The model's own prior, rather than a variation on it. */
  original?: boolean;
}

/** A run of neighbouring values that all support the same conclusion. */
export interface Region {
  support: Support | null;
  from: number;
  to: number;
}

/** One prior from a grid in which two parameters are varied together. */
export interface GridPoint {
  /** The value of the first varied parameter. */
  x: number;
  /** The value of the second varied parameter. */
  y: number;
  /** Null when the Bayes factor could not be computed for this prior. */
  bf10: number | null;
  support: Support | null;
}

/** How many tested priors support each conclusion. */
export interface Tally {
  tested: number;
  counts: Record<Support, number>;
  /** How many priors the Bayes factor could not be computed for. */
  failed: number;
}

export interface RobustnessSummary extends Tally {
  /** The conclusion from the model's own prior. */
  original: Support | null;
  /** The tested values around the model's own over which its conclusion holds. */
  robust: Range | null;
}

export interface RobustnessOptions {
  /** How many equal steps the range is divided into. */
  steps?: number;
  /** The Bayes factor that counts as evidence for H1; its reciprocal counts for H0. */
  cutoff?: number;
}

/**
 * Says what each point's Bayes factor is evidence for, at a cutoff. The Bayes
 * factors don't depend on the cutoff, so a page can compute them once and
 * classify them again whenever the cutoff changes.
 */
export function classify<T extends { bf10: number | null }>(points: T[], cutoff: number): (T & { support: Support | null })[] {
  return points.map((point) => ({ ...point, support: point.bf10 === null ? null : supportFor(point.bf10, cutoff) }));
}

/** Equally spaced values from one end of a range to the other, both included. */
export function spaced({ lower, upper }: Range, steps: number): number[] {
  if (!Number.isSafeInteger(steps) || steps < 1) throw new RangeError("steps must be a positive integer");
  return Array.from({ length: steps + 1 }, (_, i) => (i === steps ? upper : lower + ((upper - lower) * i) / steps));
}

function parameterValue(prior: Prior, key: string): number {
  const value = Object.getOwnPropertyDescriptor(prior, key)?.value;
  if (typeof value !== "number") throw new RangeError(`Unknown numeric prior parameter: ${key}`);
  return value;
}

/**
 * The Bayes factor at equally spaced values of one parameter of the
 * alternative prior, with the rest of the model as it is. The model's own
 * value is tested too, so that its conclusion has a place among the others.
 */
export function robustness(
  likelihood: Likelihood,
  alt: Prior,
  nul: Prior,
  key: string,
  range: Range,
  { steps = 100, cutoff = DEFAULT_CUTOFF }: RobustnessOptions = {}
): RobustnessPoint[] {
  const own = parameterValue(alt, key);
  const values = spaced(range, steps);
  if (own > range.lower && own < range.upper && !values.includes(own)) values.push(own);
  values.sort((a, b) => a - b);

  const factors = robustnessFactors(likelihood, values.map((value) => ({ ...alt, [key]: value })), nul);
  const points = values.map((value, i) => ({
    value,
    bf10: factors[i] ?? null,
    ...(value === own ? { original: true } : {}),
  }));
  return classify(points, cutoff);
}

/**
 * The Bayes factor for every pairing of equally spaced values of two
 * parameters of the alternative prior, with the rest of the model as it is.
 * The priors are in rows: all the values of the first parameter for the lowest
 * value of the second, then for the next.
 */
export function robustnessGrid(
  likelihood: Likelihood,
  alt: Prior,
  nul: Prior,
  x: { key: string; range: Range },
  y: { key: string; range: Range },
  { steps = 32, cutoff = DEFAULT_CUTOFF }: RobustnessOptions = {}
): GridPoint[] {
  parameterValue(alt, x.key);
  parameterValue(alt, y.key);
  const xs = spaced(x.range, steps);
  const coordinates = spaced(y.range, steps).flatMap((y) => xs.map((x) => ({ x, y })));
  const alternatives = coordinates.map((point) => ({ ...alt, [y.key]: point.y, [x.key]: point.x }));
  const factors = robustnessFactors(likelihood, alternatives, nul);
  return classify(coordinates.map((point, i) => ({ ...point, bf10: factors[i] ?? null })), cutoff);
}

/** Neighbouring values that support the same conclusion, joined into regions. */
export function regions(points: RobustnessPoint[]): Region[] {
  const joined: Region[] = [];
  for (const { value, support } of points) {
    const last = joined.at(-1);
    if (last && last.support === support) last.to = value;
    else joined.push({ support, from: value, to: value });
  }
  return joined;
}

/** How many tested priors support each conclusion. */
export function tally(points: { support: Support | null }[]): Tally {
  const counts: Record<Support, number> = { H0: 0, inconclusive: 0, H1: 0 };
  let failed = 0;
  for (const { support } of points) {
    if (support) counts[support] += 1;
    else failed += 1;
  }
  return { tested: points.length, counts, failed };
}

/** How many tested values support each conclusion, and where the model's own conclusion holds. */
export function summarise(points: RobustnessPoint[]): RobustnessSummary {
  const original = points.find((point) => point.original);
  const region = original?.support
    ? regions(points).find((r) => r.from <= original.value && original.value <= r.to)
    : undefined;
  return {
    ...tally(points),
    original: original?.support ?? null,
    robust: region ? { lower: region.from, upper: region.to } : null,
  };
}
