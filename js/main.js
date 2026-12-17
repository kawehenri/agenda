import * as state from "./state.js";
import { renderHeader } from "./ui/header.js";
import { openEventModal } from "./ui/eventModal.js";
import { confirmDialog } from "./ui/confirmDialog.js";
import { askFinanceLaunch } from "./ui/financePrompt.js";
import { showToast } from "./ui/toast.js";
import { renderSearchResults } from "./ui/search.js";
import { narrowCards, narrowEvents, narrowTransactions } from "./ui/filters.js";
import { getCategories } from "./storage/agendaStorage.js";
import { offerLocalImport, wireBackupControls } from "./ui/backup.js";
import { renderNowCard } from "./ui/nowCard.js";
import { renderTimeline } from "./ui/timeline.js";
import { renderTodayView } from "./views/todayView.js";
import { renderCalendarView } from "./views/calendarView.js";
import { renderListView } from "./views/listView.js";
import { renderKanbanView } from "./views/kanbanView.js";
import { renderFinanceView } from "./views/financeView.js";
import { hideAuthScreen, openAccountsDialog, openPasswordDialog, renderAuthScreen } from "./auth/authView.js";
import { currentSession, onAuthChange, signOut } from "./auth/session.js";
import { todayISO } from "./dateUtils.js";

const headerEl = /** @type {HTMLElement} */ (document.getElementById("app-header"));
const mainEl = /** @type {HTMLElement} */ (document.getElementById("app-main"));
const searchInput = /** @type {HTMLInputElement} */ (document.getElementById("search-input"));
const searchBar = /** @type {HTMLElement} */ (document.querySelector(".search-bar"));
const appShell = /** @type {HTMLElement} */ (document.getElementById("app-shell"));
const authScreen = /** @type {HTMLElement} */ (document.getElementById("auth-screen"));

function findEvent(id) {
  return state.getState().events.find((event) => event.id === id) ?? null;
}

/**
 * @param {{ title: string, dueDate: string }} source
 */
async function offerLaunch(source) {
  const data = await askFinanceLaunch(source, (payload) => state.createTransaction(payload));
  if (!data) return;
  showToast("Lançamento pendente criado.");
}

function run(action) {
  Promise.resolve()
    .then(action)
    .catch((err) => {
      showToast(err instanceof Error ? err.message : "Não foi possível salvar.", "warn");
    });
}

function openCreate(defaultDate) {
  const date = defaultDate || state.getState().selectedDate;
  openEventModal({
    defaultDate: date,
    onSave: async (data) => {
      await state.createEvent(data);
      if (data.date) {
        state.setSelectedDate(data.date);
        state.setView("today");
      }
      showToast("Adicionado.");
    },
  });
}

