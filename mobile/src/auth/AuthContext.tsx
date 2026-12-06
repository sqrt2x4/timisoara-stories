import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { PropsWithChildren } from "react";

import { GUEST_ID_KEY, supabase } from "./supabase";

type AuthContextValue = {
  session: Session | null;
  guestId: string | null;
  loading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<boolean>;
  startGuestSession: () => Promise<void>;
  endSession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [guestId, setGuestId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const subscription = supabase?.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setSession(nextSession);
    }).data.subscription;

    async function restoreSession() {
      try {
        const storedGuestId = await AsyncStorage.getItem(GUEST_ID_KEY);
        if (supabase) {
          const { data, error } = await supabase.auth.getSession();
          if (error) throw error;
          if (active) {
            setSession(data.session);
            setGuestId(data.session ? null : storedGuestId);
          }
        } else if (active) {
          setGuestId(storedGuestId);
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
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      guestId,
      loading,
      authError,
      async signIn(email, password) {
        if (!supabase) {
          throw new Error("Account sign-in is not configured. Add the Supabase settings first.");
        }
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await AsyncStorage.removeItem(GUEST_ID_KEY);
        setGuestId(null);
      },
      async signUp(email, password) {
        if (!supabase) {
          throw new Error("Account sign-up is not configured. Add the Supabase settings first.");
        }
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (data.session) {
          await AsyncStorage.removeItem(GUEST_ID_KEY);
          setGuestId(null);
        }
        return data.session !== null;
      },
      async startGuestSession() {
        const id = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        await AsyncStorage.setItem(GUEST_ID_KEY, id);
        setGuestId(id);
      },
      async endSession() {
        if (supabase) {
          const { error } = await supabase.auth.signOut();
          if (error) throw error;
        }
        await AsyncStorage.removeItem(GUEST_ID_KEY);
        setSession(null);
        setGuestId(null);
      },
    }),
    [authError, guestId, loading, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
