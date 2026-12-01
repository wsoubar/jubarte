import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const outsider = "33333333-3333-4333-8333-333333333333";
let card: string, account: string, category: string, otherCategory: string;

async function scalar(sql: string, args: unknown[] = []) {
  return Object.values(
    (await db.query<Record<string, string>>(sql, args)).rows[0],
  )[0];
}
async function create(
  month = "2026-03-01",
  total = 130000,
  count = 10,
  paid = 2,
) {
  return scalar(
    "select jubarte_create_purchase($1,$2,'Compra','2026-01-10',$3,$4,$5,$6)",
    [card, category, total, count, paid, month],
  );
}
async function update(id: string, overrides: unknown[] = []) {
  const args: unknown[] = [
    id,
    category,
    "Corrigida",
    "2026-01-10",
    1000,
    3,
    1,
    "2026-03-01",
  ];
  for (let n = 0; n < overrides.length; n++)
    if (overrides[n] !== undefined) args[n] = overrides[n];
  return scalar(
    "select jubarte_update_purchase($1,$2,$3,$4,$5,$6,$7,$8)",
    args,
  );
}
async function rows(id: string) {
  return (
    await db.query<{
      id: string;
      invoice_id: string;
      number: number;
      amount_cents: number;
    }>(
      "select id,invoice_id,number,amount_cents from jubarte_installments where purchase_id=$1 order by number",
      [id],
    )
  ).rows;
}

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    insert into auth.users values ('${a}'),('${b}'),('${outsider}');`);
  for (const file of [
    "flyway/migrations/V1__estrutura_inicial.sql",
    "flyway/migrations/V2__cartoes_e_preferencias.sql",
    "flyway/migrations/V3__compras_faturas_pagamentos.sql",
    "flyway/migrations/V4__correcao_compras.sql",
  ])
    await db.exec(readFileSync(file, "utf8"));
  await db.exec(`insert into jubarte_members values ('${a}'),('${b}');`);
  account = await scalar(
    `insert into jubarte_accounts(user_id,name,initial_cents,initial_date) values ('${a}','Conta',0,'2020-01-01') returning id`,
  );
  category = await scalar(
    `insert into jubarte_categories(user_id,name,kind) values ('${a}','Compras','expense') returning id`,
  );
  otherCategory = await scalar(
    `insert into jubarte_categories(user_id,name,kind) values ('${b}','Outro','expense') returning id`,
  );
  card = await scalar(
    `insert into jubarte_cards(user_id,account_id,name,closing_day,due_day) values ('${a}','${account}','Cartão',31,10) returning id`,
  );
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${a}';`);
}, 30000);
afterAll(async () => db.close());

