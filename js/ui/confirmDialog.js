/**
 * @param {{
 *  title: string,
 *  message: string,
 *  confirmLabel?: string,
 *  cancelLabel?: string,
 *  danger?: boolean
 * }} options
 * @returns {Promise<boolean>}
 */
export function confirmDialog(options) {
  const {
    title,
    message,
    confirmLabel = "Confirmar",
    cancelLabel = "Cancelar",
    danger = false,
  } = options;

  return new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    if (!root) {
      resolve(window.confirm(message));
      return;
    }

    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop is-open";
    backdrop.setAttribute("role", "presentation");
    const esc = (s) =>
      String(s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    backdrop.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 class="modal__title" id="confirm-title">${esc(title)}</h2>
        <p>${esc(message)}</p>
        <div class="modal__actions">
          <button type="button" class="btn btn--ghost" data-action="cancel">${esc(cancelLabel)}</button>
          <button type="button" class="btn ${danger ? "btn--danger" : "btn--primary"}" data-action="confirm">${esc(confirmLabel)}</button>
        </div>
      </div>
    `;

    const finish = (value) => {
      backdrop.classList.remove("is-open");
      window.setTimeout(() => backdrop.remove(), 180);
      document.removeEventListener("keydown", onKey);
      resolve(value);
    };

    const onKey = (e) => {
      if (e.key === "Escape") finish(false);
    };

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) finish(false);
    });
    backdrop.querySelector('[data-action="cancel"]')?.addEventListener("click", () => finish(false));
    backdrop.querySelector('[data-action="confirm"]')?.addEventListener("click", () => finish(true));
    document.addEventListener("keydown", onKey);

    root.appendChild(backdrop);
    /** @type {HTMLButtonElement|null} */ (backdrop.querySelector('[data-action="cancel"]'))?.focus();
  });
}
