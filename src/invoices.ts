import { invoiceDates } from "./cards";
import { today } from "./finance";
import type { Entry, Ledger } from "./types";

// Apenas derivação em memória; pagamentos não geram cópias em jubarte_entries.
export function withCardEntries(ledger: Ledger): Ledger {
  const entries = ledger.entries.filter((e) => !e.invoice_id);
  for (const invoice of ledger.invoices || []) {
    const card = ledger.cards?.find((c) => c.id === invoice.card_id);
    if (!card) continue;
    const payment = ledger.cardPayments?.find(
      (p) => p.invoice_id === invoice.id,
    );
    const base = {
      user_id: invoice.user_id,
      invoice_id: invoice.id,
      kind: "expense" as const,
      account_id: payment?.account_id || card.account_id,
      due_date: invoice.due_date,
      paid_date: payment?.paid_date || null,
      destination_id: null,
      notes: "",
    };
    if (invoice.mode === "manual") {
      entries.push({
        ...base,
        id: "card-invoice-" + invoice.id,
        description: invoice.description,
        amount_cents: invoice.manual_cents!,
        category_id: invoice.category_id,
      });
    } else {
      for (const part of ledger.installments || []) {
        if (part.invoice_id !== invoice.id) continue;
        const purchase = ledger.purchases?.find(
          (p) => p.id === part.purchase_id,
        );
        if (!purchase) continue;
        const entry: Entry = {
          ...base,
          id: "card-installment-" + part.id,
          description: `${purchase.description} · ${part.number}/${purchase.installment_count}`,
          amount_cents: part.amount_cents,
          category_id: purchase.category_id,
        };
        entries.push(entry);
      }
    }
  }
  return { ...ledger, entries };
}

export type ManualInvoiceValues = {
  card_id: string;
  month: string;
  category_id: string;
  description: string;
  manual_cents: number;
};
export type InvoicePaymentValues = {
  invoice_id: string;
  account_id: string;
  paid_date: string;
};

export function invoiceTotal(
  ledger: Ledger,
  invoice: import("./types").CardInvoice,
) {
  return invoice.mode === "manual"
    ? invoice.manual_cents || 0
    : (ledger.installments || [])
        .filter((p) => p.invoice_id === invoice.id)
        .reduce((sum, p) => sum + p.amount_cents, 0);
}

export function validateManualInvoice(
  ledger: Ledger,
  values: ManualInvoiceValues,
  id?: string,
) {
  const card = ledger.cards?.find((c) => c.id === values.card_id);
  if (!card || card.archived) throw new Error("Cartão inválido ou arquivado.");
  const existing = ledger.invoices?.find((i) => i.id === id);
  if (
    id &&
    (!existing ||
      existing.mode !== "manual" ||
      existing.card_id !== card.id ||
      existing.month.slice(0, 7) !== values.month)
  )
    throw new Error(
      "Fatura manual inválida. Cartão e mês não podem ser alterados.",
    );
  if (id && ledger.cardPayments?.some((p) => p.invoice_id === id))
    throw new Error("Fatura paga: histórico protegido.");
  const category = ledger.categories.find((c) => c.id === values.category_id);
  if (!category || category.archived || category.kind !== "expense")
    throw new Error("Escolha uma categoria de despesa ativa.");
  if (!values.description.trim() || values.description.trim().length > 100)
    throw new Error("Informe uma descrição de até 100 caracteres.");
  if (
    !Number.isSafeInteger(values.manual_cents) ||
    values.manual_cents < 1 ||
    values.manual_cents > 100000000000
  )
    throw new Error("Informe um valor positivo dentro do limite.");
  const dates = invoiceDates(values.month, card.closing_day, card.due_day);
  if (!id) {
    if (
      ledger.invoices?.some(
        (i) => i.card_id === card.id && i.month.slice(0, 7) === values.month,
      )
    )
      throw new Error("Já existe uma fatura neste mês para o cartão.");
    if (
      (ledger.preferences?.find((p) => p.user_id === card.user_id)?.card_mode ||
        "detailed") !== "manual"
    )
      throw new Error(
        "Escolha fatura como despesa única nas preferências para novas faturas.",
      );
    const account = ledger.accounts.find((a) => a.id === card.account_id);
    if (!account || dates.due < account.initial_date)
      throw new Error("Fatura anterior ao saldo inicial da conta.");
  }
}

export function validateInvoicePayment(
  ledger: Ledger,
  values: InvoicePaymentValues,
) {
  const invoice = ledger.invoices?.find((i) => i.id === values.invoice_id);
  if (!invoice) throw new Error("Fatura inválida.");
  if (ledger.cardPayments?.some((p) => p.invoice_id === invoice.id))
    throw new Error("Fatura já paga: histórico protegido.");
  if (invoiceTotal(ledger, invoice) < 1)
    throw new Error("Fatura vazia não pode ser paga.");
  const account = ledger.accounts.find((a) => a.id === values.account_id);
  if (!account || account.archived) throw new Error("Escolha uma conta ativa.");
  const date = values.paid_date;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date ||
    date > today() ||
    date < account.initial_date
  )
    throw new Error(
      "Informe uma data de pagamento válida, até hoje e após o início da conta.",
    );
  const purchaseIds = new Set(
    (ledger.installments || [])
      .filter((p) => p.invoice_id === invoice.id)
      .map((p) => p.purchase_id),
  );
  if (
    ledger.purchases?.some(
      (p) => purchaseIds.has(p.id) && p.purchase_date > date,
    )
  )
    throw new Error("Pagamento anterior à compra.");
}

export function saveDemoInvoice(
  ledger: Ledger,
  values: ManualInvoiceValues,
  id?: string,
): Ledger {
  validateManualInvoice(ledger, values, id);
  const card = ledger.cards!.find((c) => c.id === values.card_id)!;
  const dates = invoiceDates(values.month, card.closing_day, card.due_day);
  const changes = {
    description: values.description.trim(),
    category_id: values.category_id,
    manual_cents: values.manual_cents,
  };
  return {
    ...ledger,
    invoices: id
      ? ledger.invoices!.map((i) => (i.id === id ? { ...i, ...changes } : i))
      : [
          ...(ledger.invoices || []),
          {
            id: crypto.randomUUID(),
            user_id: card.user_id,
            card_id: card.id,
            month: values.month + "-01",
            closing_date: dates.closing,
            due_date: dates.due,
            mode: "manual",
            ...changes,
          },
        ],
  };
}

export function payDemoInvoice(
  ledger: Ledger,
  values: InvoicePaymentValues,
): Ledger {
  validateInvoicePayment(ledger, values);
  const invoice = ledger.invoices!.find((i) => i.id === values.invoice_id)!;
  return {
    ...ledger,
    cardPayments: [
      ...(ledger.cardPayments || []),
      {
        id: crypto.randomUUID(),
        user_id: invoice.user_id,
        ...values,
        amount_cents: invoiceTotal(ledger, invoice),
      },
    ],
  };
}
