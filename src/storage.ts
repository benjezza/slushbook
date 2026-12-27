import { Directory, File, Paths } from "expo-file-system";
import { parseBackup, validateRecipe, type Recipe } from "./recipes";
const root = new Directory(Paths.document, "recipes");
function directory() {
  root.create({ idempotent: true, intermediates: true });
  return root;
}
export async function loadRecipes(): Promise<Recipe[]> {
  const entries = directory()
    .list()
    .filter((f): f is File => f instanceof File && f.name.endsWith(".json"));
  return Promise.all(
    entries.map(async (f) => validateRecipe(JSON.parse(await f.text()))),
  );
}
export function saveRecipe(recipe: Recipe) {
  const valid = validateRecipe(recipe);
  const file = new File(directory(), `${valid.id}.json`);
  // Keep a recoverable previous copy before replacing a recipe.
  if (file.exists) {
    const previous = new File(root, `${valid.id}.previous`);
    if (previous.exists) previous.delete();
    file.copy(previous);
  }
  file.write(JSON.stringify(valid, null, 2));
}
export function removeRecipe(id: string) {
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(id)) throw new Error("Invalid recipe ID");
  const file = new File(directory(), `${id}.json`);
  if (file.exists) file.delete();
}
export function backupFile(recipes: Recipe[]) {
  const file = new File(Paths.cache, `slushbook-backup-${Date.now()}.json`);
  file.write(JSON.stringify({ version: 1, recipes }, null, 2));
  return file;
}
export async function importBackup(uri: string) {
  const file = new File(uri);
  if (file.size > 10000000)
    throw new Error("Backup is too large (maximum 10 MB)");
  return parseBackup(await file.text());
}
