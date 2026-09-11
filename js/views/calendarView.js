import {
  WEEKDAYS_SHORT,
  addMonthsISO,
  daysInMonth,
  firstWeekdayOfMonth,
  formatMonthYear,
  startOfMonthISO,
  todayISO,
} from "../dateUtils.js";
import { escapeHtml } from "../ui/toast.js";

/**
 * @param {HTMLElement} root
 * @param {{
 *  events: import('../storage/agendaStorage.js').AgendaEvent[],
 *  selectedDate: string,
 *  calendarMonth: string,
 *  onSelectDate: (date: string) => void,
 *  onMonthChange: (monthISO: string) => void,
 *  onToday: () => void,
 * }} ctx
 */
export function renderCalendarView(root, ctx) {
  const monthStart = startOfMonthISO(ctx.calendarMonth);
  const yearMonthDate = monthStart;
  const totalDays = daysInMonth(yearMonthDate);
  const startWeekday = firstWeekdayOfMonth(yearMonthDate);
  const today = todayISO();

  /** @type {Set<string>} */
  const datesWithEvents = new Set(ctx.events.map((e) => e.date));

  const weekdays = WEEKDAYS_SHORT.map(
    (d) => `<div>${escapeHtml(d)}</div>`
  ).join("");

  /** @type {string[]} */
  const cells = [];

  for (let i = 0; i < startWeekday; i += 1) {
    cells.push(`<button type="button" class="calendar__day" disabled aria-hidden="true"></button>`);
  }

  const base = yearMonthDate.slice(0, 8); // YYYY-MM-
  for (let day = 1; day <= totalDays; day += 1) {
    const iso = `${base}${String(day).padStart(2, "0")}`;
    const classes = [
      "calendar__day",
      iso === today ? "is-today" : "",
      iso === ctx.selectedDate ? "is-selected" : "",
    ]
      .filter(Boolean)
      .join(" ");
    const hasDot = datesWithEvents.has(iso);
    cells.push(`
      <button type="button" class="${classes}" data-date="${iso}" aria-label="${iso}${hasDot ? ", com compromissos" : ""}">
        <span>${day}</span>
        ${hasDot ? `<span class="calendar__dot" aria-hidden="true"></span>` : ""}
      </button>
    `);
  }

  root.innerHTML = `
    <section class="calendar section">
      <div class="calendar__nav">
        <button type="button" class="btn btn--icon" data-action="prev" aria-label="Mês anterior">‹</button>
        <h2 class="calendar__month">${escapeHtml(formatMonthYear(yearMonthDate))}</h2>
        <button type="button" class="btn btn--icon" data-action="next" aria-label="Próximo mês">›</button>
      </div>
      <div style="margin-bottom:1rem">
        <button type="button" class="btn btn--ghost" data-action="today">Hoje</button>
      </div>
      <div class="calendar__weekdays">${weekdays}</div>
      <div class="calendar__grid">${cells.join("")}</div>
    </section>
  `;

  root.querySelector('[data-action="prev"]')?.addEventListener("click", () => {
    ctx.onMonthChange(addMonthsISO(yearMonthDate, -1));
  });
  root.querySelector('[data-action="next"]')?.addEventListener("click", () => {
    ctx.onMonthChange(addMonthsISO(yearMonthDate, 1));
  });
  root.querySelector('[data-action="today"]')?.addEventListener("click", ctx.onToday);

  root.querySelectorAll(".calendar__day[data-date]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const date = /** @type {HTMLElement} */ (btn).dataset.date;
      if (date) ctx.onSelectDate(date);
    });
  });
}
