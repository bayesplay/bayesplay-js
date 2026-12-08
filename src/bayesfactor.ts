import {
  bayesfactor as bf,
  bayesfactor_batch,
  likelihood_plot as likelihood_wasm,
  prior_plot as prior_wasm,
  multi_plot as likelihood_prior,
  predictive_plot as predictive_plot_wasm,
  fixed_planning as fixed_planning_wasm,
  sequential_planning as sequential_planning_wasm,
  robustness_batch as robustness_batch_wasm,
} from "bayesplay-wasm";
import type { Region, Range, Support } from "./robustness";

type ParameterSchema = {
  required: readonly string[];
  optional: readonly string[];
};

// Each family is defined once, for both TypeScript and runtime validation.
const PRIOR_PARAMS = {
  normal: { required: ["mean", "sd"], optional: ["ll", "ul"] },
  student_t: { required: ["mean", "sd", "df"], optional: ["ll", "ul"] },
  cauchy: { required: ["location", "scale"], optional: ["ll", "ul"] },
  point: { required: ["point"], optional: [] },
  uniform: { required: ["min", "max"], optional: [] },
  beta: { required: ["alpha", "beta"], optional: ["ll", "ul"] },
  beta_prime: { required: ["alpha"], optional: ["ll", "ul"] },
} as const satisfies Record<string, ParameterSchema>;

const LIKELIHOOD_PARAMS = {
  normal: { required: ["mean", "se"], optional: [] },
  student_t: { required: ["mean", "sd", "df"], optional: [] },
  noncentral_t: { required: ["t", "df"], optional: [] },
  noncentral_d: { required: ["d", "n"], optional: [] },
  noncentral_d2: { required: ["d", "n1", "n2"], optional: [] },
  binomial: { required: ["trials", "successes"], optional: [] },
  variance_ratio: { required: ["u", "df"], optional: [] },
} as const satisfies Record<string, ParameterSchema>;

type Definitions<Schemas extends Record<string, ParameterSchema>> = {
  [Family in keyof Schemas & string]: { family: Family }
  & Record<Schemas[Family]["required"][number], number>
  & Partial<Record<Schemas[Family]["optional"][number], number | null>>;
};

type AllLikelihoods = Definitions<typeof LIKELIHOOD_PARAMS>;
type AllPriors = Definitions<typeof PRIOR_PARAMS>;

export type Likelihood = AllLikelihoods[keyof AllLikelihoods];
export type Prior = AllPriors[keyof AllPriors];
type AnyDefinition = Likelihood | Prior;

export type NormalLikelihood = AllLikelihoods["normal"];
export type StudentTLikelihood = AllLikelihoods["student_t"];
export type NoncentralTLikelihood = AllLikelihoods["noncentral_t"];
export type NoncentralDLikelihood = AllLikelihoods["noncentral_d"];
export type NoncentralD2Likelihood = AllLikelihoods["noncentral_d2"];
export type BinomialLikelihood = AllLikelihoods["binomial"];
export type VarianceRatioLikelihood = AllLikelihoods["variance_ratio"];
export type NormalPrior = AllPriors["normal"];
export type StudentTPrior = AllPriors["student_t"];
export type CauchyPrior = AllPriors["cauchy"];
export type PointPrior = AllPriors["point"];
export type UniformPrior = AllPriors["uniform"];
export type BetaPrior = AllPriors["beta"];
export type BetaPrimePrior = AllPriors["beta_prime"];

export type ModelResult = {
  comparison: string;
  /** Undefined when either marginal likelihood could not be computed. */
  bf: number | undefined;
};

export type ModelResults = ModelResult[];

export type PlotPoint = {
  x: number;
  /** Undefined when the density could not be evaluated at x. */
  y: number | undefined;
};

export type MultiPlotPoint = {
  x: number;
  posterior: number | undefined;
  likelihood: number | undefined;
  prior: number | undefined;
};

