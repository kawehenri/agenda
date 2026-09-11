import { compareEvents, formatLongDate, formatWeekday, todayISO } from "../dateUtils.js";
import { escapeHtml } from "../ui/toast.js";

/**
 * @param {HTMLElement} root
 * @param {{
 *  events: import('../storage/agendaStorage.js').AgendaEvent[],
 *  onEdit: (id: string) => void,
 *  onDelete: (id: string) => void,
 *  onToggle: (id: string) => void,
 *  onAdd: () => void,
 * }} ctx
 */
export function renderListView(root, ctx) {
  const today = todayISO();
  const upcoming = ctx.events
    .filter((e) => e.date >= today)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return compareEvents(a, b);
    });

  if (ctx.events.length === 0) {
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

  if (upcoming.length === 0) {
    root.innerHTML = `
      <section class="section">
        <h2 class="section__title">Lista</h2>
        <p class="upcoming-day__empty">Nenhum compromisso ou tarefa a partir de hoje.</p>
      </section>
    `;
    return;
  }

  /** @type {Map<string, typeof upcoming>} */
  const groups = new Map();
  for (const e of upcoming) {
    if (!groups.has(e.date)) groups.set(e.date, []);
    groups.get(e.date)?.push(e);
  }

  const html = [...groups.entries()]
    .map(([date, items]) => {
      const title = `${formatWeekday(date)}, ${formatLongDate(date)}`;
      const rows = items
        .map((e) => {
          const time = e.startTime || "Tarefa";
          return `
            <div class="list-row ${e.completed ? "is-completed" : ""}" data-id="${escapeHtml(e.id)}">
              <div class="list-row__time">${escapeHtml(time)}</div>
              <div style="flex:1;min-width:0">
                <div class="list-row__title">${escapeHtml(e.title)}</div>
                <div class="list-row__meta">${escapeHtml(e.category)}${e.description ? ` · ${escapeHtml(e.description)}` : ""}</div>
              </div>
              <div class="event-actions">
                <button type="button" data-action="toggle">${e.completed ? "Desfazer" : "Feito"}</button>
                <button type="button" data-action="edit">Editar</button>
                <button type="button" class="action-delete" data-action="delete">Excluir</button>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <section class="list-group">
          <h2 class="list-group__title">${escapeHtml(title)}</h2>
          ${rows}
        </section>
      `;
    })
    .join("");

  root.innerHTML = html;

  root.querySelectorAll("[data-id]").forEach((row) => {
    const id = /** @type {HTMLElement} */ (row).dataset.id;
    if (!id) return;
    row.querySelector('[data-action="edit"]')?.addEventListener("click", () => ctx.onEdit(id));
    row.querySelector('[data-action="delete"]')?.addEventListener("click", () => ctx.onDelete(id));
    row.querySelector('[data-action="toggle"]')?.addEventListener("click", () => ctx.onToggle(id));
  });
}
