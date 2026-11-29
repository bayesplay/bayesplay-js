import type { BetaPrimePrior } from "../src/bayesfactor";
import {
  bayesfactor,
  likelihood,
  prior,
  predictive_plot,
  type NormalLikelihood,
  type VarianceRatioLikelihood,
  type NormalPrior,
  type PointPrior,
  type UniformPrior,
} from "../src/index";
import { expect, test, it, describe } from "bun:test";


test("normal prior predictive adds sampling and prior variances", () => {
  const xs = [-1, 2, 6];
  const rows = predictive_plot(
    { family: "normal", mean: 10, se: 3 },
    { family: "normal", mean: 2, sd: 4 },
    xs,
  );
  expect(rows.map(row => row.x)).toEqual(xs);
  for (const { x, y } of rows) {
    const density = Math.exp(-0.5 * ((x - 2) / 5) ** 2) / (5 * Math.sqrt(2 * Math.PI));
    expect(y).toBeCloseTo(density, 11);
  }
});

test("normal prior", () => {
  const prior_definition: NormalPrior = { family: "normal", mean: 0.0, sd: 1 };
  const x = [1];
  const result = prior(prior_definition, x);
  const expected = 1 / Math.sqrt((2 * Math.PI)) * Math.exp(-0.5);
  expect(Math.abs((result[0]?.y || 0) - expected)).toBeLessThan(1e-10);
})

test("normal likelihood", () => {
  const likelihood_definition: NormalLikelihood = { family: "normal", mean: 0.0, se: 1 };
  const x = [0.0];
  const result = likelihood(likelihood_definition, x);
  expect(result[0]?.y).toBe(0.39894228040143265);

});

test("variance ratio likelihood", () => {
  const s = 0.22
  const s0 = Math.sqrt(0.10)
  const u = s ** 2 / s0 ** 2
  const likelihood: VarianceRatioLikelihood = { family: "variance_ratio", u: u, df: 6 }
  const null_prior: PointPrior = { family: "point", point: 1 }
  const alt_prior: BetaPrimePrior = { family: "beta_prime", alpha: 0.5 }
  const result = bayesfactor(likelihood, alt_prior, null_prior);
  expect(result).toBeCloseTo(0.4104967958519033, 11);

});


test("bayesfactor with normal likelihood and normal prior", () => {
  const likelihood: NormalLikelihood = { family: "normal", mean: 5.5, se: 32.35 };
  const alt_prior: NormalPrior = { family: "normal", mean: 0, sd: 13.3, ll: 0 };
  const null_prior: PointPrior = { family: "point", point: 0 };
  const result = bayesfactor(likelihood, alt_prior, null_prior);

  expect(result).toBeCloseTo(0.9745933672782504, 13)
});

test("bayesfactor with normal likelihood and uniform prior", () => {
  const likelihood: NormalLikelihood = { family: "normal", mean: 5, se: 10 };
  const alt_prior: UniformPrior = { family: "uniform", min: 0, max: 20 };
  const null_prior: PointPrior = { family: "point", point: 0 };
  const result = bayesfactor(likelihood, alt_prior, null_prior);

  expect(result).toBeCloseTo(0.8871297633114392, 13);
});

describe("bayesfactor for variance ratio", () => {
  const n = 7
  const s = 0.22
  const sigma0 = 0.10 ** 0.5
  const u = (s ** 2) / (sigma0 ** 2)
  const likelihood: VarianceRatioLikelihood = { family: "variance_ratio", u: u, df: n - 1 }
  const null_prior: PointPrior = { family: "point", point: 1 };

  it("Matches does not Dablander 5.2 Directed", () => {
    const alt_prior: BetaPrimePrior = { family: "beta_prime", alpha: 0.5, ll: 1, ul: null }
    const result = bayesfactor(likelihood, alt_prior, null_prior)
    expect(result).toBeCloseTo(0.1530499072248552, 11)
  })

  it("Matches Dablander 5.2 Undirected", () => {
    const alt_prior: BetaPrimePrior = { family: "beta_prime", alpha: 0.5, ll: 0, ul: null }
    const result = bayesfactor(likelihood, alt_prior, null_prior)
    expect(result).toBeCloseTo(0.4104967958519033, 11)
  })

  it("Does not match Dablander 5.2 informed directed", () => {
    const alt_prior: BetaPrimePrior = { family: "beta_prime", alpha: 2.16, ll: 1, ul: null }
    const result = bayesfactor(likelihood, alt_prior, null_prior)
    expect(result).toBeCloseTo(0.3391644997635093, 11)
  })

  it("Is invariant under change of units", () => {

    const n = 7
    let s = 0.22
    let sigma0 = 0.10 ** 0.5
    let u = (s ** 2) / (sigma0 ** 2)
    const likelihood1: VarianceRatioLikelihood = { family: "variance_ratio", u: u, df: n - 1 }
    const null_prior: PointPrior = { family: "point", point: 1 };

    const alt_prior: BetaPrimePrior = { family: "beta_prime", alpha: 0.5, ll: 1, ul: null }
    const result1 = bayesfactor(likelihood1, alt_prior, null_prior)

    s = .22 * 10
    sigma0 = (.10 ** 0.5) * 10
    u = (s ** 2) / (sigma0 ** 2)
    const likelihood2: VarianceRatioLikelihood = { family: "variance_ratio", u: u, df: n - 1 }
    const result2 = bayesfactor(likelihood2, alt_prior, null_prior)

    expect(result1).toBe(result2)
  })


  // expect(result).toBe(0.4104967958530073);


  // alt_prior = { family: "beta_prime", alpha: 0.5, ll: 1, ul: null }
  // result = bayesfactor(likelihood, alt_prior, null_prior)
  // expect(result).toBe(0.1530499072256372)

  // alt_prior = { family: "beta_prime", alpha: 2.16, ll: 0, ul: 1 }
  // result = bayesfactor(likelihood, alt_prior, null_prior)
  // expect(result).toBe(1.282086421058731)
  //
  // alt_prior = { family: "beta_prime", alpha: 2.16, ll: 1, ul: null }
  // result = bayesfactor(likelihood, alt_prior, null_prior)
  // expect(result).toBe(0.33916449976370516)
  //
  //
  // Array.from([0.1, 0.5, 1, 2, 10, 100]).forEach((k) => {
  //
  //   const n = 7
  //   const s = 0.22
  //   const sigma0 = 0.10 ** 0.5
  //
  //   const m: VarianceRatioLikelihood = {
  //     family: "variance_ratio", u: ((s * k) ** 2) / ((sigma0 * k) ** 2), df: n - 1
  //   }
  //
  //   alt_prior = { family: "beta_prime", alpha: 0.5, ll: 0, ul: 1 }
  //   return expect(bayesfactor(m, alt_prior, null_prior)).toBe(0.6679436844803767)
  // })

})
