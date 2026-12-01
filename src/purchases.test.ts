import { describe, expect, it } from "vitest";
import {
  cancelDemoPurchase,
  purchaseHasPayment,
  purchasePreview,
  saveDemoPurchase,
  type PurchaseValues,
} from "./purchases";
import type { Ledger } from "./types";

function fixture(): Ledger {
  return {
    accounts: [
      {
        id: "a",
        user_id: "u",
        name: "Conta",
        initial_date: "2020-01-01",
        initial_cents: 50000,
        color: "",
        archived: false,
      },
    ],
    categories: [
      {
        id: "cat",
        user_id: "u",
        name: "Compras",
        kind: "expense",
        color: "",
        icon: "",
        archived: false,
      },
    ],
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
  };
}
const values: PurchaseValues = {
  card_id: "c",
  category_id: "cat",
  description: "Notebook",
  purchase_date: "2020-01-01",
  total_cents: 130000,
  installment_count: 10,
  previous_paid: 2,
  first_month: "2027-02",
};

describe("compras de cartão na demonstração e prévia", () => {
  it("registra só 3/10..10/10, sem entradas nem alterações do saldo inicial", () => {
    const ledger = fixture();
    const result = saveDemoPurchase(ledger, values);
    expect(result.installments?.map((p) => p.number)).toEqual([
      3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(result.installments?.reduce((s, p) => s + p.amount_cents, 0)).toBe(
      104000,
    );
    expect(result.invoices?.[0]).toMatchObject({
      month: "2027-02-01",
      closing_date: "2027-02-28",
      due_date: "2027-03-10",
    });
    expect(result.entries).toEqual([]);
    expect(result.accounts).toEqual(ledger.accounts);
    expect(ledger.purchases).toBeUndefined();
  });
  it("edita abertas preservando IDs, datas congeladas e parcelas de outras compras", () => {
    let ledger = saveDemoPurchase(fixture(), values);
    ledger = saveDemoPurchase(ledger, {
      ...values,
      description: "Outra compra",
    });
    const id = ledger.purchases![0].id;
    const first = ledger.installments![0];
    const other = ledger.installments!.filter((i) => i.purchase_id !== id);
    ledger.cards![0].due_day = 20;
    const result = saveDemoPurchase(
      ledger,
      {
        ...values,
        description: "Notebook corrigido",
        total_cents: 150000,
        installment_count: 8,
      },
      id,
    );
    expect(
      result.installments?.find((i) => i.id === first.id)?.amount_cents,
    ).toBe(18750);
    expect(
      result.installments?.filter((i) => i.purchase_id === id),
    ).toHaveLength(6);
    expect(result.installments?.filter((i) => i.purchase_id !== id)).toEqual(
      other,
    );
    expect(result.invoices).toEqual(ledger.invoices);
    expect(
      purchasePreview(result, { ...values, installment_count: 8 }, id)[0].due,
    ).toBe("2027-03-10");
  });
  it("protege qualquer edição após pagamento e cancela só pendências, idempotente", () => {
    const ledger = saveDemoPurchase(fixture(), values);
    const id = ledger.purchases![0].id;
    const first = ledger.installments![0];
    ledger.cardPayments = [
      {
        id: "pay",
        user_id: "u",
        invoice_id: first.invoice_id,
        account_id: "a",
        paid_date: "2020-01-02",
        amount_cents: 13000,
      },
    ];
    expect(purchaseHasPayment(ledger, id)).toBe(true);
    expect(() => saveDemoPurchase(ledger, values, id)).toThrow(
      "histórico protegido",
    );
    const result = cancelDemoPurchase(ledger, id);
    expect(result.installments).toEqual([first]);
    expect(result.purchases?.[0]).toMatchObject({
      archived: true,
      previous_paid: 2,
      total_cents: 130000,
    });
    expect(result.cardPayments).toEqual(ledger.cardPayments);
    expect(cancelDemoPurchase(result, id)).toEqual(result);
    expect(() => saveDemoPurchase(result, values, id)).toThrow("cancelada");
  });
  it("permite faturas detalhadas existentes após troca de modo mas recusa criar as novas", () => {
    const ledger = saveDemoPurchase(fixture(), values);
    ledger.preferences = [{ user_id: "u", card_mode: "manual" }];
    expect(purchasePreview(ledger, values)).toHaveLength(8);
    expect(() =>
      purchasePreview(ledger, { ...values, installment_count: 11 }),
    ).toThrow("modo manual");
    expect(() =>
      purchasePreview(ledger, { ...values, first_month: "2028-01" }),
    ).toThrow("modo manual");
  });
  it("rejeita datas inválidas, fatura paga, categoria e cartão arquivados, conta inicial e limites", () => {
    const ledger = fixture();
    for (const change of [
      { purchase_date: "2026-02-30" },
      { purchase_date: "2099-01-01" },
      { description: " " },
      { previous_paid: 10 },
      { installment_count: 1.5 },
      { first_month: "2027-13" },
      { total_cents: 100000000001 },
      { total_cents: 1 },
    ]) {
      expect(() => purchasePreview(ledger, { ...values, ...change })).toThrow();
    }
    expect(() =>
      purchasePreview(ledger, {
        ...values,
        purchase_date: "2020-02-29",
        first_month: "2020-02",
      }),
    ).toThrow("posterior");
    ledger.categories[0].archived = true;
    expect(() => purchasePreview(ledger, values)).toThrow("categoria");
    ledger.categories[0].archived = false;
    ledger.cards![0].archived = true;
    expect(() => purchasePreview(ledger, values)).toThrow("Cartão");
    ledger.cards![0].archived = false;
    ledger.accounts[0].initial_date = "2027-04-01";
    expect(() => purchasePreview(ledger, values)).toThrow("saldo inicial");
  });
  it("considera outras compras no limite da fatura e arredonda conforme posições originais", () => {
    const ledger = saveDemoPurchase(fixture(), {
      ...values,
      total_cents: 100000000000,
      installment_count: 1,
      previous_paid: 0,
    });
    expect(() =>
      purchasePreview(ledger, {
        ...values,
        total_cents: 1,
        installment_count: 1,
        previous_paid: 0,
      }),
    ).toThrow("limite");
    expect(
      purchasePreview(fixture(), {
        ...values,
        total_cents: 100,
        installment_count: 3,
        previous_paid: 1,
      }).map((i) => i.amount_cents),
    ).toEqual([33, 33]);
  });
});
