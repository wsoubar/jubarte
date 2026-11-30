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
