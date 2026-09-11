import { todayISO } from "../dateUtils.js";
import { confirmDialog } from "./confirmDialog.js";
import { showToast } from "./toast.js";
import * as state from "../state.js";

export function exportBackup() {
  const payload = state.getExportPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `agenda-backup-${todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Backup exportado.");
}

/**
 * @param {File} file
 */
export async function importBackupFile(file) {
  const ok = await confirmDialog({
    title: "Importar backup",
    message:
      "Importar este backup pode substituir eventos com o mesmo id e adicionar novos. Eventos locais que não estão no arquivo permanecem. Continuar?",
    confirmLabel: "Importar",
    cancelLabel: "Cancelar",
  });
  if (!ok) return;

  let text;
  try {
    text = await file.text();
  } catch {
    showToast("Não foi possível ler o arquivo.", "warn");
    return;
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    showToast("JSON inválido.", "warn");
    return;
  }

  try {
    const result = state.mergeBackup(data);
    showToast(
      `Importado: ${result.added} novo(s), ${result.updated} atualizado(s)${
        result.skipped ? `, ${result.skipped} ignorado(s)` : ""
      }.`
    );
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Falha ao importar.", "warn");
  }
}

export function wireBackupControls() {
  const exportBtn = document.getElementById("btn-export");
  const importBtn = document.getElementById("btn-import");
  const fileInput = /** @type {HTMLInputElement|null} */ (document.getElementById("import-file"));

  exportBtn?.addEventListener("click", exportBackup);
  importBtn?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file) await importBackupFile(file);
  });
}
