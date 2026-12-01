import { test, expect, type Page } from "@playwright/test";
import { demoLedger } from "../src/demo";
import {
  saveDemoInvoice,
  payDemoInvoice,
  type ManualInvoiceValues,
} from "../src/invoices";
import { today } from "../src/finance";
import type { Ledger } from "../src/types";

// Contrato HTTP simulado: não autentica nem grava no Supabase real.
async function mockApi(page: Page) {
  let ledger: Ledger = demoLedger();
  ledger.preferences = [{ user_id: "demo", card_mode: "manual" }];
  const calls: { name: string; body: Record<string, unknown> }[] = [];
  let release: (() => void) | undefined;
  let hold = false;
  let fail = false;
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
      "base64url",
    ),
    Buffer.from(
      JSON.stringify({ sub: "demo", exp, role: "authenticated" }),
    ).toString("base64url"),
    "simulated",
  ].join(".");
  const user = {
    id: "demo",
    email: "compras@example.test",
    aud: "authenticated",
    role: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  await page.route("**/auth/v1/**", async (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 200,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
        },
      });
    return route.fulfill({
      json: route.request().url().includes("/token")
        ? {
            access_token: token,
            refresh_token: "simulated-refresh",
            expires_in: 3600,
            expires_at: exp,
            token_type: "bearer",
            user,
          }
        : user,
    });
  });
  const tables: Record<string, keyof Ledger> = {
    accounts: "accounts",
    categories: "categories",
    entries: "entries",
    debtors: "debtors",
    loans: "loans",
    loan_receipts: "receipts",
    cards: "cards",
    preferences: "preferences",
    invoices: "invoices",
    purchases: "purchases",
    installments: "installments",
    card_payments: "cardPayments",
  };
  await page.route("**/rest/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split("/").pop()!;
    if (name === "jubarte_is_authorized") return route.fulfill({ json: true });
    if (url.pathname.includes("/rpc/")) {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      calls.push({ name, body });
      if (hold)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      if (fail) return route.abort("failed");
      const v: ManualInvoiceValues = {
        card_id: "card-ocean",
        category_id: String(body.p_category),
        description: String(body.p_description),
        manual_cents: Number(body.p_cents),
        month: String(body.p_month || ledger.invoices?.[0]?.month).slice(0, 7),
      };
      if (name === "jubarte_create_manual_invoice")
        ledger = saveDemoInvoice(ledger, v);
      if (name === "jubarte_update_manual_invoice")
        ledger = saveDemoInvoice(ledger, v, String(body.p_invoice));
      if (name === "jubarte_pay_invoice")
        ledger = payDemoInvoice(ledger, {
          invoice_id: String(body.p_invoice),
          account_id: String(body.p_account),
          paid_date: String(body.p_date),
        });
      return route.fulfill({
        json: ledger.invoices?.[0]?.id || "simulated-id",
      });
    }
    if (
      route.request().method() !== "GET" ||
      !tables[name.replace("jubarte_", "")]
    )
      throw new Error("Requisição inesperada no teste: " + name);
    return route.fulfill({
      json: ledger[tables[name.replace("jubarte_", "")]] || [],
    });
  });
  await page.goto("./");
  await page.getByLabel("E-mail", { exact: true }).fill(user.email);
  await page.getByLabel("Senha", { exact: true }).fill("senha-simulada");
  await page
    .getByRole("button", { name: "Entrar no Jubarte", exact: true })
    .click();
  await page.getByRole("link", { name: "Cartões", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Oceano", exact: true }),
  ).toBeVisible();
  return {
    calls,
    block: () => {
      hold = true;
    },
    unblock: () => {
      hold = false;
      release?.();
    },
    fail: () => {
      fail = true;
    },
  };
}
async function form(page: Page) {
  await page
    .getByRole("button", { name: "Nova fatura manual", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Descrição", { exact: true }).fill("Fatura API");
  await dialog
    .getByLabel("Valor da fatura (R$)", { exact: true })
    .fill("130,00");
  return dialog;
}

test("API simulada de faturas: payloads, recarga e pagamento sem submit duplicado", async ({
  page,
}) => {
  const api = await mockApi(page);
  const dialog = await form(page);
  api.block();
  await dialog
    .getByRole("button", { name: "Salvar fatura", exact: true })
    .click();
  await expect.poll(() => api.calls.length).toBe(1);
  await expect(
    dialog.getByRole("button", { name: "Salvando…", exact: true }),
  ).toBeDisabled();
  await dialog
    .locator("form")
    .evaluate((node) => (node as HTMLFormElement).requestSubmit());
  expect(api.calls).toHaveLength(1);
  expect(api.calls[0]).toEqual({
    name: "jubarte_create_manual_invoice",
    body: {
      p_card: "card-ocean",
      p_category: "home",
      p_description: "Fatura API",
      p_cents: 13000,
      p_month: today().slice(0, 7) + "-01",
    },
  });
  api.unblock();
  await expect(dialog).not.toBeVisible();
  const invoice = page.getByRole("article", {
    name: "Fatura " + today().slice(0, 7),
    exact: true,
  });
  await invoice.getByRole("button", { name: /Editar fatura/ }).click();
  await dialog
    .getByLabel("Valor da fatura (R$)", { exact: true })
    .fill("150,00");
  await dialog
    .getByRole("button", { name: "Salvar fatura", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const invoiceId = api.calls[1].body.p_invoice;
  expect(api.calls[1]).toEqual({
    name: "jubarte_update_manual_invoice",
    body: {
      p_invoice: invoiceId,
      p_category: "home",
      p_description: "Fatura API",
      p_cents: 15000,
    },
  });
  expect(invoiceId).toBeTruthy();
  await invoice.getByRole("button", { name: /Pagar fatura/ }).click();
  await dialog
    .getByRole("combobox", { name: "Conta de saída", exact: true })
    .selectOption("reserve");
  await dialog
    .getByLabel("Confirmo o pagamento integral desta fatura.", { exact: true })
    .check();
  api.block();
  await dialog
    .getByRole("button", { name: "Confirmar pagamento", exact: true })
    .click();
  await expect.poll(() => api.calls.length).toBe(3);
  await dialog
    .locator("form")
    .evaluate((node) => (node as HTMLFormElement).requestSubmit());
  expect(api.calls).toHaveLength(3);
  expect(api.calls[2]).toEqual({
    name: "jubarte_pay_invoice",
    body: {
      p_invoice: invoiceId,
      p_account: "reserve",
      p_date: today(),
    },
  });
  api.unblock();
  await expect(dialog).not.toBeVisible();
  await expect(invoice.getByText("Paga", { exact: true })).toBeVisible();
  await expect(invoice).toContainText("Reserva de emergência");
  await expect(
    invoice.getByRole("button", { name: /Editar fatura|Pagar fatura/ }),
  ).toHaveCount(0);
});

test("API simulada de faturas: resposta incerta bloqueia mutações em todos os cartões", async ({
  page,
}) => {
  const api = await mockApi(page);
  const dialog = await form(page);
  api.fail();
  await dialog
    .getByRole("button", { name: "Salvar fatura", exact: true })
    .click();
  await expect(dialog).toContainText("Resposta incerta");
  await expect(
    dialog.getByRole("button", { name: "Salvar fatura", exact: true }),
  ).toBeDisabled();
  await dialog
    .locator("form")
    .evaluate((node) => (node as HTMLFormElement).requestSubmit());
  expect(api.calls).toHaveLength(1);
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Faturas de Maré", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Nova fatura manual", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Nova compra", exact: true }),
  ).toBeDisabled();
});
