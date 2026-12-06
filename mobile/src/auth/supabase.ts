import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const GUEST_ID_KEY = "timisoara-stories.guest-id";

export const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          autoRefreshToken: true,
          detectSessionInUrl: false,
          persistSession: true,
          storage: AsyncStorage,
        },
      })
    : null;

export async function getAuthHeaders(): Promise<Record<string, string>> {
  if (supabase) {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error(`Could not read the account session: ${error.message}`);
    if (data.session) {
      return { Authorization: `Bearer ${data.session.access_token}` };
    }
  }

  const guestId = await AsyncStorage.getItem(GUEST_ID_KEY);
  return guestId ? { "X-Guest-Id": guestId } : {};
}
