import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import type { RootStackParamList } from "../../App";
import { getCollection } from "../api/client";
import type { Collection } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { ActionButton } from "../components/ActionButton";
import { Screen } from "../components/Screen";
import { localizedText } from "../i18n";
import { colors } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Home">;

export function HomeScreen({ navigation }: Props) {
  const { endSession, guestId, language, session, storyName } = useAuth();
  const text = (english: string, romanian: string) =>
    localizedText(language, english, romanian);
  const [collection, setCollection] = useState<Collection | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);

  const loadProgress = useCallback(async () => {
    setProgressError(null);
    try {
      setCollection(await getCollection());
    } catch (error) {
      setProgressError(error instanceof Error ? error.message : "Could not load your progress.");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProgress();
    }, [loadProgress]),
  );

  async function leave() {
    try {
      await endSession();
      navigation.reset({ index: 0, routes: [{ name: "Entry" }] });
    } catch (error) {
      Alert.alert(
        text("Could not sign out", "Deconectarea a eșuat"),
        error instanceof Error ? error.message : "Please try again.",
      );
    }
  }

  const firstName = storyName ?? session?.user.email?.split("@")[0];
  const storiesFinished = collection?.stories.filter((story) => story.completed).length ?? 0;
  const progressPercent = Math.round((collection?.progress ?? 0) * 100);
  const featuredStory = collection?.stories[0];

  return (
    <Screen>
      <View style={styles.topBar}>
        <View style={styles.brand}>
          <Text style={styles.brandIcon}>🧭</Text>
          <View>
            <Text style={styles.brandTitle}>TIMIȘOARA</Text>
            <Text style={styles.brandSubtitle}>STORIES</Text>
          </View>
        </View>
        <View style={styles.topActions}>
          <Pressable
            accessibilityLabel={text("View profile", "Vezi profilul")}
            accessibilityRole="button"
            onPress={() => navigation.navigate("Profile")}
            style={styles.iconButton}
          >
            <Text style={styles.iconButtonText}>👤</Text>
          </Pressable>
          <Pressable
            accessibilityLabel={session ? text("Sign out", "Deconectare") : text("End guest session", "Încheie sesiunea de oaspete")}
            accessibilityRole="button"
            onPress={() => void leave()}
            style={styles.iconButton}
          >
            <Text style={styles.signOutIcon}>↪</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.dashboardCard}>
        <View style={styles.greetingRow}>
          <View style={styles.greetingCopy}>
            <Text style={styles.eyebrow}>{text("YOUR CITY ADVENTURE", "AVENTURA TA ÎN ORAȘ")}</Text>
            <Text style={styles.greeting}>
              {firstName
                ? `${text("Welcome", "Bine ai venit")}, ${firstName}!`
                : guestId
                  ? text("Welcome, explorer!", "Bine ai venit, exploratorule!")
                  : text("Welcome back!", "Bine ai revenit!")}
            </Text>
          </View>
          <Text style={styles.greetingSticker}>✨</Text>
        </View>
        <Text style={styles.subtitle}>{text("Every clue brings the city a little closer.", "Fiecare indiciu te apropie de oraș.")}</Text>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statIcon}>🏆</Text>
            <Text style={styles.statValue}>{collection ? storiesFinished : "—"}</Text>
            <Text style={styles.statLabel}>{text("stories finished", "povești încheiate")}</Text>
          </View>
          <View style={[styles.statCard, styles.fragmentStat]}>
            <Text style={styles.statIcon}>🧩</Text>
            <Text style={styles.statValue}>
              {collection ? `${collection.collected}/${collection.total}` : "—"}
            </Text>
            <Text style={styles.statLabel}>{text("fragments found", "fragmente descoperite")}</Text>
          </View>
        </View>

        <View style={styles.progressHeading}>
          <Text style={styles.progressLabel}>{text("City collection", "Colecția orașului")}</Text>
          <Text style={styles.progressPercent}>{collection ? `${progressPercent}%` : "..."}</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressBar, { width: `${progressPercent}%` }]} />
        </View>
        {progressError ? (
          <Pressable accessibilityRole="button" onPress={() => void loadProgress()}>
            <Text style={styles.errorText}>{progressError}  {text("Tap to retry.", "Atinge pentru a reîncerca.")}</Text>
          </Pressable>
        ) : null}
      </View>

      {featuredStory ? (
        <View style={styles.storyCard}>
          <View style={styles.storyTopline}>
            <Text style={styles.storyEyebrow}>{text("YOUR OPEN STORY", "POVESTEA TA ÎN DESFĂȘURARE")}</Text>
            <Text style={styles.storyProgress}>
              {featuredStory.collected}/{featuredStory.total}
            </Text>
          </View>
          <Text style={styles.storyTitle}>{featuredStory.title}</Text>
          <Text style={styles.storyDescription}>{featuredStory.description}</Text>
          <View style={styles.storyProgressTrack}>
            <View
              style={[
                styles.storyProgressBar,
                { width: `${Math.round(featuredStory.progress * 100)}%` },
              ]}
            />
          </View>
        </View>
      ) : null}

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>{text("Ready for your next clue?", "Ești gata pentru următorul indiciu?")}</Text>
        <Text style={styles.sectionSticker}>📜</Text>
      </View>
      <Text style={styles.sectionDescription}>
        {text(
          "Explore a landmark, solve its riddle, and reveal another piece of the city.",
          "Explorează un obiectiv, rezolvă ghicitoarea și descoperă o nouă parte a orașului.",
        )}
      </Text>
      <ActionButton label={text("Explore the map  →", "Explorează harta  →")} onPress={() => navigation.navigate("Map")} />
      <ActionButton
        label={text("Open my collection  ✨", "Deschide colecția mea  ✨")}
        onPress={() => navigation.navigate("Collection")}
        variant="secondary"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  brand: { alignItems: "center", flexDirection: "row" },
  brandIcon: { fontSize: 28, marginRight: 9 },
  brandTitle: { color: colors.ink, fontSize: 12, fontWeight: "900", letterSpacing: 1.4 },
  brandSubtitle: { color: colors.pinkDark, fontSize: 9, fontWeight: "800", letterSpacing: 2 },
  topActions: { flexDirection: "row" },
  iconButton: {
    alignItems: "center",
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 19,
    borderWidth: 1,
    height: 42,
    justifyContent: "center",
    marginLeft: 9,
    width: 42,
  },
  iconButtonText: { fontSize: 18 },
  signOutIcon: { color: colors.pinkDark, fontSize: 25, fontWeight: "700" },
  dashboardCard: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 28,
    borderWidth: 1,
    padding: 20,
  },
  greetingRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  greetingCopy: { flex: 1 },
  eyebrow: { color: colors.pinkDark, fontSize: 10, fontWeight: "900", letterSpacing: 1.3 },
  greeting: { color: colors.ink, fontSize: 26, fontWeight: "900", marginTop: 6 },
  greetingSticker: { fontSize: 34, marginLeft: 8 },
  subtitle: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: 6 },
  statsRow: { flexDirection: "row", marginTop: 18 },
  statCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    flex: 1,
    marginRight: 8,
    padding: 13,
  },
  fragmentStat: { backgroundColor: colors.lavender, marginLeft: 8, marginRight: 0 },
  statIcon: { fontSize: 19 },
  statValue: { color: colors.ink, fontSize: 25, fontWeight: "900", marginTop: 5 },
  statLabel: { color: colors.muted, fontSize: 11, fontWeight: "700", marginTop: 2 },
  progressHeading: { flexDirection: "row", justifyContent: "space-between", marginTop: 18 },
  progressLabel: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  progressPercent: { color: colors.pinkDark, fontSize: 12, fontWeight: "900" },
  progressTrack: {
    backgroundColor: colors.white,
    borderRadius: 8,
    height: 9,
    marginTop: 8,
    overflow: "hidden",
  },
  progressBar: { backgroundColor: colors.pink, borderRadius: 8, height: "100%" },
  errorText: { color: colors.danger, fontSize: 12, lineHeight: 18, marginTop: 10 },
  storyCard: {
    backgroundColor: colors.lavender,
    borderColor: "#DCCDF8",
    borderRadius: 23,
    borderWidth: 1,
    marginTop: 18,
    padding: 18,
  },
  storyTopline: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  storyEyebrow: { color: colors.pinkDark, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  storyProgress: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  storyTitle: { color: colors.ink, fontSize: 19, fontWeight: "900", marginTop: 8 },
  storyDescription: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },
  storyProgressTrack: {
    backgroundColor: colors.white,
    borderRadius: 6,
    height: 7,
    marginTop: 13,
    overflow: "hidden",
  },
  storyProgressBar: { backgroundColor: colors.pink, borderRadius: 6, height: "100%" },
  sectionHeading: { alignItems: "center", flexDirection: "row", marginTop: 26 },
  sectionTitle: { color: colors.ink, flex: 1, fontSize: 20, fontWeight: "900" },
  sectionSticker: { fontSize: 24 },
  sectionDescription: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 5 },
});
