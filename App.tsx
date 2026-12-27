import React, { useEffect, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { loadFriends, saveFriends, mergeFriends } from "./src/friendsStorage";
import { FriendsShare } from "./src/FriendsShare";
import { WebsiteImport } from "./src/WebsiteImport";
import {
  editIngredientLines,
  parseEditedIngredientLines,
} from "./shared/websiteImport";
import { type Recipe, scaleIngredients } from "./src/recipes";
import {
  backupFile,
  importBackup,
  loadRecipes,
  removeRecipe,
  saveRecipe,
} from "./src/storage";
const blank = (): Recipe => ({
  id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  title: "",
  category: "Cocktail",
  batchMl: 1000,
  ingredients: [],
  method: "",
  notes: "",
  favourite: false,
});
const error = (e: unknown) =>
  Alert.alert(
    "Something needs attention",
    e instanceof Error ? e.message : "Please try again.",
  );
function Button({
  title,
  onPress,
  muted = false,
}: {
  title: string;
  onPress: () => void;
  muted?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[s.button, muted && s.muted]}
    >
      <Text style={s.buttonText}>{title}</Text>
    </Pressable>
  );
}
function Field({
  label,
  value,
  onChange,
  multiline = false,
  numeric = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  numeric?: boolean;
}) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        keyboardType={numeric ? "decimal-pad" : "default"}
        placeholderTextColor="#a3a6bc"
        style={[
          s.input,
          multiline && { minHeight: 95, textAlignVertical: "top" },
        ]}
      />
    </View>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Book />
    </SafeAreaProvider>
  );
}
function Book() {
  const [personalRecipes, setRecipes] = useState<Recipe[]>([]),
    [ready, setReady] = useState(false),
    [query, setQuery] = useState(""),
    [onlyFavourites, setOnlyFavourites] = useState(false);
  const [selected, setSelected] = useState<Recipe | null>(null),
    [draft, setDraft] = useState<Recipe | null>(null),
    [ingredientsText, setIngredientsText] = useState(""),
    [batch, setBatch] = useState("1000"),
    [target, setTarget] = useState("1000"),
    [busy, setBusy] = useState(false);
  const [friends, setFriends] = useState<Recipe[]>([]),
    [scope, setScope] = useState<"personal" | "friends">("personal"),
    [sharing, setSharing] = useState(false),
    [websiteImport, setWebsiteImport] = useState(false);
  const recipes = scope === "friends" ? friends : personalRecipes;
  const refresh = async () => {
    const [personal, shared] = await Promise.all([
      loadRecipes(),
      loadFriends(),
    ]);
    setRecipes(personal);
    setFriends(shared);
  };
  const persist = async (r: Recipe) => {
    if (scope === "friends")
      await saveFriends([...friends.filter((x) => x.id !== r.id), r]);
    else saveRecipe(r);
  };
  async function pickPhoto() {
    if (!draft) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });
      if (result.canceled) return;
      const photo = await ImageManipulator.manipulateAsync(
        result.assets[0].uri,
        [{ resize: { width: 1000 } }],
        {
          compress: 0.65,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        },
      );
      if (!photo.base64 || photo.base64.length > 1400000)
        throw new Error(
          "Choose a smaller photo (maximum 1 MB after compression).",
        );
      setDraft({ ...draft, image: "data:image/jpeg;base64," + photo.base64 });
    } catch (e) {
      error(e);
    }
  }
  async function importFriends(incoming: Recipe[]) {
    const merged = mergeFriends(await loadFriends(), incoming);
    await saveFriends(merged.recipes);
    await refresh();
    return `${merged.added} recipes added; ${merged.conflicts} different versions kept as shared copies.`;
  }
  useEffect(() => {
    refresh()
      .then(() => setReady(true))
      .catch(error);
  }, []);
  function edit(r: Recipe) {
    setSelected(null);
    setDraft({ ...r });
    setBatch(r.batchMl > 0 ? String(r.batchMl) : "");
    setIngredientsText(editIngredientLines(r.ingredients));
  }
  async function save() {
    if (!draft) return;
    try {
      const ingredients = parseEditedIngredientLines(ingredientsText);
      await persist({ ...draft, batchMl: Number(batch), ingredients });
      await refresh();
      setDraft(null);
    } catch (e) {
      error(e);
    }
  }
  async function backup() {
    try {
      const file = backupFile(recipes);
      if (!(await Sharing.isAvailableAsync()))
        throw new Error("File sharing is unavailable on this device");
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/json",
        UTI: "public.json",
        dialogTitle: "Save your Slushbook backup",
      });
    } catch (e) {
      error(e);
    }
  }
  async function restore() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/plain"],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const incoming = await importBackup(result.assets[0].uri);
      const existing = new Set(recipes.map((r) => r.id));
      const additions = incoming.filter((r) => !existing.has(r.id));
      Alert.alert(
        "Import backup?",
        `Add ${additions.length} recipes. Existing recipes will be kept.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Import",
            onPress: () => {
              setBusy(true);
              try {
                for (const r of additions) saveRecipe(r);
                refresh().catch(error);
              } catch (e) {
                error(e);
              } finally {
                setBusy(false);
              }
            },
          },
        ],
      );
    } catch (e) {
      error(e);
    }
  }
  const filtered = recipes.filter(
    (r) =>
      (!onlyFavourites || r.favourite) &&
      `${r.title} ${r.category} ${r.ingredients.map((i) => i.name).join(" ")}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  let scaled = selected?.ingredients ?? [];
  try {
    if (selected) scaled = scaleIngredients(selected, Number(target));
  } catch {}
  return (
    <SafeAreaView style={s.page}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={s.eyebrow}>YOUR OWN LITTLE DRINKS BOOK</Text>
          <Text style={s.logo}>
            slushbook<Text style={{ color: "#b4f77d" }}>.</Text>
          </Text>
          {!draft && !selected && (
            <View style={s.row}>
              <Button
                title={scope === "personal" ? "● My book" : "My book"}
                muted={scope !== "personal"}
                onPress={() => setScope("personal")}
              />
              <Button
                title={
                  scope === "friends" ? "● Friends’ Book" : "Friends’ Book"
                }
                muted={scope !== "friends"}
                onPress={() => setScope("friends")}
              />
            </View>
          )}
          {sharing && (
            <FriendsShare
              recipes={friends}
              onImport={importFriends}
              onClose={() => setSharing(false)}
            />
          )}
          {websiteImport && (
            <WebsiteImport
              initialBook={scope}
              onClose={() => setWebsiteImport(false)}
              onReview={(recipe, book) => {
                setScope(book);
                setWebsiteImport(false);
                edit(recipe);
              }}
            />
          )}
          {draft ? (
            <>
              <Text style={s.heading}>Mix something good.</Text>
              {!!draft.sourceUrl && (
                <Text style={s.secondary}>
                  Imported recipe — check the batch volume and ingredients
                  before saving. Ingredients marked ? stay as written when
                  scaling.
                </Text>
              )}
              {!!draft.image && (
                <Image source={{ uri: draft.image }} style={s.photo} />
              )}
              <Button
                title={draft.image ? "Change photo" : "Add a photo"}
                muted
                onPress={pickPhoto}
              />
              {!!draft.image && (
                <Button
                  title="Remove photo"
                  muted
                  onPress={() => {
                    const { image, ...rest } = draft;
                    setDraft(rest);
                  }}
                />
              )}
              <Field
                label="Recipe name"
                value={draft.title}
                onChange={(title) => setDraft({ ...draft, title })}
              />
              <Field
                label="Category (Cocktail, Mocktail, Coffee…)"
                value={draft.category}
                onChange={(category) => setDraft({ ...draft, category })}
              />
              <Field
                label="Original batch volume (ml)"
                value={batch}
                onChange={setBatch}
                numeric
              />
              <Field
                label="Ingredients — quantity | unit | ingredient (? keeps it as written)"
                value={ingredientsText}
                onChange={setIngredientsText}
                multiline
              />
              <Field
                label="Method"
                value={draft.method}
                onChange={(method) => setDraft({ ...draft, method })}
                multiline
              />
              <Field
                label="Notes / machine setting"
                value={draft.notes}
                onChange={(notes) => setDraft({ ...draft, notes })}
                multiline
              />
              <Button title="Save recipe" onPress={save} />
              <Button title="Cancel" muted onPress={() => setDraft(null)} />
            </>
          ) : selected ? (
            <>
              <Button
                title="← Your collection"
                muted
                onPress={() => setSelected(null)}
              />
              <Text style={s.eyebrow}>{selected.category.toUpperCase()}</Text>
              <Text style={s.heading}>{selected.title}</Text>
              {!!selected.image && (
                <Image source={{ uri: selected.image }} style={s.photo} />
              )}{" "}
              <Text style={s.secondary}>
                Original batch · {selected.batchMl} ml
              </Text>
              <Field
                label="Make a batch of (ml)"
                value={target}
                onChange={setTarget}
                numeric
              />
              {(!Number.isFinite(Number(target)) || Number(target) <= 0) && (
                <Text style={s.secondary}>
                  Enter a positive volume to scale the ingredients.
                </Text>
              )}
              <Text style={s.section}>Ingredients</Text>
              {scaled.map((i, n) => (
                <Text key={n} style={s.ingredient}>
                  {i.unscaled ? i.name : `${i.amount} ${i.unit} · ${i.name}`}
                </Text>
              ))}
              {selected.ingredients.some((i) => i.unscaled) && (
                <Text style={s.secondary}>
                  Some ingredients are kept as written and don’t scale
                  automatically.
                </Text>
              )}
              {!!selected.sourceUrl && (
                <Button
                  title="View source recipe"
                  muted
                  onPress={() => {
                    Linking.openURL(selected.sourceUrl!).catch(error);
                  }}
                />
              )}
              <Text style={s.section}>Method</Text>
              <Text style={s.body}>
                {selected.method || "No method added."}
              </Text>
              {!!selected.notes && (
                <>
                  <Text style={s.section}>Your notes</Text>
                  <Text style={s.body}>{selected.notes}</Text>
                </>
              )}
              <Text style={s.secondary}>
                Scaling changes quantities only. Follow your machine’s fill,
                sugar and alcohol guidelines.
              </Text>
              <Button
                title={
                  selected.favourite ? "★ Remove favourite" : "☆ Favourite"
                }
                muted
                onPress={async () => {
                  try {
                    const r = { ...selected, favourite: !selected.favourite };
                    await persist(r);
                    await refresh();
                    setSelected(r);
                  } catch (e) {
                    error(e);
                  }
                }}
              />
              {scope === "personal" && (
                <Button
                  title="Add to Friends’ Book"
                  muted
                  onPress={async () => {
                    try {
                      await importFriends([selected]);
                      Alert.alert(
                        "Added to Friends’ Book",
                        "It will be included when you choose nearby sharing.",
                      );
                    } catch (e) {
                      error(e);
                    }
                  }}
                />
              )}
              <Button title="Edit recipe" onPress={() => edit(selected)} />
              <Button
                title="Delete recipe"
                muted
                onPress={() =>
                  Alert.alert("Delete recipe?", selected.title, [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Delete",
                      style: "destructive",
                      onPress: async () => {
                        try {
                          if (scope === "friends")
                            await saveFriends(
                              friends.filter((r) => r.id !== selected.id),
                            );
                          else removeRecipe(selected.id);
                          await refresh();
                          setSelected(null);
                        } catch (e) {
                          error(e);
                        }
                      },
                    },
                  ])
                }
              />
            </>
          ) : (
            <>
              <Text style={s.heading}>
                {scope === "friends"
                  ? "Better drinks, together."
                  : "Good drinks. Your way."}
              </Text>
              <Text style={s.secondary}>
                {scope === "friends"
                  ? "Your shared collection, encrypted on this phone. Share nearby when both apps are open."
                  : "Cocktails, mocktails and frozen favourites. Saved on this phone."}
              </Text>
              {scope === "friends" && (
                <Button
                  title="Share or receive nearby"
                  onPress={() => setSharing(true)}
                />
              )}{" "}
              {!ready ? (
                <>
                  <Text style={s.body}>Opening your recipe files…</Text>
                  <Button
                    title="Retry loading"
                    onPress={() =>
                      refresh()
                        .then(() => setReady(true))
                        .catch(error)
                    }
                  />
                </>
              ) : (
                <>
                  <Field
                    label="Search recipes or ingredients"
                    value={query}
                    onChange={setQuery}
                  />
                  <View style={s.row}>
                    <Button
                      title="+ New recipe"
                      onPress={() => edit(blank())}
                    />
                    <Button
                      title={onlyFavourites ? "★ Favourites" : "All recipes"}
                      muted
                      onPress={() => setOnlyFavourites(!onlyFavourites)}
                    />
                  </View>
                  <Button
                    title="Import from website"
                    muted
                    onPress={() => setWebsiteImport(true)}
                  />
                  <Text style={s.section}>
                    {filtered.length}{" "}
                    {filtered.length === 1 ? "recipe" : "recipes"}
                  </Text>
                  {filtered.map((r) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${r.title}`}
                      key={r.id}
                      style={s.card}
                      onPress={() => {
                        setSelected(r);
                        setTarget(String(r.batchMl));
                      }}
                    >
                      <Text style={s.eyebrow}>
                        {r.category.toUpperCase()} {r.favourite ? "★" : ""}
                      </Text>
                      {!!r.image && (
                        <Image source={{ uri: r.image }} style={s.photo} />
                      )}
                      <Text style={s.cardTitle}>{r.title}</Text>
                      <Text style={s.secondary}>
                        {r.batchMl} ml · {r.ingredients.length} ingredients →
                      </Text>
                    </Pressable>
                  ))}
                  {!filtered.length && (
                    <View style={s.card}>
                      <Text style={s.cardTitle}>
                        {recipes.length
                          ? "No matches yet."
                          : "Your next favourite starts here."}
                      </Text>
                      <Text style={s.body}>
                        {recipes.length
                          ? "Try another search or switch the favourites filter."
                          : "Add your first drink recipe, then adjust the batch whenever you need it."}
                      </Text>
                    </View>
                  )}
                  <View style={s.divider} />
                  <Text style={s.section}>Keep your collection yours.</Text>
                  {scope === "friends" ? (
                    <Text style={s.secondary}>
                      Friends’ Book is encrypted locally. Keep a copy on a
                      trusted friend’s phone before uninstalling or changing
                      devices. Your key is stored separately in your phone’s
                      secure storage.
                    </Text>
                  ) : (
                    <>
                      <Text style={s.secondary}>
                        Recipes are local JSON files. Export a backup before
                        uninstalling or changing phones. Imports add new recipes
                        and keep existing ones.
                      </Text>
                      <Button title="Export backup" muted onPress={backup} />
                      <Button
                        title={busy ? "Importing…" : "Import backup"}
                        muted
                        onPress={() => {
                          if (!busy) restore();
                        }}
                      />
                    </>
                  )}
                </>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  photo: { width: "100%", height: 190, borderRadius: 12, marginBottom: 16 },
  page: { flex: 1, backgroundColor: "#101321" },
  content: {
    padding: 24,
    paddingBottom: 50,
    maxWidth: 700,
    width: "100%",
    alignSelf: "center",
  },
  eyebrow: {
    color: "#b4f77d",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  logo: {
    fontSize: 44,
    fontWeight: "900",
    color: "#fff",
    letterSpacing: -2,
    marginBottom: 32,
  },
  heading: { fontSize: 29, fontWeight: "800", color: "#fff", marginBottom: 12 },
  secondary: {
    fontSize: 14,
    color: "#afb4ca",
    lineHeight: 22,
    marginBottom: 14,
  },
  body: { fontSize: 16, color: "#e4e5ef", lineHeight: 25, marginBottom: 20 },
  section: {
    fontSize: 19,
    fontWeight: "700",
    color: "#fff",
    marginTop: 16,
    marginBottom: 14,
  },
  field: { marginBottom: 16 },
  label: { color: "#c9cce0", fontSize: 13, marginBottom: 8 },
  input: {
    backgroundColor: "#202538",
    borderColor: "#39415b",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    color: "#fff",
    fontSize: 16,
  },
  button: {
    backgroundColor: "#b4f77d",
    padding: 14,
    borderRadius: 12,
    marginBottom: 10,
    alignItems: "center",
  },
  muted: { backgroundColor: "#a9b6d1" },
  buttonText: { fontWeight: "700", fontSize: 15, color: "#101321" },
  row: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  card: {
    backgroundColor: "#202538",
    padding: 22,
    borderRadius: 18,
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 23,
    fontWeight: "700",
    color: "#fff",
    marginBottom: 12,
  },
  ingredient: {
    fontSize: 17,
    lineHeight: 27,
    color: "#e4e5ef",
    paddingVertical: 7,
  },
  divider: { height: 1, backgroundColor: "#39415b", marginVertical: 20 },
});
