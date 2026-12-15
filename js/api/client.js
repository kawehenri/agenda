import { API_BASE, isLocal } from "../config.js";
import { getAccessToken } from "../auth/session.js";

const WAKE_BUDGET_MS = 50000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
    try {
      const response = await fetch(`${API_BASE}/health`, { cache: "no-store" });
      if (response.ok) return;
    } catch {
      /* ainda acordando */
    }
    await sleep(1500);
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 */
async function request(path, options, body) {
  const method = options.method || "GET";
  const headers = { Accept: "application/json" };
  const token = await getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method, headers, body, cache: "no-store" });
  } catch {
    const error = new Error(offlineMessage());
    error.network = true;
    throw error;
  }

  if (response.status === 204) return null;

  let data = null;
  try {
    data = await response.json();
  } catch {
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
    if (isLocal || !err || !err.network) throw err;
    await wakeApi();
    return await request(path, options, body);
  }
}
