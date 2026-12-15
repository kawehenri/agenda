import { escapeHtml, showToast } from "./toast.js";
import { formatDisplayDate } from "../dateUtils.js";

const CATEGORIES = ["Moradia", "Alimentação", "Transporte", "Saúde", "Lazer", "Salário", "Outro"];

/**
 * @param {{ title: string, dueDate: string }} source
 * @param {(payload: { kind: string, description: string, amount: number, dueDate: string, category: string, status: string }) => Promise<unknown>} [persist]
 * @returns {Promise<{ kind: string, description: string, amount: number, dueDate: string, category: string, status: string } | null>}
 */
export function askFinanceLaunch(source, persist) {
  const root = document.getElementById("modal-root");
  if (!root) return Promise.resolve(null);

  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop is-open";
    backdrop.setAttribute("role", "presentation");
    backdrop.innerHTML = `
      <form class="modal" role="dialog" aria-modal="true" aria-labelledby="launch-title" id="launch-form">
        <h2 class="modal__title" id="launch-title">Gerar lançamento</h2>
        <p>${escapeHtml(source.title)} · ${escapeHtml(formatDisplayDate(source.dueDate))}</p>
        <div class="field">
          <label for="launch-kind">Tipo</label>
          <select id="launch-kind" name="kind">
            <option value="receita">Receber</option>
            <option value="despesa" selected>Pagar</option>
          </select>
        </div>
        <div class="field">
          <label for="launch-amount">Valor</label>
          <input id="launch-amount" name="amount" type="number" min="0.01" step="0.01" required />
        </div>
        <div class="field">
          <label for="launch-category">Categoria</label>
          <select id="launch-category" name="category">
            ${CATEGORIES.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join("")}
          </select>
        </div>
        <p class="form-error" id="launch-error" hidden></p>
        <div class="modal__actions">
          <button type="button" class="btn btn--ghost" data-action="cancel">Agora não</button>
          <button type="submit" class="btn btn--primary">Lançar pendente</button>
        </div>
      </form>
    `;

    let saving = false;

    const finish = (/** @type {object|null} */ value) => {
      if (saving) return;
      backdrop.remove();
      document.removeEventListener("keydown", onKey);
      resolve(value);
    };

    /** @param {KeyboardEvent} event */
    const onKey = (event) => {
      if (event.key === "Escape") finish(null);
    };

    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) finish(null);
    });
    backdrop.querySelector('[data-action="cancel"]')?.addEventListener("click", () => finish(null));
    backdrop.querySelector("#launch-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saving) return;
      const form = /** @type {HTMLFormElement} */ (event.currentTarget);
      const data = new FormData(form);
      const amount = Number(data.get("amount"));
      const error = backdrop.querySelector("#launch-error");
      const button = /** @type {HTMLButtonElement|null} */ (form.querySelector('button[type="submit"]'));
      if (!(amount > 0)) {
        if (error) {
          error.textContent = "Informe um valor maior que zero.";
          error.removeAttribute("hidden");
        }
        return;
      }
      const payload = {
        kind: String(data.get("kind") || "despesa"),
        description: source.title.slice(0, 200),
        amount,
        dueDate: source.dueDate,
        category: String(data.get("category") || "Outro"),
        status: "pendente",
      };
      saving = true;
      if (button) {
        button.disabled = true;
        button.textContent = "Salvando…";
        button.setAttribute("aria-busy", "true");
      }
      let failed = false;
      try {
        if (persist) await persist(payload);
      } catch (err) {
        failed = true;
        const message = err instanceof Error ? err.message : "Não foi possível salvar.";
        if (error) {
          error.textContent = message;
          error.removeAttribute("hidden");
        }
        showToast(message, "warn");
      } finally {
        saving = false;
        if (failed && button && button.isConnected) {
          button.disabled = false;
          button.textContent = "Lançar pendente";
          button.setAttribute("aria-busy", "false");
        }
      }
      if (!failed) finish(payload);
    });

    document.addEventListener("keydown", onKey);
    root.appendChild(backdrop);
    /** @type {HTMLInputElement|null} */ (backdrop.querySelector("#launch-amount"))?.focus();
  });
}
