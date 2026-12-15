import { api } from "./api/client.js";
import { addDaysISO, todayISO } from "./dateUtils.js";

/** @typedef {'today'|'calendar'|'list'|'kanban'|'finance'} ViewName */

/**
 * @typedef {{
 *  events: object[],
 *  cards: object[],
 *  transactions: object[],
 *  summary: { month: string, totalReceber: number, totalPagar: number, saldoPrevisto: number, saldoRealizado: number } | null,
 *  view: ViewName,
 *  selectedDate: string,
 *  calendarMonth: string,
 *  financeMonth: string,
 *  searchQuery: string,
 *  filters: { status: string, category: string, period: string },
 *  userEmail: string,
 *  lastSyncedAt: string | null,
 *  ready: boolean,
 * }} AppState
 */

function currentMonth() {
  return todayISO().slice(0, 7);
}

/** @type {AppState} */
let state = {
  events: [],
  cards: [],
  transactions: [],
  summary: null,
  view: "today",
  selectedDate: todayISO(),
  calendarMonth: todayISO(),
  financeMonth: currentMonth(),
  searchQuery: "",
  filters: { status: "", category: "", period: "" },
  userEmail: "",
  lastSyncedAt: null,
  ready: false,
};

/** @type {Set<(s: AppState) => void>} */
const listeners = new Set();

export function getState() {
  return state;
}

/** @param {(s: AppState) => void} fn */
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn(state);
}

/** @param {Partial<AppState>} partial */
function setState(partial) {
  state = { ...state, ...partial };
  emit();
}

/** @param {Partial<AppState>} partial */
function setSynced(partial) {
  setState({ ...partial, lastSyncedAt: new Date().toISOString() });
}

const sessionCache = {
  eventsCoveredUntil: "",
  cards: false,
  /** @type {Set<string>} */
  financeMonths: new Set(),
};

function clearSessionCache() {
  sessionCache.eventsCoveredUntil = "";
  sessionCache.cards = false;
  sessionCache.financeMonths = new Set();
}

function monthEnd(monthOrDate) {
  const month = (monthOrDate || todayISO()).slice(0, 7);
  const [year, mon] = month.split("-").map(Number);
  const last = new Date(year, mon, 0);
  const m = String(last.getMonth() + 1).padStart(2, "0");
  const d = String(last.getDate()).padStart(2, "0");
  return `${last.getFullYear()}-${m}-${d}`;
}

function desiredUntil() {
  const end = monthEnd(state.calendarMonth);
  const horizon = addDaysISO(todayISO(), 183);
  return end > horizon ? end : horizon;
}

/** @param {string} have @param {string} need */
function covers(have, need) {
  return Boolean(have) && have >= need;
}

/** @param {object[]} transactions @param {string} month */
function summarize(transactions, month) {
  let receber = 0;
  let pagar = 0;
  let receitas = 0;
  let despesas = 0;
  let receitasOk = 0;
  let despesasOk = 0;
  for (const row of transactions) {
    if (!String(row.dueDate || "").startsWith(month)) continue;
    const amount = Number(row.amount) || 0;
    if (row.kind === "receita") {
      receitas += amount;
      if (row.status === "pendente") receber += amount;
      else receitasOk += amount;
    } else {
      despesas += amount;
      if (row.status === "pendente") pagar += amount;
      else despesasOk += amount;
    }
  }
  const round = (value) => Math.round(value * 100) / 100;
  return {
    month,
    totalReceber: round(receber),
    totalPagar: round(pagar),
    saldoPrevisto: round(receitas - despesas),
    saldoRealizado: round(receitasOk - despesasOk),
  };
}

/** @param {object[]} events */
function withOverdue(events) {
  const today = todayISO();
  return events.map((event) => {
    if ((event.status === "pendente" || event.status === "em_andamento") && event.date < today) {
      return { ...event, status: "em_atraso", completed: false };
    }
    if (event.status === "em_atraso" && event.date >= today) {
      return { ...event, status: "pendente", completed: false };
    }
    return event;
  });
}

/**
 * @param {object} event
 * @param {object | null | undefined} previous
 */
