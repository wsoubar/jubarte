import { test, expect } from "@playwright/test";

test("cartões na demonstração: vários por conta, edição, arquivamento e restauração", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await page.getByRole("link", { name: "Minhas contas", exact: true }).click();
  await page
    .getByRole("link", { name: "Ver cartões de Conta principal", exact: true })
    .click();
  const main = page.getByRole("region", {
    name: "Cartões de Conta principal",
    exact: true,
  });
  await expect(
    main.getByRole("heading", { name: "Oceano", exact: true }),
  ).toBeVisible();
  await expect(
    main.getByRole("heading", { name: "Maré", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Reserva de emergência", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Novo cartão", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Conta vinculada")).toHaveValue("bank");
  await dialog.getByLabel("Nome do cartão").fill("Cartão E2E");
  await dialog.getByLabel("Dia de fechamento").fill("31");
  await dialog.getByLabel("Dia de vencimento").fill("10");
  await dialog
    .getByRole("button", { name: "Salvar cartão", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    main.getByRole("heading", { name: "Cartão E2E", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Editar Cartão E2E", exact: true })
    .click();
  await dialog.getByLabel("Nome do cartão").fill("Cartão atualizado");
  await dialog.getByLabel("Conta vinculada").selectOption("reserve");
  await dialog
    .getByRole("button", { name: "Salvar cartão", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    main.getByRole("heading", { name: "Cartão atualizado", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("link", { name: "Ver todas as contas", exact: true })
    .click();
  const reserve = page.getByRole("region", {
    name: "Cartões de Reserva de emergência",
    exact: true,
  });
  await expect(
    reserve.getByRole("heading", { name: "Cartão atualizado", exact: true }),
  ).toBeVisible();
  await reserve
    .getByRole("button", { name: "Arquivar Cartão atualizado", exact: true })
    .click();
  await expect(
    reserve.getByRole("heading", { name: "Cartão atualizado", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Mostrar cartões arquivados").check();
  await expect(reserve.getByText("Arquivado", { exact: true })).toBeVisible();
  await reserve
    .getByRole("button", { name: "Restaurar Cartão atualizado", exact: true })
    .click();
  await expect(reserve.getByText("Ativo", { exact: true })).toBeVisible();
  await page.screenshot({
    path: "/tmp/jubarte-cards-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page.screenshot({
    path: "/tmp/jubarte-cards-dark.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Novo cartão", exact: true }).click();
  await expect(dialog.getByLabel("Nome do cartão")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "/tmp/jubarte-cards-mobile.png",
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  expect(errors).toEqual([]);
});

test("preferência individual salva na memória, navega e reinicia ao recarregar a demonstração", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: /Compras detalhadas/ }),
  ).toBeChecked();
  await page.getByRole("radio", { name: /Fatura como despesa única/ }).check();
  await page
    .getByRole("button", { name: "Salvar preferência", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Preferência salva");
  await page.getByRole("link", { name: "Cartões", exact: true }).click();
  await page.getByRole("link", { name: "Configurações", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: /Fatura como despesa única/ }),
  ).toBeChecked();
  await page.reload();
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await expect(
    page.getByRole("radio", { name: /Compras detalhadas/ }),
  ).toBeChecked();
});

test("conta arquivada preserva cartões e impede novos vínculos na interface", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Explorar demonstração" }).click();
  await page.getByRole("link", { name: "Minhas contas", exact: true }).click();
  const account = page.locator(".account-card").filter({
    has: page.getByRole("heading", { name: "Conta principal", exact: true }),
  });
  await account.getByRole("button", { name: "Arquivar", exact: true }).click();
  await account
    .getByRole("link", { name: "Ver cartões de Conta principal", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Oceano", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Novo cartão", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", {
      name: "Adicionar cartão em Conta principal",
      exact: true,
    }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Editar Oceano", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Conta vinculada")).toHaveValue("bank");
  await dialog.getByLabel("Nome do cartão").fill("Oceano preservado");
  await dialog
    .getByRole("button", { name: "Salvar cartão", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Oceano preservado", exact: true }),
  ).toBeVisible();
});
