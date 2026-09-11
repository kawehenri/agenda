import { addDaysISO, compareEvents, formatShortDayLabel, todayISO } from "../dateUtils.js";
import { isInactiveStatus } from "../storage/agendaStorage.js";
import { escapeHtml } from "./toast.js";

const UPCOMING_DAYS = 5;

/**
 * @param {HTMLElement} container
 * @param {import('../storage/agendaStorage.js').AgendaEvent[]} events
 * @param {{ onSelectDate?: (date: string) => void }} [handlers]
 */
export function renderUpcomingDays(container, events, handlers = {}) {
  const start = todayISO();
  const days = [];

  for (let i = 1; i <= UPCOMING_DAYS; i += 1) {
    const date = addDaysISO(start, i);
    const dayEvents = events
      .filter((e) => e.date === date && !isInactiveStatus(e))
      .sort(compareEvents);

    days.push({ date, dayEvents });
  }

  const blocks = days
    .map(({ date, dayEvents }) => {
      let body;
      if (dayEvents.length === 0) {
        body = `<p class="upcoming-day__empty">Nenhum compromisso.</p>`;
      } else {
        const rows = dayEvents
          .map((e) => {
            const time = e.startTime || "—";
            return `
              <li class="upcoming-day__row">
                <time>${escapeHtml(time)}</time>
                <span>${escapeHtml(e.title)}</span>
              </li>
            `;
          })
          .join("");
        body = `<ul class="upcoming-day__list">${rows}</ul>`;
      }

      return `
        <div class="upcoming-day" data-date="${escapeHtml(date)}" role="button" tabindex="0">
          <h3 class="upcoming-day__label">${escapeHtml(formatShortDayLabel(date))}</h3>
          ${body}
        </div>
      `;
    })
    .join("");

  container.innerHTML = `
    <section class="section">
      <h2 class="section__title">Próximos dias</h2>
      ${blocks}
    </section>
  `;

  container.querySelectorAll(".upcoming-day").forEach((el) => {
    const date = /** @type {HTMLElement} */ (el).dataset.date;
    if (!date || !handlers.onSelectDate) return;
    const go = () => handlers.onSelectDate?.(date);
    el.addEventListener("click", go);
    el.addEventListener("keydown", (e) => {
      if (/** @type {KeyboardEvent} */ (e).key === "Enter" || /** @type {KeyboardEvent} */ (e).key === " ") {
        e.preventDefault();
        go();
      }
    });
  });
}