function transactionFromEvent(event, previous) {
  const brief = event.finance;
  return {
    id: brief.id,
    kind: brief.kind,
    description: previous?.description || event.title || "",
    amount: brief.amount,
    dueDate: brief.dueDate,
    paidDate: brief.paidDate ?? null,
    category: brief.category,
    status: brief.status,
    appointmentId: event.id,
    recurrenceId: brief.recurrenceId ?? null,
    createdAt: previous?.createdAt ?? null,
    updatedAt: previous?.updatedAt ?? null,
  };
}

/** @param {object[]} events @param {object[]} transactions */
function syncAllEvents(events, transactions) {
  const eventById = new Map(events.map((event) => [event.id, event]));
  /** @type {Set<string>} */
  const used = new Set();
  /** @type {object[]} */
  const next = [];
  for (const tx of transactions) {
    if (!tx.appointmentId) {
      next.push(tx);
      used.add(tx.id);
      continue;
    }
    const event = eventById.get(tx.appointmentId);
    if (!event) {
      next.push({ ...tx, appointmentId: null });
      used.add(tx.id);
      continue;
    }
    if (!event.finance) continue;
    next.push(transactionFromEvent(event, tx));
    used.add(event.finance.id);
  }
  for (const event of events) {
    if (event.finance && !used.has(event.finance.id)) next.push(transactionFromEvent(event, null));
  }
  return next;
}

/** @param {object | null | undefined} event */
function placeSavedEvent(event) {
  if (!event || !event.id) return;
  const events = withOverdue([...state.events.filter((item) => item.id !== event.id), event]);
  const transactions = syncAllEvents(events, state.transactions);
  setSynced({
    events,
    transactions,
    summary: summarize(transactions, state.financeMonth),
  });
}

/** @param {object | null | undefined} data */
function repeatNeedsRead(data) {
  const repeat = data && data.repeat;
  return repeat === "weekly" || repeat === "biweekly" || repeat === "monthly" || Boolean(data && data.clearRepeat);
}

export async function loadRemote() {
  const until = desiredUntil();
  const month = state.financeMonth;
  const [eventsResult, cardsResult, txResult] = await Promise.allSettled([
    api(`/appointments?until=${until}`),
    api("/kanban/cards"),
    api("/finance/transactions"),
  ]);
  /** @type {Partial<AppState>} */
  const partial = { ready: true };
  /** @type {unknown} */
  let firstError = null;
  if (eventsResult.status === "fulfilled") {
    partial.events = withOverdue(/** @type {object[]} */ (eventsResult.value));
    sessionCache.eventsCoveredUntil = until;
  } else {
    firstError = eventsResult.reason;
  }
  if (cardsResult.status === "fulfilled") {
    partial.cards = /** @type {object[]} */ (cardsResult.value);
    sessionCache.cards = true;
  } else if (!firstError) {
    firstError = cardsResult.reason;
  }
  if (txResult.status === "fulfilled") {
    const transactions = /** @type {object[]} */ (txResult.value);
    partial.transactions = transactions;
    partial.summary = summarize(transactions, month);
    sessionCache.financeMonths.add(month);
  } else if (!firstError) {
    firstError = txResult.reason;
  }
  setSynced(partial);
  if (firstError) throw firstError;
}

/** @param {object | null | undefined} event */
function keepEvent(event) {
  placeSavedEvent(event);
}

/** @param {unknown} err */
function asSavedFailure(err) {
  if (err && typeof err === "object") /** @type {{ saved?: boolean }} */ (err).saved = true;
  return err;
}

async function reloadEvents() {
  const until = desiredUntil();
  const events = withOverdue(/** @type {object[]} */ (await api(`/appointments?until=${until}`)));
  sessionCache.eventsCoveredUntil = until;
  const transactions = syncAllEvents(events, state.transactions);
  setSynced({
    events,
    transactions,
    summary: summarize(transactions, state.financeMonth),
  });
}

async function reloadCards() {
  const cards = /** @type {object[]} */ (await api("/kanban/cards"));
  sessionCache.cards = true;
  setSynced({ cards });
}

async function reloadFinanceMonth(month) {
  const rows = /** @type {object[]} */ (await api(`/finance/transactions?month=${month}`));
  const rest = state.transactions.filter((tx) => !String(tx.dueDate || "").startsWith(month));
  const transactions = [...rest, ...rows];
  sessionCache.financeMonths.add(month);
  setSynced({
    transactions,
    summary: summarize(transactions, state.financeMonth),
  });
}

