import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import type { RootStackParamList } from "../../App";
import { useAuth } from "../auth/AuthContext";
import { ActionButton } from "../components/ActionButton";
import { Screen } from "../components/Screen";
import { colors } from "../theme";
import { localizedText } from "../i18n";

type Props = NativeStackScreenProps<RootStackParamList, "Login">;
type Mode = "sign-in" | "sign-up";

export function LoginScreen({ navigation }: Props) {
  const { authError, language, resendConfirmation, session, signIn, signUp } = useAuth();
  const text = (english: string, romanian: string) =>
    localizedText(language, english, romanian);
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (session) navigation.reset({ index: 0, routes: [{ name: "Home" }] });
  }, [navigation, session]);

  useEffect(() => {
    navigation.setOptions({ title: text("Your account", "Contul tău") });
  }, [language, navigation]);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "sign-in") {
        await signIn(email.trim(), password);
        navigation.reset({ index: 0, routes: [{ name: "Home" }] });
      } else {
        const signedIn = await signUp(email.trim(), password);
        if (signedIn) {
          navigation.reset({ index: 0, routes: [{ name: "Home" }] });
        } else {
          setNotice(text("Check your email to confirm your account, then come back to log in.", "Verifică e-mailul pentru confirmarea contului, apoi revino pentru autentificare."));
        }
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not complete sign-in.");
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirmationEmail() {
    if (!email.trim() || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await resendConfirmation(email.trim());
      setNotice(text("A new confirmation email is on its way.", "Un nou e-mail de confirmare este pe drum."));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : text("Could not resend the confirmation email.", "E-mailul de confirmare nu a putut fi retrimis."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={styles.eyebrow}>{text("YOUR NEXT CHAPTER", "URMĂTORUL TĂU CAPITOL")}</Text>
      <Text style={styles.title}>
        {mode === "sign-in" ? text("Welcome back.", "Bine ai revenit.") : text("Join the adventure.", "Alătură-te aventurii.")}
      </Text>
      <Text style={styles.subtitle}>
        {mode === "sign-in"
          ? text("Sign in to pick up where your city story left off.", "Autentifică-te pentru a continua povestea orașului.")
          : text("Create an account to keep your discoveries with you.", "Creează un cont pentru a-ți păstra descoperirile.")}
      </Text>
      <View style={styles.form}>
        <Text style={styles.label}>{text("Email", "E-mail")}</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          onChangeText={setEmail}
          placeholder="you@example.com"
          placeholderTextColor={colors.muted}
          style={styles.input}
          textContentType="emailAddress"
          value={email}
        />
        <Text style={styles.label}>{text("Password", "Parolă")}</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
          onChangeText={setPassword}
          onSubmitEditing={() => void submit()}
          placeholder={mode === "sign-up" ? text("At least 8 characters", "Cel puțin 8 caractere") : text("Your password", "Parola ta")}
          placeholderTextColor={colors.muted}
          secureTextEntry
          style={styles.input}
          textContentType={mode === "sign-in" ? "password" : "newPassword"}
          value={password}
        />
      </View>
      {error || authError ? <Text style={styles.error}>{error ?? authError}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <ActionButton
        disabled={busy || !email.trim() || !password}
        label={busy
          ? text("One moment...", "Un moment...")
          : mode === "sign-in"
            ? text("Log in", "Autentificare")
            : text("Create account", "Creează cont")}
        onPress={() => void submit()}
      />
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => {
          setMode(mode === "sign-in" ? "sign-up" : "sign-in");
          setError(null);
          setNotice(null);
        }}
        style={styles.switchMode}
      >
        <Text style={styles.switchText}>
          {mode === "sign-in"
            ? text("New here? Create an account", "Ești nou? Creează un cont")
            : text("Already have an account? Log in", "Ai deja un cont? Autentifică-te")}
        </Text>
      </Pressable>
      {mode === "sign-up" ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy || !email.trim()}
          onPress={() => void resendConfirmationEmail()}
          style={styles.switchMode}
        >
          <Text style={styles.switchText}>{text("Resend confirmation email", "Retrimite e-mailul de confirmare")}</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: { color: colors.pinkDark, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  title: { color: colors.ink, fontSize: 34, fontWeight: "900", marginTop: 10 },
  subtitle: { color: colors.muted, fontSize: 16, lineHeight: 23, marginTop: 8 },
  form: { marginTop: 30 },
  label: { color: colors.ink, fontSize: 14, fontWeight: "700", marginBottom: 8, marginTop: 16 },
  input: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 16,
    padding: 15,
  },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20, marginTop: 16 },
  notice: { color: colors.pinkDark, fontSize: 14, lineHeight: 20, marginTop: 16 },
  switchMode: { alignItems: "center", padding: 16 },
  switchText: { color: colors.pinkDark, fontSize: 14, fontWeight: "700" },
});
