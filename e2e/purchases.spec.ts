import { test, expect, type Page } from "@playwright/test";
import { today } from "../src/finance";

const current = today();
function month(offset: number) {
  const [year, value] = current.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(year, value - 1 + offset, 1))
    .toISOString()
    .slice(0, 7);
}
async function demo(page: Page) {
  await page.goto("./");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await page.getByRole("link", { name: "Cartões", exact: true }).click();
}
async function fillPurchase(
  page: Page,
  name: string,
  total = "1300,00",
  count = "10",
  paid = "2",
) {
  await page.getByRole("button", { name: "Nova compra", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Descrição", { exact: true }).fill(name);
  await dialog
    .getByLabel("Data da compra", { exact: true })
    .fill(current.slice(0, 7) + "-01");
  await dialog.getByLabel("Valor total (R$)", { exact: true }).fill(total);
  await dialog
    .getByLabel("Quantidade de parcelas", { exact: true })
    .fill(count);
  await dialog
    .getByLabel("Parcelas anteriores já pagas", { exact: true })
    .fill(paid);
  await dialog
    .getByLabel("Primeira fatura pendente (mês de fechamento)", { exact: true })
    .fill(month(1));
  return dialog;
}

test("compra em andamento: prévia, edição, cancelamento e histórico em memória", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await demo(page);
  let dialog = await fillPurchase(page, "Notebook parcelado");
  const preview = dialog.locator(".purchase-preview");
  await expect(preview.getByRole("heading")).toHaveText(
    "Prévia · 8 parcelas pendentes",
  );
  await expect(preview).toContainText(/Total pendente: R\$\s*1\.040,00/);
  await expect(preview.locator("tbody tr")).toHaveCount(8);
  await expect(preview.locator("tbody tr").first()).toContainText("3/10");
  await expect(preview.locator("tbody tr").last()).toContainText("10/10");
  await expect(preview.locator("tbody tr").first()).toContainText(
    /R\$\s*130,00/,
  );
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  let purchase = page.getByRole("article", {
    name: "Notebook parcelado",
    exact: true,
  });
  await expect(purchase).toContainText("2 anteriores já pagas · 8 pendentes");
  await purchase.getByText("Ver parcelas (8)", { exact: true }).click();
  await expect(purchase.locator("tbody tr")).toHaveCount(8);
  await expect(purchase.locator("tbody tr").first()).toContainText(month(1));
  await purchase
    .getByRole("button", {
      name: "Editar compra Notebook parcelado",
      exact: true,
    })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Descrição", { exact: true })
    .fill("Notebook corrigido");
  await dialog.getByLabel("Valor total (R$)", { exact: true }).fill("1500,00");
  await dialog
    .getByRole("combobox", { name: "Categoria", exact: true })
    .selectOption("fun");
  await dialog
    .getByLabel("Primeira fatura pendente (mês de fechamento)", { exact: true })
    .fill(month(2));
  await expect(dialog.locator(".purchase-preview")).toContainText(
    /R\$\s*1\.200,00/,
  );
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  purchase = page.getByRole("article", {
    name: "Notebook corrigido",
    exact: true,
  });
  await expect(purchase).toContainText("Lazer");
  await expect(purchase).toContainText(/R\$\s*1\.500,00/);
  await purchase.getByText("Ver parcelas (8)", { exact: true }).click();
  await expect(purchase.locator("tbody tr").first()).toContainText(month(2));
  await page
    .getByRole("button", { name: "Compras de Maré", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Compras de Maré", exact: true }),
  ).toBeVisible();
  await expect(purchase).toHaveCount(0);
  await page
    .getByRole("button", { name: "Compras de Oceano", exact: true })
    .click();
  await purchase
    .getByRole("button", {
      name: "Cancelar compra Notebook corrigido",
      exact: true,
    })
    .click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "Esta operação não registra estorno nem devolução",
  );
  await dialog.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(purchase).toBeVisible();
  await purchase
    .getByRole("button", {
      name: "Cancelar compra Notebook corrigido",
      exact: true,
    })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar cancelamento", exact: true })
    .click();
  await expect(purchase).toHaveCount(0);
  await page.getByLabel("Mostrar compras canceladas").check();
  await expect(purchase).toContainText("Cancelada · histórico preservado");
  await expect(purchase).toContainText("0 pendentes");
  await expect(
    purchase.getByRole("button", { name: /Editar compra/ }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key !== "jubarte.theme"),
    ),
  ).toEqual([]);
  await page.reload();
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(purchase).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("modo manual preserva detalhada existente e bloqueia criação de nova detalhada", async ({
  page,
}) => {
  await demo(page);
  let dialog = await fillPurchase(page, "Compra inicial", "10,00", "1", "0");
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await page.getByRole("radio", { name: /Fatura como despesa única/ }).check();
  await page
    .getByRole("button", { name: "Salvar preferência", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Preferência salva");
  await page.getByRole("link", { name: "Cartões", exact: true }).click();
  dialog = await fillPurchase(
    page,
    "Compra na fatura existente",
    "20,00",
    "1",
    "0",
  );
  await expect(
    dialog.getByRole("button", { name: "Salvar compra", exact: true }),
  ).toBeEnabled();
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("article", {
      name: "Compra na fatura existente",
      exact: true,
    }),
  ).toBeVisible();
  dialog = await fillPurchase(page, "Compra em fatura nova", "30,00", "1", "0");
  await dialog
    .getByLabel("Primeira fatura pendente (mês de fechamento)", { exact: true })
    .fill(month(2));
  await expect(dialog).toContainText("usa o modo manual");
  await expect(
    dialog.getByRole("button", { name: "Salvar compra", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
});

test("centavos, validações, datas preservadas e formulário móvel nos dois temas", async ({
  page,
}) => {
  await demo(page);
  let dialog = await fillPurchase(
    page,
    "Compra com centavos",
    "10,00",
    "3",
    "1",
  );
  const preview = dialog.locator(".purchase-preview");
  await expect(preview.locator("tbody tr")).toHaveCount(2);
  await expect(preview.locator("tbody tr").first()).toContainText(/R\$\s*3,33/);
  await expect(preview).toContainText(/Total pendente: R\$\s*6,66/);
  await dialog
    .getByLabel("Parcelas anteriores já pagas", { exact: true })
    .fill("3");
  await expect(
    dialog.getByRole("button", { name: "Salvar compra", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByLabel("Parcelas anteriores já pagas", { exact: true })
    .fill("1");
  const oldClosing = await preview
    .locator("tbody tr")
    .first()
    .locator("td")
    .nth(1)
    .innerText();
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", { name: "Editar Oceano", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Dia de fechamento").fill("15");
  await dialog.getByLabel("Dia de vencimento").fill("20");
  await dialog
    .getByRole("button", { name: "Salvar cartão", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await page
    .getByRole("button", {
      name: "Editar compra Compra com centavos",
      exact: true,
    })
    .click();
  dialog = page.getByRole("dialog");
  await expect(
    dialog.locator(".purchase-preview tbody tr").first().locator("td").nth(1),
  ).toHaveText(oldClosing);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog.getByLabel("Descrição", { exact: true })).toBeVisible();
  await dialog
    .getByRole("button", { name: "Salvar compra", exact: true })
    .scrollIntoViewIfNeeded();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  const bounds = await dialog.boundingBox();
  expect(bounds!.width).toBeLessThanOrEqual(390);
  await dialog.evaluate((node) => {
    node.scrollTop = 0;
  });
  await page.screenshot({ path: "/tmp/jubarte-purchases-mobile-light.png" });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page
    .getByRole("button", {
      name: "Editar compra Compra com centavos",
      exact: true,
    })
    .click();
  await page.screenshot({
    path: "/tmp/jubarte-purchases-desktop-dark.png",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "/tmp/jubarte-purchases-mobile-dark.png",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
