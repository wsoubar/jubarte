import { describe, expect, it } from "vitest";
import {
  firstInvoiceMonth,
  installments,
  invoiceDates,
  invoiceMode,
} from "./cards";

describe("cálculo de faturas e parcelas", () => {
  it("preserva o modo da fatura após mudança de preferência", () => {
    const preference = { user_id: "a", card_mode: "manual" as const };
    expect(invoiceMode(preference, "detailed")).toBe("detailed");
    expect(invoiceMode(preference)).toBe("manual");
    expect(invoiceMode()).toBe("detailed");
  });
  it("limita dias ao fim do mês e mantém vencimento posterior ao fechamento", () => {
    expect(invoiceDates("2027-02", 30, 31)).toEqual({
      closing: "2027-02-28",
      due: "2027-03-31",
    });
    expect(invoiceDates("2028-02", 15, 20)).toEqual({
      closing: "2028-02-15",
      due: "2028-02-20",
    });
    expect(firstInvoiceMonth("2027-02-28", 28)).toBe("2027-02");
    expect(firstInvoiceMonth("2027-03-29", 28)).toBe("2027-04");
  });
  it("registra apenas parcelas pendentes de compra existente", () => {
    const rows = installments(130000, 10, 2, "2026-12");
    expect(rows).toHaveLength(8);
    expect(rows[0]).toEqual({
      number: 3,
      count: 10,
      amount_cents: 13000,
      month: "2026-12",
    });
    expect(rows[7].month).toBe("2027-07");
  });
  it("distribui centavos considerando a posição das parcelas já pagas", () => {
    expect(
      installments(1000, 3, 1, "2026-12").map((p) => p.amount_cents),
    ).toEqual([333, 333]);
    expect(
      installments(1000, 3, 0, "2026-12").reduce(
        (n, p) => n + p.amount_cents,
        0,
      ),
    ).toBe(1000);
    expect(() => installments(100, 3, 3, "2026-12")).toThrow();
  });
});
