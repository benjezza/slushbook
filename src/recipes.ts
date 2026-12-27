import { websiteUrl } from "../shared/webUrl.ts";
export type Ingredient = {
  name: string;
  amount: number;
  unit: string;
  unscaled?: boolean;
};
export type Recipe = {
  id: string;
  title: string;
  category: string;
  batchMl: number;
  ingredients: Ingredient[];
  method: string;
  notes: string;
  favourite: boolean;
  image?: string;
  sourceUrl?: string;
};
export function validateRecipe(value: unknown): Recipe {
  if (!value || typeof value !== "object") throw new Error("Invalid recipe");
  const r = value as Recipe;
  if (typeof r.id !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(r.id))
    throw new Error("Invalid recipe ID");
  for (const key of ["title", "category", "method", "notes"] as const)
    if (typeof r[key] !== "string" || r[key].length > 50000)
      throw new Error(`Invalid ${key}`);
  if (
    !r.title.trim() ||
    !Number.isFinite(r.batchMl) ||
    r.batchMl <= 0 ||
    typeof r.favourite !== "boolean"
  )
    throw new Error("Check title and batch size");
  if (
    !Array.isArray(r.ingredients) ||
    r.ingredients.length > 200 ||
    !r.ingredients.length
  )
    throw new Error("Add ingredients");
  for (const i of r.ingredients)
    if (
      !i ||
      typeof i.name !== "string" ||
      !i.name.trim() ||
      typeof i.unit !== "string" ||
      !Number.isFinite(i.amount) ||
      i.amount < 0 ||
      (i.unscaled !== undefined && typeof i.unscaled !== "boolean")
    )
      throw new Error("Check ingredient quantities");
  if (
    r.image !== undefined &&
    (typeof r.image !== "string" ||
      r.image.length > 1400000 ||
      !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(r.image))
  )
    throw new Error("Use a JPEG image smaller than 1 MB");
  if (
    r.sourceUrl !== undefined &&
    (typeof r.sourceUrl !== "string" || r.sourceUrl.length > 4000)
  )
    throw new Error("Invalid source website link");
  return {
    ...(r.sourceUrl ? { sourceUrl: websiteUrl(r.sourceUrl) } : {}),
    ...(r.image ? { image: r.image } : {}),
    id: r.id,
    title: r.title.trim(),
    category: r.category,
    batchMl: r.batchMl,
    ingredients: r.ingredients.map((i) => ({
      name: i.name,
      amount: i.amount,
      unit: i.unit,
      ...(i.unscaled ? { unscaled: true } : {}),
    })),
    method: r.method,
    notes: r.notes,
    favourite: r.favourite,
  };
}
export function scaleIngredients(
  recipe: Recipe,
  targetMl: number,
): Ingredient[] {
  if (!Number.isFinite(targetMl) || targetMl <= 0)
    throw new Error("Enter a positive batch size");
  return recipe.ingredients.map((i) => ({
    ...i,
    amount: i.unscaled
      ? i.amount
      : Math.round(((i.amount * targetMl) / recipe.batchMl) * 100) / 100,
  }));
}
export function parseBackup(text: string): Recipe[] {
  const data = JSON.parse(text);
  if (
    data.version !== 1 ||
    !Array.isArray(data.recipes) ||
    data.recipes.length > 10000
  )
    throw new Error("Unsupported backup");
  const recipes = data.recipes.map(validateRecipe);
  if (new Set(recipes.map((r: Recipe) => r.id)).size !== recipes.length)
    throw new Error("Duplicate recipe IDs");
  return recipes;
}
