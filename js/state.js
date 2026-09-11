import * as agendaStorage from "./storage/agendaStorage.js";
import { todayISO } from "./dateUtils.js";

/** @typedef {'today'|'calendar'|'list'} ViewName */

/**
 * @typedef {{
 *  events: import('./storage/agendaStorage.js').AgendaEvent[],
 *  view: ViewName,
 *  selectedDate: string,
 *  calendarMonth: string,
 *  searchQuery: string,
 * }} AppState
 */

/** @type {AppState} */
let state = {
  events: [],
  view: "today",
  selectedDate: todayISO(),
  calendarMonth: todayISO(),
  searchQuery: "",
};

/** @type {Set<(s: AppState) => void>} */
const listeners = new Set();

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  const snapshot = state;
  for (const fn of listeners) fn(snapshot);
}

function setState(partial) {
  state = { ...state, ...partial };
  emit();
}

export function loadFromStorage() {
  const events = agendaStorage.getEvents();
  setState({ events });
  return agendaStorage.consumeStorageWarning();
}

export function refreshEvents() {
  setState({ events: agendaStorage.getEvents() });
  return agendaStorage.consumeStorageWarning();
}

/** @param {ViewName} view */
export function setView(view) {
  setState({ view });
}

/** @param {string} dateISO */
export function setSelectedDate(dateISO) {
  setState({
    selectedDate: dateISO,
    calendarMonth: dateISO,
  });
}

export function goToToday() {
  const t = todayISO();
  setState({
    selectedDate: t,
    calendarMonth: t,
    view: "today",
  });
}

/** @param {string} monthISO */
export function setCalendarMonth(monthISO) {
  setState({ calendarMonth: monthISO });
}

/** @param {string} query */
export function setSearchQuery(query) {
  setState({ searchQuery: query });
}

/**
 * @param {Parameters<typeof agendaStorage.createEvent>[0]} data
 */
export function createEvent(data) {
  const { event } = agendaStorage.createEvent(data);
  refreshEvents();
  return event;
}

/**
 * @param {string} id
 * @param {Parameters<typeof agendaStorage.updateEvent>[1]} patch
 */
export function updateEvent(id, patch) {
  const { event } = agendaStorage.updateEvent(id, patch);
  refreshEvents();
  return event;
}

/** @param {string} id */
export function deleteEvent(id) {
  agendaStorage.deleteEvent(id);
  refreshEvents();
}

/** @param {string} id */
export function toggleComplete(id) {
  agendaStorage.toggleComplete(id);
  refreshEvents();
}

/**
 * @param {string} id
 * @param {string} status
 */
export function setStatus(id, status) {
  agendaStorage.setStatus(id, status);
  refreshEvents();
}

/** @param {unknown} data */
export function mergeBackup(data) {
  const result = agendaStorage.mergeFromBackup(data);
  refreshEvents();
  return result;
}

export function getExportPayload() {
  return agendaStorage.exportPayload();
}
