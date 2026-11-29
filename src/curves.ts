import { likelihood_plot as likelihoodPlot, prior_plot as priorPlot, multiplot, predictive_plot, plot_width, type PlotPoint, type Likelihood, type Prior } from "./bayesfactor";

export interface Point {
  x: number;
  /** NaN where the density could not be evaluated, which the plots draw as a gap. */
  y: number;
  /** All the mass at one value, drawn as a spike rather than a curve. */
  spike?: boolean;
}

export interface ModelCurves {
  observed: number;
  likelihood: Point[];
  altPrior: Point[];
  altPosterior: Point[];
  nullPrior: Point[];
  nullPosterior: Point[];
  predictionsH1: Point[];
  predictionsH0: Point[];
  /** Some of the predictions could not be evaluated. */
  predictionsIncomplete: boolean;
}

function grid(lo: number, hi: number, count = 129): number[] {
  return Array.from({ length: count }, (_, i) => lo + (hi - lo) * i / (count - 1));
}

/** The package's points, with NaN where a density could not be evaluated, so that the plots leave a gap there. */
function toPoints(points: PlotPoint[]): Point[] {
  return points
    .filter((p) => Number.isFinite(p.x))
    .map((p) => ({ x: p.x, y: typeof p.y === "number" && Number.isFinite(p.y) ? p.y : NaN }));
}

/** A curve, or no curve when the package can't draw it, so that one failure leaves the other plots in place. */
function attempt(draw: () => Point[]): Point[] {
  try {
    return draw();
  } catch {
    return [];
  }
}

function priorGrid(p: Prior, window: [number, number]): number[] {
  let [lo, hi] = window;
  if (p.family === "uniform") { lo = Math.max(lo, p.min); hi = Math.min(hi, p.max); }
  if (p.family === "beta") { lo = Math.max(lo, 0); hi = Math.min(hi, 1); }
  if ("ll" in p && p.ll != null) lo = Math.max(lo, p.ll);
  if ("ul" in p && p.ul != null) hi = Math.min(hi, p.ul);
  return hi > lo ? grid(lo, hi) : [];
}

/** At most this many counts are evaluated for a binomial's predictions; more trials are sampled evenly. */
const MAX_COUNTS = 201;

/** The observations the predictions are evaluated at: every count, up to MAX_COUNTS of them, or an even grid. */
function observationGrid(likelihood: Likelihood, window: [number, number]): number[] {
  if (likelihood.family !== "binomial") return grid(...window, 97);
  const { trials } = likelihood;
  if (trials + 1 <= MAX_COUNTS) return Array.from({ length: trials + 1 }, (_, i) => i);
  return [...new Set(Array.from({ length: MAX_COUNTS }, (_, i) => Math.round((i * trials) / (MAX_COUNTS - 1))))];
}

export function model_curves(likelihood: Likelihood, alt: Prior, nul: Prior): ModelCurves {
  const { observed, window } = plot_width(likelihood);
  const priorCurve = (p: Prior): Point[] => p.family === "point"
    ? [{ x: p.point, y: 1, spike: true }]
    : attempt(() => toPoints(priorPlot(p, priorGrid(p, window))));
  // A point prior's posterior is the same point; any other is the prior reweighted by the likelihood.
  const posteriorCurve = (p: Prior): Point[] => p.family === "point"
    ? [{ x: p.point, y: 1, spike: true }]
    : attempt(() => toPoints(multiplot(likelihood, p, priorGrid(p, window)).map((q) => ({ x: q.x, y: q.posterior }))));
  const xs = observationGrid(likelihood, window);
  const predictionsH1 = attempt(() => toPoints(predictive_plot(likelihood, alt, xs)));
  const predictionsH0 = attempt(() => toPoints(predictive_plot(likelihood, nul, xs)));
  const complete = (points: Point[]) => points.length === xs.length && points.every((p) => Number.isFinite(p.y));
  return {
    observed,
    likelihood: attempt(() => toPoints(likelihoodPlot(likelihood, grid(...window)))),
    altPrior: priorCurve(alt),
    altPosterior: posteriorCurve(alt),
    nullPrior: priorCurve(nul),
    nullPosterior: posteriorCurve(nul),
    predictionsH1,
    predictionsH0,
    predictionsIncomplete: !complete(predictionsH1) || !complete(predictionsH0),
  };
}
