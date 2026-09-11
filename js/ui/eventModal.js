import { getCategories, getStatuses, getStatusLabel, isValidStatus } from "../storage/agendaStorage.js";
import { todayISO, isValidDateISO, isValidTime } from "../dateUtils.js";
import { escapeHtml } from "./toast.js";

/**
 * @param {{
 *  event?: object|null,
 *  defaultDate?: string,
 *  onSave: (data: object) => void,
 *  onDelete?: (id: string) => void
 * }} options
 */
export function openEventModal(options) {
  const { event = null, defaultDate = todayISO(), onSave, onDelete } = options;
  const isEdit = Boolean(event);
  const categories = getCategories();
  const statuses = getStatuses();
  const root = document.getElementById("modal-root");
  if (!root) return;

  const values = {
    title: event?.title ?? "",
    date: event?.date ?? defaultDate,
    startTime: event?.startTime ?? "",
    endTime: event?.endTime ?? "",
    description: event?.description ?? "",
    category: event?.category ?? "Pessoal",
    status: event?.status && isValidStatus(event.status) ? event.status : event?.completed ? "concluida" : "pendente",
  };

  const categoryOptions = categories
    .map(
      (c) =>
        `<option value="${escapeHtml(c)}" ${c === values.category ? "selected" : ""}>${escapeHtml(c)}</option>`
    )
    .join("");

  const statusOptions = statuses
    .map(
      (s) =>
        `<option value="${escapeHtml(s)}" ${s === values.status ? "selected" : ""}>${escapeHtml(getStatusLabel(s))}</option>`
    )
    .join("");

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="event-modal-title">
      <h2 class="modal__title" id="event-modal-title">${isEdit ? "Editar" : "Novo compromisso"}</h2>
      <form class="form-grid" id="event-form" novalidate>
        <div class="field">
          <label for="field-title">Título</label>
          <input id="field-title" name="title" type="text" required maxlength="120" value="${escapeHtml(values.title)}" autocomplete="off" />
        </div>
        <div class="field">
          <label for="field-date">Data</label>
          <input id="field-date" name="date" type="date" required value="${escapeHtml(values.date)}" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="field-start">Início <span style="font-weight:400;text-transform:none;letter-spacing:0">(opcional)</span></label>
            <input id="field-start" name="startTime" type="time" value="${escapeHtml(values.startTime || "")}" />
          </div>
          <div class="field">
            <label for="field-end">Fim <span style="font-weight:400;text-transform:none;letter-spacing:0">(opcional)</span></label>
            <input id="field-end" name="endTime" type="time" value="${escapeHtml(values.endTime || "")}" />
          </div>
        </div>
        <p class="field" style="margin:0;font-size:0.8125rem;color:var(--ink-faint)">Sem horário inicial = tarefa do dia.</p>
        <div class="field">
          <label for="field-desc">Descrição</label>
          <textarea id="field-desc" name="description" maxlength="500">${escapeHtml(values.description)}</textarea>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="field-category">Categoria</label>
            <select id="field-category" name="category">${categoryOptions}</select>
          </div>
          <div class="field">
            <label for="field-status">Status</label>
            <select id="field-status" name="status">${statusOptions}</select>
          </div>
        </div>
        <p class="form-error" id="form-error" hidden></p>
        <div class="modal__actions ${isEdit ? "modal__actions--split" : ""}">
          ${isEdit ? `<button type="button" class="btn btn--text action-delete" data-action="delete">Excluir</button>` : "<span></span>"}
          <div style="display:flex;gap:0.5rem;margin-left:auto">
            <button type="button" class="btn btn--ghost" data-action="cancel">Cancelar</button>
            <button type="submit" class="btn btn--primary">${isEdit ? "Salvar" : "Adicionar"}</button>
          </div>
        </div>
      </form>
    </div>
  `;

  const close = () => {
    backdrop.classList.remove("is-open");
    document.removeEventListener("keydown", onKey);
    window.setTimeout(() => backdrop.remove(), 180);
  };

  const onKey = (e) => {
    if (e.key === "Escape") close();
  };

  const showError = (msg) => {
    const err = backdrop.querySelector("#form-error");
    if (!err) return;
    err.hidden = !msg;
    err.textContent = msg || "";
  };

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });

  backdrop.querySelector('[data-action="cancel"]')?.addEventListener("click", close);

  backdrop.querySelector('[data-action="delete"]')?.addEventListener("click", () => {
    if (event?.id && onDelete) {
      close();
      onDelete(event.id);
    }
  });

  const form = /** @type {HTMLFormElement} */ (backdrop.querySelector("#event-form"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const title = String(fd.get("title") || "").trim();
    const date = String(fd.get("date") || "").trim();
    const startRaw = String(fd.get("startTime") || "").trim();
    const endRaw = String(fd.get("endTime") || "").trim();
    const description = String(fd.get("description") || "").trim();
    const category = String(fd.get("category") || "Pessoal");
    const status = String(fd.get("status") || "pendente");

    if (!title) {
      showError("Informe um título.");
      return;
    }
    if (!isValidDateISO(date)) {
      showError("Data inválida.");
      return;
    }
    if (!isValidStatus(status)) {
      showError("Status inválido.");
      return;
    }
    const startTime = startRaw || null;
    const endTime = endRaw || null;
    if (!isValidTime(startTime) || !isValidTime(endTime)) {
      showError("Horário inválido.");
      return;
    }
    if (!startTime && endTime) {
      showError("Defina o horário inicial para usar o horário final.");
      return;
    }
    if (startTime && endTime && endTime < startTime) {
      showError("O horário final deve ser depois do início.");
      return;
    }

    onSave({
      title,
      date,
      startTime,
      endTime: startTime ? endTime : null,
      description,
      category,
      status,
      completed: status === "concluida",
    });
    close();
  });

  document.addEventListener("keydown", onKey);
  root.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add("is-open"));
  /** @type {HTMLInputElement|null} */ (backdrop.querySelector("#field-title"))?.focus();
}
