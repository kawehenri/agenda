import { escapeHtml } from "./toast.js";

/**
 * @param {HTMLElement} container
 * @param {import('../storage/agendaStorage.js').AgendaEvent[]} events
 * @param {string} selectedDate
 * @param {{ onEdit: (id: string) => void, onDelete: (id: string) => void, onToggle: (id: string) => void }} handlers
 */
export function renderTaskList(container, events, selectedDate, handlers) {
  const tasks = events
    .filter((e) => e.date === selectedDate && !e.startTime)
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return a.title.localeCompare(b.title, "pt-BR");
    });

  if (tasks.length === 0) {
    container.innerHTML = `
      <section class="section">
        <h2 class="section__title">Tarefas</h2>
        <p class="upcoming-day__empty">Nenhuma tarefa neste dia.</p>
      </section>
    `;
    return;
  }

  const items = tasks
    .map(
      (e) => `
      <li class="task-item ${e.completed ? "is-completed" : ""}" data-id="${escapeHtml(e.id)}">
        <input type="checkbox" class="task-item__check" data-action="toggle" ${e.completed ? "checked" : ""} aria-label="Marcar concluída" />
        <div class="task-item__content">
          <div class="timeline__title-row">
            <div>
              <div class="task-item__title">${escapeHtml(e.title)}</div>
              ${e.description ? `<p class="task-item__desc">${escapeHtml(e.description)}</p>` : ""}
              <span class="category-pill">${escapeHtml(e.category)}</span>
            </div>
            <div class="event-actions">
              <button type="button" data-action="edit">Editar</button>
              <button type="button" class="action-delete" data-action="delete">Excluir</button>
            </div>
          </div>
        </div>
      </li>
    `
    )
    .join("");

  container.innerHTML = `
    <section class="section">
      <h2 class="section__title">Tarefas</h2>
      <ul class="task-list">${items}</ul>
    </section>
  `;

  container.querySelectorAll("[data-id]").forEach((li) => {
    const id = /** @type {HTMLElement} */ (li).dataset.id;
    if (!id) return;
    li.querySelector('[data-action="edit"]')?.addEventListener("click", () => handlers.onEdit(id));
    li.querySelector('[data-action="delete"]')?.addEventListener("click", () => handlers.onDelete(id));
    li.querySelector('[data-action="toggle"]')?.addEventListener("change", () => handlers.onToggle(id));
  });
}
