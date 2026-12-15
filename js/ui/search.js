import { compareEvents, formatDisplayDate } from "../dateUtils.js";
import { getStatusLabel } from "../storage/agendaStorage.js";
import { escapeHtml } from "./toast.js";

/**
 * @param {object[]} events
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
 * @param {{
 *  events: object[],
 *  cards: object[],
 *  transactions: object[],
 *  query: string,
 *  onOpenEvent: (id: string) => void,
 *  onOpenCard: (id: string) => void,
 *  onOpenFinance: (tx: object) => void,
 * }} ctx
 */
export function renderSearchResults(container, ctx) {
  const q = ctx.query.trim().toLowerCase();
  if (!q) {
    container.innerHTML = "";
    container.hidden = true;
    return false;
  }

  const events = filterEvents(ctx.events, ctx.query).map((event) => ({
    kind: "Compromisso",
    key: `event-${event.id}`,
    date: formatDisplayDate(event.date),
    title: `${event.title}${event.startTime ? ` — ${event.startTime}` : ""}`,
    meta: `${event.category} · ${getStatusLabel(event.status)}`,
    open: () => ctx.onOpenEvent(event.id),
  }));
  const cards = ctx.cards
    .filter((card) => `${card.title} ${card.description || ""}`.toLowerCase().includes(q))
    .map((card) => ({
      kind: "Kanban",
      key: `card-${card.id}`,
      date: card.dueDate ? formatDisplayDate(card.dueDate) : "Sem prazo",
      title: card.title,
      meta: columnLabel(card.column),
      open: () => ctx.onOpenCard(card.id),
    }));
  const transactions = ctx.transactions
    .filter((tx) => `${tx.description} ${tx.category} ${tx.kind}`.toLowerCase().includes(q))
    .map((tx) => ({
      kind: tx.kind === "receita" ? "Receita" : "Despesa",
      key: `tx-${tx.id}`,
      date: formatDisplayDate(tx.dueDate),
      title: tx.description,
      meta: `${tx.category} · ${tx.status === "quitado" ? "Quitado" : "Pendente"}`,
      open: () => ctx.onOpenFinance(tx),
    }));

  const results = [...events, ...cards, ...transactions];
  container.hidden = false;

  if (results.length === 0) {
    container.innerHTML = `
      <section class="section search-results">
        <h2 class="section__title">Busca</h2>
        <p class="upcoming-day__empty">Nenhum resultado para “${escapeHtml(ctx.query.trim())}”.</p>
      </section>
    `;
    return true;
  }

  const items = results
    .map(
      (item) => `
        <button type="button" class="search-results__item" data-key="${escapeHtml(item.key)}">
          <span class="search-results__date">${escapeHtml(item.date)}</span>
          <span>${escapeHtml(item.title)}</span>
          <span class="list-row__meta">${escapeHtml(item.kind)} · ${escapeHtml(item.meta)}</span>
        </button>
      `
    )
    .join("");

  container.innerHTML = `
    <section class="section search-results">
      <h2 class="section__title">Busca · ${results.length}</h2>
      ${items}
    </section>
  `;

  const byKey = new Map(results.map((item) => [item.key, item]));
  container.querySelectorAll("[data-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = byKey.get(/** @type {HTMLElement} */ (btn).dataset.key || "");
      item?.open();
    });
  });
  return true;
}

/** @param {string} column */
function columnLabel(column) {
  if (column === "em_andamento") return "Em andamento";
  if (column === "concluido") return "Concluído";
  return "A fazer";
}
