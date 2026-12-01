import { test, expect, type Page } from "@playwright/test";
import { demoLedger } from "../src/demo";
import {
  saveDemoPurchase,
  cancelDemoPurchase,
  type PurchaseValues,
} from "../src/purchases";
import { today } from "../src/finance";
import type { Ledger } from "../src/types";

// Contrato HTTP simulado: não autentica nem grava no Supabase real.
async function mockApi(page: Page) {
  let ledger: Ledger = demoLedger();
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
      const v: PurchaseValues = {
        card_id: "card-ocean",
        category_id: String(body.p_category),
        description: String(body.p_description),
        purchase_date: String(body.p_date),
        total_cents: Number(body.p_total),
        installment_count: Number(body.p_count),
        previous_paid: Number(body.p_paid),
        first_month: String(body.p_first_month).slice(0, 7),
      };
      if (name === "jubarte_create_purchase")
        ledger = saveDemoPurchase(ledger, v);
      if (name === "jubarte_update_purchase")
        ledger = saveDemoPurchase(ledger, v, String(body.p_purchase));
      if (name === "jubarte_cancel_purchase")
        ledger = cancelDemoPurchase(ledger, String(body.p_purchase));
      return route.fulfill({
        json: ledger.purchases?.[0]?.id || "simulated-id",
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
  await page.getByRole("button", { name: "Nova compra", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Descrição", { exact: true }).fill("Compra API");
  await dialog
    .getByLabel("Data da compra", { exact: true })
    .fill(today().slice(0, 7) + "-01");
  await dialog.getByLabel("Valor total (R$)", { exact: true }).fill("1300,00");
  await dialog.getByLabel("Quantidade de parcelas", { exact: true }).fill("10");
  await dialog
    .getByLabel("Parcelas anteriores já pagas", { exact: true })
    .fill("2");
  await dialog
    .getByLabel("Primeira fatura pendente (mês de fechamento)", { exact: true })
    .fill(today().slice(0, 7));
  return dialog;
}

test("API simulada: payloads das RPCs, recarregamento e bloqueio de submit duplicado", async ({
  page,
}) => {
  const api = await mockApi(page);
  const dialog = await form(page);
  api.block();
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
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
    name: "jubarte_create_purchase",
    body: {
      p_card: "card-ocean",
      p_category: "home",
      p_description: "Compra API",
      p_date: today().slice(0, 7) + "-01",
      p_total: 130000,
      p_count: 10,
      p_paid: 2,
      p_first_month: today().slice(0, 7) + "-01",
    },
  });
  api.unblock();
  await expect(dialog).not.toBeVisible();
  const purchase = page.getByRole("article", {
    name: "Compra API",
    exact: true,
  });
  await expect(purchase).toBeVisible();
  await purchase
    .getByRole("button", { name: "Editar compra Compra API", exact: true })
    .click();
  await dialog.getByLabel("Valor total (R$)", { exact: true }).fill("1500,00");
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(api.calls[1].name).toBe("jubarte_update_purchase");
  expect(api.calls[1].body).toMatchObject({
    p_total: 150000,
    p_count: 10,
    p_paid: 2,
  });
  expect(api.calls[1].body.p_purchase).toBeTruthy();
  expect(api.calls[1].body).not.toHaveProperty("p_card");
  await purchase
    .getByRole("button", { name: "Cancelar compra Compra API", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "Confirmar cancelamento", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect(api.calls[2]).toEqual({
    name: "jubarte_cancel_purchase",
    body: { p_purchase: api.calls[1].body.p_purchase },
  });
  await page.getByLabel("Mostrar compras canceladas").check();
  await expect(purchase).toContainText("Cancelada");
});

test("API simulada: falha de transporte exige conferir gravação antes de reenviar", async ({
  page,
}) => {
  const api = await mockApi(page);
  const dialog = await form(page);
  api.fail();
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .click();
  await expect(dialog).toContainText(
    "A resposta da gravação não foi confirmada",
  );
  await expect(
    dialog.getByRole("button", { name: "Salvar compra", exact: true }),
  ).toBeDisabled();
  await dialog
    .locator("form")
    .evaluate((node) => (node as HTMLFormElement).requestSubmit());
  expect(api.calls).toHaveLength(1);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Nova compra", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Compras de Maré", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Nova compra", exact: true }),
  ).toBeDisabled();
});
