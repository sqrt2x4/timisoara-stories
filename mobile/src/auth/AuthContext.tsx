import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { Linking } from "react-native";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { PropsWithChildren } from "react";

import { AUTH_REDIRECT_URL, GUEST_ID_KEY, supabase } from "./supabase";
import { setApiLanguage } from "../i18n";
import type { Language } from "../i18n";

const STORY_NAME_KEY = "timisoara-stories.story-name";
const LANGUAGE_KEY = "timisoara-stories.language";

type AuthContextValue = {
  session: Session | null;
  guestId: string | null;
  storyName: string | null;
  language: Language;
  loading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<boolean>;
  resendConfirmation: (email: string) => Promise<void>;
  updateStoryName: (name: string) => Promise<void>;
  updateLanguage: (language: Language) => Promise<void>;
  startGuestSession: () => Promise<void>;
  endSession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function storyNameFromSession(session: Session | null): string | null {
  const storyName = session?.user.user_metadata?.story_name;
  return typeof storyName === "string" && storyName.trim() ? storyName.trim() : null;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [guestId, setGuestId] = useState<string | null>(null);
  const [storyName, setStoryName] = useState<string | null>(null);
  const [language, setLanguage] = useState<Language>("en");
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const subscription = supabase?.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setStoryName(storyNameFromSession(nextSession));
      }
    }).data.subscription;

    async function handleAuthCallback(url: string) {
      if (!supabase) return;
      const callback = new URL(url);
      const expectedCallback = new URL(AUTH_REDIRECT_URL);
      if (
        callback.protocol !== expectedCallback.protocol ||
        callback.host !== expectedCallback.host ||
        callback.pathname !== expectedCallback.pathname
      ) {
        return;
      }

      const parameters = callback.hash
        ? new URLSearchParams(callback.hash.slice(1))
        : callback.searchParams;
      const callbackError = parameters.get("error_description") ?? parameters.get("error");
      if (callbackError) throw new Error(callbackError);

      const accessToken = parameters.get("access_token");
      const refreshToken = parameters.get("refresh_token");
      if (!accessToken || !refreshToken) return;

      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) throw error;
      await AsyncStorage.multiRemove([GUEST_ID_KEY, STORY_NAME_KEY]);
      if (active) {
        setGuestId(null);
        setStoryName(null);
        setAuthError(null);
      }
    }

    function reportCallbackError(error: unknown) {
      if (active) {
        setAuthError(
          error instanceof Error ? error.message : "Could not confirm the account email.",
        );
      }
    }

    const linkSubscription = Linking.addEventListener("url", ({ url }) => {
      void handleAuthCallback(url).catch(reportCallbackError);
    });
    void Linking.getInitialURL()
      .then((url) => (url ? handleAuthCallback(url) : undefined))
      .catch(reportCallbackError);

    async function restoreSession() {
      try {
        const [storedGuestId, storedStoryName, storedLanguage] = await Promise.all([
          AsyncStorage.getItem(GUEST_ID_KEY),
          AsyncStorage.getItem(STORY_NAME_KEY),
          AsyncStorage.getItem(LANGUAGE_KEY),
        ]);
        const restoredLanguage: Language = storedLanguage === "ro" ? "ro" : "en";
        setApiLanguage(restoredLanguage);
        if (supabase) {
          const { data, error } = await supabase.auth.getSession();
          if (error) throw error;
          if (active) {
            setLanguage(restoredLanguage);
            setSession(data.session);
            setGuestId(data.session ? null : storedGuestId);
            setStoryName(data.session ? storyNameFromSession(data.session) : storedStoryName);
          }
        } else if (active) {
          setLanguage(restoredLanguage);
          setGuestId(storedGuestId);
          setStoryName(storedStoryName);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void restoreSession().catch((error: unknown) => {
      if (active) {
        setAuthError(
          error instanceof Error ? error.message : "Could not restore the account session.",
        );
      }
    });
    return () => {
      active = false;
      subscription?.unsubscribe();
      linkSubscription.remove();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      guestId,
      storyName,
      language,
      loading,
      authError,
      async signIn(email, password) {
        if (!supabase) {
          throw new Error("Account sign-in is not configured. Add the Supabase settings first.");
        }
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await AsyncStorage.multiRemove([GUEST_ID_KEY, STORY_NAME_KEY]);
        setGuestId(null);
        setStoryName(storyNameFromSession(data.session));
      },
      async signUp(email, password) {
        if (!supabase) {
          throw new Error("Account sign-up is not configured. Add the Supabase settings first.");
        }
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: AUTH_REDIRECT_URL },
        });
        if (error) throw error;
        if (data.session) {
          await AsyncStorage.multiRemove([GUEST_ID_KEY, STORY_NAME_KEY]);
          setGuestId(null);
          setStoryName(storyNameFromSession(data.session));
        }
        return data.session !== null;
      },
      async resendConfirmation(email) {
        if (!supabase) {
          throw new Error("Account sign-up is not configured. Add the Supabase settings first.");
        }
        const { error } = await supabase.auth.resend({
          type: "signup",
          email,
          options: { emailRedirectTo: AUTH_REDIRECT_URL },
        });
        if (error) throw error;
      },
      async updateStoryName(name) {
        const normalizedName = name.trim();
        if (!normalizedName) throw new Error("Enter a story name before saving.");
        if (session && supabase) {
          const { error } = await supabase.auth.updateUser({
            data: { story_name: normalizedName },
          });
          if (error) throw error;
          setStoryName(normalizedName);
          return;
        }
        if (!guestId) throw new Error("Start a guest session or sign in to save a story name.");
        await AsyncStorage.setItem(STORY_NAME_KEY, normalizedName);
        setStoryName(normalizedName);
      },
      async updateLanguage(nextLanguage) {
        await AsyncStorage.setItem(LANGUAGE_KEY, nextLanguage);
        setApiLanguage(nextLanguage);
        setLanguage(nextLanguage);
      },
      async startGuestSession() {
        const id = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        const storedStoryName = await AsyncStorage.getItem(STORY_NAME_KEY);
        await AsyncStorage.setItem(GUEST_ID_KEY, id);
        setGuestId(id);
        setStoryName(storedStoryName);
      },
      async endSession() {
        if (supabase) {
          const { error } = await supabase.auth.signOut();
          if (error) throw error;
        }
        await AsyncStorage.multiRemove([GUEST_ID_KEY, STORY_NAME_KEY]);
        setSession(null);
        setGuestId(null);
        setStoryName(null);
      },
    }),
    [authError, guestId, language, loading, session, storyName],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
