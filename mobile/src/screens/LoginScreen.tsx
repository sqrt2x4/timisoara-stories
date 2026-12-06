import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import type { RootStackParamList } from "../../App";
import { useAuth } from "../auth/AuthContext";
import { ActionButton } from "../components/ActionButton";
import { Screen } from "../components/Screen";
import { colors } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Login">;
type Mode = "sign-in" | "sign-up";

export function LoginScreen({ navigation }: Props) {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
          setNotice("Check your email to confirm your account, then come back to log in.");
        }
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not complete sign-in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Text style={styles.eyebrow}>YOUR NEXT CHAPTER</Text>
      <Text style={styles.title}>{mode === "sign-in" ? "Welcome back." : "Join the adventure."}</Text>
      <Text style={styles.subtitle}>
        {mode === "sign-in"
          ? "Sign in to pick up where your city story left off."
          : "Create an account to keep your discoveries with you."}
      </Text>
      <View style={styles.form}>
        <Text style={styles.label}>Email</Text>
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
        <Text style={styles.label}>Password</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
          onChangeText={setPassword}
          onSubmitEditing={() => void submit()}
          placeholder={mode === "sign-up" ? "At least 8 characters" : "Your password"}
          placeholderTextColor={colors.muted}
          secureTextEntry
          style={styles.input}
          textContentType={mode === "sign-in" ? "password" : "newPassword"}
          value={password}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <ActionButton
        disabled={busy || !email.trim() || !password}
        label={busy ? "One moment..." : mode === "sign-in" ? "Log in" : "Create account"}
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
          {mode === "sign-in" ? "New here? Create an account" : "Already have an account? Log in"}
        </Text>
      </Pressable>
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
