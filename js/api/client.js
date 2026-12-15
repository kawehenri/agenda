import { API_BASE, isLocal } from "../config.js";
import { getAccessToken } from "../auth/session.js";

const WAKE_BUDGET_MS = 50000;
const REQUEST_TIMEOUT_MS = 25000;
const HEALTH_TIMEOUT_MS = 8000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isAbort(err) {
  return Boolean(err && (err.name === "AbortError" || err.timedOut));
}

function networkError(timedOut) {
  const error = new Error(offlineMessage());
  error.network = true;
  if (timedOut) error.timedOut = true;
  return error;
}

/**
 * O Safari do iPad pode deixar um fetch pendente para sempre (conexão morta,
 * aba suspensa). Sem abort, "Salvando…" e "Carregando sua conta…" não saem.
 * @param {AbortSignal} signal
 */
function whenAborted(signal) {
  return new Promise((_, reject) => {
    const fail = () => reject(networkError(true));
    if (signal.aborted) {
      fail();
      return;
    }
    signal.addEventListener("abort", fail, { once: true });
  });
}

function offlineMessage() {
  return isLocal
    ? "Não foi possível falar com a API. Confira se o backend está no ar."
    : "A agenda demorou a responder. Espere um instante e tente de novo.";
}

/**
 * O Render Free desliga a API. O primeiro pedido cai na borda, sem CORS,
 * e o navegador trata isso como falha de rede. Acordar em /health e repetir
 * o pedido deixa o salvamento concluir quando o processo volta.
 */
async function wakeApi() {
  const deadline = Date.now() + WAKE_BUDGET_MS;
  while (Date.now() < deadline) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
    try {
      const response = await fetch(`${API_BASE}/health`, { cache: "no-store", signal: controller.signal });
      if (response.ok) return;
    } catch {
      /* ainda acordando */
    } finally {
      clearTimeout(timer);
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) return;
    await sleep(Math.min(1500, remaining));
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 */
async function request(path, options, body) {
  const method = options.method || "GET";
  const headers = { Accept: "application/json" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const aborted = whenAborted(controller.signal);
  aborted.catch(() => {});

  try {
    const token = await Promise.race([getAccessToken(), aborted]);
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let response;
    try {
      response = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        body,
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (err) {
      throw networkError(isAbort(err) || controller.signal.aborted);
    }

    if (response.status === 204) return null;

    let data = null;
    try {
      data = await response.json();
    } catch (err) {
      if (isAbort(err) || controller.signal.aborted) throw networkError(true);
      data = null;
    }

    if (!response.ok) {
      const detail = data && typeof data === "object" ? data.detail : null;
      if ((response.status === 502 || response.status === 504) && typeof detail !== "string") {
        const error = new Error(offlineMessage());
        error.network = true;
        throw error;
      }
      const validation = Array.isArray(detail)
        ? detail
            .map((item) => (item && typeof item === "object" && typeof item.msg === "string" ? item.msg : ""))
            .filter(Boolean)
            .join(" ")
        : "";
      const message =
        typeof detail === "string" && detail.trim()
          ? detail
          : validation
            ? validation
            : response.status === 401
              ? "Sessão expirada. Entre de novo."
              : `Não foi possível concluir a operação (HTTP ${response.status}).`;
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }

    return data;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 */
export async function api(path, options = {}) {
  const body = options.body !== undefined ? JSON.stringify(options.body) : undefined;
  try {
    return await request(path, options, body);
  } catch (err) {
    if (isLocal || !err || !err.network || err.timedOut) throw err;
    await wakeApi();
    return await request(path, options, body);
  }
}
