import { isValidDateISO, isValidTime } from "../dateUtils.js";

const STORAGE_KEY = "agenda_data_v1";
const CORRUPT_KEY = "agenda_data_v1_corrupt_backup";
const VERSION = 1;

const CATEGORIES = ["Pessoal", "Trabalho", "Estudos", "Treino", "Compromisso", "Outro"];

/** @typedef {'pendente'|'em_andamento'|'em_atraso'|'concluida'|'cancelada'} EventStatus */

const STATUSES = /** @type {const} */ ([
  "pendente",
  "em_andamento",
  "em_atraso",
  "concluida",
  "cancelada",
]);

/** @type {Record<EventStatus, string>} */
const STATUS_LABELS = {
  pendente: "Pendente",
  em_andamento: "Em andamento",
  em_atraso: "Em atraso",
  concluida: "Concluída",
  cancelada: "Cancelada",
};

/** @typedef {{
 *  id: string,
 *  title: string,
 *  date: string,
 *  startTime: string|null,
 *  endTime: string|null,
 *  description: string,
 *  category: string,
 *  status: EventStatus,
 *  completed: boolean,
 *  createdAt: string,
 *  updatedAt: string
 * }} AgendaEvent */

/** @type {{ type: string, message: string }|null} */
let lastStorageWarning = null;

export function getCategories() {
  return [...CATEGORIES];
}

export function getStatuses() {
  return [...STATUSES];
}

/** @param {string} status */
export function getStatusLabel(status) {
  return STATUS_LABELS[/** @type {EventStatus} */ (status)] || STATUS_LABELS.pendente;
}

/** @param {string} status */
export function statusSortRank(status) {
  switch (status) {
    case "em_atraso":
      return 0;
    case "em_andamento":
      return 1;
    case "pendente":
      return 2;
    case "concluida":
      return 3;
    case "cancelada":
      return 4;
    default:
      return 2;
  }
}

/** @param {string} value @returns {value is EventStatus} */
export function isValidStatus(value) {
  return STATUSES.includes(/** @type {EventStatus} */ (value));
}

/** @param {AgendaEvent| { status?: string, completed?: boolean }} event */
export function isInactiveStatus(event) {
  const status = resolveStatus(event);
  return status === "concluida" || status === "cancelada";
}

/**
 * @param {{ status?: unknown, completed?: unknown }} e
 * @returns {EventStatus}
 */
function resolveStatus(e) {
  if (typeof e.status === "string" && isValidStatus(e.status)) {
    return e.status;
  }
  if (e.completed === true) return "concluida";
  return "pendente";
}

export function consumeStorageWarning() {
  const w = lastStorageWarning;
  lastStorageWarning = null;
  return w;
}

function emptyStore() {
  return { version: VERSION, events: /** @type {AgendaEvent[]} */ ([]) };
}

function createId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function nowISO() {
  return new Date().toISOString();
}

/**
 * @param {unknown} raw
 * @returns {AgendaEvent|null}
 */
function sanitizeEvent(raw) {
  if (!raw || typeof raw !== "object") return null;
  const e = /** @type {Record<string, unknown>} */ (raw);
  const title = String(e.title ?? "").trim();
  const date = String(e.date ?? "").trim();
  if (!title || !isValidDateISO(date)) return null;

  let startTime = e.startTime == null || e.startTime === "" ? null : String(e.startTime);
  let endTime = e.endTime == null || e.endTime === "" ? null : String(e.endTime);
  if (!isValidTime(startTime) || !isValidTime(endTime)) return null;
  if (!startTime) endTime = null;

  let category = String(e.category ?? "Pessoal").trim() || "Pessoal";
  if (!CATEGORIES.includes(category)) category = "Outro";

  const status = resolveStatus(e);

  return {
    id: typeof e.id === "string" && e.id ? e.id : createId(),
    title,
    date,
    startTime,
    endTime,
    description: String(e.description ?? "").trim(),
    category,
    status,
    completed: status === "concluida",
    createdAt: typeof e.createdAt === "string" ? e.createdAt : nowISO(),
    updatedAt: typeof e.updatedAt === "string" ? e.updatedAt : nowISO(),
  };
}

/**
 * @param {string} raw
 * @returns {{ store: ReturnType<typeof emptyStore>, recovered: boolean, dropped: number, migrated: boolean }}
 */
function parseStore(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try {
      localStorage.setItem(CORRUPT_KEY, raw);
    } catch {
      /* ignore */
    }
    lastStorageWarning = {
      type: "corrupt",
      message: "Os dados salvos estavam corrompidos. Sua agenda foi reiniciada com segurança.",
    };
    return { store: emptyStore(), recovered: true, dropped: 0, migrated: false };
  }

  if (!parsed || typeof parsed !== "object") {
    lastStorageWarning = {
      type: "corrupt",
      message: "Formato de dados inválido. Agenda reiniciada.",
    };
    return { store: emptyStore(), recovered: true, dropped: 0, migrated: false };
  }

  const list = Array.isArray(parsed.events) ? parsed.events : Array.isArray(parsed) ? parsed : null;
  if (!list) {
    lastStorageWarning = {
      type: "corrupt",
      message: "Não foi possível ler os eventos. Agenda reiniciada.",
    };
    return { store: emptyStore(), recovered: true, dropped: 0, migrated: false };
  }

  const events = [];
  let dropped = 0;
  let migrated = false;
  for (const item of list) {
    if (
      item &&
      typeof item === "object" &&
      !isValidStatus(/** @type {Record<string, unknown>} */ (item).status)
    ) {
      migrated = true;
    }
    const clean = sanitizeEvent(item);
    if (clean) events.push(clean);
    else dropped += 1;
  }

  if (dropped > 0) {
    lastStorageWarning = {
      type: "partial",
      message: `${dropped} evento(s) inválido(s) foram ignorados ao carregar.`,
    };
  }

  return {
    store: { version: VERSION, events },
    recovered: false,
    dropped,
    migrated,
  };
}

