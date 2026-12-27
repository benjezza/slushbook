import { parseDocument } from "htmlparser2";
import { selectAll as cssAll, selectOne as cssOne } from "css-select";
import { textContent } from "domutils";
import { isTag, type AnyNode, type ParentNode, type Element } from "domhandler";
const selectAll = (query: string, root: AnyNode | AnyNode[]) =>
  cssAll<AnyNode, Element>(query, root);
const selectOne = (query: string, root: AnyNode | AnyNode[]) =>
  cssOne<AnyNode, Element>(query, root);
import { type Ingredient } from "../src/recipes.ts";
import { websiteUrl } from "./webUrl.ts";

export type WebsiteRecipe = {
  title: string;
  label: string;
  ingredients: string[];
  method: string;
  notes: string;
  sourceUrl: string;
  imageUrl?: string;
  category: string;
};
export const MAX_HTML_BYTES = 4000000;
function text(value: unknown): string {
  if (typeof value !== "string") return "";
  return textContent(
    parseDocument(
      value
        .replace(/<br\s*\/?\s*>/gi, "\n")
        .replace(/<\/(?:p|li|div)>/gi, "\n"),
    ),
  )
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n/g, "\n\n")
    .trim();
}
function list(value: unknown): string[] {
  return (
    Array.isArray(value) ? value : typeof value === "string" ? [value] : []
  )
    .filter((s): s is string => typeof s === "string")
    .map(text)
    .filter(Boolean);
}
function instructions(value: unknown, depth = 0): string[] {
  if (depth > 15) return [];
  if (typeof value === "string") return [text(value)].filter(Boolean);
  if (Array.isArray(value))
    return value.flatMap((v) => instructions(v, depth + 1));
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (v.itemListElement)
      return [
        text(v.name),
        ...instructions(v.itemListElement, depth + 1),
      ].filter(Boolean);
    return instructions(v.text ?? v.description, depth + 1);
  }
  return [];
}
function image(value: unknown, base: string): string | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  const uri =
    typeof candidate === "string"
      ? candidate
      : candidate && typeof candidate === "object"
        ? ((candidate as Record<string, unknown>).url ??
          (candidate as Record<string, unknown>).contentUrl)
        : undefined;
  try {
    return typeof uri === "string" ? websiteUrl(uri, base) : undefined;
  } catch {
    return undefined;
  }
}
function groupsFromLines(lines: string[], fallback: string) {
  const groups: { label: string; ingredients: string[] }[] = [];
  let current = { label: fallback, ingredients: [] as string[] };
  for (const line of lines) {
    const heading = line.match(
      /^(\d+\s*[-–]?\s*\d*\s+(?:SERVINGS|PORTIONS|DRINKS)(?:\s+APPROX\.?\s*\d+\s*(?:MINS?|MINUTES?))?)\s*(.*)$/i,
    );
    if (heading) {
      if (current.ingredients.length) groups.push(current);
      current = { label: heading[1].trim(), ingredients: [] };
      if (heading[2]) current.ingredients.push(heading[2]);
    } else current.ingredients.push(line);
  }
  if (current.ingredients.length) groups.push(current);
  return groups;
}
function ninjaGroups(root: ParentNode) {
  const container = selectOne(
    "[data-sn-recipe-ingredients], .sn-recipe__ingredients",
    root,
  );
  if (!container) return [];
  const lines: string[] = [];
  function walk(node: AnyNode) {
    if (!isTag(node)) return;
    if (/^h[1-6]$/.test(node.name)) {
      lines.push(text(textContent(node)));
      return;
    }
    if (node.name === "ul" || node.name === "ol") {
      lines.push(...selectAll("li", node).map((li) => text(textContent(li))));
      return;
    }
    for (const child of node.children) walk(child);
  }
  for (const child of container.children) walk(child);
  return groupsFromLines(lines, "Original batch");
}
function recipeNodes(
  value: unknown,
  found: Record<string, unknown>[],
  budget: { left: number },
  depth = 0,
) {
  if (depth > 20 || --budget.left < 0 || !value || typeof value !== "object")
    return;
  if (Array.isArray(value)) {
    for (const item of value) recipeNodes(item, found, budget, depth + 1);
    return;
  }
  const node = value as Record<string, unknown>,
    types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
  if (types.some((t) => typeof t === "string" && /(?:^|[/#])Recipe$/.test(t))) {
    found.push(node);
    return;
  }
  for (const child of Object.values(node))
    if (typeof child === "object") recipeNodes(child, found, budget, depth + 1);
}
export function extractWebsiteRecipes(
  html: string,
  source: string,
): WebsiteRecipe[] {
  const sourceUrl = websiteUrl(source);
  if (html.length > MAX_HTML_BYTES)
    throw new Error("This webpage is too large to import.");
  const doc = parseDocument(html, { decodeEntities: true });
  const found: Record<string, unknown>[] = [];
  for (const script of selectAll("script", doc).slice(0, 300)) {
    if (
      script.attribs.type?.toLowerCase().split(";")[0].trim() !==
      "application/ld+json"
    )
      continue;
    try {
      recipeNodes(JSON.parse(textContent(script)), found, { left: 3000 });
    } catch {
      /* Ignore unrelated or malformed metadata. Never execute scripts. */
    }
  }
  const og = selectOne('meta[property="og:image"]', doc)?.attribs.content;
  const variants = ninjaGroups(doc);
  const results: WebsiteRecipe[] = [];
  for (const node of found.slice(0, 20)) {
    const title = text(node.name),
      raw = list(node.recipeIngredient),
      steps = instructions(node.recipeInstructions);
    if (!title || !steps.length || !raw.length) continue;
    const yieldLabel = list(node.recipeYield).join(" / ");
    const groups =
      variants.length && results.length === 0
        ? variants
        : groupsFromLines(raw, yieldLabel || "Original recipe");
    for (const group of groups.slice(0, 12))
      results.push({
        title: title.slice(0, 250),
        label: group.label.slice(0, 200),
        ingredients: group.ingredients,
        method: steps.join("\n\n").slice(0, 30000),
        notes: yieldLabel ? `Website yield: ${yieldLabel}` : "",
        sourceUrl,
        imageUrl: image(node.image ?? og, sourceUrl),
        category: list(node.recipeCategory)[0] ?? "Cocktail",
      });
  }
  if (!results.length) {
    // Standard recipe microdata and common recipe-card HTML, including Ninja pages without JSON-LD.
    const root = selectOne(
      '[itemtype*="schema.org/Recipe"], .sn-recipe, .wprm-recipe-container',
      doc,
    );
    if (root) {
      const title = text(
        textContent(
          selectOne(
            '[itemprop="name"], .sn-recipe__title, .wprm-recipe-name, h1, h2',
            root,
          ) ??
            selectOne("h1", doc) ??
            root,
        ),
      );
      const items = selectAll(
        '[itemprop="recipeIngredient"], .wprm-recipe-ingredient',
        root,
      ).map((n) => text(textContent(n)));
      const steps = selectAll(
        '[itemprop="recipeInstructions"], .wprm-recipe-instruction-text, .sn-recipe__method li',
        root,
      ).map((n) => text(textContent(n)));
      const groups = variants.length
        ? variants
        : groupsFromLines(items, "Original recipe");
      if (title && steps.length)
        for (const group of groups)
          results.push({
            title: title.slice(0, 250),
            label: group.label,
            ingredients: group.ingredients,
            method: steps.join("\n\n").slice(0, 30000),
            notes: "",
            sourceUrl,
            imageUrl: image(og, sourceUrl),
            category: "Cocktail",
          });
    }
  }
  const valid = results.filter(
    (r) =>
      r.ingredients.length > 0 &&
      r.ingredients.length <= 200 &&
      r.ingredients.every((s) => s.length <= 2000),
  );
  if (!valid.length)
    throw new Error(
      "No readable recipe was found. This site may require JavaScript, a login, or manual copying. Try a direct recipe page rather than a search or collection page.",
    );
  return valid;
}
const fractions: Record<string, string> = {
  "¼": "1/4",
  "½": "1/2",
  "¾": "3/4",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};
export function parseWebsiteIngredient(raw: string): Ingredient {
  const original = text(raw);
  const normal = original
    .replace(
      /[¼½¾⅓⅔⅛⅜⅝⅞]/g,
      (m, offset) =>
        `${offset > 0 && /\d/.test(original[offset - 1]) ? " " : ""}${fractions[m]}`,
    )
    .replace(/\s*\/\s*/g, "/");
  const match = normal.match(
    /^(\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?|\.\d+)\s*(.*)$/,
  );
  if (!match || /^(?:[-–—/\d]|to\b|or\b)/i.test(match[2]))
    return { amount: 0, unit: "", name: original, unscaled: true };
  let amount = 0;
  if (match[1].includes("/")) {
    const parts = match[1].trim().split(/\s+/),
      fraction = parts.pop()!.split("/").map(Number);
    amount = (parts.length ? Number(parts[0]) : 0) + fraction[0] / fraction[1];
  } else
    amount = Number(
      /^\d{1,3}(,\d{3})+$/.test(match[1])
        ? match[1].replace(/,/g, "")
        : match[1].replace(",", "."),
    );
  const rest = match[2].trim();
  const unit = rest.match(
    /^(fl\.?\s*oz|millilit(?:er|re)s?|lit(?:er|re)s?|kilograms?|grams?|teaspoons?|tablespoons?|cups?|tbsps?|tsps?|m[lL]|[lL]|kg|mg|cl|g|oz|pinch(?:es)?|dash(?:es)?)(?:\.|\b)\s*(.*)$/i,
  );
  const name = (unit ? unit[2] : rest).trim();
  if (!Number.isFinite(amount) || amount < 0 || !name)
    return { amount: 0, unit: "", name: original, unscaled: true };
  return {
    amount,
    unit: unit ? unit[1].toLowerCase().replace(/\.$/, "") : "",
    name,
  };
}
export function liquidVolumeMl(ingredients: Ingredient[]): number | undefined {
  let total = 0;
  for (const i of ingredients) {
    if (i.unscaled) continue;
    if (/^(ml|millilitres?|milliliters?)$/i.test(i.unit)) total += i.amount;
    else if (/^(l|litres?|liters?)$/i.test(i.unit)) total += i.amount * 1000;
    else if (i.unit === "cl") total += i.amount * 10;
  }
  return total > 0 ? Math.round(total * 100) / 100 : undefined;
}
export function editIngredientLines(ingredients: Ingredient[]) {
  return ingredients
    .map((i) => `${i.unscaled ? "?" : i.amount} | ${i.unit} | ${i.name}`)
    .join("\n");
}
export function parseEditedIngredientLines(value: string): Ingredient[] {
  return value
    .split("\n")
    .filter((l) => l.trim())
    .map((line) => {
      const parts = line.split("|").map((p) => p.trim());
      if (parts.length !== 3 || !parts[2] || !parts[0])
        throw new Error(
          "Use one ingredient per line: quantity | unit | ingredient. Use ? for quantities to keep as written.",
        );
      if (parts[0] === "?")
        return { amount: 0, unit: "", name: parts[2], unscaled: true };
      const amount = Number(parts[0]);
      if (!Number.isFinite(amount) || amount < 0)
        throw new Error(
          "Check ingredient quantities. Use ? for quantities to keep as written.",
        );
      return { amount, unit: parts[1], name: parts[2] };
    });
}
