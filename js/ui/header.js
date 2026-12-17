import { formatWeekday, formatLongDate, todayISO } from "../dateUtils.js";
import { escapeHtml } from "./toast.js";

/**
 * @param {HTMLElement} el
 * @param {{
 *  selectedDate: string,
 *  userEmail: string,
 *  showAdd: boolean,
 *  onToday: () => void,
 *  onAdd: () => void,
 *  onLogout: () => void,
 *  onPassword: () => void,
 *  onAccounts: () => void,
 * }} opts
 */
export function renderHeader(el, { selectedDate, userEmail, showAdd, onToday, onAdd, onLogout, onPassword, onAccounts }) {
  const isToday = selectedDate === todayISO();
  const weekday = formatWeekday(selectedDate);
  const longDate = formatLongDate(selectedDate);

  el.innerHTML = `
    <div class="app-header__inner">
      <div class="app-header__date">
        <h1 class="app-header__weekday">${escapeHtml(weekday)}</h1>
        <p class="app-header__meta">${escapeHtml(longDate)}${isToday ? " · Hoje" : ""}${
          userEmail ? ` · ${escapeHtml(userEmail)}` : ""
        }</p>
      </div>
      <div class="app-header__actions">
        <button type="button" class="btn btn--ghost" data-action="accounts">Contas</button>
        <button type="button" class="btn btn--ghost" data-action="password">Senha</button>
        <button type="button" class="btn btn--ghost" data-action="logout">Sair</button>
        ${isToday ? "" : `<button type="button" class="btn btn--ghost" data-action="today">Hoje</button>`}
        ${showAdd ? `<button type="button" class="btn btn--primary" data-action="add">+ Adicionar</button>` : ""}
      </div>
    </div>
  `;

  el.querySelector('[data-action="today"]')?.addEventListener("click", onToday);
  el.querySelector('[data-action="add"]')?.addEventListener("click", onAdd);
  el.querySelector('[data-action="logout"]')?.addEventListener("click", onLogout);
  el.querySelector('[data-action="password"]')?.addEventListener("click", onPassword);
  el.querySelector('[data-action="accounts"]')?.addEventListener("click", onAccounts);
}
