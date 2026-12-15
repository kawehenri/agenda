import { getCategories, getStatuses, getStatusLabel, isValidStatus } from "../storage/agendaStorage.js";
import { todayISO, isValidDateISO, isValidTime } from "../dateUtils.js";
import { escapeHtml, showToast } from "./toast.js";

const FINANCE_CATEGORIES = ["Moradia", "Alimentação", "Transporte", "Saúde", "Lazer", "Salário", "Outro"];

function newStepId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `step_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * @param {{
 *  event?: object|null,
 *  defaultDate?: string,
 *  onSave: (data: object) => void,
 *  onDelete?: (id: string) => void
 * }} options
 */
export function openEventModal(options) {
  const { event = null, defaultDate = todayISO(), onSave, onDelete, onStopRepeat } = options;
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
    finance: event?.finance ?? null,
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
        <div class="field">
          <label for="field-step">Passos</label>
          <div id="step-list"></div>
          <div class="check-add">
            <input id="field-step" type="text" maxlength="120" placeholder="Novo passo" />
            <button type="button" class="btn btn--text" id="add-step">Adicionar</button>
          </div>
        </div>
        <div class="field">
          <label for="field-repeat">Repetir</label>
          ${
            event?.recurrenceId
              ? `<p class="form-hint">Esta data faz parte de uma repetição.</p><button type="button" class="btn btn--text" id="stop-repeat">Encerrar repetição</button>`
              : `<select id="field-repeat" name="repeat">
                  <option value="none">Não repetir</option>
                  <option value="weekly">Toda semana</option>
                  <option value="biweekly">A cada 15 dias</option>
                  <option value="monthly">Todo mês</option>
                </select>`
          }
        </div>
        <div class="field field--check">
          <input id="field-has-value" name="hasValue" type="checkbox" ${values.finance ? "checked" : ""} />
          <label for="field-has-value">Tem valor?</label>
        </div>
        <div class="finance-extra" id="finance-fields" ${values.finance ? "" : "hidden"}>
          <div class="field-row">
            <div class="field">
              <label for="field-finance-kind">Tipo</label>
              <select id="field-finance-kind" name="financeKind">
                <option value="receita" ${values.finance?.kind === "receita" ? "selected" : ""}>Receber</option>
                <option value="despesa" ${!values.finance || values.finance.kind === "despesa" ? "selected" : ""}>Pagar</option>
              </select>
            </div>
            <div class="field">
              <label for="field-finance-amount">Valor</label>
              <input id="field-finance-amount" name="financeAmount" type="number" min="0.01" step="0.01" value="${values.finance ? escapeHtml(String(values.finance.amount)) : ""}" />
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="field-finance-category">Categoria financeira</label>
              <select id="field-finance-category" name="financeCategory">
                ${FINANCE_CATEGORIES.map(
                  (item) =>
                    `<option value="${escapeHtml(item)}" ${item === (values.finance?.category || "Outro") ? "selected" : ""}>${escapeHtml(item)}</option>`
                ).join("")}
              </select>
            </div>
            <div class="field">
              <label for="field-finance-status">Situação</label>
              <select id="field-finance-status" name="financeStatus">
                <option value="pendente" ${values.finance?.status !== "quitado" ? "selected" : ""}>Pendente</option>
                <option value="quitado" ${values.finance?.status === "quitado" ? "selected" : ""}>Pago / Recebido</option>
              </select>
            </div>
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

  let busy = false;

  const close = () => {
    if (busy) return;
    backdrop.classList.remove("is-open");
    document.removeEventListener("keydown", onKey);
    window.setTimeout(() => backdrop.remove(), 180);
  };

  const setBusy = (on) => {
    busy = on;
    const submitBtn = /** @type {HTMLButtonElement|null} */ (backdrop.querySelector('#event-form button[type="submit"]'));
    const cancelBtn = /** @type {HTMLButtonElement|null} */ (backdrop.querySelector('[data-action="cancel"]'));
    if (submitBtn) {
      submitBtn.disabled = on;
      submitBtn.textContent = on ? "Salvando…" : isEdit ? "Salvar" : "Adicionar";
      submitBtn.setAttribute("aria-busy", on ? "true" : "false");
    }
    if (cancelBtn) cancelBtn.disabled = on;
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
  /** @type {object[]} */
  const steps = Array.isArray(event?.checklist) ? event.checklist.map((step) => ({ ...step })) : [];
  const paintSteps = () => {
    const list = backdrop.querySelector("#step-list");
    if (!list) return;
    list.innerHTML = steps
      .map(
        (step, index) => `
          <label class="check-step">
            <input type="checkbox" data-step-index="${index}" ${step.done ? "checked" : ""} />
            <span>${escapeHtml(step.text)}</span>
            <button type="button" class="btn btn--text" data-remove-step="${index}">Tirar</button>
          </label>`
      )
      .join("");
    list.querySelectorAll("[data-step-index]").forEach((input) => {
      input.addEventListener("change", () => {
        const index = Number(/** @type {HTMLInputElement} */ (input).dataset.stepIndex);
        if (steps[index]) steps[index].done = /** @type {HTMLInputElement} */ (input).checked;
      });
    });
    list.querySelectorAll("[data-remove-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        steps.splice(Number(/** @type {HTMLElement} */ (btn).dataset.removeStep), 1);
        paintSteps();
      });
    });
  };
  paintSteps();
  backdrop.querySelector("#add-step")?.addEventListener("click", () => {
    const input = /** @type {HTMLInputElement | null} */ (backdrop.querySelector("#field-step"));
    const text = input?.value.trim() || "";
    if (!text || steps.length >= 20) return;
    steps.push({ id: newStepId(), text, done: false });
    if (input) input.value = "";
    paintSteps();
  });
  backdrop.querySelector("#stop-repeat")?.addEventListener("click", () => {
    if (event?.recurrenceId) onStopRepeat?.(event.recurrenceId);
    close();
  });
  backdrop.querySelector("#field-has-value")?.addEventListener("change", (changeEvent) => {
    const box = /** @type {HTMLInputElement} */ (changeEvent.currentTarget);
    const extra = backdrop.querySelector("#finance-fields");
    if (extra) extra.toggleAttribute("hidden", !box.checked);
  });
  form.addEventListener("submit", async (e) => {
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

    const hasValue = /** @type {HTMLInputElement} */ (form.querySelector("#field-has-value")).checked;
    /** @type {object|null} */
    let finance = null;
    let clearFinance = false;
    if (hasValue) {
      const amount = Number(fd.get("financeAmount"));
      if (!(amount > 0)) {
        showError("Informe um valor maior que zero.");
        return;
      }
      finance = {
        kind: String(fd.get("financeKind") || "despesa"),
        amount,
        category: String(fd.get("financeCategory") || "Outro"),
        status: String(fd.get("financeStatus") || "pendente"),
      };
    } else if (event?.finance) {
      clearFinance = true;
    }

    if (busy) return;
    setBusy(true);
    showError("");
    let savedOk = false;
    let savedPartial = false;
    try {
      await onSave({
        title,
        date,
        startTime,
        endTime: startTime ? endTime : null,
        description,
        category,
        status,
        completed: status === "concluida",
        finance,
        clearFinance,
        checklist: steps,
        repeat: String(fd.get("repeat") || "none"),
      });
      savedOk = true;
    } catch (err) {
      savedPartial = Boolean(err && typeof err === "object" && /** @type {{ saved?: boolean }} */ (err).saved);
      const message = err instanceof Error ? err.message : "Não foi possível salvar.";
      showError(message);
      showToast(message, "warn");
    } finally {
      setBusy(false);
    }
    if (savedOk) {
      close();
      return;
    }
    if (savedPartial) {
      const submitBtn = /** @type {HTMLButtonElement|null} */ (backdrop.querySelector('#event-form button[type="submit"]'));
      if (submitBtn) {
        submitBtn.type = "button";
        submitBtn.textContent = "Fechar";
        submitBtn.onclick = () => close();
      }
    }
  });

  document.addEventListener("keydown", onKey);
  root.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add("is-open"));
  /** @type {HTMLInputElement|null} */ (backdrop.querySelector("#field-title"))?.focus();
}
