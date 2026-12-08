import { expect, test } from "bun:test";
import { fixed_planning, sequential_planning, type SequentialPlanningRequest } from "../src/index";

const point = (point: number) => ({ family: "point" as const, point });
const model = { alternative: point(0.5), null: point(0), effect: 0.25 };

test("fixed planning preserves repeated designs and unresolved slots", () => {
  const rates = fixed_planning({
    ...model, designs: { family: "normal", standard_errors: [0.2, 0.4, 0.2] },
  });
  expect(rates).toHaveLength(3);
  expect(rates[0]).toEqual(rates[2]);
  expect(rates[0]).not.toEqual(rates[1]);
  expect(fixed_planning({
    ...model, alternative: point(1), null: point(1), effect: 1,
    designs: { family: "normal", standard_errors: [1e-30] },
  })).toEqual([null]);
});

test("sequential planning is repeatable and forwards invalid requests", () => {
  const request: SequentialPlanningRequest = {
    ...model, looks: { family: "normal", sample_sizes: [10, 20], population_sd: 2 },
    seed: "18446744073709551615", studies: 32, keep_paths: 4,
  };
  const result = sequential_planning(request);
  expect(result).toEqual(sequential_planning(request));
  expect(result?.average_size).toBe(18.4375);
  expect(result?.paths).toHaveLength(4);
  expect(() => sequential_planning({
    ...request, looks: { family: "normal", sample_sizes: [10, 10], population_sd: 2 },
  })).toThrow(/invalid design/i);
});

test("sequential planning preserves infinite Bayes factors as null", () => {
  const result = sequential_planning({
    ...model, alternative: point(100), effect: 100, studies: 1,
    looks: { family: "normal", sample_sizes: [10], population_sd: 1 },
  });
  expect(result?.paths).toEqual([[null]]);
});

const planningModels = [
  {
    name: "normal likelihood with half-normal and point priors",
    alternative: { family: "normal", mean: 0, sd: 0.707, ll: 0 },
    designs: { family: "normal", standard_errors: [1 / Math.sqrt(24)] },
    looks: { family: "normal", sample_sizes: [24], population_sd: 1 },
    size: 24,
  },
  {
    name: "one-sample d with Cauchy and point priors",
    alternative: { family: "cauchy", location: 0, scale: 0.707 },
    designs: { family: "noncentral_d", sample_sizes: [24] },
    looks: { family: "noncentral_d", sample_sizes: [24] },
    size: 24,
  },
  {
    name: "two-sample d with Cauchy and point priors",
    alternative: { family: "cauchy", location: 0, scale: 0.707 },
    designs: { family: "noncentral_d2", sample_sizes: [[16, 24]] },
    looks: { family: "noncentral_d2", sample_sizes: [[16, 24]] },
    size: 40,
  },
] as const;

for (const { name, alternative, designs, looks, size } of planningModels) {
  test(name, () => {
    const hypotheses = { alternative, null: point(0), effect: 0.5, cutoff: 3 };
    const [fixed] = fixed_planning({ ...hypotheses, designs });
    const studies = 256;
    const sequential = sequential_planning({ ...hypotheses, looks, studies, seed: 1234, keep_paths: 4 });
    if (!fixed || !sequential) throw new Error("Expected resolved planning results");

    expect(fixed.H0 + fixed.inconclusive + fixed.H1).toBeCloseTo(1, 10);
    expect(sequential.stopped).toEqual([{ H0: sequential.rates.H0, H1: sequential.rates.H1 }]);
    expect(sequential.ended_at).toEqual([1]);
    expect(sequential.average_size).toBe(size);
    expect(sequential.paths.map(path => path.length)).toEqual([1, 1, 1, 1]);
    for (const outcome of ["H0", "inconclusive", "H1"] as const) {
      const probability = fixed[outcome];
      const mcError = Math.sqrt(probability * (1 - probability) / studies);
      expect(Math.abs(sequential.rates[outcome] - probability)).toBeLessThan(5 * mcError + 1 / studies);
    }
  });
}
