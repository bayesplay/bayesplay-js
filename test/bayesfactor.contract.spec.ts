import { expect, test } from "bun:test";
import { bayesfactor, likelihood, multiplot, prior } from "../src/index";
import { bayesfactor_no_transform } from "../src/bayesfactor";

test("multiplot returns one row per x with all three densities", () => {
  const xs = [-1, 0, 1] as const;
  const rows = multiplot(
    { family: "normal", mean: 0, se: 1 },
    { family: "normal", mean: 0, sd: 1 },
    xs,
  );

  expect(rows.map((row) => row.x)).toEqual([...xs]);
  for (const row of rows) {
    const density = Math.exp(-(row.x ** 2) / 2) / Math.sqrt(2 * Math.PI);
    const posterior = Math.exp(-(row.x ** 2)) / Math.sqrt(Math.PI);
    expect(row.likelihood).toBeCloseTo(density, 14);
    expect(row.prior).toBeCloseTo(density, 14);
    expect(row.posterior).toBeCloseTo(posterior, 14);
  }
});

test("plots preserve the WASM densities for a NaN coordinate", () => {
  const data = { family: "normal", mean: 0, se: 1 } as const;
  const hypothesis = { family: "normal", mean: 0, sd: 1 } as const;
  const xs = [NaN] as const;

  expect(likelihood(data, xs)).toStrictEqual([{ x: NaN, y: undefined }]);
  expect(prior(hypothesis, xs)).toStrictEqual([{ x: NaN, y: 0 }]);
  expect(multiplot(data, hypothesis, xs)).toStrictEqual([
    { x: NaN, posterior: undefined, likelihood: undefined, prior: 0 },
  ]);
});

test("the raw API accepts parameter arrays and matches the transformed API", () => {
  const result = bayesfactor_no_transform(
    { family: "normal", params: [{ name: "mean", value: 5.5 }, { name: "se", value: 32.35 }] },
    { family: "normal", params: [{ name: "mean", value: 0 }, { name: "sd", value: 13.3 }, { name: "ll", value: 0 }] },
    { family: "point", params: [{ name: "point", value: 0 }] },
  );
  const expected = bayesfactor(
    { family: "normal", mean: 5.5, se: 32.35 },
    { family: "normal", mean: 0, sd: 13.3, ll: 0 },
    { family: "point", point: 0 },
  );

  expect(result).toBe(expected);
});

test("null and omitted limits are equivalent", () => {
  const xs = [-1, 0, 1] as const;
  expect(prior({ family: "normal", mean: 0, sd: 1, ll: null, ul: null }, xs))
    .toEqual(prior({ family: "normal", mean: 0, sd: 1 }, xs));
});

test("required parameters are still checked for JavaScript callers", () => {
  expect(() => Reflect.apply(likelihood, undefined, [{ family: "normal", mean: 0, sd: 1 }, [0]]))
    .toThrow("missing or invalid 'se' parameter");
  expect(() => prior({ family: "beta_prime", alpha: NaN }, [1]))
    .toThrow("missing or invalid 'alpha' parameter");
});

test("extra metadata on a typed definition is not sent as WASM parameters", () => {
  const data = { family: "normal", mean: 0, se: 1 } as const;
  const hypothesis = { family: "normal", mean: 0, sd: 1 } as const;
  const xs = [0] as const;

  const dataWithMetadata = { ...data, id: 42 };
  const priorWithMetadata = { ...hypothesis, id: 42 };
  expect(likelihood(dataWithMetadata, xs)).toEqual(likelihood(data, xs));
  expect(prior(priorWithMetadata, xs)).toEqual(prior(hypothesis, xs));
});

test("unknown and inherited family names are rejected for JavaScript callers", () => {
  for (const family of ["unknown", "constructor", "__proto__"]) {
    expect(() => Reflect.apply(likelihood, undefined, [{ family }, [0]]))
      .toThrow(`Invalid likelihood family: '${family}'`);
    expect(() => Reflect.apply(prior, undefined, [{ family }, [0]]))
      .toThrow(`Invalid prior family: '${family}'`);
  }
});
