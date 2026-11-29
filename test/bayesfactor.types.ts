import {
  bayesfactor,
  likelihood,
  multiplot,
  prior,
  type Likelihood,
  type LikelihoodInterface,
  type ModelResult,
  type MultiPlotPoint,
  type PlotPoint,
  type Prior,
  type PriorInterface,
} from "../src/index";
import { bayesfactor_no_transform } from "../src/bayesfactor";

// Compile-time checks: checked by tsc, never executed by bun test.
function checkDefinitions(data: Likelihood, hypothesis: Prior) {
  const normal = { family: "normal", mean: 0, se: 1 } as const;
  const alternative = { family: "normal", mean: 0, sd: 1, ll: null } as const;
  const point = { family: "point", point: 0 } as const;
  const xs = [-1, 0, 1] as const;

  bayesfactor(normal, alternative, point);
  prior(alternative, xs);
  likelihood(normal, xs);
  multiplot(normal, alternative, xs).map((row) => row.posterior);

  ({ family: "beta_prime", alpha: 0.5, ll: 1, ul: null }) satisfies Prior;
  ({ family: "uniform", min: 0, max: 1 }) satisfies Prior;

  if (data.family === "variance_ratio") {
    const ratio: number = data.u;
    // @ts-expect-error A variance-ratio likelihood has no standard error.
    data.se;
  } else if (data.family === "normal") {
    const se: number = data.se;
  }

  if (hypothesis.family === "beta_prime") {
    const alpha: number = hypothesis.alpha;
    const upper: number | null | undefined = hypothesis.ul;
    // @ts-expect-error A beta-prime prior has no standard deviation.
    hypothesis.sd;
  }

  // @ts-expect-error Normal likelihoods require se, not sd.
  likelihood({ family: "normal", mean: 0, sd: 1 }, xs);
  // @ts-expect-error Required parameters cannot be omitted.
  prior({ family: "beta_prime" }, xs);
  // @ts-expect-error Required parameters cannot be null.
  prior({ family: "normal", mean: null, sd: 1 }, xs);
  // @ts-expect-error Point priors do not accept truncation limits.
  prior({ family: "point", point: 0, ll: 0 }, xs);
  // @ts-expect-error An unknown family must not widen the union.
  likelihood({ family: "unknown", mean: 0, se: 1 }, xs);
}

function checkInterfaces(data: LikelihoodInterface, hypothesis: PriorInterface) {
  const point = { family: "point", params: [{ name: "point", value: 1 }] } as const;
  const ratio = { family: "variance_ratio", params: [{ name: "u", value: 1 }, { name: "df", value: 6 }] } as const;
  const beta = { family: "beta_prime", params: [{ name: "alpha", value: 0.5 }, { name: "ll", value: 1 }] } as const;

  bayesfactor_no_transform(ratio, beta, point);
  bayesfactor_no_transform(data, hypothesis, point);

  if (data.family === "variance_ratio") {
    for (const parameter of data.params) {
      const name: "u" | "df" = parameter.name;
    }
  }
  if (hypothesis.family === "normal") {
    for (const parameter of hypothesis.params) {
      const name: "mean" | "sd" | "ll" | "ul" = parameter.name;
    }
  }

  // @ts-expect-error Flat definitions must be transformed before calling this API.
  bayesfactor_no_transform({ family: "variance_ratio", u: 1, df: 6 }, beta, point);
  // @ts-expect-error The parameter names must match the likelihood family.
  ({ family: "normal", params: [{ name: "u", value: 1 }] }) satisfies LikelihoodInterface;
  // @ts-expect-error The parameter names must match the prior family.
  ({ family: "point", params: [{ name: "alpha", value: 1 }] }) satisfies PriorInterface;
}

function checkResults(point: PlotPoint, row: MultiPlotPoint, result: ModelResult) {

  // @ts-expect-error Density evaluation can fail at an individual x value.
  const density: number = point.y;
  // @ts-expect-error Posterior evaluation can fail at an individual x value.
  const posterior: number = row.posterior;
  // @ts-expect-error A marginal likelihood calculation can fail.
  const bf: number = result.bf;
  // @ts-expect-error Comparison labels are primitive strings.
  const boxed: ModelResult = { comparison: new String("BF10"), bf: 1 };
}
