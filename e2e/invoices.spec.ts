import { test, expect, type Page } from "@playwright/test";
import { today } from "../src/finance";

const current = today();
const month = current.slice(0, 7);
async function demo(page: Page) {
  await page.goto("./");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await page.getByRole("link", { name: "Cartões", exact: true }).click();
}
async function mode(page: Page, manual: boolean) {
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await page
    .getByRole("radio", {
      name: manual ? /Fatura como despesa única/ : /Compras detalhadas/,
    })
    .check();
  await page
    .getByRole("button", { name: "Salvar preferência", exact: true })
    .click();
  await page.getByRole("link", { name: "Cartões", exact: true }).click();
}
async function purchase(page: Page, name: string, count = "2") {
  await page.getByRole("button", { name: "Nova compra", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Descrição", { exact: true }).fill(name);
  await dialog
    .getByLabel("Data da compra", { exact: true })
    .fill(month + "-01");
  await dialog.getByLabel("Valor total (R$)", { exact: true }).fill("260,00");
  await dialog
    .getByLabel("Quantidade de parcelas", { exact: true })
    .fill(count);
  await dialog
    .getByLabel("Parcelas anteriores já pagas", { exact: true })
    .fill("0");
  await dialog
    .getByLabel("Primeira fatura pendente (mês de fechamento)", { exact: true })
    .fill(month);
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
}

async function pay(page: Page, invoiceMonth: string, account = "reserve") {
  await page
    .getByRole("button", { name: "Pagar fatura " + invoiceMonth, exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Conta de saída", exact: true })
    .selectOption(account);
  await expect(
    dialog.getByRole("button", { name: "Confirmar pagamento", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByLabel("Confirmo o pagamento integral desta fatura.", { exact: true })
    .check();
  await dialog
    .getByRole("button", { name: "Confirmar pagamento", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
}

test("fatura manual: correção, troca de preferência, pagamento em outra conta e histórico protegido", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await demo(page);
  await mode(page, true);
  await page
    .getByRole("button", { name: "Nova fatura manual", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Descrição", { exact: true })
    .fill("Fatura manual teste");
  await dialog
    .getByLabel("Valor da fatura (R$)", { exact: true })
    .fill("150,00");
  await dialog
    .getByRole("combobox", { name: "Categoria", exact: true })
    .selectOption("food");
  await dialog
    .getByRole("button", { name: "Salvar fatura", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const invoice = page.getByRole("article", {
    name: "Fatura " + month,
    exact: true,
  });
  await expect(invoice).toContainText("Despesa única");
  await expect(invoice).toContainText(/R\$\s*150,00/);
  const dates = await invoice
    .locator("p")
    .filter({ hasText: "Fechamento:" })
    .innerText();
  await mode(page, false);
  await invoice
    .getByRole("button", { name: "Editar fatura " + month, exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.getByLabel("Mês de fechamento", { exact: true }),
  ).toBeDisabled();
  await dialog
    .getByLabel("Descrição", { exact: true })
    .fill("Fatura manual corrigida");
  await dialog
    .getByLabel("Valor da fatura (R$)", { exact: true })
    .fill("175,50");
  await dialog
    .getByRole("combobox", { name: "Categoria", exact: true })
    .selectOption("fun");
  await dialog
    .getByRole("button", { name: "Salvar fatura", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(invoice).toContainText("Fatura manual corrigida · Lazer");
  await expect(
    invoice.locator("p").filter({ hasText: "Fechamento:" }),
  ).toHaveText(dates);
  await pay(page, month);
  await expect(invoice.getByText("Paga", { exact: true })).toBeVisible();
  await expect(invoice).toContainText("Reserva de emergência");
  await expect(
    invoice.getByRole("button", { name: /Editar fatura|Pagar fatura/ }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Lançamentos", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Buscar lançamentos" })
    .fill("Fatura manual corrigida");
  const row = page
    .locator("tbody tr")
    .filter({ hasText: "Fatura manual corrigida" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(/R\$\s*175,50/);
  await expect(
    row.getByRole("button", { name: /Excluir|Efetivar|Editar/ }),
  ).toHaveCount(0);
  await row
    .getByRole("button", { name: "Abrir Fatura manual corrigida", exact: true })
    .click();
  await expect(invoice).toBeVisible();
  await expect(page).toHaveURL(/fatura=/);
  await page.getByRole("link", { name: "Minhas contas", exact: true }).click();
  const reserve = page.locator(".account-card").filter({
    has: page.getByRole("heading", {
      name: "Reserva de emergência",
      exact: true,
    }),
  });
  await expect(reserve).toContainText(/R\$\s*21\.824,50/);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key !== "jubarte.theme"),
    ),
  ).toEqual([]);
  expect(errors).toEqual([]);
});

test("faturas detalhadas: parcelas, pagamento único, pendências canceladas e fatura vazia", async ({
  page,
}) => {
  await demo(page);
  await purchase(page, "Compra fatura teste");
  const invoice = page.getByRole("article", {
    name: "Fatura " + month,
    exact: true,
  });
  await expect(invoice).toContainText(/R\$\s*130,00/);
  await invoice.getByText("Compras e parcelas (1)", { exact: true }).click();
  await expect(invoice.locator("tbody tr")).toHaveCount(1);
  await expect(invoice.locator("tbody tr")).toContainText("1/2");
  await pay(page, month);
  const purchaseItem = page.getByRole("article", {
    name: "Compra fatura teste",
    exact: true,
  });
  await expect(
    purchaseItem.getByRole("button", {
      name: "Editar compra Compra fatura teste",
      exact: true,
    }),
  ).toBeDisabled();
  await purchaseItem
    .getByRole("button", {
      name: "Cancelar compra Compra fatura teste",
      exact: true,
    })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar cancelamento", exact: true })
    .click();
  await expect(invoice.getByText("Paga", { exact: true })).toBeVisible();
  await expect(invoice.locator("tbody tr")).toContainText("cancelada");
  const section = page.getByRole("region", {
    name: "Faturas de Oceano",
    exact: true,
  });
  await section
    .getByRole("combobox", { name: "Situação", exact: true })
    .selectOption("empty");
  const empty = section.getByRole("article");
  await expect(empty).toHaveCount(1);
  await expect(empty).toContainText("Sem parcelas");
  await expect(empty.getByRole("button", { name: /Pagar fatura/ })).toHaveCount(
    0,
  );
  await page.getByRole("link", { name: "Lançamentos", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Buscar lançamentos" })
    .fill("Compra fatura teste");
  const row = page
    .locator("tbody tr")
    .filter({ hasText: "Compra fatura teste" });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("1/2");
  await expect(row).toContainText(/R\$\s*130,00/);
  await expect(
    row.getByRole("button", { name: /Efetivar|Excluir|Editar/ }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Minhas contas", exact: true }).click();
  const reserve = page.locator(".account-card").filter({
    has: page.getByRole("heading", {
      name: "Reserva de emergência",
      exact: true,
    }),
  });
  await expect(reserve).toContainText(/R\$\s*21\.870,00/);
});

test("faturas: formulário móvel, temas e validações antes de pagar", async ({
  page,
}) => {
  await demo(page);
  await mode(page, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Nova fatura manual", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Valor da fatura (R$)", { exact: true }).fill("0");
  await expect(
    dialog.getByRole("button", { name: "Salvar fatura", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByLabel("Valor da fatura (R$)", { exact: true })
    .fill("25,03");
  await dialog
    .getByRole("button", { name: "Salvar fatura", exact: true })
    .scrollIntoViewIfNeeded();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({ path: "/tmp/jubarte-invoices-mobile-light.png" });
  await dialog
    .getByRole("button", { name: "Salvar fatura", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page
    .getByRole("button", { name: "Pagar fatura " + month, exact: true })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Confirmar pagamento", exact: true }),
  ).toBeDisabled();
  await page.screenshot({ path: "/tmp/jubarte-invoices-mobile-dark.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: "/tmp/jubarte-invoices-desktop-dark.png" });
});