function readStore() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    lastStorageWarning = {
      type: "unavailable",
      message: "Não foi possível acessar o armazenamento local deste navegador.",
    };
    return emptyStore();
  }

  if (raw == null || raw === "") {
    return emptyStore();
  }

  const { store, recovered, dropped, migrated } = parseStore(raw);
  if (recovered || dropped > 0 || migrated || store.version !== VERSION) {
    writeStore(store);
  }
  return store;
}

/**
 * @param {{ version: number, events: AgendaEvent[] }} store
 * @returns {boolean}
 */
function writeStore(store) {
  const payload = JSON.stringify({ version: VERSION, events: store.events });
  try {
    localStorage.setItem(STORAGE_KEY, payload);
    return true;
  } catch (err) {
    const quota = err && /** @type {DOMException} */ (err).name === "QuotaExceededError";
    lastStorageWarning = {
      type: quota ? "quota" : "write",
      message: quota
        ? "Espaço de armazenamento cheio. Exporte um backup e remova eventos antigos."
        : "Não foi possível salvar. Suas alterações desta sessão podem não persistir.",
    };
    return false;
  }
}

/** @returns {AgendaEvent[]} */
export function getEvents() {
  return readStore().events.map((e) => ({ ...e }));
}

/** @param {AgendaEvent[]} events */
export function saveEvents(events) {
  const cleaned = [];
  for (const item of events) {
    const clean = sanitizeEvent(item);
    if (clean) cleaned.push(clean);
  }
  const ok = writeStore({ version: VERSION, events: cleaned });
  return { ok, events: cleaned.map((e) => ({ ...e })) };
}

/**
 * @param {Partial<AgendaEvent> & { title: string, date: string }} data
 */
export function createEvent(data) {
  const store = readStore();
  const event = sanitizeEvent({
    ...data,
    id: createId(),
    createdAt: nowISO(),
    updatedAt: nowISO(),
  });
  if (!event) {
    throw new Error("Dados do evento inválidos.");
  }
  store.events.push(event);
  const ok = writeStore(store);
  return { ok, event: { ...event } };
}

/**
 * @param {string} id
 * @param {Partial<AgendaEvent>} patch
 */
export function updateEvent(id, patch) {
  const store = readStore();
  const idx = store.events.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error("Evento não encontrado.");
  const merged = sanitizeEvent({
    ...store.events[idx],
    ...patch,
    id,
    updatedAt: nowISO(),
    createdAt: store.events[idx].createdAt,
  });
  if (!merged) throw new Error("Dados do evento inválidos.");
  store.events[idx] = merged;
  const ok = writeStore(store);
  return { ok, event: { ...merged } };
}

/** @param {string} id */
export function deleteEvent(id) {
  const store = readStore();
  const next = store.events.filter((e) => e.id !== id);
  if (next.length === store.events.length) throw new Error("Evento não encontrado.");
  store.events = next;
  const ok = writeStore(store);
  return { ok };
}

/** @param {string} id */
export function toggleComplete(id) {
  const store = readStore();
  const event = store.events.find((e) => e.id === id);
  if (!event) throw new Error("Evento não encontrado.");
  const nextStatus = event.status === "concluida" ? "pendente" : "concluida";
  event.status = nextStatus;
  event.completed = nextStatus === "concluida";
  event.updatedAt = nowISO();
  const ok = writeStore(store);
  return { ok, event: { ...event } };
}

/**
 * @param {string} id
 * @param {string} status
 */
export function setStatus(id, status) {
  if (!isValidStatus(status)) throw new Error("Status inválido.");
  return updateEvent(id, { status });
}

/**
 * Merge por id: backup sobrescreve mesmo id; novos entram; locais sem id no backup permanecem.
 * @param {unknown} backupData
 */
export function mergeFromBackup(backupData) {
  const store = readStore();
  let incoming = [];
  if (Array.isArray(backupData)) {
    incoming = backupData;
  } else if (backupData && typeof backupData === "object" && Array.isArray(/** @type {any} */ (backupData).events)) {
    incoming = /** @type {any} */ (backupData).events;
  } else {
    throw new Error("Arquivo de backup inválido.");
  }

  const map = new Map(store.events.map((e) => [e.id, e]));
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of incoming) {
    const clean = sanitizeEvent(item);
    if (!clean) {
      skipped += 1;
      continue;
    }
    if (map.has(clean.id)) {
      map.set(clean.id, clean);
      updated += 1;
    } else {
      map.set(clean.id, clean);
      added += 1;
    }
  }

  const events = [...map.values()];
  const ok = writeStore({ version: VERSION, events });
  return { ok, added, updated, skipped, events: events.map((e) => ({ ...e })) };
}

export function exportPayload() {
  const store = readStore();
  return {
    version: VERSION,
    exportedAt: nowISO(),
    events: store.events.map((e) => ({ ...e })),
  };
}

export { STORAGE_KEY, VERSION, STATUS_LABELS };