function openEdit(id) {
  const event = findEvent(id);
  if (!event) return;
  openEventModal({
    event,
    onSave: async (data) => {
      const previous = findEvent(id);
      await state.updateEvent(id, data);
      showToast("Salvo.");
      if (
        data.status === "concluida" &&
        previous &&
        previous.status !== "concluida" &&
        !data.finance &&
        !previous.finance
      ) {
        await offerLaunch({ title: data.title || previous.title, dueDate: data.date || previous.date });
      }
    },
    onDelete: (deleteId) => {
      requestDelete(deleteId);
    },
    onStopRepeat: (recurrenceId) => {
      run(async () => {
        await state.stopAppointmentRecurrence(recurrenceId);
        showToast("Repetição encerrada. O que já foi marcado permanece.");
      });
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
  run(async () => {
    await state.deleteEvent(id);
    showToast("Excluído.");
  });
}

function handlers() {
  return {
    onEdit: openEdit,
    onDelete: requestDelete,
    onToggle: (id) => {
      run(async () => {
        const event = findEvent(id);
        if (!event) return;
        const completing = event.status !== "concluida";
        await state.toggleComplete(id);
        if (completing && !event.finance) {
          await offerLaunch({ title: event.title, dueDate: event.date });
        }
      });
    },
    onChecklist: (id, checklist) => {
      run(() => state.updateEvent(id, { checklist }));
    },
    onAdd: () => openCreate(),
    onSelectDate: (date) => {
      state.setSelectedDate(date);
      state.setView("today");
    },
    onToday: () => state.goToToday(),
    onMonthChange: (monthISO) => {
      run(() => state.setCalendarMonth(monthISO));
    },
  };
}

function syncNav(view) {
  document.querySelectorAll(".view-nav__btn").forEach((btn) => {
    const value = /** @type {HTMLElement} */ (btn).dataset.view;
    btn.setAttribute("aria-current", value === view ? "page" : "false");
  });
}

/** @param {string} iso */
function formatSync(iso) {
  const date = new Date(iso);
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/** @param {string} view @param {{ status: string, category: string, period: string }} filters */
function paintFilters(view, filters) {
  const bar = document.getElementById("filter-bar");
  if (!bar) return;
  const statuses =
    view === "kanban"
      ? [
          ["", "Status"],
          ["a_fazer", "A fazer"],
          ["em_andamento", "Em andamento"],
          ["concluido", "Concluído"],
        ]
      : view === "finance"
        ? [
            ["", "Status"],
            ["pendente", "Pendente"],
            ["quitado", "Pago / Recebido"],
          ]
        : [
            ["", "Status"],
            ["pendente", "Pendente"],
            ["em_andamento", "Em andamento"],
            ["em_atraso", "Em atraso"],
            ["concluida", "Concluída"],
            ["cancelada", "Cancelada"],
          ];
  const categories = view === "kanban" ? [] : [["", "Categoria"], ...getCategories().map((item) => [item, item])];
  const periods = [
    ["", "Período"],
    ["today", "Hoje"],
    ["week", "Próximos 7 dias"],
    ["month", "Este mês"],
  ];
  const select = (id, value, options) => `
    <select id="${id}" data-filter="${id}">
      ${options
        .map(([option, label]) => `<option value="${option}" ${option === value ? "selected" : ""}>${label}</option>`)
        .join("")}
    </select>`;
  bar.innerHTML = [
    select("status", filters.status, statuses),
    categories.length ? select("category", filters.category, categories) : "",
    select("period", filters.period, periods),
  ].join("");
  bar.querySelectorAll("select").forEach((element) => {
    element.addEventListener("change", () => {
      const key = /** @type {HTMLSelectElement} */ (element).id;
      if (key === "status" || key === "category" || key === "period") {
        state.setFilter(key, /** @type {HTMLSelectElement} */ (element).value);
      }
    });
  });
}

function render() {
  const current = state.getState();
  const h = handlers();
  const agenda = current.view !== "kanban" && current.view !== "finance";
  const filters = current.filters || { status: "", category: "", period: "" };
  const events = narrowEvents(current.events, filters);
  const cards = narrowCards(current.cards, filters);
  const transactions = narrowTransactions(current.transactions, filters);

  appShell.classList.toggle("app--kanban", current.view === "kanban");
  searchBar.hidden = false;

  renderHeader(headerEl, {
    selectedDate: current.selectedDate,
    userEmail: current.userEmail,
    showAdd: agenda,
    onToday: h.onToday,
    onAdd: h.onAdd,
    onLogout: () => {
      run(async () => {
        await signOut();
        state.resetSessionState();
        showLoggedOut();
      });
    },
    onPassword: () => openPasswordDialog(),
    onAccounts: () => {
      openAccountsDialog().catch((err) => {
        showToast(err instanceof Error ? err.message : "Não foi possível abrir as contas.", "warn");
      });
    },
  });

  syncNav(current.view);
  paintFilters(current.view, filters);
  const syncLabel = document.getElementById("sync-label");
  if (syncLabel) {
    syncLabel.textContent = current.lastSyncedAt ? `Sincronizado às ${formatSync(current.lastSyncedAt)}` : "";
  }

  if (!current.ready) {
    mainEl.innerHTML = `<p class="empty-state__text">Carregando sua conta…</p>`;
    return;
  }

  const searchSlot = document.createElement("div");
  const showingSearch = renderSearchResults(searchSlot, {
    events,
    cards,
    transactions,
    query: current.searchQuery,
    onOpenEvent: (id) => {
      const event = findEvent(id);
      if (!event) return;
      state.setSelectedDate(event.date);
      state.setView("today");
      state.setSearchQuery("");
      searchInput.value = "";
      openEdit(id);
    },
    onOpenCard: () => {
      state.setView("kanban");
      state.setSearchQuery("");
      searchInput.value = "";
    },
    onOpenFinance: (tx) => {
      run(async () => {
        const month = String(tx.dueDate || "").slice(0, 7);
        if (month && month !== state.getState().financeMonth) await state.setFinanceMonth(month);
        state.setView("finance");
        state.setSearchQuery("");
        searchInput.value = "";
      });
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

  if (current.view === "calendar") {
    renderCalendarView(viewRoot, {
      events,
      selectedDate: current.selectedDate,
      calendarMonth: current.calendarMonth,
      onSelectDate: h.onSelectDate,
      onMonthChange: h.onMonthChange,
      onToday: h.onToday,
    });
  } else if (current.view === "list") {
    renderListView(viewRoot, {
      events,
      onEdit: h.onEdit,
      onDelete: h.onDelete,
      onToggle: h.onToggle,
      onChecklist: h.onChecklist,
      onAdd: h.onAdd,
    });
  } else if (current.view === "kanban") {
    renderKanbanView(viewRoot, {
      cards,
      onCreate: async (data) => {
        await state.createCard(data);
        showToast(data.dueDate ? "Card criado e ligado à agenda." : "Card criado.");
      },
      onMove: (id, column, position) => {
        run(async () => {
          const card = state.getState().cards.find((item) => item.id === id);
          const completing = column === "concluido" && card && card.column !== "concluido";
          await state.updateCard(id, { column, position });
          if (!completing || !card) return;
          const linked = card.appointmentId
            ? state.getState().events.find((event) => event.id === card.appointmentId)
            : null;
          if (linked?.finance) return;
          await offerLaunch({
            title: linked?.title || card.title,
            dueDate: linked?.date || card.dueDate || todayISO(),
          });
        });
      },
      onDelete: (id) => {
        run(async () => {
          const ok = await confirmDialog({
            title: "Excluir este card?",
            message: "Se houver prazo, o compromisso ligado também sai da agenda.",
            confirmLabel: "Excluir",
            cancelLabel: "Cancelar",
            danger: true,
          });
          if (!ok) return;
          await state.deleteCard(id);
          showToast("Card excluído.");
        });
      },
      onChecklist: (id, checklist) => {
        run(() => state.updateCard(id, { checklist }));
      },
    });
  } else if (current.view === "finance") {
    renderFinanceView(viewRoot, {
      transactions,
      summary: current.summary,
      financeMonth: current.financeMonth,
      onMonth: (month) => {
        run(() => state.setFinanceMonth(month));
      },
      onCreate: async (data) => {
        await state.createTransaction(data);
        if (data.dueDate && data.dueDate.slice(0, 7) !== state.getState().financeMonth) {
          await state.setFinanceMonth(data.dueDate.slice(0, 7));
        }
        showToast("Lançamento salvo.");
      },
      onSettle: (id) => {
        run(async () => {
          await state.settleTransaction(id);
          showToast("Status atualizado.");
        });
      },
      onDelete: (id) => {
        run(async () => {
          await state.deleteTransaction(id);
          showToast("Lançamento excluído.");
        });
      },
      onStop: (id) => {
        run(async () => {
          await state.stopRecurrence(id);
          showToast("Repetição encerrada. O que já foi lançado permanece.");
        });
      },
    });
  } else {
    renderTodayView(viewRoot, {
      events,
      cards,
      transactions,
      financeMonth: current.financeMonth,
      selectedDate: current.selectedDate,
      onEdit: h.onEdit,
      onDelete: h.onDelete,
      onToggle: h.onToggle,
      onChecklist: h.onChecklist,
      onAdd: h.onAdd,
      onSelectDate: h.onSelectDate,
      onOpenFinance: (tx) => {
        run(async () => {
          const month = String(tx.dueDate || "").slice(0, 7);
          if (month && month !== state.getState().financeMonth) await state.setFinanceMonth(month);
          state.setView("finance");
        });
      },
    });
  }
}

function tickNow() {
  const current = state.getState();
  if (current.view !== "today" || current.searchQuery.trim()) return;
  if (document.getElementById("modal-root")?.childElementCount) return;

  const nowSlot = /** @type {HTMLElement|null} */ (document.getElementById("now-slot"));
  const timelineSlot = /** @type {HTMLElement|null} */ (document.getElementById("timeline-slot"));
  if (!nowSlot) return;

  const h = handlers();
  const now = new Date();
  renderNowCard(nowSlot, current.events, current.selectedDate, now);
  if (timelineSlot) {
    renderTimeline(
      timelineSlot,
      current.events,
      current.selectedDate,
      { onEdit: h.onEdit, onDelete: h.onDelete, onToggle: h.onToggle, onChecklist: h.onChecklist },
      now
    );
  }
}

function wireChrome() {
  document.querySelectorAll(".view-nav__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = /** @type {HTMLElement} */ (btn).dataset.view;
      if (view === "today" || view === "calendar" || view === "list" || view === "kanban" || view === "finance") {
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

function showLoggedOut() {
  appShell.hidden = true;
  renderAuthScreen(authScreen, { onSuccess: () => enterApp() });
}

let entering = false;

async function enterApp() {
  if (entering) return;
  entering = true;
  try {
    const session = await currentSession();
    if (!session) {
      showLoggedOut();
      return;
    }
    hideAuthScreen(authScreen);
    appShell.hidden = false;
    state.setUserEmail(session.user?.email || "");
    try {
      await state.loadRemote();
      await offerLocalImport();
    } catch (err) {
      state.markReady();
      showToast(err instanceof Error ? err.message : "Não foi possível carregar os dados.", "warn");
    }
  } catch (err) {
    showLoggedOut();
    showToast(err instanceof Error ? err.message : "Não foi possível carregar os dados.", "warn");
  } finally {
    entering = false;
  }
}

function init() {
  wireChrome();
  state.subscribe(render);
  onAuthChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") openPasswordDialog();
    if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session) enterApp();
    if (event === "SIGNED_OUT") {
      state.resetSessionState();
      showLoggedOut();
    }
  });
  currentSession()
    .then((session) => {
      if (session) return enterApp();
      showLoggedOut();
    })
    .catch(() => showLoggedOut());
  window.setInterval(tickNow, 30000);
}

init();
