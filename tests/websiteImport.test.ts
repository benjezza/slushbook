import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extractWebsiteRecipes,
  parseWebsiteIngredient,
  liquidVolumeMl,
  editIngredientLines,
  parseEditedIngredientLines,
} from "../shared/websiteImport.ts";
import { websiteUrl } from "../shared/webUrl.ts";
import {
  readWebsite,
  fetchWebsiteRecipes,
  type Fetcher,
} from "../shared/websiteFetch.ts";
import {
  validateRecipe,
  scaleIngredients,
  parseBackup,
} from "../src/recipes.ts";
const source = "https://recipes.example.org/drinks/fizz";
const schema = {
  "@context": "https://schema.org",
  "@type": "Recipe",
  name: "Lime &amp; berry fizz",
  recipeIngredient: [
    "300ml berry juice",
    "25 ml lime juice",
    "Mint to garnish",
  ],
  recipeInstructions: [
    {
      "@type": "HowToSection",
      name: "Prepare",
      itemListElement: [
        { "@type": "HowToStep", text: "<p>Combine the liquids.</p>" },
      ],
    },
    { "@type": "HowToStep", text: "Chill and serve." },
  ],
  image: { "@type": "ImageObject", url: "/fizz.jpg" },
  recipeYield: "2 glasses",
  recipeCategory: "Mocktail",
};
const html = `<script type="application/ld+json">${JSON.stringify({ "@graph": [{ "@type": "WebSite" }, schema] })}</script>`;
test("imports nested Recipe JSON-LD, sections, entities, source and relative image URLs", () => {
  const [r] = extractWebsiteRecipes(html, source);
  assert.equal(r.title, "Lime & berry fizz");
  assert.deepEqual(r.ingredients, schema.recipeIngredient);
  assert.match(r.method, /Prepare\n\nCombine the liquids/);
  assert.equal(r.imageUrl, "https://recipes.example.org/fizz.jpg");
  assert.equal(r.sourceUrl, source);
  assert.equal(r.category, "Mocktail");
});
test("keeps Ninja serving alternatives separate rather than adding all batches together", () => {
  const page = `<script type="application/ld+json">${JSON.stringify({ ...schema, recipeIngredient: ["1-2 SERVINGS APPROX. 20 MINS300ml juice", "25ml lime", "3-4 SERVINGS APPROX. 25 MINS600ml juice", "50ml lime"] })}</script><div data-sn-recipe-ingredients><div><h6>1-2 SERVINGS APPROX. 20 MINS</h6><ul><li>300ml juice</li><li>25ml lime</li></ul><h6>3-4 SERVINGS APPROX. 25 MINS</h6><ul><li>600ml juice</li><li>50ml lime</li></ul></div></div>`;
  const recipes = extractWebsiteRecipes(page, source);
  assert.equal(recipes.length, 2);
  assert.deepEqual(
    recipes.map((r) => r.ingredients.length),
    [2, 2],
  );
  assert.equal(
    liquidVolumeMl(recipes[0].ingredients.map(parseWebsiteIngredient)),
    325,
  );
  assert.equal(
    liquidVolumeMl(recipes[1].ingredients.map(parseWebsiteIngredient)),
    650,
  );
});
test("recovers glued serving headings from metadata when there is no HTML recipe card", () => {
  const data = {
    ...schema,
    recipeIngredient: [
      "1-2 SERVINGS APPROX. 20 MINS300ml juice",
      "25ml lime",
      "3-4 SERVINGS APPROX. 25 MINS600ml juice",
      "50ml lime",
    ],
  };
  const r = extractWebsiteRecipes(
    `<script type="application/ld+json">${JSON.stringify(data)}</script>`,
    source,
  );
  assert.equal(r.length, 2);
  assert.equal(r[0].ingredients[0], "300ml juice");
});
test("supports multiple recipes and common microdata without executing page scripts", () => {
  assert.equal(
    extractWebsiteRecipes(
      `<script>throw new Error('Do not execute')</script><script type="application/ld+json">${JSON.stringify([schema, { ...schema, name: "Other fizz" }])}</script>`,
      source,
    ).length,
    2,
  );
  const [r] = extractWebsiteRecipes(
    '<article itemtype="https://schema.org/Recipe"><h1 itemprop="name">Simple fizz</h1><p itemprop="recipeIngredient">500 ml juice</p><div itemprop="recipeInstructions">Chill then serve.</div></article>',
    source,
  );
  assert.equal(r.title, "Simple fizz");
  assert.deepEqual(r.ingredients, ["500 ml juice"]);
});
test("reads quantities without treating count ingredients as litre or gram units", () => {
  for (const [input, amount, unit, name] of [
    ["100ml juice", 100, "ml", "juice"],
    ["1½ cups milk", 1.5, "cups", "milk"],
    ["1 / 2 tsp sugar", 0.5, "tsp", "sugar"],
    ["1,000 ml juice", 1000, "ml", "juice"],
    ["2 limes", 2, "", "limes"],
    ["2 grapes", 2, "", "grapes"],
  ] as const) {
    assert.deepEqual(parseWebsiteIngredient(input), { amount, unit, name });
  }
  for (const text of [
    "Mint to garnish",
    "1-2 tsp sugar",
    "1 to 2 tsp sugar",
    "a splash of water",
  ])
    assert.equal(parseWebsiteIngredient(text).unscaled, true);
});
test("raw quantities, source attribution and photos survive editing, backup and scaling", () => {
  const ingredients = ["300ml juice", "mint to garnish"].map(
    parseWebsiteIngredient,
  );
  assert.deepEqual(
    parseEditedIngredientLines(editIngredientLines(ingredients)),
    ingredients,
  );
  const recipe = validateRecipe({
    id: "import-test",
    title: "Fizz",
    category: "Mocktail",
    batchMl: 300,
    ingredients,
    method: "Chill",
    notes: "",
    favourite: false,
    sourceUrl: source,
    image: "data:image/jpeg;base64,/9j/2Q==",
  });
  assert.deepEqual(
    parseBackup(JSON.stringify({ version: 1, recipes: [recipe] }))[0],
    recipe,
  );
  const scaled = scaleIngredients(recipe, 600);
  assert.equal(scaled[0].amount, 600);
  assert.deepEqual(scaled[1], ingredients[1]);
  assert.throws(() => parseEditedIngredientLines(" | ml | juice"));
});
test("rejects unsafe website URLs and strips fragments", () => {
  assert.equal(
    websiteUrl("recipes.example.org/a#recipe"),
    "https://recipes.example.org/a",
  );
  for (const url of [
    "http://recipes.example.org",
    "file:///tmp/test",
    "javascript:alert(1)",
    "https://127.0.0.1/a",
    "https://[::1]/",
    "https://localhost/a",
    "https://kitchen.local/a",
    "https://user:password@recipes.example.org/a",
    "https://recipes.example.org:8443/a",
  ])
    assert.throws(() => websiteUrl(url));
});
test("reports missing recipes without trying to run JavaScript", () =>
  assert.throws(
    () =>
      extractWebsiteRecipes(
        '<h1>Recipe collection</h1><script type="application/ld+json">bad json</script>',
        source,
      ),
    /No readable recipe/,
  ));
