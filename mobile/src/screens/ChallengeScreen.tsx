import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import type { RootStackParamList } from "../../App";
import { getChallenge, solveChallenge } from "../api/client";
import type { Challenge } from "../api/types";
import { ErrorState, LoadingState } from "../components/AsyncState";
import { Screen } from "../components/Screen";
import { colors } from "../theme";
import { useAuth } from "../auth/AuthContext";
import { ActionButton } from "../components/ActionButton";
import { localizedText } from "../i18n";

type Props = NativeStackScreenProps<RootStackParamList, "Challenge">;

export function ChallengeScreen({ route, navigation }: Props) {
  const { challengeId, locationName } = route.params;
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<{ correct: boolean; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const { guestId, language, storyName } = useAuth();
  const text = (english: string, romanian: string) =>
    localizedText(language, english, romanian);

  useEffect(() => {
    navigation.setOptions({ title: text("Location challenge", "Provocare la obiectiv") });
  }, [language, navigation]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setChallenge(await getChallenge(challengeId));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : text("Could not load this challenge.", "Provocarea nu a putut fi încărcată."));
    } finally {
      setLoading(false);
    }
  }, [challengeId, language]);

  useEffect(() => {
    if (guestId && challengeId !== "union-square-gate") return;
    void load();
  }, [guestId, load]);

  if (guestId && challengeId !== "union-square-gate") {
    return (
      <Screen>
        <Text style={styles.title}>{text("A story for account holders", "O poveste pentru utilizatorii cu cont")}</Text>
        <Text style={styles.hint}>
          {text(
            "Guests can unlock the Union Square story. Create an account to discover every place.",
            "Oaspeții pot debloca povestea din Piața Unirii. Creează un cont pentru a descoperi toate locurile.",
          )}
        </Text>
        <ActionButton
          label={text("Back to the map", "Înapoi la hartă")}
          onPress={() => navigation.goBack()}
          variant="secondary"
        />
        <ActionButton
          label={text("Sign in or create an account", "Autentifică-te sau creează un cont")}
          onPress={() => navigation.navigate("Login")}
        />
      </Screen>
    );
  }

  async function submitAnswer() {
    if (!answer.trim() || submitting || challenge?.completed) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);
    try {
      const result = await solveChallenge(challengeId, answer);
      const resultMessage = result.storyCompleted
          ? `${result.message} ${result.completion?.title ?? ""}`
          : result.message;
      setFeedback({
        correct: result.correct,
        message:
          result.correct && storyName ? `${storyName}, ${resultMessage}` : resultMessage,
      });
      if (result.correct) {
        setAnswer("");
        setChallenge((currentChallenge) =>
          currentChallenge
            ? {
                ...currentChallenge,
                completed: true,
                correctAnswer: result.correctAnswer,
              }
            : currentChallenge,
        );
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : text("Could not submit your answer.", "Răspunsul nu a putut fi trimis."));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingState label={text("Unlocking the riddle...", "Se pregătește ghicitoarea...")} />;
  if (error && !challenge) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!challenge) return null;
  if (challenge.completed && challenge.correctAnswer === null) {
    return (
      <ErrorState
        message={text("Could not load the correct answer.", "Răspunsul corect nu a putut fi încărcat.")}
        onRetry={() => void load()}
      />
    );
  }

  return (
    <Screen>
      <Text style={styles.eyebrow}>{text("🕵️  FIELD NOTE ·", "🕵️  NOTĂ DE TEREN ·")} {locationName.toUpperCase()}</Text>
      <Text style={styles.title}>
        {challenge.completed
          ? text("Clue completed!", "Indiciu rezolvat!")
          : text("Crack the clue!", "Descifrează indiciul!")}
      </Text>
      <View style={styles.clueCard}>
        <Text style={styles.clueSticker}>📜</Text>
        <Text style={styles.prompt}>{challenge.prompt}</Text>
        {!challenge.completed ? (
          <Text style={styles.hint}>{text("Hint:", "Indiciu:")} {challenge.hint}</Text>
        ) : null}
      </View>
      {challenge.completed ? (
        <View style={styles.answerCard}>
          <Text style={styles.answerLabel}>{text("Correct answer", "Răspuns corect")}</Text>
          <Text style={styles.correctAnswer}>{challenge.correctAnswer}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.label}>{text("Your answer", "Răspunsul tău")}</Text>
          <TextInput
            autoCapitalize="none"
            editable={!submitting}
            onChangeText={setAnswer}
            onSubmitEditing={() => void submitAnswer()}
            placeholder={text("Type your answer", "Scrie răspunsul")}
            placeholderTextColor="#7b858e"
            returnKeyType="done"
            style={styles.input}
            value={answer}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!answer.trim() || submitting}
            onPress={() => void submitAnswer()}
            style={[styles.button, (!answer.trim() || submitting) && styles.disabled]}
          >
            <Text style={styles.buttonLabel}>
              {submitting ? text("Checking...", "Se verifică...") : text("Submit answer", "Trimite răspunsul")}
            </Text>
          </Pressable>
        </>
      )}
      {feedback ? (
        <Text style={[styles.feedback, feedback.correct ? styles.success : styles.failure]}>
          {feedback.message}
        </Text>
      ) : null}
      {error ? <Text style={styles.failure}>{error}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: { color: colors.pinkDark, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  title: { color: colors.ink, fontSize: 34, fontWeight: "900", marginTop: 10 },
  clueCard: {
    backgroundColor: colors.lavender,
    borderColor: "#DCCDF8",
    borderRadius: 24,
    borderWidth: 1,
    marginTop: 24,
    padding: 22,
  },
  clueSticker: { fontSize: 34, marginBottom: 12 },
  prompt: { color: colors.ink, fontSize: 22, fontWeight: "700", lineHeight: 30 },
  hint: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: 18 },
  label: { color: colors.ink, fontSize: 16, fontWeight: "700", marginTop: 28 },
  answerCard: {
    backgroundColor: colors.white,
    borderColor: colors.pink,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 20,
    padding: 18,
  },
  answerLabel: { color: colors.pinkDark, fontSize: 13, fontWeight: "800", letterSpacing: 0.6 },
  correctAnswer: { color: colors.ink, fontSize: 20, fontWeight: "800", marginTop: 8 },
  input: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 17,
    marginTop: 10,
    padding: 15,
  },
  button: { alignItems: "center", backgroundColor: colors.pink, borderRadius: 18, marginTop: 16, padding: 17 },
  disabled: { opacity: 0.45 },
  buttonLabel: { color: colors.white, fontSize: 16, fontWeight: "800" },
  feedback: { fontSize: 16, fontWeight: "700", lineHeight: 23, marginTop: 20 },
  success: { color: colors.pinkDark },
  failure: { color: colors.danger },
});
