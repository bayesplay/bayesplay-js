import { expect, test } from "bun:test";
import { model_curves, robustnessGrid, supportFor } from "../src/index";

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
