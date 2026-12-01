import { installments, invoiceDates, invoiceMode } from "./cards";
import { today } from "./finance";
import type { CardPurchase, Ledger } from "./types";

export type PurchaseValues = Pick<
  CardPurchase,
  | "card_id"
  | "category_id"
  | "description"
  | "purchase_date"
  | "total_cents"
  | "installment_count"
  | "previous_paid"
> & { first_month: string };

export function purchaseHasPayment(ledger: Ledger, id: string) {
  const paid = new Set((ledger.cardPayments || []).map((p) => p.invoice_id));
  return (ledger.installments || []).some(
    (i) => i.purchase_id === id && paid.has(i.invoice_id),
  );
}

export function purchasePreview(
  ledger: Ledger,
  values: PurchaseValues,
  id?: string,
) {
  const card = ledger.cards?.find((c) => c.id === values.card_id);
  if (!card || card.archived) throw new Error("Cartão inválido ou arquivado.");
  const item = id ? ledger.purchases?.find((p) => p.id === id) : undefined;
  if (id && (!item || item.archived || item.card_id !== card.id))
    throw new Error("Compra inválida ou cancelada.");
  if (id && purchaseHasPayment(ledger, id))
    throw new Error("Compra com parcela paga: histórico protegido.");
  const category = ledger.categories.find((c) => c.id === values.category_id);
  if (!category || category.kind !== "expense" || category.archived)
    throw new Error("Escolha uma categoria de despesa ativa.");
  if (!values.description.trim() || values.description.trim().length > 100)
    throw new Error("Informe uma descrição de até 100 caracteres.");
  const date = values.purchase_date;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date ||
    date > today()
  )
    throw new Error("Informe uma data de compra válida, até hoje.");
  const rows = installments(
    values.total_cents,
    values.installment_count,
    values.previous_paid,
    values.first_month,
  );
  const paid = new Set((ledger.cardPayments || []).map((p) => p.invoice_id));
  const account = ledger.accounts.find((a) => a.id === card.account_id);
  return rows.map((row, index) => {
    const existing = ledger.invoices?.find(
      (i) => i.card_id === card.id && i.month.slice(0, 7) === row.month,
    );
    const dates = existing
      ? { closing: existing.closing_date, due: existing.due_date }
      : invoiceDates(row.month, card.closing_day, card.due_day);
    if (
      invoiceMode(
        ledger.preferences?.find((p) => p.user_id === card.user_id),
        existing?.mode,
      ) !== "detailed"
    )
      throw new Error(
        `Fatura ${row.month} usa o modo manual. Escolha faturas detalhadas ou altere a preferência para novas faturas.`,
      );
    if (existing && paid.has(existing.id))
      throw new Error(`Fatura ${row.month} paga: histórico protegido.`);
    if (!account || account.initial_date > dates.due)
      throw new Error("Fatura anterior ao saldo inicial da conta.");
    if (index === 0 && date > dates.closing)
      throw new Error("Compra posterior ao fechamento da primeira fatura.");
    const others = (ledger.installments || []).filter(
      (i) => i.invoice_id === existing?.id && i.purchase_id !== id,
    );
    if (
      others.reduce((sum, i) => sum + i.amount_cents, row.amount_cents) >
      100000000000
    )
      throw new Error("Fatura excede o limite de valor.");
    return { ...row, ...dates, invoice_id: existing?.id };
  });
}

// A demonstração usa o mesmo contrato de domínio, sem gravar dados financeiros no navegador.
export function saveDemoPurchase(
  ledger: Ledger,
  values: PurchaseValues,
  id?: string,
): Ledger {
  const rows = purchasePreview(ledger, values, id);
  const card = ledger.cards!.find((c) => c.id === values.card_id)!;
  const pid = id || crypto.randomUUID();
  const invoices = [...(ledger.invoices || [])];
  const old = (ledger.installments || []).filter((i) => i.purchase_id === pid);
  const next = rows.map((row) => {
    let invoice = invoices.find(
      (i) => i.card_id === card.id && i.month === row.month + "-01",
    );
    if (!invoice) {
      invoice = {
        id: crypto.randomUUID(),
        user_id: card.user_id,
        card_id: card.id,
        month: row.month + "-01",
        closing_date: row.closing,
        due_date: row.due,
        mode: "detailed",
        description: "Fatura do cartão",
        manual_cents: null,
        category_id: null,
      };
      invoices.push(invoice);
    }
    return {
      id: old.find((i) => i.number === row.number)?.id || crypto.randomUUID(),
      user_id: card.user_id,
      card_id: card.id,
      purchase_id: pid,
      invoice_id: invoice.id,
      number: row.number,
      amount_cents: row.amount_cents,
    };
  });
  const { first_month: _month, ...fields } = values;
  const purchase: CardPurchase = {
    ...fields,
    description: fields.description.trim(),
    id: pid,
    user_id: card.user_id,
    archived: false,
  };
  return {
    ...ledger,
    invoices,
    purchases: id
      ? (ledger.purchases || []).map((p) => (p.id === id ? purchase : p))
      : [...(ledger.purchases || []), purchase],
    installments: [
      ...(ledger.installments || []).filter((i) => i.purchase_id !== pid),
      ...next,
    ],
  };
}

export function cancelDemoPurchase(ledger: Ledger, id: string): Ledger {
  if (!ledger.purchases?.some((p) => p.id === id))
    throw new Error("Compra inválida.");
  const paid = new Set((ledger.cardPayments || []).map((p) => p.invoice_id));
  return {
    ...ledger,
    purchases: ledger.purchases.map((p) =>
      p.id === id ? { ...p, archived: true } : p,
    ),
    installments: (ledger.installments || []).filter(
      (i) => i.purchase_id !== id || paid.has(i.invoice_id),
    ),
  };
}
