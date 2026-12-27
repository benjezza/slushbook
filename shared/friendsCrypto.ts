/** Use TweetNaCl's standard authenticated encryption; never implement a cipher here. */
import nacl from "tweetnacl";
import util from "tweetnacl-util";
export const { encodeBase64, decodeBase64, encodeUTF8, decodeUTF8 } = util;
export type Sealed = { version: 1; nonce: string; ciphertext: string };
export function configureRandomBytes(fill: (bytes: Uint8Array) => void) {
  nacl.setPRNG((bytes) => fill(bytes));
}
export function newBookKey() {
  return nacl.randomBytes(nacl.secretbox.keyLength);
}
export function seal(value: unknown, key: Uint8Array): Sealed {
  const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
  const ciphertext = nacl.secretbox(
    decodeUTF8(JSON.stringify(value)),
    nonce,
    key,
  );
  return {
    version: 1,
    nonce: encodeBase64(nonce),
    ciphertext: encodeBase64(ciphertext),
  };
}
export function validateSealed(value: unknown): Sealed {
  if (!value || typeof value !== "object")
    throw new Error("Invalid encrypted file");
  const e = value as Sealed;
  if (
    e.version !== 1 ||
    typeof e.nonce !== "string" ||
    typeof e.ciphertext !== "string" ||
    e.ciphertext.length > 16000000 ||
    decodeBase64(e.nonce).length !== 24 ||
    decodeBase64(e.ciphertext).length < 16
  )
    throw new Error("Invalid encrypted file");
  return { version: 1, nonce: e.nonce, ciphertext: e.ciphertext };
}
export function unseal(value: unknown, key: Uint8Array): unknown {
  const e = validateSealed(value);
  const plaintext = nacl.secretbox.open(
    decodeBase64(e.ciphertext),
    decodeBase64(e.nonce),
    key,
  );
  if (!plaintext)
    throw new Error(
      "Unable to unlock this book. The key or encrypted file is invalid.",
    );
  return JSON.parse(encodeUTF8(plaintext));
}

const sessionWords =
  "excited sleepy dancing wobbly cheeky sparkling happy bouncy grape mango peach lemon kiwi berry melon coconut ape panda otter koala wombat penguin possum gecko disco picnic sunset sunrise party shuffle wiggle wobble".split(
    " ",
  );
/** Human-readable label bound to the QR's random key; not an access password. */
export function invitationWords(key: Uint8Array) {
  if (key.length !== 32) throw new Error("Invalid sharing key");
  return Array.from(
    nacl.hash(key).slice(0, 6),
    (b) => sessionWords[b % sessionWords.length],
  ).join(" ");
}
