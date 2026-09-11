import { renderNowCard } from "../ui/nowCard.js";
import { renderTimeline } from "../ui/timeline.js";
import { renderTaskList } from "../ui/taskList.js";
import { renderUpcomingDays } from "../ui/upcomingDays.js";
import { escapeHtml } from "../ui/toast.js";

/**
 * @param {HTMLElement} root
 * @param {{
 *  events: import('../storage/agendaStorage.js').AgendaEvent[],
 *  selectedDate: string,
 *  onEdit: (id: string) => void,
 *  onDelete: (id: string) => void,
 *  onToggle: (id: string) => void,
 *  onAdd: () => void,
 *  onSelectDate: (date: string) => void,
 * }} ctx
 * @param {Date} [now]
 */
export function renderTodayView(root, ctx, now = new Date()) {
  const { events, selectedDate } = ctx;
  const dayEvents = events.filter((e) => e.date === selectedDate);
  const hasAnyGlobal = events.length > 0;

  if (!hasAnyGlobal) {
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
    <div id="now-slot"></div>
    <div id="timeline-slot"></div>
    <div id="tasks-slot"></div>
    ${
      dayEvents.length === 0
        ? `<p class="upcoming-day__empty" style="margin-bottom:2rem">Nada planejado para ${escapeHtml(selectedDate)}. Que tal adicionar algo?</p>`
        : ""
    }
    <div id="upcoming-slot"></div>
  `;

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
