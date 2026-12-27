import {
  LineReader,
  MAX_WIRE,
  decryptSnapshot,
  encryptSnapshot,
  type Invite,
} from "./nearbyProtocol.ts";
import { decodeBase64, type Sealed } from "./friendsCrypto.ts";
import { type Recipe } from "../src/recipes.ts";
// Small transport boundary: production supplies native TCP, tests supply Node TCP.
export interface SocketLike {
  on(event: string, listener: (...args: any[]) => void): unknown;
  write(
    data: string,
    encoding: "utf8",
    callback: (error?: Error) => void,
  ): unknown;
  end(data?: string): unknown;
  destroy(): unknown;
  setTimeout(ms: number, callback: () => void): unknown;
}
export interface ServerLike {
  on(event: string, listener: (...args: any[]) => void): unknown;
  listen(
    options: { host: string; port: number },
    callback: () => void,
  ): unknown;
  address(): { port: number } | null;
  close(): unknown;
}
export interface TcpLike {
  createServer(callback: (socket: SocketLike) => void): ServerLike;
  createConnection(
    options: { host: string; port: number; connectTimeout: number },
    callback: () => void,
  ): SocketLike;
}
export async function offerBook(
  tcp: TcpLike,
  recipes: Recipe[],
  invitation: Omit<Invite, "port">,
  onStatus: (s: string) => void,
) {
  const key = decodeBase64(invitation.key),
    payload = JSON.stringify(encryptSnapshot(recipes, key)) + "\n";
  if (payload.length > MAX_WIRE)
    throw new Error(
      "This book is too large to share. Remove some images or recipes.",
    );
  let used = false,
    closed = false,
    accepting = true,
    attempts = 0;
  const clients = new Set<SocketLike>();
  let timer: ReturnType<typeof setTimeout>;
  const stop = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    for (const c of clients) c.destroy();
    if (accepting) {
      accepting = false;
      server.close();
    }
  };
  const server = tcp.createServer((socket) => {
    if (closed || used || ++attempts > 12 || clients.size >= 3) {
      socket.destroy();
      return;
    }
    clients.add(socket);
    const reader = new LineReader(2048);
    let authenticated = false;
    socket.setTimeout(10000, () => socket.destroy());
    socket.on("close", () => {
      clients.delete(socket);
      if (authenticated) stop();
    });
    socket.on("error", () => socket.destroy());
    socket.on("data", (chunk: { toString(): string }) => {
      try {
        if (authenticated) return;
        const lines = reader.push(chunk.toString());
        if (!lines.length) return;
        const hello = JSON.parse(lines[0]);
        if (
          hello.token !== invitation.token ||
          hello.type !== "receive" ||
          Date.now() > invitation.expiresAt ||
          used
        ) {
          socket.destroy();
          return;
        }
        authenticated = true;
        used = true;
        accepting = false;
        server.close();
        for (const c of clients) if (c !== socket) c.destroy();
        onStatus("Sending encrypted book…");
        // Write bounded chunks rather than one large native bridge message.
        let offset = 0;
        const next = () => {
          if (closed) return;
          if (offset >= payload.length) {
            socket.end();
            onStatus("Book sent. Ask your friend to confirm the import.");
            return;
          }
          const piece = payload.slice(offset, offset + 32768);
          offset += piece.length;
          socket.write(piece, "utf8", (error) => {
            if (error) {
              onStatus("Transfer interrupted. Create a new invite to retry.");
              stop();
            } else next();
          });
        };
        next();
      } catch {
        socket.destroy();
      }
    });
  });
  return await new Promise<{ invite: Invite; stop: () => void }>(
    (resolve, reject) => {
      let listening = false;
      server.on("error", (e: Error) => {
        if (!listening) reject(e);
        else onStatus("Nearby sharing stopped. Please try again.");
        stop();
      });
      timer = setTimeout(
        () => {
          onStatus("Invite expired. Create another when you are ready.");
          stop();
        },
        Math.max(1, invitation.expiresAt - Date.now()),
      );
      server.listen({ host: invitation.host, port: 0 }, () => {
        listening = true;
        const port = server.address()?.port;
        if (!port) {
          stop();
          reject(new Error("Could not start nearby sharing"));
          return;
        }
        resolve({ invite: { ...invitation, port }, stop });
      });
    },
  );
}
export function receiveBook(
  tcp: TcpLike,
  invite: Invite,
): { result: Promise<Recipe[]>; cancel: () => void } {
  let socket: SocketLike | undefined,
    finished = false,
    rejectResult: (e: Error) => void = () => {};
  const result = new Promise<Recipe[]>((resolve, reject) => {
    rejectResult = reject;
    const reader = new LineReader();
    const fail = (e: Error) => {
      if (finished) return;
      finished = true;
      socket?.destroy();
      reject(e);
    };
    socket = tcp.createConnection(
      { host: invite.host, port: invite.port, connectTimeout: 10000 },
      () => {
        socket!.write(
          JSON.stringify({ type: "receive", token: invite.token }) + "\n",
          "utf8",
          (e) => {
            if (e) fail(e);
          },
        );
      },
    );
    socket.setTimeout(20000, () =>
      fail(
        new Error(
          "Transfer timed out. Keep both phones open on the same Wi-Fi.",
        ),
      ),
    );
    socket.on("error", fail);
    socket.on("close", () => {
      if (!finished)
        fail(new Error("Transfer interrupted. Ask for a new invite."));
    });
    socket.on("data", (chunk: { toString(): string }) => {
      if (finished) return;
      try {
        const lines = reader.push(chunk.toString());
        if (!lines.length) return;
        const sealed = JSON.parse(lines[0]) as Sealed;
        const book = decryptSnapshot(sealed, decodeBase64(invite.key));
        finished = true;
        socket?.destroy();
        resolve(book.recipes);
      } catch (e) {
        fail(e instanceof Error ? e : new Error("Invalid shared book"));
      }
    });
  });
  return {
    result,
    cancel() {
      if (finished) return;
      finished = true;
      socket?.destroy();
      rejectResult(new Error("Transfer cancelled"));
    },
  };
}
