import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { randomFillSync, createHash } from "node:crypto";
import {
  invitationWords,
  configureRandomBytes,
  newBookKey,
  encodeBase64,
  decodeBase64,
} from "../shared/friendsCrypto.ts";
import {
  encryptSnapshot,
  decryptSnapshot,
  mergeBooks,
  parseInvite,
  isPrivateIPv4,
  LineReader,
} from "../shared/nearbyProtocol.ts";
import {
  offerBook,
  receiveBook,
  type TcpLike,
} from "../shared/nearbyTransport.ts";
configureRandomBytes((bytes) => randomFillSync(bytes));
const recipe = {
  id: "test-1",
  title: "Mango fizz",
  category: "Mocktail",
  batchMl: 1000,
  ingredients: [{ name: "Mango juice", amount: 700, unit: "ml" }],
  method: "Mix",
  notes: "Chill first",
  favourite: false,
  image: "data:image/jpeg;base64,/9j/2Q==",
};
const suffix = (text: string) =>
  createHash("sha256").update(text).digest("hex").slice(0, 24);
test("encrypted book round-trip preserves recipes and image bytes without plaintext in the envelope", () => {
  const key = newBookKey(),
    sealed = encryptSnapshot([recipe], key);
  assert.deepEqual(decryptSnapshot(sealed, key).recipes, [recipe]);
  assert.ok(!JSON.stringify(sealed).includes("Mango"));
});
test("refuses a wrong book key or modified encrypted file", () => {
  const key = newBookKey(),
    sealed = encryptSnapshot([recipe], key);
  assert.throws(() => decryptSnapshot(sealed, newBookKey()));
  const bytes = decodeBase64(sealed.ciphertext);
  bytes[0] ^= 1;
  assert.throws(() =>
    decryptSnapshot({ ...sealed, ciphertext: encodeBase64(bytes) }, key),
  );
});
test("merge retains local edits, preserves incoming conflict copy, and does not duplicate repeat imports", () => {
  const changed = { ...recipe, notes: "Different machine setting" };
  const result = mergeBooks([recipe], [changed], suffix);
  assert.equal(result.conflicts, 1);
  assert.equal(result.recipes.length, 2);
  assert.equal(result.recipes[0].notes, "Chill first");
  assert.equal(result.recipes[1].notes, changed.notes);
  assert.equal(mergeBooks(result.recipes, [changed], suffix).recipes.length, 2);
  assert.equal(
    mergeBooks([recipe], [{ ...recipe, favourite: true }], suffix).recipes
      .length,
    1,
  );
});
test("new contributions merge in both directions while omissions never delete recipes", () => {
  const second = { ...recipe, id: "second", title: "Lime fizz" };
  const a = mergeBooks([recipe], [second], suffix),
    b = mergeBooks([second], a.recipes, suffix);
  assert.equal(a.added, 1);
  assert.equal(b.added, 1);
  assert.equal(b.recipes.length, 2);
  assert.equal(mergeBooks(b.recipes, [], suffix).recipes.length, 2);
});
test("invitations reject expired, public-network, invalid-port and oversized inputs", () => {
  const now = Date.now(),
    invite = {
      app: "slushbook",
      version: 1,
      host: "192.168.1.5",
      port: 20000,
      token: "a".repeat(64),
      key: encodeBase64(newBookKey()),
      words: "happy grape ape dancing disco mango",
      expiresAt: now + 120000,
    };
  invite.words = invitationWords(decodeBase64(invite.key));
  assert.equal(parseInvite(JSON.stringify(invite), now).host, invite.host);
  for (const patch of [
    { host: "8.8.8.8" },
    { host: "010.0.0.1" },
    { host: "127.0.0.1" },
    { port: 80 },
    { expiresAt: now - 1 },
    { key: "oops" },
  ])
    assert.throws(() =>
      parseInvite(JSON.stringify({ ...invite, ...patch }), now),
    );
  assert.throws(() => parseInvite("x".repeat(2001), now));
});
test("frame parser handles fragmented frames and refuses oversized messages", () => {
  const reader = new LineReader(100);
  assert.deepEqual(reader.push('{"hello":'), []);
  assert.deepEqual(reader.push("true}\n"), ['{"hello":true}']);
  assert.throws(() => reader.push("x".repeat(101)));
});
test("actual TCP transfer carries an encrypted book and completes with images", async (t) => {
  // Loopback tests the real transport without requiring LAN interface discovery.
  const host = "127.0.0.1";
  const tcp = net as unknown as TcpLike;
  const session = await offerBook(
    tcp,
    [recipe],
    {
      app: "slushbook",
      version: 1,
      host,
      token: "b".repeat(64),
      key: encodeBase64(newBookKey()),
      words: "happy grape ape dancing disco mango",
      expiresAt: Date.now() + 120000,
    },
    () => {},
  );
  try {
    const transfer = receiveBook(tcp, session.invite);
    assert.deepEqual(await transfer.result, [recipe]);
  } finally {
    session.stop();
  }
});
test("cancelling a pending receiver rejects cleanly", async () => {
  const server = net.createServer((socket) => socket.on("error", () => {}));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as net.AddressInfo;
  const invite = {
    app: "slushbook" as const,
    version: 1 as const,
    host: "127.0.0.1",
    port: address.port,
    token: "a".repeat(64),
    key: encodeBase64(newBookKey()),
    words: "happy grape ape dancing disco mango",
    expiresAt: Date.now() + 120000,
  };
  const transfer = receiveBook(net as unknown as TcpLike, invite);
  transfer.cancel();
  await assert.rejects(transfer.result, /cancelled/);
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test("an incorrect session token cannot consume a valid nearby share", async () => {
  const tcp = net as unknown as TcpLike;
  const session = await offerBook(
    tcp,
    [recipe],
    {
      app: "slushbook",
      version: 1,
      host: "127.0.0.1",
      token: "c".repeat(64),
      key: encodeBase64(newBookKey()),
      words: "happy grape ape dancing disco mango",
      expiresAt: Date.now() + 120000,
    },
    () => {},
  );
  try {
    await assert.rejects(
      receiveBook(tcp, { ...session.invite, token: "d".repeat(64) }).result,
      /interrupted/,
    );
    assert.deepEqual(await receiveBook(tcp, session.invite).result, [recipe]);
  } finally {
    session.stop();
  }
});
test("a multi-chunk photo snapshot transfers without truncation", async () => {
  const large = {
    ...recipe,
    image: "data:image/jpeg;base64,/9j/" + "A".repeat(700000) + "==",
  };
  const session = await offerBook(
    net as unknown as TcpLike,
    [large],
    {
      app: "slushbook",
      version: 1,
      host: "127.0.0.1",
      token: "e".repeat(64),
      key: encodeBase64(newBookKey()),
      words: "happy grape ape dancing disco mango",
      expiresAt: Date.now() + 120000,
    },
    () => {},
  );
  try {
    assert.deepEqual(
      await receiveBook(net as unknown as TcpLike, session.invite).result,
      [large],
    );
  } finally {
    session.stop();
  }
});
test("an interrupted snapshot rejects rather than importing a partial book", async () => {
  const server = net.createServer((socket) => {
    socket.on("error", () => {});
    socket.on("data", () => socket.end('{"version":1,"ciphertext":'));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as net.AddressInfo;
  try {
    await assert.rejects(
      receiveBook(net as unknown as TcpLike, {
        app: "slushbook",
        version: 1,
        host: "127.0.0.1",
        port: address.port,
        token: "f".repeat(64),
        key: encodeBase64(newBookKey()),
        words: "happy grape ape dancing disco mango",
        expiresAt: Date.now() + 120000,
      }).result,
      /interrupted/,
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
