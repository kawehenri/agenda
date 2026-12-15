import { addDaysISO, todayISO } from "../dateUtils.js";

/**
 * @param {string | null | undefined} dateValue
 * @param {string} period
 */
export function passesPeriod(dateValue, period) {
  if (!period) return true;
  if (!dateValue) return false;
  const today = todayISO();
  if (period === "today") return dateValue === today;
  if (period === "week") return dateValue >= today && dateValue <= addDaysISO(today, 6);
  if (period === "month") return dateValue.startsWith(today.slice(0, 7));
  return true;
}

/**
 * @param {object[]} events
 * @param {{ status: string, category: string, period: string }} filters
 */
export function narrowEvents(events, filters) {
  return events.filter((event) => {
    if (filters.status && event.status !== filters.status) return false;
    if (filters.category && event.category !== filters.category) return false;
    return passesPeriod(event.date, filters.period);
  });
}

/**
 * @param {object[]} cards
 * @param {{ status: string, category: string, period: string }} filters
 */
export function narrowCards(cards, filters) {
  return cards.filter((card) => {
    if (filters.status && card.column !== filters.status) return false;
    return passesPeriod(card.dueDate, filters.period);
  });
}

/**
 * @param {object[]} transactions
 * @param {{ status: string, category: string, period: string }} filters
 */
export function narrowTransactions(transactions, filters) {
  return transactions.filter((tx) => {
    if (filters.status && tx.status !== filters.status) return false;
    if (filters.category && tx.category !== filters.category) return false;
    return passesPeriod(tx.dueDate, filters.period);
  });
}
