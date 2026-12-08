import { useEffect, useState } from "react";
import { Alert, ImageBackground, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import unionSquarePhoto from "../../assets/union-square.jpg";
import type { RootStackParamList } from "../../App";
import { useAuth } from "../auth/AuthContext";
import { ActionButton } from "../components/ActionButton";
import { LoadingState } from "../components/AsyncState";
import { Screen } from "../components/Screen";
import { colors } from "../theme";
import { localizedText } from "../i18n";

type Props = NativeStackScreenProps<RootStackParamList, "Entry">;
const PHOTO_CREDIT_URL =
  "https://commons.wikimedia.org/wiki/File:April_2023_-_Pia%C8%9Ba_Unirii_din_Timi%C8%99oara_-_img_05.jpg";

export function EntryScreen({ navigation }: Props) {
  const { authError, guestId, language, loading, session, startGuestSession } = useAuth();
  const text = (english: string, romanian: string) =>
    localizedText(language, english, romanian);
  const [startingGuest, setStartingGuest] = useState(false);

  useEffect(() => {
    if (!loading && (session || guestId)) {
      navigation.reset({ index: 0, routes: [{ name: "Home" }] });
    }
  }, [guestId, loading, navigation, session]);

  async function continueAsGuest() {
    setStartingGuest(true);
    try {
      await startGuestSession();
      navigation.reset({ index: 0, routes: [{ name: "Home" }] });
    } catch (error) {
      Alert.alert(
        text("Could not start guest mode", "Modul de oaspete nu a putut fi pornit"),
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setStartingGuest(false);
    }
  }

  if (loading) return <LoadingState label={text("Opening the city...", "Se deschide orașul...")} />;

  return (
    <Screen>
      <View style={styles.brandRow}>
        <Text style={styles.brandIcon}>✦</Text>
        <Text style={styles.brand}>TIMIȘOARA STORIES</Text>
      </View>
      <Text style={styles.kicker}>{text("THE CITY IS YOUR STORYBOOK", "ORAȘUL ESTE CARTEA TA DE POVEȘTI")}</Text>
      <Text style={styles.title}>
        {text("Wander into", "Pășește în")}{"\n"}
        <Text style={styles.titleAccent}>{text("the past.", "trecut.")}</Text>
      </Text>
      <Text style={styles.subtitle}>
        {text(
          "Find the clues hidden in Timișoara’s streets, and piece together the stories they hold.",
          "Descoperă indiciile ascunse pe străzile Timișoarei și reconstruiește poveștile orașului.",
        )}
      </Text>
      {authError ? <Text style={styles.authError}>{authError}</Text> : null}
      <ImageBackground
        accessibilityLabel="Piața Unirii in Timișoara"
        imageStyle={styles.photo}
        resizeMode="cover"
        source={unionSquarePhoto}
        style={styles.photoFrame}
      >
        <View style={styles.photoTag}>
          <Text style={styles.photoTagText}>📍  PIAȚA UNIRII</Text>
        </View>
        <View style={styles.photoShade}>
          <Text style={styles.photoCaption}>{text("Every corner has a story.", "Fiecare colț are o poveste.")}</Text>
        </View>
      </ImageBackground>
      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(PHOTO_CREDIT_URL)}
        style={styles.credit}
      >
        <Text style={styles.creditText}>{text("Photo:", "Fotografie:")} Chainwit. · CC BY 4.0 · Wikimedia Commons</Text>
      </Pressable>
      <ActionButton label={text("Log in", "Autentificare")} onPress={() => navigation.navigate("Login")} />
      <ActionButton
        disabled={startingGuest}
        label={startingGuest ? text("Getting things ready...", "Se pregătește...") : text("Try as guest", "Încearcă ca oaspete")}
        onPress={() => void continueAsGuest()}
        variant="secondary"
      />
      <Text style={styles.guestNote}>{text("Guests can unlock the Union Square story.", "Oaspeții pot debloca povestea din Piața Unirii.")}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandRow: { alignItems: "center", flexDirection: "row", marginBottom: 26 },
  brandIcon: { color: colors.pink, fontSize: 20, marginRight: 8 },
  brand: { color: colors.ink, fontSize: 12, fontWeight: "900", letterSpacing: 2 },
  kicker: { color: colors.pinkDark, fontSize: 11, fontWeight: "800", letterSpacing: 1.8 },
  title: { color: colors.ink, fontSize: 42, fontWeight: "900", lineHeight: 47, marginTop: 10 },
  titleAccent: { color: colors.pink },
  subtitle: { color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 10 },
  photoFrame: {
    backgroundColor: colors.lavender,
    height: 245,
    justifyContent: "space-between",
    marginTop: 22,
    overflow: "hidden",
  },
  photo: { borderRadius: 24 },
  photoTag: {
    alignSelf: "flex-start",
    backgroundColor: colors.white,
    borderRadius: 14,
    margin: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  photoTagText: { color: colors.ink, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  photoShade: {
    backgroundColor: "rgba(42, 28, 43, 0.52)",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  photoCaption: { color: colors.white, fontSize: 17, fontWeight: "800" },
  credit: { alignSelf: "flex-end", marginTop: 6 },
  creditText: { color: colors.muted, fontSize: 10 },
  guestNote: { color: colors.muted, fontSize: 12, marginTop: 12, textAlign: "center" },
  authError: { color: colors.danger, fontSize: 13, lineHeight: 19, marginTop: 12 },
});
