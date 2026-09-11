const WEEKDAYS_LONG = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

const WEEKDAYS_SHORT = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

const MONTHS_LONG = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

/** @returns {string} YYYY-MM-DD no calendário local */
export function todayISO(date = new Date()) {
  return toISODate(date);
}

/** @param {Date} date */
export function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Parse YYYY-MM-DD como data civil local (evita shift UTC).
 * @param {string} iso
 * @returns {Date}
 */
export function parseLocalDate(iso) {
  if (!DATE_RE.test(iso)) {
    throw new Error(`Data inválida: ${iso}`);
  }
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

/**
 * @param {string} dateISO
 * @param {string|null} time HH:mm
 * @returns {Date|null}
 */
export function combineLocalDateTime(dateISO, time) {
  if (!time) return null;
  if (!TIME_RE.test(time)) return null;
  const [y, m, d] = dateISO.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

/** @param {Date|string} date */
export function formatWeekday(date) {
  const d = typeof date === "string" ? parseLocalDate(date) : date;
  const name = WEEKDAYS_LONG[d.getDay()];
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** @param {Date|string} date */
export function formatLongDate(date) {
  const d = typeof date === "string" ? parseLocalDate(date) : date;
  return `${d.getDate()} de ${MONTHS_LONG[d.getMonth()]}`;
}

/** @param {Date|string} date */
export function formatShortDayLabel(date) {
  const d = typeof date === "string" ? parseLocalDate(date) : date;
  return `${WEEKDAYS_SHORT[d.getDay()]} — ${String(d.getDate()).padStart(2, "0")} ${MONTHS_LONG[d.getMonth()].slice(0, 3).toUpperCase()}`;
}

/** @param {Date|string} date */
export function formatMonthYear(date) {
  const d = typeof date === "string" ? parseLocalDate(date) : date;
  return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

/** @param {string} dateISO */
export function formatDisplayDate(dateISO) {
  const d = parseLocalDate(dateISO);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * @param {string} dateISO
 * @param {string} startTime
 * @param {Date} [now]
 */
export function minutesUntil(dateISO, startTime, now = new Date()) {
  const start = combineLocalDateTime(dateISO, startTime);
  if (!start) return null;
  return Math.round((start.getTime() - now.getTime()) / 60000);
}

/**
 * @param {string} dateISO
 * @param {string} startTime
 * @param {string|null} endTime
 * @param {Date} [now]
 */
export function isNowBetween(dateISO, startTime, endTime, now = new Date()) {
  const start = combineLocalDateTime(dateISO, startTime);
  if (!start) return false;
  if (now < start) return false;
  if (endTime) {
    const end = combineLocalDateTime(dateISO, endTime);
    if (end && now > end) return false;
    return true;
  }
  // Sem fim: considera "agora" por 60 minutos após o início
  const fallbackEnd = new Date(start.getTime() + 60 * 60000);
  return now <= fallbackEnd;
}

/**
 * @param {string} dateISO
 * @param {string} startTime
 * @param {string|null} endTime
 * @param {Date} [now]
 */
export function isPastEvent(dateISO, startTime, endTime, now = new Date()) {
  if (endTime) {
    const end = combineLocalDateTime(dateISO, endTime);
    return end ? now > end : false;
  }
  const start = combineLocalDateTime(dateISO, startTime);
  if (!start) return false;
  return now > new Date(start.getTime() + 60 * 60000);
}

/** @param {{ startTime: string|null, title: string }} a */
/** @param {{ startTime: string|null, title: string }} b */
export function compareEvents(a, b) {
  if (a.startTime && b.startTime) {
    if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
  } else if (a.startTime && !b.startTime) return -1;
  else if (!a.startTime && b.startTime) return 1;
  return a.title.localeCompare(b.title, "pt-BR");
}

/** @param {string} dateISO @param {number} days */
export function addDaysISO(dateISO, days) {
  const d = parseLocalDate(dateISO);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

/** @param {string} dateISO */
export function startOfMonthISO(dateISO) {
  const d = parseLocalDate(dateISO);
  d.setDate(1);
  return toISODate(d);
}

/** @param {string} dateISO @param {number} delta */
export function addMonthsISO(dateISO, delta) {
  const d = parseLocalDate(dateISO);
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  return toISODate(d);
}

/** @param {string} dateISO */
export function daysInMonth(dateISO) {
  const d = parseLocalDate(dateISO);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

/** @param {string} dateISO */
export function firstWeekdayOfMonth(dateISO) {
  const d = parseLocalDate(startOfMonthISO(dateISO));
  return d.getDay();
}

export function isValidDateISO(value) {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidTime(value) {
  if (value == null || value === "") return true;
  if (!TIME_RE.test(value)) return false;
  const [h, m] = value.split(":").map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function formatMinutesAway(mins) {
  if (mins == null) return "";
  if (mins <= 0) return "Agora";
  if (mins < 60) return `Começa em ${mins} minuto${mins === 1 ? "" : "s"}`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (m === 0) return `Começa em ${h} hora${h === 1 ? "" : "s"}`;
  return `Começa em ${h}h${String(m).padStart(2, "0")}`;
}

export { WEEKDAYS_SHORT, MONTHS_LONG };
