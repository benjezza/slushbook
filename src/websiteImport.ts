import { fetch as nativeFetch } from "expo/fetch";
import { Image } from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import { Buffer } from "buffer";
import {
  fetchWebsiteRecipes,
  readWebsite,
  type Fetcher,
} from "../shared/websiteFetch";
import {
  type WebsiteRecipe,
  parseWebsiteIngredient,
  liquidVolumeMl,
} from "../shared/websiteImport";
import { type Recipe } from "./recipes";
const fetcher = nativeFetch as Fetcher;
export function importWebsite(url: string, signal: AbortSignal) {
  return fetchWebsiteRecipes(url, fetcher, signal);
}
export function websiteDraft(imported: WebsiteRecipe): Recipe {
  const ingredients = imported.ingredients.map(parseWebsiteIngredient);
  return {
    id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    title: imported.title,
    category: imported.category,
    batchMl: liquidVolumeMl(ingredients) ?? 0,
    ingredients,
    method: imported.method,
    notes: [
      imported.notes,
      `Imported batch: ${imported.label}`,
      "Check the final batch volume before scaling. Any suggested volume is the sum of recognised ml/l/cl ingredients only; it excludes solids and other units.",
    ]
      .filter(Boolean)
      .join("\n\n"),
    favourite: false,
    sourceUrl: imported.sourceUrl,
  };
}
export async function importWebsitePhoto(
  url: string,
  signal: AbortSignal,
): Promise<string> {
  const data = await readWebsite(url, fetcher, {
    kind: "image",
    signal,
    timeoutMs: 15000,
  });
  const uri = `data:${data.mime};base64,${Buffer.from(data.bytes).toString("base64")}`;
  const dimensions = await Image.getSize(uri);
  if (dimensions.width * dimensions.height > 20000000)
    throw new Error(
      "This photo is too large to import. You can add another photo manually.",
    );
  if (signal.aborted) throw new Error("Import cancelled.");
  const photo = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: Math.min(1000, dimensions.width) } }],
    { compress: 0.65, format: ImageManipulator.SaveFormat.JPEG, base64: true },
  );
  if (signal.aborted) throw new Error("Import cancelled.");
  if (!photo.base64 || photo.base64.length > 1400000)
    throw new Error(
      "This photo could not be reduced to the recipe image limit. You can add a photo manually.",
    );
  return "data:image/jpeg;base64," + photo.base64;
}
