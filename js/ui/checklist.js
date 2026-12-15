import { escapeHtml } from "./toast.js";

/**
 * @param {object[] | undefined} items
 */
export function checklistHtml(items) {
  if (!items || items.length === 0) return "";
  return `<div class="check-steps">${items
    .map(
      (item) => `
        <label class="check-step">
          <input type="checkbox" data-step="${escapeHtml(item.id)}" ${item.done ? "checked" : ""} />
          <span>${escapeHtml(item.text)}</span>
        </label>`
    )
    .join("")}</div>`;
}

/**
 * @param {ParentNode} root
 * @param {(id: string) => object | null | undefined} findItem
 * @param {(id: string, checklist: object[]) => void} onChange
 */
export function bindChecklist(root, findItem, onChange) {
  root.querySelectorAll("[data-step]").forEach((input) => {
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("change", () => {
      const box = /** @type {HTMLInputElement} */ (input);
      const row = box.closest("[data-id]");
      const id = /** @type {HTMLElement | null} */ (row)?.dataset.id;
      if (!id) return;
      const item = findItem(id);
      if (!item) return;
      const checklist = (item.checklist || []).map((step) =>
        step.id === box.dataset.step ? { ...step, done: box.checked } : step
      );
      onChange(id, checklist);
    });
  });
}
