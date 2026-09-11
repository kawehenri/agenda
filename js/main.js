import * as state from "./state.js";
import { renderHeader } from "./ui/header.js";
import { openEventModal } from "./ui/eventModal.js";
import { confirmDialog } from "./ui/confirmDialog.js";
import { showToast } from "./ui/toast.js";
import { renderSearchResults } from "./ui/search.js";
import { wireBackupControls } from "./ui/backup.js";
import { renderNowCard } from "./ui/nowCard.js";
import { renderTimeline } from "./ui/timeline.js";
import { renderTodayView } from "./views/todayView.js";
import { renderCalendarView } from "./views/calendarView.js";
import { renderListView } from "./views/listView.js";

const headerEl = /** @type {HTMLElement} */ (document.getElementById("app-header"));
const mainEl = /** @type {HTMLElement} */ (document.getElementById("app-main"));
const searchInput = /** @type {HTMLInputElement} */ (document.getElementById("search-input"));

function findEvent(id) {
  return state.getState().events.find((e) => e.id === id) ?? null;
}

function openCreate(defaultDate) {
  const date = defaultDate || state.getState().selectedDate;
  openEventModal({
    defaultDate: date,
    onSave: (data) => {
      try {
        state.createEvent(data);
        if (data.date) {
          state.setSelectedDate(data.date);
          state.setView("today");
        }
        showToast("Adicionado.");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Erro ao salvar.", "warn");
      }
    },
  });
}

function openEdit(id) {
  const event = findEvent(id);
  if (!event) return;
  openEventModal({
    event,
    onSave: (data) => {
      try {
        state.updateEvent(id, data);
        showToast("Salvo.");
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Erro ao salvar.", "warn");
      }
    },
    onDelete: (deleteId) => {
      requestDelete(deleteId);
    },
  });
}

async function requestDelete(id) {
  const ok = await confirmDialog({
    title: "Excluir este compromisso?",
    message: "Esta ação não pode ser desfeita.",
    confirmLabel: "Excluir",
    cancelLabel: "Cancelar",
    danger: true,
  });
  if (!ok) return;
  try {
    state.deleteEvent(id);
    showToast("Excluído.");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Erro ao excluir.", "warn");
  }
}

function handlers() {
  return {
    onEdit: openEdit,
    onDelete: requestDelete,
    onToggle: (id) => {
      state.toggleComplete(id);
    },
    onAdd: () => openCreate(),
    onSelectDate: (date) => {
      state.setSelectedDate(date);
      state.setView("today");
    },
    onToday: () => state.goToToday(),
    onMonthChange: (monthISO) => state.setCalendarMonth(monthISO),
  };
}

function syncNav(view) {
  document.querySelectorAll(".view-nav__btn").forEach((btn) => {
    const v = /** @type {HTMLElement} */ (btn).dataset.view;
    btn.setAttribute("aria-current", v === view ? "page" : "false");
  });
}

function render() {
  const s = state.getState();
  const h = handlers();

  renderHeader(headerEl, {
    selectedDate: s.selectedDate,
    onToday: h.onToday,
    onAdd: h.onAdd,
  });

  syncNav(s.view);

  const searchSlot = document.createElement("div");
  const showingSearch = renderSearchResults(searchSlot, s.events, s.searchQuery, {
    onOpen: (id) => {
      const ev = findEvent(id);
      if (!ev) return;
      state.setSelectedDate(ev.date);
      state.setView("today");
      state.setSearchQuery("");
      searchInput.value = "";
      openEdit(id);
    },
  });

  if (showingSearch) {
    mainEl.innerHTML = "";
    mainEl.appendChild(searchSlot);
    return;
  }

  mainEl.innerHTML = "";
  const viewRoot = document.createElement("div");
  mainEl.appendChild(viewRoot);

  if (s.view === "calendar") {
    renderCalendarView(viewRoot, {
      events: s.events,
      selectedDate: s.selectedDate,
      calendarMonth: s.calendarMonth,
      onSelectDate: h.onSelectDate,
      onMonthChange: h.onMonthChange,
      onToday: h.onToday,
    });
  } else if (s.view === "list") {
    renderListView(viewRoot, {
      events: s.events,
      onEdit: h.onEdit,
      onDelete: h.onDelete,
      onToggle: h.onToggle,
      onAdd: h.onAdd,
    });
  } else {
    renderTodayView(viewRoot, {
      events: s.events,
      selectedDate: s.selectedDate,
      onEdit: h.onEdit,
      onDelete: h.onDelete,
      onToggle: h.onToggle,
      onAdd: h.onAdd,
      onSelectDate: h.onSelectDate,
    });
  }
}

/** Atualiza só Agora + destaques da timeline, sem remount completo. */
function tickNow() {
  const s = state.getState();
  if (s.view !== "today" || s.searchQuery.trim()) return;
  if (document.getElementById("modal-root")?.childElementCount) return;

  const nowSlot = /** @type {HTMLElement|null} */ (document.getElementById("now-slot"));
  const timelineSlot = /** @type {HTMLElement|null} */ (document.getElementById("timeline-slot"));
  if (!nowSlot) return;

  const h = handlers();
  const now = new Date();
  renderNowCard(nowSlot, s.events, s.selectedDate, now);
  if (timelineSlot) {
    renderTimeline(
      timelineSlot,
      s.events,
      s.selectedDate,
      { onEdit: h.onEdit, onDelete: h.onDelete, onToggle: h.onToggle },
      now
    );
  }
}

function wireChrome() {
  document.querySelectorAll(".view-nav__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = /** @type {HTMLElement} */ (btn).dataset.view;
      if (view === "today" || view === "calendar" || view === "list") {
        state.setView(view);
      }
    });
  });

  let searchTimer = 0;
  searchInput.addEventListener("input", () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.setSearchQuery(searchInput.value);
    }, 120);
  });

  wireBackupControls();
}

function init() {
  const warning = state.loadFromStorage();
  if (warning) {
    showToast(warning.message, "warn");
  }

  wireChrome();
  state.subscribe(render);
  render();
  window.setInterval(tickNow, 30000);
}

init();