export type MultiPlot = MultiPlotPoint[];

// Distribute over the union so each family retains its own parameter names.
// Null/undefined limits are omitted from this transformed representation.
type InterfaceFor<T extends AnyDefinition> = T extends AnyDefinition
  ? {
    family: T["family"];
    params: readonly { name: Exclude<keyof T, "family">; value: number }[];
  }
  : never;

export type LikelihoodInterface = InterfaceFor<Likelihood>;
export type PriorInterface = InterfaceFor<Prior>;

export interface RobustnessAxis extends Range {
  /** A parameter of the alternative prior. Include its current value in the range when set. */
  name: PriorInterface["params"][number]["name"];
  /** Defaults to 100 for a sweep and 32 per axis for a grid. */
  steps?: number;
}

type RobustnessAxes = readonly [RobustnessAxis] | readonly [RobustnessAxis, RobustnessAxis];

export interface RobustnessRequest<Axes extends RobustnessAxes = RobustnessAxes> {
  likelihood: Likelihood;
  alternative: Prior;
  null: Prior;
  vary: Axes;
  /** Defaults to 3. Cutoffs below 1 are interpreted as their reciprocal. */
  cutoff?: number;
}

export interface RobustnessSweepResult {
  x: number[];
  bf10: (number | null)[];
  support: (Support | null)[];
  /** Index of the original prior's value in x, if set. */
  original: number | null;
  regions: Region[];
  robust: Range | null;
}

export interface RobustnessGridResult {
  x: number[];
  y: number[];
  /** The factor for x[i] and y[j] is at j * x.length + i. */
  bf10: (number | null)[];
  support: (Support | null)[];
}

export type RobustnessResult = RobustnessSweepResult | RobustnessGridResult;

function transform(definition: Likelihood, kind: "likelihood"): LikelihoodInterface;
function transform(definition: Prior, kind: "prior"): PriorInterface;
function transform(
  ...[definition, kind]:
    | [definition: Likelihood, kind: "likelihood"]
    | [definition: Prior, kind: "prior"]
) {
  if (typeof definition.family !== "string") {
    throw new Error("Invalid definition: missing or invalid 'family' property");
  }

  if (!Object.hasOwn(kind === "prior" ? PRIOR_PARAMS : LIKELIHOOD_PARAMS, definition.family)) {
    throw new Error(`Invalid ${kind} family: '${definition.family}'`);
  }

  const schema =
    kind === "prior"
      ? PRIOR_PARAMS[definition.family]
      : LIKELIHOOD_PARAMS[definition.family];
  const values: Record<string, unknown> = definition;

  for (const name of schema.required) {
    const value = values[name];
    if (typeof value !== "number" || Number.isNaN(value)) {
      throw new Error(
        `Invalid definition for '${definition.family}': missing or invalid '${name}' parameter`,
      );
    }
  }

  const params: readonly { name: string; value: number }[] = [
    ...schema.required,
    ...schema.optional,
  ].flatMap((name) => {
    const value = values[name];
    return typeof value === "number" ? [{ name, value }] : [];
  });

  return {
    family: definition.family,
    params,
  };
}

export function multiplot(
  likelihood: Likelihood,
  prior: Prior,
  values: readonly number[],
): MultiPlot {
  const likelihood_definition = transform(likelihood, "likelihood");
  const prior_definition = transform(prior, "prior");
  return likelihood_prior(likelihood_definition, prior_definition, new Float64Array(values));
}

export function prior_plot(prior: Prior, x_values: readonly number[]): PlotPoint[] {
  const data_model = transform(prior, "prior");
  const x_array = new Float64Array(x_values);
  return prior_wasm(data_model, x_array);
}

export function likelihood_plot(likelihood: Likelihood, x_values: readonly number[]): PlotPoint[] {
  const data_model = transform(likelihood, "likelihood");
  const x_array = new Float64Array(x_values);
  return likelihood_wasm(data_model, x_array);
}

