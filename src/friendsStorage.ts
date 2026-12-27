import { File, Paths } from "expo-file-system";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import nacl from "tweetnacl";
import {
  configureRandomBytes,
  newBookKey,
  encodeBase64,
  decodeBase64,
} from "../shared/friendsCrypto";
import {
  decryptSnapshot,
  encryptSnapshot,
  mergeBooks,
} from "../shared/nearbyProtocol";
import { type Recipe } from "./recipes";
configureRandomBytes((bytes) => Crypto.getRandomValues(bytes));
const keyName = "slushbook.friends.local-key.v1";
async function key() {
  const saved = await SecureStore.getItemAsync(keyName);
  if (saved) return decodeBase64(saved);
  if (new File(Paths.document, "friends.encrypted.json").exists)
    throw new Error(
      "The Friends’ Book key is missing. Keep the encrypted file and restore from a trusted friend or backup.",
    );
  const created = newBookKey();
  await SecureStore.setItemAsync(keyName, encodeBase64(created), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return created;
}
export async function loadFriends() {
  const file = new File(Paths.document, "friends.encrypted.json");
  if (!file.exists) return [];
  return decryptSnapshot(JSON.parse(await file.text()), await key()).recipes;
}
export async function saveFriends(recipes: Recipe[]) {
  const payload = encryptSnapshot(recipes, await key()),
    file = new File(Paths.document, "friends.encrypted.json"),
    previous = new File(Paths.document, "friends.previous.encrypted.json");
  if (file.exists) {
    if (previous.exists) previous.delete();
    file.copy(previous);
  }
  file.write(JSON.stringify(payload));
}
export function mergeFriends(local: Recipe[], incoming: Recipe[]) {
  return mergeBooks(local, incoming, (content) =>
    Array.from(nacl.hash(new TextEncoder().encode(content)).slice(0, 12), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join(""),
  );
}
