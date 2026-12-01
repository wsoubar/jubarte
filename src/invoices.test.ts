import { describe, expect, it } from "vitest";
import {
  withCardEntries,
  saveDemoInvoice,
  payDemoInvoice,
  validateInvoicePayment,
} from "./invoices";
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

describe("faturas manuais e pagamento integral em memória", () => {
  const manualLedger = (): Ledger => ({
    ...structuredClone(ledger),
    invoices: [],
    installments: [],
    purchases: [],
    categories: [
      {
        id: "cat",
        user_id: "u",
        name: "Despesa",
        kind: "expense",
        color: "#000000",
        icon: "",
        archived: false,
      },
    ],
    preferences: [{ user_id: "u", card_mode: "manual" }],
  });
  const values = {
    card_id: "c",
    month: "2026-02",
    category_id: "cat",
    description: "Fatura única",
    manual_cents: 25000,
  };
  it("cria e corrige sem mudar datas nem modo após trocar preferência", () => {
    let result = saveDemoInvoice(manualLedger(), values);
    const original = result.invoices![0];
    result = {
      ...result,
      preferences: [{ user_id: "u", card_mode: "detailed" }],
      cards: result.cards!.map((c) => ({ ...c, closing_day: 2, due_day: 5 })),
    };
    result = saveDemoInvoice(
      result,
      { ...values, manual_cents: 30000 },
      original.id,
    );
    expect(result.invoices![0]).toEqual({ ...original, manual_cents: 30000 });
    expect(result.entries).toEqual([]);
    expect(() =>
      saveDemoInvoice(result, { ...values, month: "2026-03" }),
    ).toThrow(/preferências/);
  });
  it("paga em outra conta, contabiliza uma vez e protege o histórico", () => {
    let result = saveDemoInvoice(manualLedger(), values);
    const id = result.invoices![0].id;
    const payment = {
      invoice_id: id,
      account_id: "b",
      paid_date: "2026-03-01",
    };
    result = payDemoInvoice(result, payment);
    const derived = withCardEntries(result);
    expect(totals(derived.entries).expense).toBe(25000);
    expect(
      balance(result.accounts[0], derived.entries, "2026-03-10", true),
    ).toBe(100000);
    expect(balance(result.accounts[1], derived.entries, "2026-03-10")).toBe(
      25000,
    );
    expect(() => payDemoInvoice(result, payment)).toThrow(/já paga/);
    expect(() =>
      saveDemoInvoice(result, { ...values, manual_cents: 500 }, id),
    ).toThrow(/protegido/);
  });
  it("rejeita duplicatas, categoria arquivada, valor inválido e mês alterado", () => {
    const result = saveDemoInvoice(manualLedger(), values);
    expect(() => saveDemoInvoice(result, values)).toThrow(/Já existe/);
    expect(() =>
      saveDemoInvoice(
        result,
        { ...values, month: "2026-03" },
        result.invoices![0].id,
      ),
    ).toThrow(/mês/);
    expect(() =>
      saveDemoInvoice(manualLedger(), { ...values, manual_cents: 0 }),
    ).toThrow(/valor/);
    const inactive = manualLedger();
    inactive.categories[0].archived = true;
    expect(() => saveDemoInvoice(inactive, values)).toThrow(/categoria/);
  });
  it("rejeita fatura vazia, conta arquivada, data inválida e pagamento anterior à compra", () => {
    const payment = {
      invoice_id: "i",
      account_id: "b",
      paid_date: "2026-03-01",
    };
    expect(() =>
      validateInvoicePayment({ ...ledger, installments: [] }, payment),
    ).toThrow(/vazia/);
    expect(() =>
      validateInvoicePayment(
        {
          ...ledger,
          accounts: ledger.accounts.map((a) => ({ ...a, archived: true })),
        },
        payment,
      ),
    ).toThrow(/ativa/);
    expect(() =>
      validateInvoicePayment(ledger, { ...payment, paid_date: "2026-02-30" }),
    ).toThrow(/data/);
    expect(() =>
      validateInvoicePayment(ledger, { ...payment, paid_date: "2020-01-01" }),
    ).toThrow();
    expect(() =>
      validateInvoicePayment(
        {
          ...ledger,
          purchases: ledger.purchases!.map((p) => ({
            ...p,
            purchase_date: "2026-03-02",
          })),
        },
        payment,
      ),
    ).toThrow(/anterior à compra/);
  });
});
