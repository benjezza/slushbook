import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseBackup,
  scaleIngredients,
  validateRecipe,
} from "../src/recipes.ts";
const recipe = {
  id: "test-1",
  title: "Test",
  category: "Mocktail",
  batchMl: 1000,
  ingredients: [
    { name: "Juice", amount: 750, unit: "ml" },
    { name: "Lime", amount: 50, unit: "ml" },
  ],
  method: "Mix",
  notes: "",
  favourite: false,
};
test("scales quantities without changing the saved recipe", () => {
  assert.equal(scaleIngredients(recipe, 2000)[0].amount, 1500);
  assert.equal(recipe.ingredients[0].amount, 750);
});
test("rejects invalid batch sizes", () => {
  for (const n of [0, -1, NaN, Infinity])
    assert.throws(() => scaleIngredients(recipe, n));
});
test("backup round trip retains all fields", () =>
  assert.deepEqual(
    parseBackup(JSON.stringify({ version: 1, recipes: [recipe] })),
    [recipe],
  ));
test("rejects malformed backups and unsafe IDs before importing", () => {
  assert.throws(() => validateRecipe({ ...recipe, id: "../oops" }));
  assert.throws(() =>
    parseBackup(JSON.stringify({ version: 1, recipes: [recipe, recipe] })),
  );
  assert.throws(() =>
    validateRecipe({
      ...recipe,
      ingredients: [{ name: "Rum", amount: "100", unit: "ml" }],
    }),
  );
});
