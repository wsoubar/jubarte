import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

const db = new PGlite();
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";
let card: string,
  account: string,
  secondAccount: string,
  category: string,
  otherCategory: string,
  foreignAccount: string;
async function scalar(sql: string, args: unknown[] = []) {
  return Object.values(
    (await db.query<Record<string, string>>(sql, args)).rows[0],
  )[0];
}
async function create() {
  return scalar(
    "select jubarte_create_manual_invoice($1,'2026-02-01',$2,'Manual',500)",
    [card, category],
  );
}
async function edit(
  id: string,
  cat = category,
  description: string | null = "Corrigida",
  cents: number | null = 700,
) {
  return scalar("select jubarte_update_manual_invoice($1,$2,$3,$4)", [
    id,
    cat,
    description,
    cents,
  ]);
}
async function snapshot(id: string) {
  return (
    await db.query<Record<string, unknown>>(
      "select * from jubarte_invoices where id=$1",
      [id],
    )
  ).rows[0];
}

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    insert into auth.users values ('${a}'),('${b}'),('${outsider}');`);
  for (const file of [
    "V1__estrutura_inicial.sql",
    "V2__cartoes_e_preferencias.sql",
    "V3__compras_faturas_pagamentos.sql",
    "V4__correcao_compras.sql",
    "V5__correcao_fatura_manual.sql",
  ])
    await db.exec(readFileSync("flyway/migrations/" + file, "utf8"));
  await db.exec(`insert into jubarte_members values ('${a}'),('${b}');`);
  account = await scalar(
    `insert into jubarte_accounts(user_id,name,initial_cents,initial_date) values ('${a}','Conta',0,'2020-01-01') returning id`,
  );
  secondAccount = await scalar(
    `insert into jubarte_accounts(user_id,name,initial_cents,initial_date) values ('${a}','Outra conta',0,'2020-01-01') returning id`,
  );
  foreignAccount = await scalar(
    `insert into jubarte_accounts(user_id,name,initial_cents,initial_date) values ('${b}','Conta alheia',0,'2020-01-01') returning id`,
  );
  category = await scalar(
    `insert into jubarte_categories(user_id,name,kind) values ('${a}','Despesa','expense') returning id`,
  );
  otherCategory = await scalar(
    `insert into jubarte_categories(user_id,name,kind) values ('${b}','Alheia','expense') returning id`,
  );
  card = await scalar(
    `insert into jubarte_cards(user_id,account_id,name,closing_day,due_day) values ('${a}','${account}','Cartão',31,10) returning id`,
  );
  await db.exec(`insert into jubarte_preferences values ('${a}','manual');`);
}, 30000);
beforeEach(async () => {
  await db.exec(
    `begin; set local role authenticated; set local request.jwt.claim.sub='${a}';`,
  );
});
afterEach(async () => {
  await db.exec("rollback;");
});
afterAll(async () => db.close());

describe("faturas manuais e pagamentos V5", () => {
  it("corrige valor e descrição mantendo ID, mês, datas e modo mesmo após trocar preferência e dias", async () => {
    const id = await create();
    const before = await snapshot(id);
    await db.query(
      "update jubarte_cards set closing_day=15,due_day=20 where id=$1",
      [card],
    );
    await db.exec("update jubarte_preferences set card_mode='detailed';");
    expect(await edit(id, category, " Corrigida ", 701)).toBe(id);
    expect(await snapshot(id)).toEqual({
      ...before,
      description: "Corrigida",
      manual_cents: 701,
    });
    expect((await db.query("select * from jubarte_entries")).rows).toHaveLength(
      0,
    );
  });
  it("paga o total corrigido por outra conta e protege fatura e pagamento contra correção e duplicação", async () => {
    const id = await create();
    await edit(id);
    await scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [
      id,
      secondAccount,
    ]);
    const before = await snapshot(id);
    const payment = (await db.query("select * from jubarte_card_payments"))
      .rows;
    expect(payment).toMatchObject([
      { invoice_id: id, account_id: secondAccount, amount_cents: 700 },
    ]);
    await db.exec("savepoint attempt;");
    await expect(edit(id)).rejects.toThrow("histórico protegido");
    await db.exec("rollback to attempt;");
    await expect(
      scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [id, account]),
    ).rejects.toThrow("já paga");
    await db.exec("rollback to attempt;");
    expect(await snapshot(id)).toEqual(before);
    expect(
      (await db.query("select * from jubarte_card_payments")).rows,
    ).toEqual(payment);
  });
  it("recusa valores, descrição e categoria inválidos atomicamente", async () => {
    const id = await create();
    const before = await snapshot(id);
    for (const cents of [null, 0, -1, 100000000001]) {
      await db.exec("savepoint attempt;");
      await expect(edit(id, category, "Teste", cents)).rejects.toThrow(
        "inválidos",
      );
      await db.exec("rollback to attempt;");
    }
    for (const description of [null, " ", "x".repeat(101)]) {
      await db.exec("savepoint attempt;");
      await expect(edit(id, category, description)).rejects.toThrow(
        "inválidos",
      );
      await db.exec("rollback to attempt;");
    }
    await db.exec("savepoint attempt;");
    await expect(edit(id, otherCategory)).rejects.toThrow("Categoria");
    await db.exec("rollback to attempt;");
    await db.query("update jubarte_categories set archived=true where id=$1", [
      category,
    ]);
    await db.exec("savepoint attempt;");
    await expect(edit(id)).rejects.toThrow("Categoria");
    await db.exec("rollback to attempt;");
    expect(await snapshot(id)).toEqual(before);
  });
  it("recusa editar fatura detalhada e pagar fatura esvaziada após cancelamento", async () => {
    await db.exec("update jubarte_preferences set card_mode='detailed';");
    const purchase = await scalar(
      "select jubarte_create_purchase($1,$2,'Compra','2026-01-01',100,1,0,'2026-02-01')",
      [card, category],
    );
    const invoice = await scalar(
      "select invoice_id from jubarte_installments where purchase_id=$1",
      [purchase],
    );
    await db.exec("savepoint attempt;");
    await expect(edit(invoice)).rejects.toThrow("Somente faturas manuais");
    await db.exec("rollback to attempt;");
    await scalar("select jubarte_cancel_purchase($1)", [purchase]);
    await db.exec("savepoint attempt;");
    await expect(
      scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [
        invoice,
        account,
      ]),
    ).rejects.toThrow("não há valor");
    await db.exec("rollback to attempt;");
    expect(
      (await db.query("select * from jubarte_card_payments")).rows,
    ).toHaveLength(0);
    expect(await snapshot(invoice)).toBeDefined();
  });
  it("cartão arquivado impede edição, mas permite pagar com conta ativa", async () => {
    const id = await create();
    await db.query("update jubarte_cards set archived=true where id=$1", [
      card,
    ]);
    await db.exec("savepoint attempt;");
    await expect(edit(id)).rejects.toThrow("Cartão");
    await db.exec("rollback to attempt;");
    await scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [
      id,
      secondAccount,
    ]);
    expect(
      (await db.query("select * from jubarte_card_payments")).rows,
    ).toHaveLength(1);
  });
  it("recusa pagamento futuro, anterior à conta, em conta arquivada ou de outro usuário", async () => {
    const id = await create();
    for (const date of ["2099-01-01", "2019-01-01"]) {
      await db.exec("savepoint attempt;");
      await expect(
        scalar("select jubarte_pay_invoice($1,$2,$3)", [
          id,
          secondAccount,
          date,
        ]),
      ).rejects.toThrow("Data de pagamento");
      await db.exec("rollback to attempt;");
    }
    await db.query("update jubarte_accounts set archived=true where id=$1", [
      secondAccount,
    ]);
    await db.exec("savepoint attempt;");
    await expect(
      scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [
        id,
        secondAccount,
      ]),
    ).rejects.toThrow("Conta");
    await db.exec("rollback to attempt;");
    await db.exec("savepoint attempt;");
    await expect(
      scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [
        id,
        foreignAccount,
      ]),
    ).rejects.toThrow("Conta");
    await db.exec("rollback to attempt;");
    expect(
      (await db.query("select * from jubarte_card_payments")).rows,
    ).toHaveLength(0);
  });
  it("isola membros A/B, não membro, anônimo e impede escrita direta", async () => {
    const id = await create();
    for (const [user, error] of [
      [b, "Fatura inválida"],
      [outsider, "não autorizado"],
    ]) {
      await db.exec(
        `set local request.jwt.claim.sub='${user}'; savepoint attempt;`,
      );
      await expect(edit(id)).rejects.toThrow(error);
      await db.exec("rollback to attempt;");
      expect(
        (await db.query("select * from jubarte_invoices")).rows,
      ).toHaveLength(0);
    }
    await db.exec(`set local request.jwt.claim.sub='${a}'; savepoint attempt;`);
    await expect(
      db.query("update jubarte_invoices set manual_cents=1 where id=$1", [id]),
    ).rejects.toThrow();
    await db.exec(
      "rollback to attempt; reset role; set local role anon; savepoint attempt;",
    );
    await expect(edit(id)).rejects.toThrow();
    await db.exec("rollback to attempt;");
  });
});
