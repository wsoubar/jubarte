import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
const db = new PGlite();
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
let card: string, account: string, category: string, invoice: string;
async function scalar(sql: string, args: unknown[] = []) {
  return Object.values(
    (await db.query<Record<string, string>>(sql, args)).rows[0],
  )[0];
}
async function purchase(
  total = 130000,
  count = 10,
  paid = 2,
  month = "2026-03-01",
) {
  return scalar(
    "select jubarte_create_purchase($1,$2,'Compra','2026-01-10',$3,$4,$5,$6)",
    [card, category, total, count, paid, month],
  );
}
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    insert into auth.users values ('${a}'),('${b}');`);
  for (const file of [
    "supabase/migrations/202610300001_jubarte.sql",
    "flyway/migrations/V2__cartoes_e_preferencias.sql",
    "flyway/migrations/V3__compras_faturas_pagamentos.sql",
  ])
    await db.exec(readFileSync(file, "utf8"));
  await db.exec(`insert into jubarte_members values ('${a}'),('${b}');`);
  account = await scalar(
    `insert into jubarte_accounts(user_id,name,initial_cents,initial_date) values ('${a}','Conta',0,'2026-01-01') returning id`,
  );
  category = await scalar(
    `insert into jubarte_categories(user_id,name,kind) values ('${a}','Compras','expense') returning id`,
  );
  card = await scalar(
    `insert into jubarte_cards(user_id,account_id,name,closing_day,due_day) values ('${a}','${account}','Cartão',31,10) returning id`,
  );
  await db.exec(`set role authenticated; set request.jwt.claim.sub='${a}';`);
}, 30000);
afterAll(async () => db.close());
describe.sequential("compras, faturas e pagamentos atômicos", () => {
  it("importa 10x130 com duas pagas sem recriar despesas anteriores", async () => {
    await purchase();
    const rows = (
      await db.query<{ number: number; amount_cents: number }>(
        "select number,amount_cents from jubarte_installments order by number",
      )
    ).rows;
    expect(rows.map((x) => x.number)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    expect(rows.every((x) => Number(x.amount_cents) === 13000)).toBe(true);
    expect((await db.query("select * from jubarte_entries")).rows).toHaveLength(
      0,
    );
    invoice = await scalar(
      "select id from jubarte_invoices order by month limit 1",
    );
  });
  it("preserva faturas detalhadas ao mudar preferência e desfaz compra inteira se uma fatura conflita", async () => {
    await db.query("insert into jubarte_preferences values ($1,'manual')", [a]);
    await purchase(100, 1, 0);
    await expect(purchase(1000, 10, 0)).rejects.toThrow("preferência");
    expect(
      (await db.query("select * from jubarte_purchases")).rows,
    ).toHaveLength(2);
    expect(
      (await db.query("select * from jubarte_installments")).rows,
    ).toHaveLength(9);
    await expect(
      scalar(
        "select jubarte_create_manual_invoice($1,'2026-03-01',$2,'Fatura',100)",
        [card, category],
      ),
    ).rejects.toThrow("outro modo");
  });
  it("cria fatura manual em fevereiro curto e impede duplicar", async () => {
    const id = await scalar(
      "select jubarte_create_manual_invoice($1,'2026-02-01',$2,'Fatura',500)",
      [card, category],
    );
    const row = (
      await db.query<{ closing_date: Date; due_date: Date }>(
        "select closing_date,due_date from jubarte_invoices where id=$1",
        [id],
      )
    ).rows[0];
    expect(String(row.closing_date)).toContain("2026");
    expect(
      await scalar(
        "select to_char(closing_date,'YYYY-MM-DD') from jubarte_invoices where id=$1",
        [id],
      ),
    ).toBe("2026-02-28");
    expect(
      await scalar(
        "select to_char(due_date,'YYYY-MM-DD') from jubarte_invoices where id=$1",
        [id],
      ),
    ).toBe("2026-03-10");
    await expect(
      scalar(
        "select jubarte_create_manual_invoice($1,'2026-02-01',$2,'Fatura',500)",
        [card, category],
      ),
    ).rejects.toThrow("já cadastrada");
  });
  it("ajusta vencimento para o próximo mês quando ambos os dias caem no fim de fevereiro", async () => {
    await db.query(
      "update jubarte_cards set closing_day=30,due_day=31 where id=$1",
      [card],
    );
    const id = await scalar(
      "select jubarte_create_manual_invoice($1,'2027-02-01',$2,'Mês curto',500)",
      [card, category],
    );
    expect(
      await scalar(
        "select to_char(due_date,'YYYY-MM-DD') from jubarte_invoices where id=$1",
        [id],
      ),
    ).toBe("2027-03-31");
    await db.query(
      "update jubarte_cards set closing_day=31,due_day=10 where id=$1",
      [card],
    );
  });
  it("paga valor exato, protege histórico e impede pagamento duplicado", async () => {
    await scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [
      invoice,
      account,
    ]);
    expect(
      Number(await scalar("select amount_cents from jubarte_card_payments")),
    ).toBe(13100);
    await expect(purchase(100, 1, 0)).rejects.toThrow("histórico protegido");
    await expect(
      scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [
        invoice,
        account,
      ]),
    ).rejects.toThrow();
    await expect(
      db.query("update jubarte_invoices set manual_cents=1 where id=$1", [
        invoice,
      ]),
    ).rejects.toThrow();
    await expect(
      db.query("delete from jubarte_card_payments"),
    ).rejects.toThrow();
    await expect(
      db.query(
        "update jubarte_accounts set initial_date='2026-04-01' where id=$1",
        [account],
      ),
    ).rejects.toThrow("Data inicial");
    await expect(
      db.query("update jubarte_categories set kind='income' where id=$1", [
        category,
      ]),
    ).rejects.toThrow("preserve o tipo");
  });
  it("isola A e B e recusa referências alheias via RPC", async () => {
    await db.exec(`set request.jwt.claim.sub='${b}';`);
    for (const table of [
      "invoices",
      "purchases",
      "installments",
      "card_payments",
    ])
      expect(
        (await db.query(`select * from jubarte_${table}`)).rows,
      ).toHaveLength(0);
    await expect(purchase()).rejects.toThrow();
    await expect(
      scalar("select jubarte_pay_invoice($1,$2,'2026-03-10')", [
        invoice,
        account,
      ]),
    ).rejects.toThrow("inválida");
    await db.exec(`set request.jwt.claim.sub='${a}';`);
  });
  it("divide centavos e bloqueia dados inválidos, categoria/conta arquivada e acesso anônimo", async () => {
    await db.query("update jubarte_preferences set card_mode='detailed'");
    const pid = await purchase(100, 3, 1, "2028-01-01");
    expect(
      (
        await db.query<{ amount_cents: number }>(
          "select amount_cents from jubarte_installments where purchase_id=$1 order by number",
          [pid],
        )
      ).rows.map((x) => Number(x.amount_cents)),
    ).toEqual([33, 33]);
    await expect(purchase(1, 2, 0)).rejects.toThrow();
    await expect(purchase(100, 2, 2)).rejects.toThrow();
    await expect(
      scalar("select jubarte_pay_invoice($1,$2,'2099-01-01')", [
        invoice,
        account,
      ]),
    ).rejects.toThrow();
    await db.query("update jubarte_categories set archived=true where id=$1", [
      category,
    ]);
    await expect(purchase()).rejects.toThrow("Categoria");
    await db.exec("reset role; set role anon;");
    await expect(db.query("select * from jubarte_invoices")).rejects.toThrow();
    await expect(purchase()).rejects.toThrow();
  });
});
