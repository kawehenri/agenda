const host = window.location.hostname;
export const isLocal = host === "localhost" || host === "127.0.0.1";

/** URL da API. Nesta máquina a porta 8000 está ocupada, então o Uvicorn local usa 8001. */
export const API_BASE = isLocal ? "http://127.0.0.1:8001" : "https://agenda-api-00qp.onrender.com";

/** Preencha depois de criar o projeto no Supabase (chave anônima é pública). */
export const SUPABASE_URL = "https://kzabhotitaylxenrgvar.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt6YWJob3RpdGF5bHhlbnJndmFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNDQ4OTAsImV4cCI6MjExMjkyMDg5MH0.EpHEeF-wh9Iee0QzMvpxq2B3rLM_k0ZdeWloS4Ex4ds";

export function isSupabaseConfigured() {
  const urlOk = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("SEU-PROJETO");
  const keyOk = SUPABASE_ANON_KEY.length > 20 && !SUPABASE_ANON_KEY.includes("SUA_ANON");
  return urlOk && keyOk;
}
