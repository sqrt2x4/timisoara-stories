import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as ImagePicker from "expo-image-picker";
import { Image, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import type { RootStackParamList } from "../../App";
import { getCollection, getPublicPlayer } from "../api/client";
import type { Collection, PublicPlayerProfile } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { supabase } from "../auth/supabase";
import { ActionButton } from "../components/ActionButton";
import { ErrorState, LoadingState } from "../components/AsyncState";
import { Screen } from "../components/Screen";
import { localizedText } from "../i18n";
import type { Language } from "../i18n";
import { colors } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Profile">;

const BADGES: Record<string, { icon: string; english: string; romanian: string }> = {
  "first-discovery": {
    icon: "🔎",
    english: "First discovery",
    romanian: "Prima descoperire",
  },
  storyteller: { icon: "📚", english: "Storyteller", romanian: "Povestitor" },
  "city-explorer": {
    icon: "🧭",
    english: "City explorer",
    romanian: "Explorator al orașului",
  },
  "revolution-storyteller": {
    icon: "🕯️",
    english: "Revolution storyteller",
    romanian: "Povestitorul Revoluției",
  },
};
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export function ProfileScreen({ navigation }: Props) {
  const { guestId, language, session, storyName, updateLanguage, updateStoryName } = useAuth();
  const [collection, setCollection] = useState<Collection | null>(null);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [shareProgress, setShareProgress] = useState(false);
  const [storyNameDraft, setStoryNameDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [languageError, setLanguageError] = useState<string | null>(null);
  const [playerSearch, setPlayerSearch] = useState("");
  const [playerResult, setPlayerResult] = useState<PublicPlayerProfile | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [searchingPlayer, setSearchingPlayer] = useState(false);
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const userId = session?.user.id;
  const text = (english: string, romanian: string) =>
    localizedText(language, english, romanian);
  const fallbackStoryName =
    storyName ??
    session?.user.email?.split("@")[0] ??
    text("City explorer", "Explorator al orașului");

  useEffect(() => {
    navigation.setOptions({ title: text("My profile", "Profilul meu") });
  }, [language, navigation]);

  const loadProfile = useCallback(async () => {
    setCollectionError(null);
    setProfileError(null);
    setUsername(null);
    setUsernameDraft("");
    setShareProgress(false);
    setAvatarPath(null);
    setAvatarUrl(null);
    setAvatarError(null);
    try {
      setCollection(await getCollection());
    } catch (requestError) {
      setCollectionError(
        requestError instanceof Error
          ? requestError.message
          : text("Could not load your profile.", "Profilul nu a putut fi încărcat."),
      );
    }

    if (userId && supabase) {
      const { data, error: profileLoadError } = await supabase
        .from("profiles")
        .select("username,is_public,avatar_path")
        .eq("id", userId)
        .maybeSingle();
      if (profileLoadError) {
        const migrationHint =
          profileLoadError.code === "PGRST205" || profileLoadError.code === "42P01"
            ? "Run database/migrations/002_profiles.sql, 003_player_progress.sql, and 004_profile_avatars.sql in your Supabase SQL Editor."
            : profileLoadError.code === "PGRST204" || profileLoadError.code === "42703"
              ? "Run database/migrations/003_player_progress.sql and 004_profile_avatars.sql in your Supabase SQL Editor."
              : null;
        setProfileError(
          migrationHint
            ? `Profile database setup is incomplete. ${migrationHint}`
            : profileLoadError.message,
        );
      } else {
        setUsername(data?.username ?? null);
        setUsernameDraft(data?.username ?? "");
        setShareProgress(Boolean(data?.is_public));
        const path = data?.avatar_path ?? null;
        setAvatarPath(path);
        if (path) {
          const { data: signedImage, error: imageError } = await supabase.storage
            .from("avatars")
            .createSignedUrl(path, 3600);
          if (imageError) {
            setAvatarError(imageError.message);
          } else {
            setAvatarUrl(signedImage.signedUrl);
          }
        }
      }
    } else {
      setUsername(null);
      setUsernameDraft("");
      setShareProgress(false);
    }

    setStoryNameDraft(fallbackStoryName);
  }, [fallbackStoryName, language, userId]);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile]),
  );

  async function saveProfile() {
    const newStoryName = storyNameDraft.trim();
    if (!newStoryName || newStoryName.length > 32) {
      setSaveError("Your story name must be between 1 and 32 characters.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      if (session) {
        if (!supabase) throw new Error("Supabase account settings are unavailable.");
        const newUsername = usernameDraft.trim().replace(/^@/, "").toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(newUsername)) {
          throw new Error(
            "Username must be 3–20 characters: lowercase letters, numbers, or underscores.",
          );
        }

        const { data: existingUser, error: availabilityError } = await supabase
          .from("profiles")
          .select("id")
          .eq("username", newUsername)
          .neq("id", session.user.id)
          .maybeSingle();
        if (availabilityError) {
          throw new Error(
            availabilityError.code === "PGRST205" || availabilityError.code === "42P01"
              ? "Profile database setup is incomplete. Run database/migrations/002_profiles.sql and 003_player_progress.sql in your Supabase SQL Editor."
              : availabilityError.message,
          );
        }
        if (existingUser) throw new Error("That username is already taken.");

        const { error: saveUsernameError } = await supabase.from("profiles").upsert(
          { id: session.user.id, username: newUsername, is_public: shareProgress },
          { onConflict: "id" },
        );
        if (saveUsernameError) {
          if (saveUsernameError.code === "23505") {
            throw new Error("That username is already taken.");
          }
          if (saveUsernameError.code === "PGRST204" || saveUsernameError.code === "42703") {
            throw new Error(
              "Public profile support is not installed yet. Run database/migrations/003_player_progress.sql in your Supabase SQL Editor.",
            );
          }
          throw new Error(saveUsernameError.message);
        }
        setUsername(newUsername);
      }

      await updateStoryName(newStoryName);
      setEditing(false);
    } catch (requestError) {
      setSaveError(
        requestError instanceof Error ? requestError.message : "Could not save your profile.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function searchForPlayer() {
    if (!playerSearch.trim() || searchingPlayer) return;
    setSearchingPlayer(true);
    setPlayerError(null);
    setPlayerResult(null);
    try {
      setPlayerResult(await getPublicPlayer(playerSearch));
    } catch (requestError) {
      setPlayerError(
        requestError instanceof Error
          ? requestError.message
          : text("Could not search for that player.", "Jucătorul nu a putut fi căutat."),
      );
    } finally {
      setSearchingPlayer(false);
    }
  }

  async function chooseProfilePhoto() {
    if (!session || !supabase || savingAvatar) return;
    setAvatarError(null);
    setSavingAvatar(true);
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (selection.canceled) return;
      const asset = selection.assets[0];
      if (!asset) return;

      const imageResponse = await fetch(asset.uri);
      if (!imageResponse.ok) throw new Error("Could not read the selected photo.");
      const image = await imageResponse.blob();
      if (image.size > MAX_AVATAR_BYTES) {
        throw new Error("Choose a photo smaller than 5 MB.");
      }
      const contentType = asset.mimeType ?? image.type ?? "image/jpeg";
      if (!contentType.startsWith("image/")) {
        throw new Error("Choose a valid image file.");
      }

      const previousPath = avatarPath;
      const newPath = `${session.user.id}/${Date.now()}-avatar`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(newPath, image, {
        cacheControl: "3600",
        contentType,
        upsert: false,
      });
      if (uploadError) throw new Error(uploadError.message);

      const { error: savePathError } = await supabase
        .from("profiles")
        .update({ avatar_path: newPath })
        .eq("id", session.user.id);
      if (savePathError) throw new Error(savePathError.message);

      setAvatarPath(newPath);
      setAvatarUrl(null);
      const { data: signedImage, error: imageError } = await supabase.storage
        .from("avatars")
        .createSignedUrl(newPath, 3600);
      if (imageError) throw new Error(imageError.message);
      setAvatarUrl(signedImage.signedUrl);

      if (previousPath && previousPath !== newPath) {
        const { error: removeError } = await supabase.storage
          .from("avatars")
          .remove([previousPath]);
        if (removeError) {
          setAvatarError(
            `Photo updated, but the previous file could not be deleted: ${removeError.message}`,
          );
        }
      }
    } catch (requestError) {
      setAvatarError(
        requestError instanceof Error
          ? requestError.message
          : text("Could not update your profile photo.", "Fotografia de profil nu a putut fi actualizată."),
      );
    } finally {
      setSavingAvatar(false);
    }
  }

  async function removeProfilePhoto() {
    if (!session || !supabase || !avatarPath || savingAvatar) return;
    setAvatarError(null);
    setSavingAvatar(true);
    try {
      const path = avatarPath;
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_path: null })
        .eq("id", session.user.id);
      if (updateError) throw new Error(updateError.message);

      setAvatarPath(null);
      setAvatarUrl(null);
      const { error: removeError } = await supabase.storage.from("avatars").remove([path]);
      if (removeError) {
        throw new Error(`Photo removed from your profile, but its stored file could not be deleted: ${removeError.message}`);
      }
    } catch (requestError) {
      setAvatarError(
        requestError instanceof Error
          ? requestError.message
          : text("Could not remove your profile photo.", "Fotografia de profil nu a putut fi eliminată."),
      );
    } finally {
      setSavingAvatar(false);
    }
  }

  if (collectionError && !collection) {
    return <ErrorState message={collectionError} onRetry={() => void loadProfile()} />;
  }
  if (!collection) return <LoadingState label="Gathering your profile..." />;

  const completedStories = collection.stories.filter((story) => story.completed).length;
  const discoveredFragments = collection.fragments.filter((fragment) => fragment.collected);

  async function changeLanguage(nextLanguage: Language) {
    setLanguageError(null);
    try {
      await updateLanguage(nextLanguage);
    } catch (requestError) {
      setLanguageError(
        requestError instanceof Error
          ? requestError.message
          : text("Could not change language.", "Limba nu a putut fi schimbată."),
      );
    }
  }

  return (
    <Screen>
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          {avatarUrl ? (
            <Image
              accessibilityLabel={text("Your profile photo", "Fotografia ta de profil")}
              resizeMode="cover"
              source={{ uri: avatarUrl }}
              style={styles.avatarImage}
            />
          ) : (
            <Text style={styles.avatarText}>
              {guestId ? "🧭" : fallbackStoryName.charAt(0).toUpperCase()}
            </Text>
          )}
        </View>
        {session ? (
          <View style={styles.avatarActions}>
            <Pressable
              accessibilityRole="button"
              disabled={savingAvatar}
              onPress={() => void chooseProfilePhoto()}
              style={styles.avatarAction}
            >
              <Text style={styles.avatarActionText}>
                {savingAvatar
                  ? text("Saving photo...", "Se salvează fotografia...")
                  : avatarPath
                    ? text("Change photo", "Schimbă fotografia")
                    : text("Add profile photo", "Adaugă fotografie")}
              </Text>
            </Pressable>
            {avatarPath ? (
              <Pressable
                accessibilityRole="button"
                disabled={savingAvatar}
                onPress={() => void removeProfilePhoto()}
                style={styles.avatarAction}
              >
                <Text style={styles.avatarActionText}>{text("Remove", "Elimină")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {avatarError ? <Text style={styles.error}>{avatarError}</Text> : null}
        <Text style={styles.name}>{fallbackStoryName}</Text>
        <Text style={styles.storyNameLabel}>{text("YOUR STORY NAME", "NUMELE PERSONAJULUI")}</Text>
        {session ? (
          <Text style={styles.username}>
            {username ? `@${username}` : text("Choose your unique username", "Alege un nume de utilizator unic")}
          </Text>
        ) : null}
        <Text style={styles.accountType}>
          {guestId ? text("GUEST EXPLORER", "EXPLORATOR INVITAT") : text("TIMIȘOARA STORYTELLER", "POVESTITOR DIN TIMIȘOARA")}
        </Text>
        {session?.user.email ? <Text style={styles.email}>{session.user.email}</Text> : null}
        {session?.user.created_at ? (
          <Text style={styles.memberSince}>
            {text("Member since", "Membru din")} {new Date(session.user.created_at).toLocaleDateString(language === "ro" ? "ro-RO" : "en-US")}
          </Text>
        ) : null}
      </View>
      {profileError ? <Text style={styles.error}>{profileError}</Text> : null}
      {!editing ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setUsernameDraft(username ?? "");
            setStoryNameDraft(fallbackStoryName);
            setSaveError(null);
            setEditing(true);
          }}
          style={styles.editButton}
        >
          <Text style={styles.editButtonText}>{text("✏️  Edit profile", "✏️  Editează profilul")}</Text>
        </Pressable>
      ) : (
        <View style={styles.editCard}>
          <Text style={styles.editTitle}>{text("Make it yours", "Personalizează profilul")}</Text>
          {session ? (
            <>
              <Text style={styles.inputLabel}>{text("Unique username", "Nume de utilizator unic")}</Text>
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setUsernameDraft}
                placeholder="city_explorer"
                placeholderTextColor={colors.muted}
                style={styles.input}
                value={usernameDraft}
              />
              <Text style={styles.inputHint}>
                {text(
                  "3–20 lowercase letters, numbers, or underscores. We’ll check availability when saved.",
                  "3–20 de litere mici, cifre sau caractere de subliniere. Verificăm disponibilitatea la salvare.",
                )}
              </Text>
              <View style={styles.shareRow}>
                <View style={styles.shareCopy}>
                  <Text style={styles.inputLabel}>
                    {text("Share progress publicly", "Partajează progresul public")}
                  </Text>
                  <Text style={styles.inputHint}>
                    {text(
                      "Other players can find your username, stories, fragments, badges, and profile photo if added. Email and visit dates stay private.",
                      "Alți jucători îți pot vedea numele, poveștile, fragmentele, insignele și fotografia de profil dacă o adaugi. E-mailul și datele vizitelor rămân private.",
                    )}
                  </Text>
                </View>
                <Switch
                  accessibilityLabel={text("Share progress publicly", "Partajează progresul public")}
                  onValueChange={setShareProgress}
                  thumbColor={colors.white}
                  trackColor={{ false: colors.border, true: colors.pink }}
                  value={shareProgress}
                />
              </View>
            </>
          ) : (
            <Text style={styles.inputHint}>
              {text("Create an account to claim a globally unique username.", "Creează un cont pentru a revendica un nume de utilizator unic.")}
            </Text>
          )}
          <Text style={styles.inputLabel}>{text("Story name", "Numele personajului")}</Text>
          <TextInput
            autoCapitalize="words"
            maxLength={32}
            onChangeText={setStoryNameDraft}
            placeholder={text("The name used in your adventures", "Numele folosit în aventurile tale")}
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={storyNameDraft}
          />
          <Text style={styles.inputHint}>
            {text(
              "This is your character name in story discoveries. It doesn’t need to be unique.",
              "Acesta este numele personajului tău în povești. Nu trebuie să fie unic.",
            )}
          </Text>
          {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
          <ActionButton
            disabled={saving}
            label={saving ? text("Saving...", "Se salvează...") : text("Save profile", "Salvează profilul")}
            onPress={() => void saveProfile()}
          />
          <ActionButton
            disabled={saving}
            label={text("Cancel", "Anulează")}
            onPress={() => setEditing(false)}
            variant="secondary"
          />
        </View>
      )}

      <View style={styles.languageCard}>
        <Text style={styles.languageTitle}>{text("App language", "Limba aplicației")}</Text>
        <Text style={styles.languageHint}>
          {text("Choose the language for stories and menus.", "Alege limba poveștilor și a meniurilor.")}
        </Text>
        <View style={styles.languageOptions}>
          {([
            ["en", "English"],
            ["ro", "Română"],
          ] as const).map(([code, label]) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: language === code }}
              key={code}
              onPress={() => void changeLanguage(code)}
              style={[styles.languageOption, language === code && styles.selectedLanguage]}
            >
              <Text style={[styles.languageOptionText, language === code && styles.selectedLanguageText]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {languageError ? <Text style={styles.error}>{languageError}</Text> : null}
      </View>

      <Text style={styles.sectionTitle}>{text("Adventure stats", "Statistici de aventură")}</Text>
      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{completedStories}</Text>
          <Text style={styles.statLabel}>{text("stories finished", "povești încheiate")}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>
            {collection.collected}/{collection.total}
          </Text>
          <Text style={styles.statLabel}>{text("fragments found", "fragmente descoperite")}</Text>
        </View>
      </View>
      <View style={styles.overallProgress}>
        <View style={styles.progressCopy}>
          <Text style={styles.progressTitle}>{text("Your collection", "Colecția ta")}</Text>
          <Text style={styles.progressPercent}>{Math.round(collection.progress * 100)}%</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressBar, { width: `${collection.progress * 100}%` }]} />
        </View>
      </View>

      <Text style={styles.sectionTitle}>{text("Achievement badges", "Insigne obținute")}</Text>
      {collection.badges.map((badge) => {
        const label = BADGES[badge.id];
        const progress = badge.target > 0 ? Math.min(1, badge.progress / badge.target) : 0;
        return (
          <View key={badge.id} style={[styles.badgeCard, !badge.unlocked && styles.lockedBadge]}>
            <Text style={styles.badgeIcon}>{label?.icon ?? "🏅"}</Text>
            <View style={styles.badgeCopy}>
              <Text style={styles.badgeTitle}>
                {label ? text(label.english, label.romanian) : badge.id}
              </Text>
              <Text style={styles.badgeStatus}>
                {badge.unlocked ? text("Unlocked", "Obținută") : text("In progress", "În progres")}
                {" · "}
                {Math.round(progress * 100)}%
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.storyProgressBar, { width: `${progress * 100}%` }]} />
              </View>
            </View>
          </View>
        );
      })}

      {session ? (
        <>
          <Text style={styles.sectionTitle}>{text("Find a player", "Găsește un jucător")}</Text>
          <View style={styles.playerSearchCard}>
            <Text style={styles.languageHint}>
              {text(
                "Search for a player who has opted in to share their adventure summary.",
                "Caută un jucător care a ales să-și partajeze rezumatul aventurii.",
              )}
            </Text>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setPlayerSearch}
              onSubmitEditing={() => void searchForPlayer()}
              placeholder="@username"
              placeholderTextColor={colors.muted}
              returnKeyType="search"
              style={styles.input}
              value={playerSearch}
            />
            <ActionButton
              disabled={searchingPlayer || !playerSearch.trim()}
              label={
                searchingPlayer
                  ? text("Searching...", "Se caută...")
                  : text("Search players", "Caută jucători")
              }
              onPress={() => void searchForPlayer()}
            />
            {playerError ? <Text style={styles.error}>{playerError}</Text> : null}
            {playerResult ? (
              <View style={styles.playerResult}>
                <View style={styles.playerIdentity}>
                  {playerResult.avatarUrl ? (
                    <Image
                      accessibilityLabel={text("Player profile photo", "Fotografia jucătorului")}
                      resizeMode="cover"
                      source={{ uri: playerResult.avatarUrl }}
                      style={styles.playerAvatar}
                    />
                  ) : (
                    <View style={[styles.playerAvatar, styles.playerAvatarPlaceholder]}>
                      <Text style={[styles.avatarText, styles.playerAvatarText]}>🧭</Text>
                    </View>
                  )}
                  <Text style={styles.playerUsername}>@{playerResult.username}</Text>
                </View>
                <Text style={styles.playerSummary}>
                  {playerResult.collected}/{playerResult.total} {text("fragments found", "fragmente descoperite")}
                  {" · "}
                  {Math.round(playerResult.progress * 100)}%
                </Text>
                <Text style={styles.playerSummary}>
                  {playerResult.stories.filter((story) => story.completed).length}
                  {" / "}
                  {playerResult.stories.length} {text("stories completed", "povești încheiate")}
                </Text>
                <Text style={styles.playerResultLabel}>{text("Stories", "Povești")}</Text>
                {playerResult.stories.map((story) => (
                  <Text key={story.id} style={styles.playerSummary}>
                    {story.completed ? "🏆" : "📖"} {story.title} · {story.collected}/{story.total}
                  </Text>
                ))}
                <Text style={styles.playerResultLabel}>{text("Collected fragments", "Fragmente descoperite")}</Text>
                {playerResult.fragments.length ? (
                  playerResult.fragments.map((fragment) => (
                    <Text key={fragment.id} style={styles.playerSummary}>
                      🗝️ {fragment.title}
                    </Text>
                  ))
                ) : (
                  <Text style={styles.playerSummary}>{text("No fragments yet.", "Încă nu are fragmente.")}</Text>
                )}
                <Text style={styles.playerResultLabel}>{text("Unlocked badges", "Insigne obținute")}</Text>
                <Text style={styles.playerSummary}>
                  {playerResult.badges
                    .filter((badge) => badge.unlocked)
                    .map((badge) => BADGES[badge.id]?.[language === "ro" ? "romanian" : "english"] ?? badge.id)
                    .join(" · ") || text("No badges yet.", "Încă nu are insigne.")}
                </Text>
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      <Text style={styles.sectionTitle}>{text("Story journal", "Jurnalul poveștilor")}</Text>
      {collection.stories.length ? (
        collection.stories.map((story) => (
          <View key={story.id} style={styles.storyCard}>
            <View style={styles.storyHeading}>
              <Text style={styles.storyIcon}>{story.completed ? "🏆" : "📖"}</Text>
              <View style={styles.storyCopy}>
                <Text style={styles.storyTitle}>{story.title}</Text>
                <Text style={styles.storyDescription}>{story.description}</Text>
              </View>
            </View>
            <View style={styles.storyProgressRow}>
              <Text style={styles.storyProgressText}>
                {story.collected} {text("of", "din")} {story.total} {text("fragments", "fragmente")}
              </Text>
              <Text style={styles.storyProgressText}>{Math.round(story.progress * 100)}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.storyProgressBar, { width: `${story.progress * 100}%` }]} />
            </View>
            {story.completion ? (
              <View style={styles.reward}>
                <Text style={styles.rewardTitle}>{story.completion.title}</Text>
                <Text style={styles.rewardText}>{story.completion.reward}</Text>
              </View>
            ) : null}
          </View>
        ))
      ) : (
        <Text style={styles.empty}>{text("Your first story is waiting to be discovered.", "Prima ta poveste așteaptă să fie descoperită.")}</Text>
      )}

      <Text style={styles.sectionTitle}>{text("Story fragments", "Fragmentele poveștii")}</Text>
      {collection.fragments.map((fragment) => (
        <View key={fragment.id} style={styles.fragmentRow}>
          <Text style={styles.fragmentIcon}>{fragment.collected ? "🗝️" : "🔒"}</Text>
          <View style={styles.fragmentCopy}>
            <Text style={styles.fragmentTitle}>
              {fragment.collected ? fragment.title : `${text("Fragment", "Fragmentul")} ${fragment.order}`}
            </Text>
            <Text style={styles.fragmentStatus}>
              {fragment.collected ? text("Collected", "Descoperit") : text("Still hidden", "Încă ascuns")}
            </Text>
          </View>
          <Text style={styles.fragmentOrder}>#{fragment.order}</Text>
        </View>
      ))}
      <Text style={styles.sectionTitle}>{text("Discovery journal", "Jurnalul descoperirilor")}</Text>
      {discoveredFragments.length ? (
        discoveredFragments.map((fragment) => {
          const date = fragment.collectedAt
            ? new Date(fragment.collectedAt).toLocaleString(language === "ro" ? "ro-RO" : "en-US", {
                dateStyle: "medium",
                timeStyle: "short",
              })
            : text("Date not recorded (older discovery)", "Data nu a fost înregistrată (descoperire mai veche)");
          return (
            <View key={fragment.id} style={styles.discoveryCard}>
              <Text style={styles.discoveryIcon}>📍</Text>
              <View style={styles.discoveryCopy}>
                <Text style={styles.discoveryTitle}>{fragment.title}</Text>
                <Text style={styles.discoveryPlace}>{fragment.locationName}</Text>
                <Text style={styles.discoveryDate}>{date}</Text>
              </View>
            </View>
          );
        })
      ) : (
        <Text style={styles.empty}>
          {text("Your discoveries will appear here as you explore.", "Descoperirile tale vor apărea aici pe măsură ce explorezi.")}
        </Text>
      )}
      <ActionButton
        label={text("View full collection  ✨", "Vezi colecția completă  ✨")}
        onPress={() => navigation.navigate("Collection")}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    alignItems: "center",
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderRadius: 26,
    borderWidth: 1,
    padding: 22,
  },
  avatar: {
    alignItems: "center",
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 36,
    borderWidth: 1,
    height: 72,
    justifyContent: "center",
    overflow: "hidden",
    width: 72,
  },
  avatarImage: { height: "100%", width: "100%" },
  avatarText: { color: colors.pinkDark, fontSize: 28, fontWeight: "900" },
  avatarActions: { flexDirection: "row", marginTop: 10 },
  avatarAction: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    marginHorizontal: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  avatarActionText: { color: colors.pinkDark, fontSize: 12, fontWeight: "800" },
  name: { color: colors.ink, fontSize: 24, fontWeight: "900", marginTop: 12 },
  storyNameLabel: {
    color: colors.pinkDark,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginTop: 5,
  },
  username: { color: colors.ink, fontSize: 14, fontWeight: "700", marginTop: 7 },
  accountType: { color: colors.pinkDark, fontSize: 10, fontWeight: "900", letterSpacing: 1.3, marginTop: 5 },
  email: { color: colors.ink, fontSize: 14, marginTop: 9 },
  memberSince: { color: colors.muted, fontSize: 12, marginTop: 5 },
  editButton: {
    alignSelf: "center",
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  editButtonText: { color: colors.pinkDark, fontSize: 14, fontWeight: "800" },
  languageCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 16,
    padding: 16,
  },
  languageTitle: { color: colors.ink, fontSize: 16, fontWeight: "900" },
  languageHint: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  languageOptions: { flexDirection: "row", marginTop: 12 },
  languageOption: {
    alignItems: "center",
    backgroundColor: colors.paper,
    borderColor: colors.border,
    borderRadius: 13,
    borderWidth: 1,
    flex: 1,
    marginRight: 8,
    padding: 11,
  },
  selectedLanguage: { backgroundColor: colors.lavender, borderColor: colors.pink },
  languageOptionText: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  selectedLanguageText: { color: colors.pinkDark },
  editCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 14,
    padding: 17,
  },
  shareRow: { alignItems: "center", flexDirection: "row", marginTop: 16 },
  shareCopy: { flex: 1, paddingRight: 12 },
  playerSearchCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  playerResult: {
    backgroundColor: colors.lavender,
    borderRadius: 14,
    marginTop: 14,
    padding: 14,
  },
  playerIdentity: { alignItems: "center", flexDirection: "row" },
  playerAvatar: {
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    marginRight: 10,
    width: 40,
  },
  playerAvatarPlaceholder: {
    alignItems: "center",
    backgroundColor: colors.white,
    justifyContent: "center",
    overflow: "hidden",
  },
  playerAvatarText: { fontSize: 20 },
  playerUsername: { color: colors.ink, fontSize: 18, fontWeight: "900" },
  playerResultLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "900",
    marginTop: 12,
  },
  playerSummary: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 5 },
  editTitle: { color: colors.ink, fontSize: 18, fontWeight: "900", marginBottom: 8 },
  inputLabel: { color: colors.ink, fontSize: 13, fontWeight: "800", marginTop: 14 },
  input: {
    backgroundColor: colors.paper,
    borderColor: colors.border,
    borderRadius: 13,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 15,
    marginTop: 7,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  inputHint: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 6 },
  sectionTitle: { color: colors.ink, fontSize: 20, fontWeight: "900", marginBottom: 12, marginTop: 24 },
  statsRow: { flexDirection: "row" },
  statCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    marginRight: 7,
    padding: 15,
  },
  statValue: { color: colors.ink, fontSize: 24, fontWeight: "900" },
  statLabel: { color: colors.muted, fontSize: 11, fontWeight: "700", marginTop: 4 },
  overallProgress: {
    backgroundColor: colors.lavender,
    borderRadius: 18,
    marginTop: 12,
    padding: 16,
  },
  progressCopy: { flexDirection: "row", justifyContent: "space-between" },
  progressTitle: { color: colors.ink, fontSize: 13, fontWeight: "800" },
  progressPercent: { color: colors.pinkDark, fontSize: 13, fontWeight: "900" },
  progressTrack: {
    backgroundColor: colors.white,
    borderRadius: 7,
    height: 8,
    marginTop: 10,
    overflow: "hidden",
  },
  progressBar: { backgroundColor: colors.pink, borderRadius: 7, height: "100%" },
  storyCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 10,
    padding: 16,
  },
  storyHeading: { alignItems: "center", flexDirection: "row" },
  storyIcon: { fontSize: 26, marginRight: 12 },
  storyCopy: { flex: 1 },
  storyTitle: { color: colors.ink, fontSize: 16, fontWeight: "800" },
  storyDescription: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  storyProgressRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 },
  storyProgressText: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  storyProgressBar: { backgroundColor: colors.pink, borderRadius: 7, height: "100%" },
  reward: { backgroundColor: colors.mint, borderRadius: 13, marginTop: 13, padding: 12 },
  rewardTitle: { color: colors.ink, fontSize: 13, fontWeight: "800" },
  rewardText: { color: colors.pinkDark, fontSize: 12, fontWeight: "700", marginTop: 3 },
  badgeCard: {
    alignItems: "center",
    backgroundColor: colors.mint,
    borderColor: "#BCE6D7",
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 9,
    padding: 13,
  },
  lockedBadge: { backgroundColor: colors.white, borderColor: colors.border, opacity: 0.72 },
  badgeIcon: { fontSize: 28, marginRight: 13 },
  badgeCopy: { flex: 1 },
  badgeTitle: { color: colors.ink, fontSize: 14, fontWeight: "900" },
  badgeStatus: { color: colors.muted, fontSize: 11, fontWeight: "700", marginTop: 3 },
  discoveryCard: {
    alignItems: "center",
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 9,
    padding: 14,
  },
  discoveryIcon: { fontSize: 24, marginRight: 12 },
  discoveryCopy: { flex: 1 },
  discoveryTitle: { color: colors.ink, fontSize: 14, fontWeight: "900" },
  discoveryPlace: { color: colors.pinkDark, fontSize: 12, fontWeight: "700", marginTop: 3 },
  discoveryDate: { color: colors.muted, fontSize: 11, marginTop: 3 },
  empty: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  fragmentRow: {
    alignItems: "center",
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 9,
    padding: 13,
  },
  fragmentIcon: { fontSize: 22, marginRight: 12 },
  fragmentCopy: { flex: 1 },
  fragmentTitle: { color: colors.ink, fontSize: 14, fontWeight: "800" },
  fragmentStatus: { color: colors.muted, fontSize: 11, marginTop: 3 },
  fragmentOrder: { color: colors.pinkDark, fontSize: 12, fontWeight: "900" },
  error: { color: colors.danger, fontSize: 13, marginTop: 12 },
});