describe.sequential("correções transacionais de compras", () => {
  it("edita valor e parcelamento com IDs originais e datas de fatura congeladas", async () => {
    const id = await create();
    const original = await rows(id);
    await db.query(
      "update jubarte_cards set closing_day=15,due_day=20 where id=$1",
      [card],
    );
    await update(id);
    const corrected = await rows(id);
    expect(corrected.map((i) => i.number)).toEqual([2, 3]);
    expect(corrected.map((i) => Number(i.amount_cents))).toEqual([333, 333]);
    expect(corrected[1].id).toBe(original[0].id);
    expect(
      await scalar(
        "select to_char(closing_date,'YYYY-MM-DD') from jubarte_invoices where id=$1",
        [original[0].invoice_id],
      ),
    ).toBe("2026-03-31");
    expect(
      await scalar("select description from jubarte_purchases where id=$1", [
        id,
      ]),
    ).toBe("Corrigida");
    expect((await db.query("select * from jubarte_entries")).rows).toHaveLength(
      0,
    );
    await db.query(
      "update jubarte_cards set closing_day=31,due_day=10 where id=$1",
      [card],
    );
  });
  it("desfaz toda edição quando fatura futura conflita com modo manual", async () => {
    const id = await create("2027-01-01", 100, 1, 0);
    const original = await rows(id);
    await db.query("insert into jubarte_preferences values ($1,'manual')", [a]);
    await scalar(
      "select jubarte_create_manual_invoice($1,'2027-02-01',$2,'Manual',100)",
      [card, category],
    );
    await expect(
      update(id, [
        undefined,
        undefined,
        undefined,
        undefined,
        1000,
        2,
        0,
        "2027-01-01",
      ]),
    ).rejects.toThrow("outro modo");
    expect(await rows(id)).toEqual(original);
    expect(
      Number(
        await scalar("select total_cents from jubarte_purchases where id=$1", [
          id,
        ]),
      ),
    ).toBe(100);
    await db.query("update jubarte_preferences set card_mode='detailed'");
  });
  it("preserva pagamento e parcela paga ao cancelar só pendências; edição paga é bloqueada", async () => {
    const id = await create("2026-11-01", 1000, 3, 0);
    const original = await rows(id);
    const pay = await scalar("select jubarte_pay_invoice($1,$2,'2026-11-20')", [
      original[0].invoice_id,
      account,
    ]);
    const paidBefore = (
      await db.query("select * from jubarte_card_payments where id=$1", [pay])
    ).rows;
    await expect(update(id)).rejects.toThrow("parcela paga");
    await scalar("select jubarte_cancel_purchase($1)", [id]);
    expect(await rows(id)).toEqual([original[0]]);
    expect(
      (await db.query("select * from jubarte_card_payments where id=$1", [pay]))
        .rows,
    ).toEqual(paidBefore);
    expect(
      await scalar("select archived from jubarte_purchases where id=$1", [id]),
    ).toBe(true);
    await scalar("select jubarte_cancel_purchase($1)", [id]);
    expect(await rows(id)).toEqual([original[0]]);
    await expect(update(id)).rejects.toThrow("cancelada");
  });
  it("cancela compra aberta em cartão arquivado, preservando compra e faturas", async () => {
    const id = await create("2028-01-01", 1000, 2, 0);
    const invoices = (await rows(id)).map((i) => i.invoice_id);
    await db.query("update jubarte_cards set archived=true where id=$1", [
      card,
    ]);
    await expect(update(id)).rejects.toThrow("Cartão");
    await scalar("select jubarte_cancel_purchase($1)", [id]);
    expect(await rows(id)).toHaveLength(0);
    for (const iid of invoices)
      expect(
        await scalar("select id from jubarte_invoices where id=$1", [iid]),
      ).toBe(iid);
    expect(
      await scalar("select id from jubarte_purchases where id=$1", [id]),
    ).toBe(id);
    await db.query("update jubarte_cards set archived=false where id=$1", [
      card,
    ]);
  });
  it("recusa realocar uma compra aberta para fatura paga sem alterar nenhuma parcela", async () => {
    const id = await create("2027-05-01", 200, 2, 0);
    const original = await rows(id);
    await expect(
      update(id, [
        undefined,
        undefined,
        undefined,
        undefined,
        200,
        2,
        0,
        "2026-11-01",
      ]),
    ).rejects.toThrow("Fatura paga");
    expect(await rows(id)).toEqual(original);
    expect(
      Number(
        await scalar("select total_cents from jubarte_purchases where id=$1", [
          id,
        ]),
      ),
    ).toBe(200);
  });
  it("recusa limites inválidos, categoria alheia e edição que exceda limite da fatura sem mudanças parciais", async () => {
    const id = await create("2029-01-01", 100, 1, 0);
    await create("2029-01-01", 99999999900, 1, 0);
    const original = await rows(id);
    await expect(
      update(id, [
        undefined,
        undefined,
        undefined,
        undefined,
        101,
        1,
        0,
        "2029-01-01",
      ]),
    ).rejects.toThrow("limite");
    await expect(update(id, [undefined, otherCategory])).rejects.toThrow(
      "Categoria",
    );
    await expect(
      update(id, [undefined, undefined, undefined, "2099-01-01"]),
    ).rejects.toThrow("inválidos");
    await expect(
      update(id, [undefined, undefined, undefined, undefined, 1, 2]),
    ).rejects.toThrow("inválidos");
    await expect(
      update(id, [undefined, undefined, undefined, undefined, undefined, 3, 3]),
    ).rejects.toThrow("inválidos");
    expect(await rows(id)).toEqual(original);
  });
  it("recusa edição e cancelamento de outro usuário, não membro, anônimo e escrita direta", async () => {
    const id = await create("2030-01-01", 100, 1, 0);
    await db.exec(`set request.jwt.claim.sub='${b}';`);
    await expect(update(id)).rejects.toThrow("Compra inválida");
    await expect(
      scalar("select jubarte_cancel_purchase($1)", [id]),
    ).rejects.toThrow("Compra inválida");
    await db.exec(`set request.jwt.claim.sub='${outsider}';`);
    await expect(update(id)).rejects.toThrow("não autorizado");
    await expect(
      scalar("select jubarte_cancel_purchase($1)", [id]),
    ).rejects.toThrow("não autorizado");
    await db.exec(`set request.jwt.claim.sub='${a}';`);
    await expect(
      db.query("update jubarte_purchases set total_cents=1 where id=$1", [id]),
    ).rejects.toThrow();
    await expect(
      db.query("delete from jubarte_installments where purchase_id=$1", [id]),
    ).rejects.toThrow();
    await db.exec("reset role; set role anon;");
    await expect(update(id)).rejects.toThrow();
    await expect(
      scalar("select jubarte_cancel_purchase($1)", [id]),
    ).rejects.toThrow();
  });
});
