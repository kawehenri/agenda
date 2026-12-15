import { api } from "./api/client.js";
import { todayISO } from "./dateUtils.js";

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

function listUntil() {
  const month = (state.calendarMonth || todayISO()).slice(0, 7);
  const [year, mon] = month.split("-").map(Number);
  const last = new Date(year, mon, 0);
  const m = String(last.getMonth() + 1).padStart(2, "0");
  const d = String(last.getDate()).padStart(2, "0");
  return `${last.getFullYear()}-${m}-${d}`;
}

export async function loadRemote() {
  const month = state.financeMonth;
  let events = state.events;
  let cards = state.cards;
  let summary = state.summary;
  let transactions = state.transactions;
  /** @type {unknown} */
  let firstError = null;

  try {
    const loaded = await Promise.all([api(`/appointments?until=${listUntil()}`), api("/kanban/cards")]);
    events = /** @type {object[]} */ (loaded[0]);
    cards = /** @type {object[]} */ (loaded[1]);
  } catch (err) {
    firstError = err;
  }

  try {
    summary = await api(`/finance/summary?month=${month}`);
    transactions = await api("/finance/transactions");
  } catch (err) {
    if (!firstError) firstError = err;
  }

  setSynced({
    events: /** @type {object[]} */ (events),
    cards: /** @type {object[]} */ (cards),
    transactions: /** @type {object[]} */ (transactions),
    summary,
    ready: true,
  });
  if (firstError) throw firstError;
}

/** @param {object | null | undefined} event */
function keepEvent(event) {
  if (!event || !event.id) return;
  setState({ events: [...state.events.filter((item) => item.id !== event.id), event] });
}

/** @param {unknown} err */
function asSavedFailure(err) {
  if (err && typeof err === "object") /** @type {{ saved?: boolean }} */ (err).saved = true;
  return err;
}

async function reloadEvents() {
  const events = /** @type {object[]} */ (await api(`/appointments?until=${listUntil()}`));
  setSynced({ events });
}

async function reloadCards() {
  const cards = /** @type {object[]} */ (await api("/kanban/cards"));
  setSynced({ cards });
}

async function reloadFinance() {
  const month = state.financeMonth;
  const summary = await api(`/finance/summary?month=${month}`);
  const transactions = await api("/finance/transactions");
  setSynced({
    transactions: /** @type {object[]} */ (transactions),
    summary,
  });
}

/** @param {string} email */
export function setUserEmail(email) {
  setState({ userEmail: email });
}

/** @param {ViewName} view */
export function setView(view) {
  setState({ view });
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
  setState({ financeMonth: month });
  await reloadFinance();
}

/** @param {object} data */
export async function createEvent(data) {
  const event = await api("/appointments", { method: "POST", body: data });
  try {
    await reloadEvents();
    await reloadFinance();
  } catch (err) {
    keepEvent(event);
    throw asSavedFailure(err);
  }
  return event;
}

/** @param {string} id @param {object} patch */
export async function updateEvent(id, patch) {
  const event = await api(`/appointments/${id}`, { method: "PATCH", body: patch });
  try {
    await reloadEvents();
    await reloadFinance();
  } catch (err) {
    keepEvent(event);
    throw asSavedFailure(err);
  }
  return event;
}

/** @param {string} id */
export async function deleteEvent(id) {
  await api(`/appointments/${id}`, { method: "DELETE" });
  await reloadEvents();
  await reloadCards();
  await reloadFinance();
}

/** @param {string} id */
export async function toggleComplete(id) {
  const event = state.events.find((item) => item.id === id);
  if (!event) throw new Error("Compromisso não encontrado.");
  const status = event.status === "concluida" ? "pendente" : "concluida";
  await api(`/appointments/${id}`, { method: "PATCH", body: { status } });
  await reloadEvents();
  await reloadFinance();
}

/** @param {object} data */
export async function createCard(data) {
  const card = await api("/kanban/cards", { method: "POST", body: data });
  try {
    await reloadCards();
    if (data.dueDate) await reloadEvents();
  } catch (err) {
    if (card && card.id) {
      setState({ cards: [...state.cards.filter((item) => item.id !== card.id), card] });
    }
    throw asSavedFailure(err);
  }
  return card;
}

/** @param {string} id @param {object} patch */
export async function updateCard(id, patch) {
  const card = await api(`/kanban/cards/${id}`, { method: "PATCH", body: patch });
  await reloadCards();
  await reloadEvents();
  await reloadFinance();
  return card;
}

/** @param {string} id */
export async function deleteCard(id) {
  await api(`/kanban/cards/${id}`, { method: "DELETE" });
  await reloadCards();
  await reloadEvents();
  await reloadFinance();
}

/** @param {object} data */
export async function createTransaction(data) {
  const row = await api("/finance/transactions", { method: "POST", body: data });
  try {
    await reloadFinance();
  } catch (err) {
    if (row && row.id) {
      setState({ transactions: [...state.transactions.filter((item) => item.id !== row.id), row] });
    }
    throw asSavedFailure(err);
  }
  return row;
}

/** @param {string} id @param {object} patch */
export async function updateTransaction(id, patch) {
  const row = await api(`/finance/transactions/${id}`, { method: "PATCH", body: patch });
  await reloadFinance();
  await reloadEvents();
  return row;
}

/** @param {string} id */
export async function settleTransaction(id) {
  const row = await api(`/finance/transactions/${id}/settle`, { method: "POST" });
  await reloadFinance();
  await reloadEvents();
  return row;
}

/** @param {string} id */
export async function deleteTransaction(id) {
  await api(`/finance/transactions/${id}`, { method: "DELETE" });
  await reloadFinance();
}

/** @param {string} id */
export async function stopRecurrence(id) {
  await api(`/finance/recurrences/${id}/stop`, { method: "POST" });
  await reloadFinance();
}

/** @param {string} id */
export async function stopAppointmentRecurrence(id) {
  await api(`/appointments/recurrences/${id}/stop`, { method: "POST" });
  await reloadEvents();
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