function publishTransactions(transactions) {
  setSynced({
    transactions,
    summary: summarize(transactions, state.financeMonth),
  });
}

/** @param {string} email */
export function setUserEmail(email) {
  setState({ userEmail: email });
}

/** @param {ViewName} view */
export function setView(view) {
  setState({ view });
  if (!state.ready) return;
  if (view === "kanban" && !sessionCache.cards) {
    void reloadCards();
    return;
  }
  if (view === "finance" && !sessionCache.financeMonths.has(state.financeMonth)) {
    void reloadFinanceMonth(state.financeMonth);
    return;
  }
  const agenda = view === "today" || view === "calendar" || view === "list";
  if (agenda && !covers(sessionCache.eventsCoveredUntil, desiredUntil())) {
    void reloadEvents();
  }
}

/** @param {string} dateISO */
export function setSelectedDate(dateISO) {
  setState({ selectedDate: dateISO, calendarMonth: dateISO });
}

export function goToToday() {
  const t = todayISO();
  setState({ selectedDate: t, calendarMonth: t, view: "today" });
}

/** @param {string} monthISO */
export async function setCalendarMonth(monthISO) {
  setState({ calendarMonth: monthISO });
  if (covers(sessionCache.eventsCoveredUntil, desiredUntil())) return;
  await reloadEvents();
}

/** @param {string} query */
export function setSearchQuery(query) {
  setState({ searchQuery: query });
}

/** @param {'status'|'category'|'period'} key @param {string} value */
export function setFilter(key, value) {
  setState({ filters: { ...state.filters, [key]: value } });
}

/** @param {string} month */
export async function setFinanceMonth(month) {
  setState({ financeMonth: month, summary: summarize(state.transactions, month) });
  if (sessionCache.financeMonths.has(month)) return;
  await reloadFinanceMonth(month);
}

/** @param {object} data */
export async function createEvent(data) {
  const event = await api("/appointments", { method: "POST", body: data });
  if (repeatNeedsRead(data)) {
    try {
      await reloadEvents();
    } catch (err) {
      keepEvent(event);
      throw asSavedFailure(err);
    }
  }
  placeSavedEvent(event);
  return event;
}

/** @param {string} id @param {object} patch */
export async function updateEvent(id, patch) {
  const event = await api(`/appointments/${id}`, { method: "PATCH", body: patch });
  if (repeatNeedsRead(patch)) {
    try {
      await reloadEvents();
    } catch (err) {
      keepEvent(event);
      throw asSavedFailure(err);
    }
  }
  placeSavedEvent(event);
  return event;
}

/** @param {string} id */
export async function deleteEvent(id) {
  await api(`/appointments/${id}`, { method: "DELETE" });
  const transactions = state.transactions.map((tx) =>
    tx.appointmentId === id ? { ...tx, appointmentId: null } : tx
  );
  setSynced({
    events: state.events.filter((event) => event.id !== id),
    cards: state.cards.map((card) => (card.appointmentId === id ? { ...card, appointmentId: null } : card)),
    transactions,
    summary: summarize(transactions, state.financeMonth),
  });
}

/** @param {string} id */
export async function toggleComplete(id) {
  const event = state.events.find((item) => item.id === id);
  if (!event) throw new Error("Compromisso não encontrado.");
  const status = event.status === "concluida" ? "pendente" : "concluida";
  const saved = await api(`/appointments/${id}`, { method: "PATCH", body: { status } });
  placeSavedEvent(saved);
  return saved;
}

/** @param {object} card */
function placeCard(card) {
  if (!card || !card.id) return;
  setState({ cards: [...state.cards.filter((item) => item.id !== card.id), card] });
  sessionCache.cards = true;
}

/** @param {object} data */
export async function createCard(data) {
  const card = await api("/kanban/cards", { method: "POST", body: data });
  placeCard(card);
  if (data.dueDate) {
    try {
      await reloadEvents();
    } catch (err) {
      throw asSavedFailure(err);
    }
  }
  return card;
}

/** @param {string} id @param {object} patch */
export async function updateCard(id, patch) {
  const card = await api(`/kanban/cards/${id}`, { method: "PATCH", body: patch });
  placeCard(card);
  const touchesAgenda = ["column", "position", "dueDate", "clearDueDate", "title", "description"].some(
    (key) => Object.prototype.hasOwnProperty.call(patch, key)
  );
  if (touchesAgenda && (card.appointmentId || card.dueDate || patch.dueDate || patch.clearDueDate)) {
    await reloadEvents();
  }
  return card;
}

