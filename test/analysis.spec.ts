import { expect, test } from "bun:test";
import { bayesfactor, model_curves, robustness_batch, robustnessGrid, supportFor } from "../src/index";

const normal = { family: "normal", mean: 0, se: 1 } as const;
const point = { family: "point", point: 0.5 } as const;

test("model curves preserve point masses and sample distinct binomial counts", () => {
  const curves = model_curves({ family: "binomial", successes: 500, trials: 1000 }, point, point);
  expect(curves.altPrior).toEqual([{ x: 0.5, y: 1, spike: true }]);
  expect(curves.altPosterior).toEqual(curves.altPrior);
  const counts = curves.predictionsH1.map(p => p.x);
  expect(new Set(counts).size).toBe(201);
  expect(counts.every(Number.isInteger)).toBe(true);
  expect([counts[0], counts.at(-1)]).toEqual([0, 1000]);
});

test("failed predictions leave other curves available", () => {
  const curves = model_curves(normal, { family: "normal", mean: 0, sd: NaN }, point);
  expect(curves.predictionsIncomplete).toBe(true);
  expect(curves.predictionsH0.every(p => Number.isFinite(p.y))).toBe(true);
  expect(curves.predictionsH0.length).toBe(97);
});

test("sweeps retain failed coordinates and include both cutoff boundaries", () => {
  const grid = robustnessGrid(normal, { family: "uniform", min: 0, max: 1 }, point,
    { key: "min", range: { lower: 0, upper: 1 } },
    { key: "max", range: { lower: 1, upper: 2 } }, { steps: 1 });
  expect(grid.map(p => p.bf10 === null)).toEqual([false, true, false, false]);
  expect(grid[1]?.support).toBeNull();
  expect([supportFor(3), supportFor(1 / 3)]).toEqual(["H1", "H0"]);
});

test("the engine sweep inserts the original value and keeps zero as H0 evidence", () => {
  const sweep = robustness_batch({
    likelihood: { family: "binomial", successes: 1, trials: 1 },
    alternative: point,
    null: point,
    vary: [{ name: "point", lower: 0, upper: 1, steps: 1 }],
  });

  expect(sweep.x).toEqual([0, 0.5, 1]);
  expect(sweep.bf10.slice(0, 2)).toEqual([0, 1]);
  expect(sweep.bf10[2]).toBeCloseTo(2, 12);
  expect(sweep.support).toEqual(["H0", "inconclusive", "inconclusive"]);
  expect(sweep.original).toBe(1);
  expect(sweep.robust).toEqual({ lower: 0.5, upper: 1 });
});

test("the engine grid preserves row order and failed cells", () => {
  const alternative = { family: "uniform", min: 0, max: 1 } as const;
  const grid = robustness_batch({
    likelihood: normal,
    alternative,
    null: point,
    vary: [
      { name: "min", lower: 0, upper: 1, steps: 1 },
      { name: "max", lower: 1, upper: 2, steps: 2 },
    ],
  });

  expect(grid.x).toEqual([0, 1]);
  expect(grid.y).toEqual([1, 1.5, 2]);
  expect(grid.bf10).toHaveLength(6);
  expect(grid.bf10[0]).toBeCloseTo(bayesfactor(normal, alternative, point), 12);
  expect(grid.bf10[1]).toBeNull();
  expect(grid.support[1]).toBeNull();
  expect(grid.bf10[3]).toBeCloseTo(bayesfactor(normal, { ...alternative, min: 1, max: 1.5 }, point), 12);
});
