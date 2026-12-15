import { todayISO } from "../dateUtils.js";
import { confirmDialog } from "./confirmDialog.js";
import { showToast } from "./toast.js";
import * as state from "../state.js";
import { STORAGE_KEY, getEvents } from "../storage/agendaStorage.js";

const DISMISS_KEY = "agenda_import_dismissed_v1";

export async function exportBackup() {
  try {
    const payload = await state.getExportPayload();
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
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Falha ao exportar.", "warn");
  }
}

/**
 * @param {File} file
 */
export async function importBackupFile(file) {
  const ok = await confirmDialog({
    title: "Importar backup",
    message:
      "Importar este backup pode atualizar compromissos com o mesmo id e adicionar novos. Os demais da sua conta permanecem. Continuar?",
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

  const events = Array.isArray(data) ? data : data?.events;
  if (!Array.isArray(events)) {
    showToast("Arquivo de backup inválido.", "warn");
    return;
  }

  try {
    const result = await state.mergeBackup({ version: 1, events });
    await state.loadRemote();
    showToast(
      `Importado: ${result.added} novo(s), ${result.updated} atualizado(s)${
        result.skipped ? `, ${result.skipped} ignorado(s)` : ""
      }.`
    );
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Falha ao importar.", "warn");
  }
}

export async function offerLocalImport() {
  if (localStorage.getItem(DISMISS_KEY) === "1") return;
  const local = getEvents();
  if (!local.length) return;
  const ok = await confirmDialog({
    title: "Trazer dados deste navegador?",
    message: `Encontramos ${local.length} compromisso(s) salvos só neste navegador (agenda_data_v1). Importar para a sua conta?`,
    confirmLabel: "Importar",
    cancelLabel: "Agora não",
  });
  if (!ok) {
    localStorage.setItem(DISMISS_KEY, "1");
    return;
  }
  try {
    const result = await state.mergeBackup({ version: 1, events: local });
    localStorage.removeItem(STORAGE_KEY);
    localStorage.setItem(DISMISS_KEY, "1");
    await state.loadRemote();
    showToast(`Dados locais importados: ${result.added} novo(s), ${result.updated} atualizado(s).`);
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Falha ao importar dados locais.", "warn");
  }
}

export function wireBackupControls() {
  const exportBtn = document.getElementById("btn-export");
  const importBtn = document.getElementById("btn-import");
  const fileInput = /** @type {HTMLInputElement|null} */ (document.getElementById("import-file"));

  exportBtn?.addEventListener("click", () => {
    exportBackup();
  });
  importBtn?.addEventListener("click", () => fileInput?.click());
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file) await importBackupFile(file);
  });
}
