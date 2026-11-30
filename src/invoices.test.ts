import { describe, expect, it } from "vitest";
import { withCardEntries } from "./invoices";
import { balance, totals } from "./finance";
import type { Ledger } from "./types";
const ledger: Ledger = {
  accounts: [
    {
      id: "a",
      user_id: "u",
      name: "Conta",
      initial_cents: 100000,
      initial_date: "2026-01-01",
      color: "#000000",
      archived: false,
    },
    {
      id: "b",
      user_id: "u",
      name: "Outra",
      initial_cents: 50000,
      initial_date: "2026-01-01",
      color: "#000000",
      archived: false,
    },
  ],
  categories: [],
  entries: [],
  cards: [
    {
      id: "c",
      user_id: "u",
      account_id: "a",
      name: "Cartão",
      closing_day: 28,
      due_day: 10,
      archived: false,
    },
  ],
  invoices: [
    {
      id: "i",
      user_id: "u",
      card_id: "c",
      month: "2026-02-01",
      closing_date: "2026-02-28",
      due_date: "2026-03-10",
      mode: "detailed",
      description: "Fatura",
      manual_cents: null,
      category_id: null,
    },
  ],
  purchases: [
    {
      id: "p",
      user_id: "u",
      card_id: "c",
      category_id: "cat",
      description: "Compra",
      purchase_date: "2026-01-01",
      total_cents: 130000,
      installment_count: 10,
      previous_paid: 2,
      archived: true,
    },
  ],
  installments: [
    {
      id: "s",
      user_id: "u",
      card_id: "c",
      purchase_id: "p",
      invoice_id: "i",
      number: 3,
      amount_cents: 13000,
    },
  ],
};
describe("movimentações derivadas das faturas", () => {
  it("projeta parcela pendente sem movimentar realizado ou recriar parcelas anteriores", () => {
    const result = withCardEntries(ledger);
    expect(result.entries).toHaveLength(1);
    expect(balance(ledger.accounts[0], result.entries, "2026-03-10")).toBe(
      100000,
    );
    expect(
      balance(ledger.accounts[0], result.entries, "2026-03-10", true),
    ).toBe(87000);
    expect(withCardEntries(result).entries).toEqual(result.entries);
  });
  it("paga na conta escolhida sem somar pagamento como segunda despesa", () => {
    const result = withCardEntries({
      ...ledger,
      cardPayments: [
        {
          id: "pay",
          user_id: "u",
          invoice_id: "i",
          account_id: "b",
          paid_date: "2026-03-05",
          amount_cents: 13000,
        },
      ],
    });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].category_id).toBe("cat");
    expect(
      balance(ledger.accounts[0], result.entries, "2026-03-10", true),
    ).toBe(100000);
    expect(balance(ledger.accounts[1], result.entries, "2026-03-10")).toBe(
      37000,
    );
    expect(
      balance(ledger.accounts[1], result.entries, "2026-03-10", true),
    ).toBe(37000);
    expect(totals(result.entries).expense).toBe(13000);
  });
  it("fatura manual gera uma despesa e preserva categoria", () => {
    const result = withCardEntries({
      ...ledger,
      invoices: [
        {
          ...ledger.invoices![0],
          mode: "manual",
          manual_cents: 4500,
          category_id: "manual",
        },
      ],
    });
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].amount_cents).toBe(4500);
    expect(result.entries[0].category_id).toBe("manual");
  });
});