test("fetches without cookies, follows safe redirects and rejects redirects to local addresses", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: Fetcher = async (url, init) => {
    calls.push({ url, init });
    return calls.length === 1
      ? new Response(null, { status: 302, headers: { location: "/final" } })
      : new Response(html, { headers: { "content-type": "text/html" } });
  };
  assert.equal((await fetchWebsiteRecipes(source, fetcher)).length, 1);
  assert.equal(calls[0].init.credentials, "omit");
  assert.equal(calls[0].init.redirect, "manual");
  assert.equal(calls[1].url, "https://recipes.example.org/final");
  let unsafeCalls = 0;
  await assert.rejects(
    () =>
      fetchWebsiteRecipes(source, async () => {
        unsafeCalls++;
        return new Response(null, {
          status: 302,
          headers: { location: "https://127.0.0.1/private" },
        });
      }),
    /public HTTPS/,
  );
  assert.equal(unsafeCalls, 1);
});
test("handles blocked sites, non-HTML links, oversized streaming downloads and cancellation", async () => {
  await assert.rejects(
    () =>
      fetchWebsiteRecipes(
        source,
        async () => new Response("Forbidden", { status: 403 }),
      ),
    /blocks direct recipe imports/,
  );
  await assert.rejects(
    () =>
      fetchWebsiteRecipes(
        source,
        async () =>
          new Response("pdf", {
            headers: { "content-type": "application/pdf" },
          }),
      ),
    /not an HTML/,
  );
  await assert.rejects(
    () =>
      fetchWebsiteRecipes(
        source,
        async () =>
          new Response(new Uint8Array(4000001), {
            headers: { "content-type": "text/html" },
          }),
      ),
    /size limit/,
  );
  const controller = new AbortController();
  controller.abort();
  const aborting: Fetcher = async (_url, init) => {
    if (init.signal?.aborted) throw new Error("aborted");
    return new Response(html);
  };
  await assert.rejects(
    () => fetchWebsiteRecipes(source, aborting, controller.signal),
    /cancelled/,
  );
  await assert.rejects(
    () =>
      readWebsite(
        source,
        async () =>
          new Response("svg", { headers: { "content-type": "image/svg+xml" } }),
        { kind: "image" },
      ),
    /supported photo/,
  );
});