export function predictive_plot(
  likelihood: Likelihood,
  prior: Prior,
  x_values: readonly number[],
): PlotPoint[] {
  return predictive_plot_wasm(
    transform(likelihood, "likelihood"),
    transform(prior, "prior"),
    new Float64Array(x_values),
  );
}

export function bayesfactor(
  likelihood: Likelihood,
  alt_prior: Prior,
  null_prior: Prior,
): number {
  const data = transform(likelihood, "likelihood");
  const h1 = transform(alt_prior, "prior");
  const h0 = transform(null_prior, "prior");
  return bf(data, h1, h0);
}

/** Evaluate one or two alternative-prior parameters in one engine call. Failed points have null factors and support. */
export function robustness_batch(request: RobustnessRequest<readonly [RobustnessAxis]>): RobustnessSweepResult;
export function robustness_batch(request: RobustnessRequest<readonly [RobustnessAxis, RobustnessAxis]>): RobustnessGridResult;
export function robustness_batch(request: RobustnessRequest): RobustnessResult;
export function robustness_batch({
  likelihood,
  alternative,
  null: nullPrior,
  vary,
  cutoff,
}: RobustnessRequest): RobustnessResult {
  return robustness_batch_wasm({
    likelihood: transform(likelihood, "likelihood"),
    alternative: transform(alternative, "prior"),
    null: transform(nullPrior, "prior"),
    vary,
    cutoff,
  });
}

/** Evaluate a robustness sweep, preserving the position of failed priors. */
export function robustnessFactors(likelihood: Likelihood, alternatives: Prior[], nul: Prior): (number | null)[] {
  const definitions = alternatives.map((prior) => {
    if (prior.family === "uniform" && prior.min >= prior.max) return null;
    try {
      return transform(prior, "prior");
    } catch {
      return null;
    }
  });
  try {
    // `bayesplay-wasm` declares the batch result as `any`, so give it an
    // explicit element type instead of letting `Array.from` infer `unknown`.
    const factors: ArrayLike<number | undefined> = bayesfactor_batch(
      transform(likelihood, "likelihood"),
      definitions,
      transform(nul, "prior"),
    );
    return Array.from(factors, (bf) => bf !== undefined && Number.isFinite(bf) && bf > 0 ? bf : null);
  } catch {
    // A WASM trap aborts the batch. Recover each unaffected point separately.
    return definitions.map((prior) => {
      if (!prior) return null;
      try {
        const value = bf(transform(likelihood, "likelihood"), prior, transform(nul, "prior"));
        return Number.isFinite(value) && value > 0 ? value : null;
      } catch {
        return null;
      }
    });
  }
}

/** Compute a Bayes factor from definitions already in WASM interface format. */
export function bayesfactor_no_transform(
  likelihood: LikelihoodInterface,
  alt_prior: PriorInterface,
  null_prior: PriorInterface,
): number {
  return bf(likelihood, alt_prior, null_prior);
}

type PlotWidth = {
  observed: number;
  window: [number, number];
};

