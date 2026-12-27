import { validateRecipe, type Recipe } from "../src/recipes.ts";
import {
  decodeBase64,
  encodeBase64,
  decodeUTF8,
  unseal,
  seal,
  type Sealed,
  invitationWords,
} from "./friendsCrypto.ts";
export const MAX_WIRE = 16000000;
export type Invite = {
  app: "slushbook";
  version: 1;
  host: string;
  port: number;
  token: string;
  key: string;
  words: string;
  expiresAt: number;
};
export function isPrivateIPv4(host: string) {
  const parts = host.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.join(".") !== host ||
    !parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ||
    !/^(\d{1,3}\.){3}\d{1,3}$/.test(host)
  )
    return false;
  return (
    parts[0] === 10 ||
    (parts[0] === 192 && parts[1] === 168) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
  );
}
export function parseInvite(text: string, now = Date.now()): Invite {
  if (text.length > 2000) throw new Error("Invitation is too long");
  const v = JSON.parse(text) as Invite;
  if (
    v.app !== "slushbook" ||
    v.version !== 1 ||
    typeof v.host !== "string" ||
    !isPrivateIPv4(v.host) ||
    !Number.isInteger(v.port) ||
    v.port < 1024 ||
    v.port > 65535 ||
    typeof v.token !== "string" ||
    !/^[a-f0-9]{64}$/.test(v.token) ||
    typeof v.key !== "string" ||
    decodeBase64(v.key).length !== 32 ||
    typeof v.words !== "string" ||
    !/^([a-z]+ ){5}[a-z]+$/.test(v.words) ||
    !Number.isFinite(v.expiresAt) ||
    v.expiresAt < now ||
    v.expiresAt > now + 180000
  )
    throw new Error(
      "This nearby invite is invalid or expired. Ask for a new QR code.",
    );
  if (v.words !== invitationWords(decodeBase64(v.key)))
    throw new Error("The invitation words do not match its key.");
  return v;
}
export type BookSnapshot = {
  app: "slushbook";
  version: 1 | 2;
  recipes: Recipe[];
};
export function snapshot(recipes: Recipe[]): BookSnapshot {
  return {
    app: "slushbook",
    version: recipes.some((r) => r.ingredients.some((i) => i.unscaled)) ? 2 : 1,
    recipes: recipes.map(validateRecipe),
  };
}
export function validateSnapshot(value: unknown): BookSnapshot {
  if (!value || typeof value !== "object")
    throw new Error("Invalid shared book");
  const v = value as BookSnapshot;
  if (
    v.app !== "slushbook" ||
    (v.version !== 1 && v.version !== 2) ||
    !Array.isArray(v.recipes) ||
    v.recipes.length > 1000
  )
    throw new Error("Unsupported shared book");
  const recipes = v.recipes.map(validateRecipe);
  if (new Set(recipes.map((r) => r.id)).size !== recipes.length)
    throw new Error("Duplicate recipe IDs in shared book");
  if (decodeUTF8(JSON.stringify(v)).length > 10000000)
    throw new Error("Shared book is too large. Share a smaller collection.");
  return { app: "slushbook", version: v.version, recipes };
}
export function encryptSnapshot(recipes: Recipe[], key: Uint8Array): Sealed {
  return seal(validateSnapshot(snapshot(recipes)), key);
}
export function decryptSnapshot(data: unknown, key: Uint8Array): BookSnapshot {
  return validateSnapshot(unseal(data, key));
}
export function recipeContent(r: Recipe) {
  const { id, favourite, ...content } = validateRecipe(r);
  return JSON.stringify(content);
}
export function mergeBooks(
  local: Recipe[],
  incoming: Recipe[],
  conflictSuffix: (content: string) => string,
) {
  const result = local.map(validateRecipe),
    byId = new Map(result.map((r) => [r.id, r]));
  let added = 0,
    conflicts = 0;
  for (const value of incoming) {
    const r = validateRecipe(value),
      old = byId.get(r.id);
    if (old && recipeContent(old) === recipeContent(r)) continue;
    if (old) {
      const copy = {
        ...r,
        favourite: false,
        id: `${r.id.slice(0, 45)}-copy-${conflictSuffix(recipeContent(r))}`,
        title: `${r.title} (shared copy)`,
      };
      if (byId.has(copy.id)) continue;
      result.push(copy);
      byId.set(copy.id, copy);
      conflicts++;
    } else {
      result.push({ ...r, favourite: false });
      byId.set(r.id, r);
      added++;
    }
  }
  return { recipes: result, added, conflicts };
}
export class LineReader {
  private pending = "";
  private max: number;
  constructor(max = MAX_WIRE) {
    this.max = max;
  }
  push(chunk: string): string[] {
    if (this.pending.length + chunk.length > this.max)
      throw new Error("Transfer exceeds the allowed size");
    this.pending += chunk;
    const lines = this.pending.split("\n");
    this.pending = lines.pop()!;
    return lines;
  }
}
export function keyText(key: Uint8Array) {
  return encodeBase64(key);
}
