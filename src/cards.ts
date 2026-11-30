import { monthBounds } from "./finance";
import type { CardMode, CardPreference } from "./types";

// A preferência define apenas novas faturas; a existente preserva sua origem.
export function invoiceMode(
  preference?: CardPreference,
  existingMode?: CardMode,
): CardMode {
  return existingMode ?? preference?.card_mode ?? "detailed";
}

function dateInMonth(month: string, day: number) {
  const last = Number(monthBounds(`${month}-01`).end.slice(8, 10));
  return `${month}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

function nextMonth(month: string, offset: number) {
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value - 1 + offset, 1))
    .toISOString()
    .slice(0, 7);
}

export function invoiceDates(
  month: string,
  closingDay: number,
  dueDay: number,
) {
  if (
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    !Number.isInteger(closingDay) ||
    closingDay < 1 ||
    closingDay > 31 ||
    !Number.isInteger(dueDay) ||
    dueDay < 1 ||
    dueDay > 31
  )
    throw new Error("Informe mês e dias válidos.");
  const closing = dateInMonth(month, closingDay);
  let due = dateInMonth(
    dueDay > closingDay ? month : nextMonth(month, 1),
    dueDay,
  );
  if (due <= closing) due = dateInMonth(nextMonth(month, 1), dueDay);
  return { closing, due };
}

export function firstInvoiceMonth(date: string, closingDay: number) {
  const month = date.slice(0, 7);
  const { closing } = invoiceDates(month, closingDay, closingDay);
  return date <= closing ? month : nextMonth(month, 1);
}

export function installments(
  total: number,
  count: number,
  paid: number,
  firstMonth: string,
) {
  if (
    !Number.isSafeInteger(total) ||
    total < 1 ||
    total > 100000000000 ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 1200 ||
    count > total ||
    !Number.isInteger(paid) ||
    paid < 0 ||
    paid >= count ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(firstMonth)
  )
    throw new Error("Informe valor, parcelas e mês válidos.");
  const base = Math.floor(total / count),
    remainder = total % count;
  return Array.from({ length: count - paid }, (_, i) => {
    const index = i + paid;
    return {
      number: index + 1,
      count,
      amount_cents: base + (index < remainder ? 1 : 0),
      month: nextMonth(firstMonth, i),
    };
  });
}
