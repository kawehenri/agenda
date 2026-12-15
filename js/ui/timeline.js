import { compareEvents, isNowBetween, isPastEvent, todayISO } from "../dateUtils.js";
import { getStatusLabel, isInactiveStatus } from "../storage/agendaStorage.js";
import { escapeHtml } from "./toast.js";
import { bindChecklist, checklistHtml } from "./checklist.js";

/**
 * @param {HTMLElement} container
 * @param {import('../storage/agendaStorage.js').AgendaEvent[]} events
 * @param {string} selectedDate
 * @param {{ onEdit: (id: string) => void, onDelete: (id: string) => void, onToggle: (id: string) => void }} handlers
 * @param {Date} [now]
 */
export function renderTimeline(container, events, selectedDate, handlers, now = new Date()) {
  const appointments = events
    .filter((e) => e.date === selectedDate && e.startTime)
    .sort(compareEvents);

  if (appointments.length === 0) {
    container.innerHTML = `
      <section class="section">
        <h2 class="section__title">Compromissos</h2>
        <p class="upcoming-day__empty">Nenhum compromisso neste dia.</p>
      </section>
    `;
    return;
  }

  const isSelectedToday = selectedDate === todayISO(now);

  const items = appointments
    .map((e) => {
      const done = e.status === "concluida";
      const cancelled = e.status === "cancelada";
      const past = isSelectedToday && isPastEvent(e.date, e.startTime, e.endTime, now);
      const current =
        isSelectedToday && !isInactiveStatus(e) && isNowBetween(e.date, e.startTime, e.endTime, now);
      const dimPast = past && e.status !== "em_atraso" && e.status !== "em_andamento";
      const classes = [
        "timeline__item",
        `status-${e.status}`,
        dimPast || done || cancelled ? "is-past" : "",
        done ? "is-completed" : "",
        cancelled ? "is-cancelled" : "",
        e.status === "em_atraso" ? "is-overdue" : "",
        e.status === "em_andamento" ? "is-in-progress" : "",
        current ? "is-now" : "",
      ]
        .filter(Boolean)
        .join(" ");

      return `
        <li class="${classes}" data-id="${escapeHtml(e.id)}">
          <div class="timeline__time">
            ${escapeHtml(e.startTime)}
            ${e.endTime ? `<span class="timeline__end">${escapeHtml(e.endTime)}</span>` : ""}
          </div>
          <div class="timeline__body">
            <div class="timeline__title-row">
              <div>
                <div class="timeline__title">${escapeHtml(e.title)}</div>
                ${e.description ? `<p class="timeline__desc">${escapeHtml(e.description)}</p>` : ""}
                <div class="timeline__meta">
                  <span class="category-pill">${escapeHtml(e.category)}</span>
                  <span class="status-pill status-pill--${escapeHtml(e.status)}">${escapeHtml(getStatusLabel(e.status))}</span>
                  <label class="field--check" style="gap:0.35rem">
                    <input type="checkbox" class="task-item__check" data-action="toggle" ${done ? "checked" : ""} aria-label="Concluído" />
                    <span style="font-size:0.75rem;color:var(--ink-faint)">Feito</span>
                  </label>
                </div>
                ${checklistHtml(e.checklist)}
              </div>
              <div class="event-actions">
                <button type="button" data-action="edit">Editar</button>
                <button type="button" class="action-delete" data-action="delete">Excluir</button>
              </div>
            </div>
          </div>
        </li>
      `;
    })
    .join("");

  container.innerHTML = `
    <section class="section">
      <h2 class="section__title">Compromissos</h2>
      <ul class="timeline">${items}</ul>
    </section>
  `;

  container.querySelectorAll("[data-id]").forEach((li) => {
    const id = /** @type {HTMLElement} */ (li).dataset.id;
    if (!id) return;
    li.querySelector('[data-action="edit"]')?.addEventListener("click", () => handlers.onEdit(id));
    li.querySelector('[data-action="delete"]')?.addEventListener("click", () => handlers.onDelete(id));
    li.querySelector('[data-action="toggle"]')?.addEventListener("change", () => handlers.onToggle(id));
  });
  bindChecklist(
    container,
    (id) => appointments.find((event) => event.id === id),
    (id, checklist) => handlers.onChecklist?.(id, checklist)
  );
}
