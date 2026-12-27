import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import QRCode from "react-native-qrcode-svg";
import { type Recipe } from "./recipes";
import { parseInvite } from "../shared/nearbyProtocol";
import { shareNearby, receiveNearby } from "./nearby";
export function FriendsShare({
  recipes,
  onImport,
  onClose,
}: {
  recipes: Recipe[];
  onImport: (r: Recipe[]) => Promise<string>;
  onClose: () => void;
}) {
  const [invite, setInvite] = useState(""),
    [words, setWords] = useState(""),
    [status, setStatus] = useState(""),
    [manual, setManual] = useState(""),
    [scanning, setScanning] = useState(false),
    [busy, setBusy] = useState(false),
    [permission, requestPermission] = useCameraPermissions();
  const stop = useRef<(() => void) | null>(null),
    locked = useRef(false),
    prompting = useRef(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        stop.current?.();
        stop.current = null;
        setInvite("");
        setStatus("Sharing paused. Keep both apps open to transfer.");
      }
    });
    return () => {
      alive.current = false;
      stop.current?.();
      sub.remove();
    };
  }, []);
  const showError = (e: unknown) => {
    if (alive.current)
      Alert.alert(
        "Nearby sharing",
        e instanceof Error ? e.message : "Please try again.",
      );
  };
  async function offer() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    stop.current?.();
    setInvite("");
    try {
      setStatus("Starting nearby sharing…");
      const session = await shareNearby(recipes, (message) => {
        if (alive.current) {
          setStatus(message);
          if (message.includes("expired")) setInvite("");
        }
      });
      if (!alive.current || AppState.currentState !== "active") {
        session.stop();
        return;
      }
      stop.current = session.stop;
      setInvite(JSON.stringify(session.invite));
      setWords(session.invite.words);
      setStatus(
        "Keep this screen open. This invite expires after two minutes and works once.",
      );
    } catch (e) {
      showError(e);
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function askReceive(text: string) {
    if (locked.current || prompting.current) return;
    prompting.current = true;
    setScanning(false);
    try {
      const parsed = parseInvite(text);
      Alert.alert(
        "Check the sender’s words",
        `Do these match the words on your friend’s phone?\n\n${parsed.words}\n\nThe QR code grants access to their shared snapshot.`,
        [
          {
            text: "Cancel",
            style: "cancel",
            onPress: () => {
              prompting.current = false;
            },
          },
          {
            text: "They match — receive",
            onPress: () => {
              prompting.current = false;
              receive(text);
            },
          },
        ],
      );
    } catch (e) {
      prompting.current = false;
      showError(e);
    }
  }
  async function receive(text: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    stop.current?.();
    setInvite("");
    try {
      setStatus("Receiving encrypted recipes…");
      const transfer = receiveNearby(text);
      stop.current = transfer.cancel;
      const incoming = await transfer.result;
      if (!alive.current) return;
      setStatus(
        `${incoming.length} recipes received. Review before importing.`,
      );
      Alert.alert(
        "Add to Friends’ Book?",
        `Import ${incoming.length} recipes and their photos. Your personal book stays separate. Different versions are kept as shared copies.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Import",
            onPress: async () => {
              try {
                const message = await onImport(incoming);
                if (alive.current) setStatus(message);
              } catch (e) {
                showError(e);
              }
            },
          },
        ],
      );
    } catch (e) {
      showError(e);
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function scan() {
    if (busy) return;
    stop.current?.();
    setInvite("");
    if (!permission?.granted) {
      const p = await requestPermission();
      if (!p.granted) {
        Alert.alert(
          "Camera access needed",
          "Enable camera access in your phone settings, or paste an invitation below.",
        );
        return;
      }
    }
    setScanning(true);
  }
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.page}>
        <ScrollView contentContainerStyle={s.content}>
          <Text style={s.heading}>Friends’ Book</Text>
          <Text style={s.text}>
            Connect both phones to the same Wi-Fi or hotspot. Keep both apps
            open. No external server, database or internet connection is needed.
          </Text>
          <Text style={s.text}>
            Only your Friends’ Book is sent. Private recipes stay on this phone
            unless you add them to it.
          </Text>
          <Action
            label={busy ? "Working…" : "Show a sharing QR code"}
            onPress={offer}
          />
          <Action label="Scan a friend’s QR code" onPress={scan} />
          {!!invite && (
            <View style={s.qr}>
              <QRCode value={invite} size={240} />
              <Text style={s.words}>{words}</Text>
              <Text style={s.darkText}>
                Treat this QR code like a temporary key. Show it only to your
                friend.
              </Text>
            </View>
          )}
          {scanning && (
            <>
              <CameraView
                style={{ height: 300 }}
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={({ data }) => askReceive(data)}
              />
              <Action
                label="Stop scanning"
                onPress={() => setScanning(false)}
              />
            </>
          )}
          <Text style={s.text}>{status}</Text>
          <Text style={s.label}>Or paste the complete nearby invitation</Text>
          <TextInput
            accessibilityLabel="Nearby invitation"
            value={manual}
            onChangeText={setManual}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={2000}
            style={s.input}
          />
          <Action label="Check invitation" onPress={() => askReceive(manual)} />
          <Text style={s.text}>
            Funny words help you recognise the session; the QR contains the
            connection details and a random encryption key. Words alone cannot
            find a phone.
          </Text>
          <Text style={s.text}>
            To send contributions back, swap sender and receiver and create a
            new QR code. Importing adds recipes; it never propagates deletions.
            Favourites remain personal.
          </Text>
          <Action label="Close sharing" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={s.button}>
      <Text style={s.buttonText}>{label}</Text>
    </Pressable>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#101321" },
  content: { padding: 24, maxWidth: 700, width: "100%", alignSelf: "center" },
  heading: { fontSize: 30, fontWeight: "800", color: "#fff", marginBottom: 16 },
  text: { color: "#c9cce0", fontSize: 15, lineHeight: 23, marginBottom: 18 },
  button: {
    backgroundColor: "#b4f77d",
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
  },
  buttonText: { color: "#101321", fontWeight: "700", textAlign: "center" },
  qr: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
    marginBottom: 20,
  },
  words: {
    fontSize: 19,
    fontWeight: "700",
    textAlign: "center",
    color: "#101321",
    marginVertical: 16,
  },
  darkText: { color: "#30344a", textAlign: "center" },
  label: { color: "#c9cce0", marginBottom: 8 },
  input: {
    backgroundColor: "#202538",
    color: "#fff",
    borderWidth: 1,
    borderColor: "#39415b",
    borderRadius: 12,
    minHeight: 100,
    padding: 14,
    marginBottom: 14,
  },
});