export function plot_width(likelihood: Likelihood): PlotWidth {
  const normal = (likelihood: NormalLikelihood): PlotWidth => {
    const observed = likelihood.mean;
    const width = 12 * likelihood.se;
    return { observed: observed, window: [observed - width, observed + width] };
  };

  const student_t = (likelihood: StudentTLikelihood): PlotWidth => {
    const observed = likelihood.mean;
    const width = 15 * likelihood.sd;
    return { observed: observed, window: [observed - width, observed + width] };
  };

  const noncentral_t = (likelihood: NoncentralTLikelihood): PlotWidth => {
    const observed = likelihood.t;
    const width = Math.max(12, 3 * Math.abs(observed));
    return { observed: observed, window: [observed - width, observed + width] };
  };

  const noncentral_d = (likelihood: NoncentralDLikelihood): PlotWidth => {
    const observed = likelihood.d;
    const width = Math.max(0.6, 12 / Math.sqrt(likelihood.n));
    return { observed: observed, window: [observed - width, observed + width] };
  };

  const noncentral_d2 = (likelihood: NoncentralD2Likelihood): PlotWidth => {
    const observed = likelihood.d;
    const effective_n = (likelihood.n1 * likelihood.n2) / (likelihood.n1 + likelihood.n2);
    const width = Math.max(0.6, 12 / Math.sqrt(effective_n));
    return { observed: observed, window: [observed - width, observed + width] };
  };

  const variance_ratio = (likelihood: VarianceRatioLikelihood): PlotWidth => {
    const observed = likelihood.u;
    const hi = observed * Math.min(10, 1 + 6 * Math.sqrt(2 / likelihood.df));
    return { observed: observed, window: [hi / 1000, hi] };
  };

  const binomial = (likelihood: BinomialLikelihood): PlotWidth => {
    const observed = likelihood.successes;
    return { observed: observed, window: [0, 1] };
  };

  switch (likelihood.family) {
    case "normal": return normal(likelihood);
    case "student_t": return student_t(likelihood);
    case "noncentral_t": return noncentral_t(likelihood);
    case "noncentral_d": return noncentral_d(likelihood);
    case "noncentral_d2": return noncentral_d2(likelihood);
    case "variance_ratio": return variance_ratio(likelihood);
    case "binomial": return binomial(likelihood);
  }
}

export type EffectSizePlanningDesign =
  | { family: "noncentral_d"; sample_sizes: readonly number[] }
  | { family: "noncentral_d2"; sample_sizes: readonly (readonly [number, number])[] };

interface PlanningModel {
  alternative: Prior;
  null: Prior;
  effect: number;
  /** Evidence threshold for H1. Defaults to 3. */
  cutoff?: number;
}

export interface FixedPlanningRequest extends PlanningModel {
  designs: EffectSizePlanningDesign | { family: "normal"; standard_errors: readonly number[] };
}

export interface SequentialPlanningRequest extends PlanningModel {
  /** Cumulative participant counts at each look. Normal looks also require the known population SD. */
  looks: EffectSizePlanningDesign | {
    family: "normal";
    sample_sizes: readonly number[];
    population_sd: number;
  };
  studies?: number;
  /** Use a decimal string for seeds above Number.MAX_SAFE_INTEGER. */
  seed?: number | string;
  keep_paths?: number;
}

export interface PlanningRates {
  H0: number;
  inconclusive: number;
  H1: number;
}

export interface SequentialPlanningResult {
  stopped: Pick<PlanningRates, "H0" | "H1">[];
  ended_at: number[];
  ended_by: number[];
  average_size: number;
  rates: PlanningRates;
  /** One BF10 array per retained study, through its stopping look. Null represents positive infinity. */
  paths: (number | null)[][];
}

/** Fixed-sample probabilities in design order. An unresolved design returns null at its index. */
export function fixed_planning({ alternative, null: nullPrior, ...request }: FixedPlanningRequest): (PlanningRates | null)[] {
  return fixed_planning_wasm({
    ...request,
    alternative: transform(alternative, "prior"),
    null: transform(nullPrior, "prior"),
  });
}

/**
 * Run one seeded batch with early stopping. Null means the batch was numerically unresolved.
 *
 * @example
 * sequential_planning({
 *   looks: { family: "normal", sample_sizes: [25, 50, 100], population_sd: 2 },
 *   alternative: { family: "point", point: 0.5 },
 *   null: { family: "point", point: 0 },
 *   effect: 0.25,
 *   seed: 1234,
 * });
 */
export function sequential_planning({ alternative, null: nullPrior, ...request }: SequentialPlanningRequest): SequentialPlanningResult | null {
  return sequential_planning_wasm({
    ...request,
    alternative: transform(alternative, "prior"),
    null: transform(nullPrior, "prior"),
  });
}
