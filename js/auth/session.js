import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.10";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "../config.js";

/** @type {import('https://esm.sh/@supabase/supabase-js@2.47.10').SupabaseClient | null} */
let client = null;

function isIosWebKit() {
  const ua = navigator.userAgent || "";
  if (/iP(ad|hone|od)/.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // getSession espera navigator.locks sem prazo. No Safari do iPad esse
        // pedido pode nunca resolver, e a tela fica em "Carregando…" para sempre.
        ...(isIosWebKit() ? { lock: async (_name, _acquireTimeout, fn) => await fn() } : {}),
      },
    });
  }
  return client;
}

export async function currentSession() {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session ?? null;
}

export async function getAccessToken() {
  const session = await currentSession();
  return session?.access_token ?? null;
}

/**
 * @param {string} email
 * @param {string} password
 */
export async function signIn(email, password) {
  const sb = getSupabase();
  if (!sb) throw new Error("Configure SUPABASE_URL e SUPABASE_ANON_KEY em js/config.js.");
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  return data.session;
}

/**
 * @param {string} email
 * @param {string} password
 */
export async function signUp(email, password) {
  const sb = getSupabase();
  if (!sb) throw new Error("Configure SUPABASE_URL e SUPABASE_ANON_KEY em js/config.js.");
  const { data, error } = await sb.auth.signUp({ email, password });
  if (error) throw new Error(error.message);
  return data;
}

export async function signOut() {
  const sb = getSupabase();
  if (!sb) return;
  await sb.auth.signOut();
}

/** @param {string} email */
export async function requestPasswordReset(email) {
  const sb = getSupabase();
  if (!sb) throw new Error("Configure SUPABASE_URL e SUPABASE_ANON_KEY em js/config.js.");
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  });
  if (error) throw new Error(error.message);
}

/** @param {string} password */
export async function updatePassword(password) {
  const sb = getSupabase();
  if (!sb) throw new Error("Configure SUPABASE_URL e SUPABASE_ANON_KEY em js/config.js.");
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

/** @param {(event: string, session: object | null) => void} fn */
export function onAuthChange(fn) {
  const sb = getSupabase();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((event, session) => {
    fn(event, session);
  });
  return () => data.subscription.unsubscribe();
}
