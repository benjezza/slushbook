import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type Recipe } from "./recipes";
import { type WebsiteRecipe } from "../shared/websiteImport";
import {
  importWebsite,
  importWebsitePhoto,
  websiteDraft,
} from "./websiteImport";
export function WebsiteImport({
  initialBook,
  onReview,
  onClose,
}: {
  initialBook: "personal" | "friends";
  onReview: (recipe: Recipe, book: "personal" | "friends") => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(""),
    [options, setOptions] = useState<WebsiteRecipe[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [photo, setPhoto] = useState(true),
    [book, setBook] = useState(initialBook);
  const controller = useRef<AbortController | null>(null),
    alive = useRef(true),
    locked = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);
  function cancel() {
    controller.current?.abort();
    onClose();
  }
  async function load() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage("Reading the recipe webpage…");
    setOptions([]);
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    try {
      const recipes = await importWebsite(url, request.signal);
      if (alive.current) {
        setOptions(recipes);
        setMessage(
          recipes.length > 1
            ? "Choose one recipe or batch size below."
            : "Recipe found. Review it before saving.",
        );
      }
    } catch (e) {
      if (alive.current)
        setMessage(
          e instanceof Error ? e.message : "Could not import this webpage.",
        );
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function review(option: WebsiteRecipe) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    const request = new AbortController();
    controller.current = request;
    try {
      const draft = websiteDraft(option);
      if (photo && option.imageUrl) {
        setMessage("Preparing the recipe photo…");
        try {
          draft.image = await importWebsitePhoto(
            option.imageUrl,
            request.signal,
          );
        } catch (e) {
          if (request.signal.aborted) return;
          draft.notes +=
            "\n\nThe website photo could not be imported. You can add a photo manually.";
        }
      }
      if (alive.current && !request.signal.aborted) onReview(draft, book);
    } catch (e) {
      if (alive.current)
        setMessage(
          e instanceof Error ? e.message : "Could not prepare this recipe.",
        );
    } finally {
      locked.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <Modal animationType="slide" onRequestClose={cancel}>
      <SafeAreaView style={s.page}>
        <ScrollView
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={s.heading}>Import from a website</Text>
          <Text style={s.body}>
            Paste a direct recipe link. You’ll review the ingredients, batch
            volume and method before anything is saved.
          </Text>
          <Text style={s.label}>Recipe website link</Text>
          <TextInput
            accessibilityLabel="Recipe website link"
            placeholder="https://…"
            placeholderTextColor="#a3a6bc"
            value={url}
            onChangeText={(v) => {
              setUrl(v);
              setOptions([]);
              setMessage("");
            }}
            editable={!busy}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            maxLength={4000}
            style={s.input}
          />
          <Action
            label="Find recipe"
            onPress={load}
            disabled={busy || !url.trim()}
          />
          <Text style={s.label}>Save to</Text>
          <View style={s.row}>
            <Action
              label={book === "personal" ? "● My book" : "My book"}
              onPress={() => setBook("personal")}
              disabled={busy}
            />
            <Action
              label={book === "friends" ? "● Friends’ Book" : "Friends’ Book"}
              onPress={() => setBook("friends")}
              disabled={busy}
            />
          </View>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: photo, disabled: busy }}
            onPress={() => {
              if (!busy) setPhoto(!photo);
            }}
            style={s.check}
          >
            <Text style={s.body}>
              {photo ? "☑" : "☐"} Include the recipe photo when available
            </Text>
          </Pressable>
          {busy && (
            <ActivityIndicator
              color="#b4f77d"
              accessibilityLabel="Importing recipe"
            />
          )}
          <Text accessibilityLiveRegion="polite" style={s.body}>
            {message}
          </Text>
          {options.map((option, index) => (
            <View style={s.card} key={index}>
              <Text style={s.title}>{option.title}</Text>
              <Text style={s.batch}>{option.label}</Text>
              <Text style={s.body}>
                {option.ingredients.length} ingredients
              </Text>
              {option.ingredients.slice(0, 6).map((ingredient, n) => (
                <Text key={n} style={s.ingredient}>
                  • {ingredient}
                </Text>
              ))}
              {option.ingredients.length > 6 && (
                <Text style={s.body}>
                  …and {option.ingredients.length - 6} more
                </Text>
              )}
              <Text numberOfLines={4} style={s.body}>
                {option.method}
              </Text>
              <Action
                label="Review this recipe"
                onPress={() => review(option)}
                disabled={busy}
              />
            </View>
          ))}
          <Text style={s.small}>
            The page is read directly by your phone. No account, AI service or
            server is used. Some sites require a login or block imports; those
            recipes can still be entered manually.
          </Text>
          <Action label={busy ? "Cancel import" : "Close"} onPress={cancel} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
function Action({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[s.button, disabled && { opacity: 0.45 }]}
    >
      <Text style={s.buttonText}>{label}</Text>
    </Pressable>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#101321" },
  content: { padding: 24, maxWidth: 700, width: "100%", alignSelf: "center" },
  heading: { fontSize: 29, fontWeight: "800", color: "#fff", marginBottom: 16 },
  title: { fontSize: 22, fontWeight: "700", color: "#fff", marginBottom: 10 },
  body: { fontSize: 15, lineHeight: 23, color: "#c9cce0", marginBottom: 14 },
  small: { fontSize: 13, lineHeight: 21, color: "#afb4ca", marginVertical: 16 },
  label: { color: "#c9cce0", fontSize: 14, marginBottom: 8 },
  input: {
    backgroundColor: "#202538",
    borderWidth: 1,
    borderColor: "#39415b",
    color: "#fff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    fontSize: 16,
  },
  button: {
    backgroundColor: "#b4f77d",
    borderRadius: 12,
    padding: 15,
    marginBottom: 12,
  },
  buttonText: { fontWeight: "700", color: "#101321", textAlign: "center" },
  row: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  check: { paddingVertical: 8 },
  card: {
    backgroundColor: "#202538",
    padding: 20,
    borderRadius: 16,
    marginBottom: 18,
  },
  batch: { color: "#b4f77d", fontWeight: "700", marginBottom: 12 },
  ingredient: {
    fontSize: 15,
    lineHeight: 23,
    color: "#e4e5ef",
    marginBottom: 6,
  },
});