/** @param {string} id */
export async function deleteCard(id) {
  const card = state.cards.find((item) => item.id === id);
  await api(`/kanban/cards/${id}`, { method: "DELETE" });
  let events = state.events;
  let transactions = state.transactions;
  if (card?.appointmentId) {
    const appointmentId = card.appointmentId;
    events = events.filter((event) => event.id !== appointmentId);
    transactions = transactions.map((tx) =>
      tx.appointmentId === appointmentId ? { ...tx, appointmentId: null } : tx
    );
  }
  setSynced({
    cards: state.cards.filter((item) => item.id !== id),
    events,
    transactions,
    summary: summarize(transactions, state.financeMonth),
  });
}

/** @param {object} row */
function placeTransaction(row) {
  const transactions = [...state.transactions.filter((item) => item.id !== row.id), row];
  publishTransactions(transactions);
  return transactions;
}

/** @param {object} row */
function applySettledRow(row) {
  const transactions = state.transactions.map((tx) => (tx.id === row.id ? row : tx));
  let events = state.events;
  if (row.appointmentId) {
    events = events.map((event) => {
      if (event.id !== row.appointmentId) return event;
      const finance = {
        ...(event.finance || {}),
        id: row.id,
        kind: row.kind,
        amount: row.amount,
        category: row.category,
        status: row.status,
        dueDate: row.dueDate,
        paidDate: row.paidDate,
        recurrenceId: row.recurrenceId,
      };
      if (row.status === "quitado" && event.status !== "cancelada") {
        return { ...event, status: "concluida", completed: true, finance };
      }
      if (row.status !== "quitado" && event.status === "concluida") {
        return { ...event, status: "pendente", completed: false, finance };
      }
      return { ...event, finance };
    });
    events = withOverdue(events);
  }
  setSynced({
    events,
    transactions,
    summary: summarize(transactions, state.financeMonth),
  });
}

/** @param {object} data */
export async function createTransaction(data) {
  const row = await api("/finance/transactions", { method: "POST", body: data });
  placeTransaction(row);
  if (repeatNeedsRead(data)) {
    const month = String(row.dueDate || state.financeMonth).slice(0, 7);
    sessionCache.financeMonths.delete(month);
    try {
      await reloadFinanceMonth(month);
    } catch (err) {
      throw asSavedFailure(err);
    }
  }
  return row;
}

/** @param {string} id @param {object} patch */
export async function updateTransaction(id, patch) {
  const row = await api(`/finance/transactions/${id}`, { method: "PATCH", body: patch });
  applySettledRow(row);
  return row;
}

/** @param {string} id */
export async function settleTransaction(id) {
  const row = await api(`/finance/transactions/${id}/settle`, { method: "POST" });
  applySettledRow(row);
  return row;
}

/** @param {string} id */
export async function deleteTransaction(id) {
  const current = state.transactions.find((tx) => tx.id === id);
  await api(`/finance/transactions/${id}`, { method: "DELETE" });
  const transactions = state.transactions.filter((tx) => tx.id !== id);
  publishTransactions(transactions);
  if (current?.recurrenceId) {
    const month = String(current.dueDate || state.financeMonth).slice(0, 7);
    sessionCache.financeMonths.delete(month);
    await reloadFinanceMonth(month);
  }
}

/** @param {string} id */
export async function stopRecurrence(id) {
  await api(`/finance/recurrences/${id}/stop`, { method: "POST" });
}

/** @param {string} id */
export async function stopAppointmentRecurrence(id) {
  await api(`/appointments/recurrences/${id}/stop`, { method: "POST" });
}

/** @param {object} data */
export async function mergeBackup(data) {
  return api("/backup/import", { method: "POST", body: data });
}

export async function getExportPayload() {
  return api("/backup/export");
}

export function markReady() {
  setState({ ready: true });
}

export function resetSessionState() {
  clearSessionCache();
  setState({
    events: [],
    cards: [],
    transactions: [],
    summary: null,
    ready: false,
    userEmail: "",
    searchQuery: "",
    filters: { status: "", category: "", period: "" },
    lastSyncedAt: null,
  });
}
