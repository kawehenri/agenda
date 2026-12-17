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

/**
 * @param {string} provider
 * @returns {"google"}
 */
function oauthProvider(provider) {
  if (provider !== "google") {
    throw new Error("Provedor de acesso desconhecido.");
  }
  return provider;
}

/**
 * Traduz falhas do redirect OAuth. Não usa a mensagem crua do provedor como dado de perfil.
 * @param {string} error
 * @param {string} [code]
 * @param {string} [description]
 */
export function mapAuthError(error, code = "", description = "") {
  const blob = `${error} ${code} ${description}`.toLowerCase();
  if (blob.includes("access_denied") || blob.includes("cancel")) {
    return "Autenticação cancelada.";
  }
  if (
    blob.includes("email_exists") ||
    blob.includes("email_conflict") ||
    blob.includes("already registered") ||
    blob.includes("already been registered") ||
    blob.includes("already exists") ||
    blob.includes("identity_already_exists") ||
    blob.includes("already linked") ||
    blob.includes("manual_linking") ||
    blob.includes("multiple accounts")
  ) {
    return "Este e-mail já tem uma conta. Entre com e-mail e senha e vincule o provedor em Contas.";
  }
  if (blob.includes("not enabled") || blob.includes("unsupported provider") || blob.includes("provider is not enabled")) {
    return "Este acesso ainda não está disponível. Conclua a configuração do provedor no painel.";
  }
  if (blob.includes("expired") || blob.includes("invalid") || blob.includes("signature")) {
    return "Não foi possível confirmar o acesso. Tente de novo.";
  }
  return "Não foi possível autenticar. Tente de novo.";
}

/** @type {string | null} */
let storedCallbackError = null;

export function clearAuthCallbackError() {
  storedCallbackError = "";
}

/**
 * Lê error/error_code/error_description do retorno OAuth e limpa a URL.
 * O parâmetro code do PKCE permanece para o cliente Supabase.
 * Chamadas seguintes na mesma abertura da tela repetem a mesma mensagem.
 */
export function consumeAuthCallbackError() {
  if (storedCallbackError !== null) return storedCallbackError;
  const url = new URL(window.location.href);
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ""));
  const error = url.searchParams.get("error") || hashParams.get("error") || "";
  const code = url.searchParams.get("error_code") || hashParams.get("error_code") || "";
  const description = url.searchParams.get("error_description") || hashParams.get("error_description") || "";
  if (!error && !code && !description) return "";

  url.searchParams.delete("error");
  url.searchParams.delete("error_code");
  url.searchParams.delete("error_description");
  ["error", "error_code", "error_description"].forEach((key) => hashParams.delete(key));
  const nextHash = hashParams.toString();
  url.hash = nextHash ? `#${nextHash}` : "";
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  storedCallbackError = mapAuthError(error, code, description);
  return storedCallbackError;
}

/**
 * @param {"google"} provider
 */
function oauthOptions(provider) {
  oauthProvider(provider);
  return {
    redirectTo: window.location.origin,
    skipBrowserRedirect: true,
    queryParams: { prompt: "select_account" },
  };
}

/**
 * Confere a URL do Supabase antes de sair da tela.
 * Um 302 opaco segue para o provedor. Um erro legível permanece aqui, em português.
 * @param {string | null | undefined} url
 */
async function followProviderUrl(url) {
  if (!url) throw new Error("Não foi possível autenticar. Tente de novo.");
  let response;
  try {
    response = await fetch(url, { redirect: "manual" });
  } catch {
    window.location.assign(url);
    return;
  }
  const redirecting = response.type === "opaqueredirect" || response.status === 0 || (response.status >= 300 && response.status < 400);
  if (redirecting || response.ok) {
    window.location.assign(url);
    return;
  }
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  const msg = String(payload.msg || payload.error_description || payload.message || payload.error || "");
  const code = String(payload.error_code || payload.error || "");
  throw new Error(mapAuthError(msg, code, msg));
}

/**
 * Inicia o redirect oficial. A sessão que volta é a mesma do login por senha.
 * @param {"google"} provider
 */
export async function signInWithProvider(provider) {
  const sb = getSupabase();
  if (!sb) throw new Error("Configure SUPABASE_URL e SUPABASE_ANON_KEY em js/config.js.");
  const name = oauthProvider(provider);
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: name,
    options: oauthOptions(name),
  });
  if (error) throw new Error(mapAuthError(error.message || "", error.code || "", error.message || ""));
  await followProviderUrl(data?.url);
}

/**
 * Vincula o provedor à sessão já aberta. Exige o usuário autenticado.
 * @param {"google"} provider
 */
export async function linkProvider(provider) {
  const sb = getSupabase();
  if (!sb) throw new Error("Configure SUPABASE_URL e SUPABASE_ANON_KEY em js/config.js.");
  const name = oauthProvider(provider);
  const { data, error } = await sb.auth.linkIdentity({
    provider: name,
    options: oauthOptions(name),
  });
  if (error) throw new Error(mapAuthError(error.message || "", error.code || "", error.message || ""));
  await followProviderUrl(data?.url);
}

/** Provedores já ligados a esta conta (email, google). */
export async function linkedProviders() {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.auth.getUser();
  if (error) throw new Error(error.message || "Não foi possível consultar as contas vinculadas.");
  const identities = data.user?.identities ?? [];
  return identities.map((identity) => identity.provider).filter((provider) => typeof provider === "string");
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
