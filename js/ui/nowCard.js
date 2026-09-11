import {
  todayISO,
  isNowBetween,
  minutesUntil,
  formatMinutesAway,
  compareEvents,
} from "../dateUtils.js";
import { isInactiveStatus } from "../storage/agendaStorage.js";
import { escapeHtml } from "./toast.js";

/**
 * @param {import('../storage/agendaStorage.js').AgendaEvent[]} events
 * @param {Date} [now]
 */
export function resolveNowFocus(events, now = new Date()) {
  const today = todayISO(now);
  const timed = events
    .filter((e) => e.date === today && e.startTime && !isInactiveStatus(e))
    .sort(compareEvents);

  const current = timed.find((e) => isNowBetween(e.date, e.startTime, e.endTime, now));
  if (current) {
    return { kind: "now", event: current };
  }

  const upcoming = timed.find((e) => {
    const mins = minutesUntil(e.date, e.startTime, now);
    return mins != null && mins >= 0;
  });

  if (upcoming) {
    return {
      kind: "next",
      event: upcoming,
      minutes: minutesUntil(upcoming.date, upcoming.startTime, now),
    };
  }

  return { kind: "free" };
}

/**
 * @param {HTMLElement} container
 * @param {import('../storage/agendaStorage.js').AgendaEvent[]} events
 * @param {string} selectedDate
 * @param {Date} [now]
 */
export function renderNowCard(container, events, selectedDate, now = new Date()) {
  const isToday = selectedDate === todayISO(now);
  if (!isToday) {
    container.innerHTML = "";
    container.hidden = true;
    return;
  }
  container.hidden = false;

  const focus = resolveNowFocus(events, now);

  if (focus.kind === "free") {
    container.innerHTML = `
      <div class="now-card now-card--free">
        <p class="now-card__label">Agora</p>
        <h2 class="now-card__title">Você está livre por enquanto.</h2>
      </div>
    `;
    return;
  }

  const e = focus.event;
  const timeLabel =
    e.endTime != null ? `${e.startTime} — ${e.endTime}` : e.startTime;

  if (focus.kind === "now") {
    container.innerHTML = `
      <div class="now-card">
        <p class="now-card__label">Agora</p>
        <p class="now-card__time">${escapeHtml(timeLabel)}</p>
        <h2 class="now-card__title">${escapeHtml(e.title)}</h2>
        ${e.description ? `<p class="now-card__hint">${escapeHtml(e.description)}</p>` : ""}
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="now-card">
      <p class="now-card__label">Próximo</p>
      <h2 class="now-card__title">${escapeHtml(e.startTime)} — ${escapeHtml(e.title)}</h2>
      <p class="now-card__hint">${escapeHtml(formatMinutesAway(focus.minutes))}</p>
    </div>
  `;
}
