import TcpSocket from "react-native-tcp-socket";
import * as Network from "expo-network";
import * as Crypto from "expo-crypto";
import {
  configureRandomBytes,
  newBookKey,
  encodeBase64,
  invitationWords,
} from "../shared/friendsCrypto";
import { isPrivateIPv4, parseInvite } from "../shared/nearbyProtocol";
import {
  offerBook,
  receiveBook,
  type TcpLike,
} from "../shared/nearbyTransport";
import { type Recipe } from "./recipes";
configureRandomBytes((bytes) => Crypto.getRandomValues(bytes));
const tcp = TcpSocket as unknown as TcpLike;
export async function shareNearby(
  recipes: Recipe[],
  onStatus: (s: string) => void,
) {
  const host = await Network.getIpAddressAsync();
  if (!isPrivateIPv4(host))
    throw new Error("Connect both phones to the same Wi-Fi or hotspot first.");
  const random = Crypto.getRandomBytes(32),
    token = Array.from(random.slice(0, 32), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  const key = newBookKey();
  const label = invitationWords(key);
  return offerBook(
    tcp,
    recipes,
    {
      app: "slushbook",
      version: 1,
      host,
      token,
      key: encodeBase64(key),
      words: label,
      expiresAt: Date.now() + 120000,
    },
    onStatus,
  );
}
export function receiveNearby(text: string) {
  return receiveBook(tcp, parseInvite(text));
}
