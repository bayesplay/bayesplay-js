import { expect, test } from "bun:test";
import { prior_plot as wasmPrior } from "bayesplay-wasm";
import { likelihood, prior, type Likelihood, type Prior } from "../src/index";

const likelihoods = {
  normal: { family: "normal", mean: 0, se: 1 },
  student_t: { family: "student_t", mean: 0, sd: 1, df: 10 },
  noncentral_t: { family: "noncentral_t", t: 1, df: 10 },
  noncentral_d: { family: "noncentral_d", d: 0.5, n: 20 },
  noncentral_d2: { family: "noncentral_d2", d: 0.5, n1: 20, n2: 14 },
  binomial: { family: "binomial", trials: 10, successes: 5 },
  variance_ratio: { family: "variance_ratio", u: 1, df: 10 },
} as const satisfies { [F in Likelihood["family"]]: Extract<Likelihood, { family: F }> };

const priors = {
  normal: { family: "normal", mean: 0, sd: 1 },
  student_t: { family: "student_t", mean: 0, sd: 1, df: 10 },
  cauchy: { family: "cauchy", location: 0, scale: 1 },
  uniform: { family: "uniform", min: 0, max: 1 },
  point: { family: "point", point: 0.5 },
  beta: { family: "beta", alpha: 2, beta: 3 },
  beta_prime: { family: "beta_prime", alpha: 0.5 },
} as const satisfies { [F in Prior["family"]]: Extract<Prior, { family: F }> };

for (const definition of Object.values(likelihoods)) {
  test(`${definition.family} likelihood is accepted by WASM`, () => {
    const rows = likelihood(definition, [0.5]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.x).toBe(0.5);
    expect(Number.isFinite(rows[0]?.y)).toBe(true);
    expect(rows[0]?.y).toBeGreaterThan(0);
  });
}

for (const definition of Object.values(priors)) {
  test(`${definition.family} prior is accepted by WASM`, () => {
    const rows = prior(definition, [0.5]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.x).toBe(0.5);
    expect(Number.isFinite(rows[0]?.y)).toBe(true);
    expect(rows[0]?.y).toBeGreaterThan(0);
  });

  if (definition.family !== "point" && definition.family !== "uniform") {
    test(`${definition.family} prior supports optional truncation limits`, () => {
      expect(prior({ ...definition, ll: null, ul: null }, [0.5]))
        .toEqual(prior(definition, [0.5]));
      const truncated = prior({ ...definition, ll: 0.25, ul: 0.75 }, [0.5]);
      expect(truncated).toEqual(wasmPrior({
        family: definition.family,
        params: [
          ...Object.entries(definition).flatMap(([name, value]) =>
            typeof value === "number" ? [{ name, value }] : []),
          { name: "ll", value: 0.25 },
          { name: "ul", value: 0.75 },
        ],
      }, new Float64Array([0.5])));
    });
  }
}

// Compile-time rejection checks; this function is not executed.
export function checkInvalidDefinitions() {
  // @ts-expect-error Student-t likelihoods require sd, not se.
  ({ family: "student_t", mean: 0, se: 1, df: 10 }) satisfies Likelihood;
  // @ts-expect-error The Rust beta interface uses alpha/beta, not shape1/shape2.
  ({ family: "beta", shape1: 2, shape2: 3 }) satisfies Prior;
}
