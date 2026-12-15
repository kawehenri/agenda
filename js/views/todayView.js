import { renderNowCard } from "../ui/nowCard.js";
import { renderTimeline } from "../ui/timeline.js";
import { renderTaskList } from "../ui/taskList.js";
import { renderUpcomingDays } from "../ui/upcomingDays.js";
import { escapeHtml } from "../ui/toast.js";
import { formatDisplayDate, todayISO } from "../dateUtils.js";

/**
 * @param {HTMLElement} root
 * @param {{
 *  events: import('../storage/agendaStorage.js').AgendaEvent[],
 *  transactions: object[],
 *  selectedDate: string,
 *  onEdit: (id: string) => void,
 *  onDelete: (id: string) => void,
 *  onToggle: (id: string) => void,
 *  onAdd: () => void,
 *  onSelectDate: (date: string) => void,
 *  onOpenFinance: (tx: object) => void,
 * }} ctx
 * @param {Date} [now]
 */
export function renderTodayView(root, ctx, now = new Date()) {
  const { events, selectedDate } = ctx;
  const dayEvents = events.filter((e) => e.date === selectedDate);
  const today = todayISO();
  const overdue = events.filter((event) => event.status === "em_atraso");
  const dueMoney = (ctx.transactions || []).filter(
    (tx) => tx.status === "pendente" && tx.dueDate && tx.dueDate <= today
  );
  const attention = renderAttention(overdue, dueMoney);
  const hasAnyGlobal = events.length > 0;

  if (!hasAnyGlobal && overdue.length === 0 && dueMoney.length === 0) {
    root.innerHTML = `
      <div class="empty-state">
        <h2 class="empty-state__title">Sua agenda está vazia.</h2>
        <p class="empty-state__text">Adicione seu primeiro compromisso.</p>
        <button type="button" class="btn btn--primary" data-action="add">+ Adicionar</button>
      </div>
    `;
    root.querySelector('[data-action="add"]')?.addEventListener("click", ctx.onAdd);
    return;
  }

  root.innerHTML = `
    ${attention}
    ${
      hasAnyGlobal
        ? `<div id="now-slot"></div><div id="timeline-slot"></div><div id="tasks-slot"></div>`
        : ""
    }
    ${
      dayEvents.length === 0
        ? `<p class="upcoming-day__empty" style="margin-bottom:2rem">${
            hasAnyGlobal
              ? `Nada planejado para ${escapeHtml(selectedDate)}. Que tal adicionar algo?`
              : "Nenhum compromisso na agenda. As contas pendentes estão acima."
          }</p>`
        : ""
    }
    ${hasAnyGlobal ? `<div id="upcoming-slot"></div>` : ""}
  `;

  root.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (btn).dataset.edit;
      if (id) ctx.onEdit(id);
    });
  });
  root.querySelectorAll("[data-finance]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (btn).dataset.finance;
      const tx = dueMoney.find((item) => item.id === id);
      if (tx) ctx.onOpenFinance(tx);
    });
  });

  if (!hasAnyGlobal) return;

  const nowSlot = /** @type {HTMLElement} */ (root.querySelector("#now-slot"));
  const timelineSlot = /** @type {HTMLElement} */ (root.querySelector("#timeline-slot"));
  const tasksSlot = /** @type {HTMLElement} */ (root.querySelector("#tasks-slot"));
  const upcomingSlot = /** @type {HTMLElement} */ (root.querySelector("#upcoming-slot"));

  const handlers = {
    onEdit: ctx.onEdit,
    onDelete: ctx.onDelete,
    onToggle: ctx.onToggle,
  };

  renderNowCard(nowSlot, events, selectedDate, now);
  renderTimeline(timelineSlot, events, selectedDate, handlers, now);
  renderTaskList(tasksSlot, events, selectedDate, handlers);
  renderUpcomingDays(upcomingSlot, events, { onSelectDate: ctx.onSelectDate });
}

/**
 * @param {object[]} overdue
 * @param {object[]} dueMoney
 */
function renderAttention(overdue, dueMoney) {
  if (overdue.length === 0 && dueMoney.length === 0) return "";
  const events = overdue
    .map(
      (event) => `
        <button type="button" class="search-results__item" data-edit="${escapeHtml(event.id)}">
          <span class="search-results__date">${escapeHtml(formatDisplayDate(event.date))}</span>
          <span>${escapeHtml(event.title)}</span>
          <span class="list-row__meta">Em atraso</span>
        </button>
      `
    )
    .join("");
  const money = dueMoney
    .map(
      (tx) => `
        <button type="button" class="search-results__item" data-finance="${escapeHtml(tx.id)}">
          <span class="search-results__date">${escapeHtml(formatDisplayDate(tx.dueDate))}</span>
          <span>${escapeHtml(tx.description)}</span>
          <span class="list-row__meta">${tx.kind === "receita" ? "A receber" : "A pagar"}</span>
        </button>
      `
    )
    .join("");
  return `
    <section class="attention">
      ${events ? `<div><p class="attention__title">Compromissos em atraso</p>${events}</div>` : ""}
      ${money ? `<div><p class="attention__title">Contas a quitar</p>${money}</div>` : ""}
    </section>
  `;
}
