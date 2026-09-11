import { formatWeekday, formatLongDate, todayISO } from "../dateUtils.js";
import { escapeHtml } from "./toast.js";

/**
 * @param {HTMLElement} el
 * @param {{ selectedDate: string, onToday: () => void, onAdd: () => void }} opts
 */
export function renderHeader(el, { selectedDate, onToday, onAdd }) {
  const isToday = selectedDate === todayISO();
  const weekday = formatWeekday(selectedDate);
  const longDate = formatLongDate(selectedDate);

  el.innerHTML = `
    <div class="app-header__inner">
      <div class="app-header__date">
        <h1 class="app-header__weekday">${escapeHtml(weekday)}</h1>
        <p class="app-header__meta">${escapeHtml(longDate)}${isToday ? " · Hoje" : ""}</p>
      </div>
      <div class="app-header__actions">
        ${
          isToday
            ? ""
            : `<button type="button" class="btn btn--ghost" data-action="today">Hoje</button>`
        }
        <button type="button" class="btn btn--primary" data-action="add">+ Adicionar</button>
      </div>
    </div>
  `;

  el.querySelector('[data-action="today"]')?.addEventListener("click", onToday);
  el.querySelector('[data-action="add"]')?.addEventListener("click", onAdd);
}
