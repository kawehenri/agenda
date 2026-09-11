import { compareEvents, formatDisplayDate } from "../dateUtils.js";
import { getStatusLabel } from "../storage/agendaStorage.js";
import { escapeHtml } from "./toast.js";

/**
 * @param {import('../storage/agendaStorage.js').AgendaEvent[]} events
 * @param {string} query
 */
export function filterEvents(events, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return events
    .filter((e) => {
      const statusLabel = getStatusLabel(e.status);
      const hay = `${e.title} ${e.description} ${e.category} ${statusLabel} ${e.status}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return compareEvents(a, b);
    });
}

/**
 * @param {HTMLElement} container
 * @param {import('../storage/agendaStorage.js').AgendaEvent[]} events
 * @param {string} query
 * @param {{ onOpen: (id: string) => void }} handlers
 */
export function renderSearchResults(container, events, query, handlers) {
  const results = filterEvents(events, query);
  if (!query.trim()) {
    container.innerHTML = "";
    container.hidden = true;
    return false;
  }

  container.hidden = false;

  if (results.length === 0) {
    container.innerHTML = `
      <section class="section search-results">
        <h2 class="section__title">Busca</h2>
        <p class="upcoming-day__empty">Nenhum resultado para “${escapeHtml(query.trim())}”.</p>
      </section>
    `;
    return true;
  }

  const items = results
    .map((e) => {
      const time = e.startTime ? ` — ${e.startTime}` : "";
      return `
        <button type="button" class="search-results__item" data-id="${escapeHtml(e.id)}">
          <span class="search-results__date">${escapeHtml(formatDisplayDate(e.date))}</span>
          <span>${escapeHtml(e.title)}${escapeHtml(time)}</span>
          <span class="list-row__meta">
            ${escapeHtml(e.category)}
            · <span class="status-pill status-pill--${escapeHtml(e.status)}">${escapeHtml(getStatusLabel(e.status))}</span>
          </span>
        </button>
      `;
    })
    .join("");

  container.innerHTML = `
    <section class="section search-results">
      <h2 class="section__title">Busca · ${results.length}</h2>
      ${items}
    </section>
  `;

  container.querySelectorAll("[data-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (btn).dataset.id;
      if (id) handlers.onOpen(id);
    });
  });

  return true;
}
