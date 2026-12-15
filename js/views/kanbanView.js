import { escapeHtml, showToast } from "../ui/toast.js";
import { bindChecklist, checklistHtml } from "../ui/checklist.js";
import { todayISO } from "../dateUtils.js";

function newStepId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `step_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const COLUMNS = [
  { id: "a_fazer", label: "A Fazer" },
  { id: "em_andamento", label: "Em Andamento" },
  { id: "concluido", label: "Concluído" },
];

/**
 * @param {HTMLElement} root
 * @param {{
 *  cards: object[],
 *  onCreate: (data: object) => void | Promise<void>,
 *  onMove: (id: string, column: string, position: number) => void,
 *  onDelete: (id: string) => void,
 *  onChecklist: (id: string, checklist: object[]) => void,
 * }} ctx
 */
export function renderKanbanView(root, ctx) {
  const canDrag = window.matchMedia("(min-width: 768px)").matches;
  const columns = COLUMNS.map((column) => {
    const cards = ctx.cards
      .filter((card) => card.column === column.id)
      .sort((a, b) => a.position - b.position);
    const items = cards
      .map((card) => {
        const moves = COLUMNS.filter((item) => item.id !== card.column)
          .map(
            (item) =>
              `<button type="button" class="btn btn--text" data-move="${item.id}" data-id="${escapeHtml(card.id)}">${escapeHtml(item.label)}</button>`
          )
          .join("");
        return `
          <article class="kanban-card" draggable="${canDrag ? "true" : "false"}" data-id="${escapeHtml(card.id)}" data-column="${column.id}">
            <header class="kanban-card__top">
              <h3 class="kanban-card__title">${escapeHtml(card.title)}</h3>
              <button type="button" class="btn btn--text" data-delete="${escapeHtml(card.id)}">Excluir</button>
            </header>
            ${card.description ? `<p class="kanban-card__desc">${escapeHtml(card.description)}</p>` : ""}
            ${card.dueDate ? `<p class="kanban-card__due">Prazo ${escapeHtml(formatDue(card.dueDate))}</p>` : ""}
            ${checklistHtml(card.checklist)}
            <form class="check-add" data-add-step="${escapeHtml(card.id)}">
              <input name="text" type="text" maxlength="120" placeholder="Novo passo" />
              <button type="submit" class="btn btn--text">Adicionar</button>
            </form>
            <div class="kanban-card__move">${moves}</div>
          </article>
        `;
      })
      .join("");
    return `
      <section class="kanban-col" data-column="${column.id}">
        <h2 class="kanban-col__title">${column.label} <span>${cards.length}</span></h2>
        <div class="kanban-col__list" data-drop="${column.id}">${items || `<p class="kanban-col__empty">Nenhum card</p>`}</div>
      </section>
    `;
  }).join("");

  root.innerHTML = `
    <form class="kanban-form form-grid" id="kanban-form">
      <div class="field">
        <label for="kanban-title">Novo card</label>
        <input id="kanban-title" name="title" type="text" maxlength="160" required placeholder="O que precisa ser feito?" />
      </div>
      <div class="field-row">
        <div class="field">
          <label for="kanban-due">Prazo (opcional)</label>
          <input id="kanban-due" name="dueDate" type="date" />
        </div>
        <div class="field">
          <label for="kanban-column">Coluna</label>
          <select id="kanban-column" name="column">
            ${COLUMNS.map((column) => `<option value="${column.id}">${column.label}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="field">
        <label for="kanban-desc">Descrição</label>
        <textarea id="kanban-desc" name="description" maxlength="500"></textarea>
      </div>
      <p class="form-error" id="kanban-error" hidden></p>
      <button type="submit" class="btn btn--primary">Adicionar card</button>
    </form>
    <div class="kanban">${columns}</div>
  `;

  root.querySelector("#kanban-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = /** @type {HTMLFormElement} */ (event.currentTarget);
    if (form.dataset.busy === "1") return;
    const data = new FormData(form);
    const title = String(data.get("title") || "").trim();
    const error = /** @type {HTMLElement|null} */ (form.querySelector("#kanban-error"));
    const button = /** @type {HTMLButtonElement|null} */ (form.querySelector('button[type="submit"]'));
    if (!title) {
      if (error) {
        error.hidden = false;
        error.textContent = "Informe um título.";
      }
      return;
    }
    const due = String(data.get("dueDate") || "").trim();
    form.dataset.busy = "1";
    if (button) {
      button.disabled = true;
      button.textContent = "Salvando…";
      button.setAttribute("aria-busy", "true");
    }
    if (error) {
      error.hidden = true;
      error.textContent = "";
    }
    try {
      await ctx.onCreate({
        title,
        description: String(data.get("description") || "").trim(),
        column: String(data.get("column") || "a_fazer"),
        dueDate: due || null,
      });
      if (form.isConnected) form.reset();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Não foi possível salvar.";
      if (error && form.isConnected) {
        error.hidden = false;
        error.textContent = message;
      }
      showToast(message, "warn");
    } finally {
      form.dataset.busy = "";
      if (button && form.isConnected) {
        button.disabled = false;
        button.textContent = "Adicionar card";
        button.setAttribute("aria-busy", "false");
      }
    }
  });

  root.querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (btn).dataset.delete;
      if (id) ctx.onDelete(id);
    });
  });

  root.querySelectorAll("[data-move]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const el = /** @type {HTMLElement} */ (btn);
      if (el.dataset.id && el.dataset.move) ctx.onMove(el.dataset.id, el.dataset.move, 9999);
    });
  });
  bindChecklist(
    root,
    (id) => ctx.cards.find((card) => card.id === id),
    (id, checklist) => ctx.onChecklist(id, checklist)
  );
  root.querySelectorAll("[data-add-step]").forEach((form) => {
    form.addEventListener("mousedown", (event) => event.stopPropagation());
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const el = /** @type {HTMLFormElement} */ (event.currentTarget);
      const id = el.dataset.addStep || "";
      const text = String(new FormData(el).get("text") || "").trim();
      const card = ctx.cards.find((item) => item.id === id);
      if (!id || !text || !card || (card.checklist || []).length >= 20) return;
      ctx.onChecklist(id, [...(card.checklist || []), { id: newStepId(), text, done: false }]);
    });
  });

  let draggingId = "";
  root.querySelectorAll(".kanban-card").forEach((card) => {
    card.addEventListener("dragstart", (event) => {
      draggingId = /** @type {HTMLElement} */ (card).dataset.id || "";
      event.dataTransfer?.setData("text/plain", draggingId);
      card.classList.add("is-dragging");
    });
    card.addEventListener("dragend", () => card.classList.remove("is-dragging"));
  });

  root.querySelectorAll("[data-drop]").forEach((zone) => {
    zone.addEventListener("dragover", (event) => {
      event.preventDefault();
      zone.classList.add("is-over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
    zone.addEventListener("drop", (event) => {
      event.preventDefault();
      zone.classList.remove("is-over");
      const column = /** @type {HTMLElement} */ (zone).dataset.drop || "a_fazer";
      const id = event.dataTransfer?.getData("text/plain") || draggingId;
      if (!id) return;
      const target = /** @type {HTMLElement | null} */ (event.target instanceof Element ? event.target.closest(".kanban-card") : null);
      const cards = [...zone.querySelectorAll(".kanban-card")].filter((item) => item.getAttribute("data-id") !== id);
      let position = cards.length;
      if (target && zone.contains(target)) {
        position = cards.indexOf(target);
        if (position < 0) position = cards.length;
      }
      ctx.onMove(id, column, position);
    });
  });
}

/** @param {string} iso */
function formatDue(iso) {
  if (iso === todayISO()) return "hoje";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
