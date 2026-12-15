import { escapeHtml, showToast } from "../ui/toast.js";
import { todayISO } from "../dateUtils.js";

const CATEGORIES = ["Moradia", "Alimentação", "Transporte", "Saúde", "Lazer", "Salário", "Outro"];

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/**
 * @param {HTMLElement} root
 * @param {{
 *  transactions: object[],
 *  summary: object | null,
 *  financeMonth: string,
 *  onMonth: (month: string) => void,
 *  onCreate: (data: object) => void | Promise<void>,
 *  onSettle: (id: string) => void,
 *  onDelete: (id: string) => void,
 *  onStop: (id: string) => void,
 * }} ctx
 */
export function renderFinanceView(root, ctx) {
  const summary = ctx.summary || {
    totalReceber: 0,
    totalPagar: 0,
    saldoPrevisto: 0,
    saldoRealizado: 0,
  };
  const rows = ctx.transactions
    .filter((tx) => String(tx.dueDate || "").startsWith(ctx.financeMonth))
    .map((tx) => {
      const settled = tx.status === "quitado";
      const label = tx.kind === "receita" ? "Receita" : "Despesa";
      const action = settled ? "Reabrir" : tx.kind === "receita" ? "Recebido" : "Pago";
      return `
        <li class="finance-row ${settled ? "is-settled" : ""}">
          <div>
            <p class="finance-row__title">${escapeHtml(tx.description)}</p>
            <p class="finance-row__meta">${label} · ${escapeHtml(tx.category)} · vence ${escapeHtml(formatDate(tx.dueDate))}${
              tx.paidDate ? ` · em ${escapeHtml(formatDate(tx.paidDate))}` : ""
            }</p>
          </div>
          <div class="finance-row__side">
            <strong class="${tx.kind === "receita" ? "is-in" : "is-out"}">${tx.kind === "despesa" ? "−" : "+"}${brl.format(tx.amount)}</strong>
            <div class="finance-row__actions">
              <button type="button" class="btn btn--ghost" data-settle="${escapeHtml(tx.id)}">${action}</button>
              ${
                tx.recurrenceId
                  ? `<button type="button" class="btn btn--text" data-stop="${escapeHtml(tx.recurrenceId)}">Encerrar repetição</button>`
                  : ""
              }
              <button type="button" class="btn btn--text" data-delete="${escapeHtml(tx.id)}">Excluir</button>
            </div>
          </div>
        </li>
      `;
    })
    .join("");

  root.innerHTML = `
    <div class="finance-head">
      <label class="field finance-month">
        <span>Mês</span>
        <input id="finance-month" type="month" value="${escapeHtml(ctx.financeMonth)}" />
      </label>
    </div>
    <div class="finance-summary">
      <article class="summary-card">
        <p>Total a receber</p>
        <strong>${brl.format(summary.totalReceber || 0)}</strong>
      </article>
      <article class="summary-card">
        <p>Total a pagar</p>
        <strong>${brl.format(summary.totalPagar || 0)}</strong>
      </article>
      <article class="summary-card summary-card--balance">
        <p>Saldo previsto</p>
        <strong>${brl.format(summary.saldoPrevisto || 0)}</strong>
        <p class="summary-card__sub">Realizado ${brl.format(summary.saldoRealizado || 0)}</p>
      </article>
    </div>
    <form class="form-grid finance-form" id="finance-form">
      <div class="field-row">
        <div class="field">
          <label for="fin-kind">Tipo</label>
          <select id="fin-kind" name="kind">
            <option value="receita">Receita / A receber</option>
            <option value="despesa">Despesa / A pagar</option>
          </select>
        </div>
        <div class="field">
          <label for="fin-amount">Valor</label>
          <input id="fin-amount" name="amount" type="number" min="0.01" step="0.01" required />
        </div>
      </div>
      <div class="field">
        <label for="fin-desc">Descrição</label>
        <input id="fin-desc" name="description" type="text" maxlength="200" required />
      </div>
      <div class="field-row">
        <div class="field">
          <label for="fin-due">Vencimento</label>
          <input id="fin-due" name="dueDate" type="date" required value="${todayISO()}" />
        </div>
        <div class="field">
          <label for="fin-paid">Pagamento / recebimento</label>
          <input id="fin-paid" name="paidDate" type="date" />
        </div>
      </div>
      <div class="field-row">
        <div class="field">
          <label for="fin-cat">Categoria</label>
          <select id="fin-cat" name="category">
            ${CATEGORIES.map((item) => `<option value="${item}">${item}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="fin-status">Status</label>
          <select id="fin-status" name="status">
            <option value="pendente">Pendente</option>
            <option value="quitado">Pago / Recebido</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="fin-repeat">Repetir</label>
        <select id="fin-repeat" name="repeat">
          <option value="none">Não repetir</option>
          <option value="weekly">Toda semana</option>
          <option value="biweekly">A cada 15 dias</option>
          <option value="monthly">Todo mês</option>
        </select>
      </div>
      <p class="form-error" id="finance-error" hidden></p>
      <button type="submit" class="btn btn--primary">Lançar</button>
    </form>
    <ul class="finance-list">
      ${rows || `<li class="finance-empty">Nenhum lançamento neste mês.</li>`}
    </ul>
  `;

  root.querySelector("#finance-month")?.addEventListener("change", (event) => {
    const value = /** @type {HTMLInputElement} */ (event.currentTarget).value;
    if (value) ctx.onMonth(value);
  });

  root.querySelector("#finance-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = /** @type {HTMLFormElement} */ (event.currentTarget);
    if (form.dataset.busy === "1") return;
    const data = new FormData(form);
    const amount = Number(data.get("amount"));
    const description = String(data.get("description") || "").trim();
    const dueDate = String(data.get("dueDate") || "");
    const error = /** @type {HTMLElement|null} */ (form.querySelector("#finance-error"));
    const button = /** @type {HTMLButtonElement|null} */ (form.querySelector('button[type="submit"]'));
    if (!description || !dueDate || !(amount > 0)) {
      if (error) {
        error.hidden = false;
        error.textContent = "Informe descrição, vencimento e um valor maior que zero.";
      }
      return;
    }
    const paid = String(data.get("paidDate") || "").trim();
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
        kind: String(data.get("kind") || "despesa"),
        description,
        amount,
        dueDate,
        paidDate: paid || null,
        category: String(data.get("category") || "Outro"),
        status: String(data.get("status") || "pendente"),
        repeat: String(data.get("repeat") || "none"),
      });
      if (form.isConnected) {
        form.reset();
        const due = /** @type {HTMLInputElement | null} */ (form.querySelector("#fin-due"));
        if (due) due.value = todayISO();
      }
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
        button.textContent = "Lançar";
        button.setAttribute("aria-busy", "false");
      }
    }
  });

  root.querySelectorAll("[data-settle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (btn).dataset.settle;
      if (id) ctx.onSettle(id);
    });
  });
  root.querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (btn).dataset.delete;
      if (id) ctx.onDelete(id);
    });
  });
  root.querySelectorAll("[data-stop]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (btn).dataset.stop;
      if (id) ctx.onStop(id);
    });
  });
}

/** @param {string} iso */
function formatDate(iso) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
