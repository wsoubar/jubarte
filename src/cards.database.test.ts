import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
let account: string;

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    insert into auth.users values ('${a}'), ('${b}');`);
  await db.exec(
    readFileSync("supabase/migrations/202610300001_jubarte.sql", "utf8"),
  );
  await db.exec(
    readFileSync("flyway/migrations/V2__cartoes_e_preferencias.sql", "utf8"),
  );
  await db.exec(`insert into jubarte_members values ('${a}'), ('${b}');`);
  account = (
    await db.query<{ id: string }>(
      `insert into jubarte_accounts(user_id,name,initial_cents,initial_date) values ('${a}','Conta',0,'2026-01-01') returning id`,
    )
  ).rows[0].id;
}, 30000);
afterAll(async () => db.close());

describe.sequential("cartões e preferências no banco", () => {
  it("cria cartão e preferência para o usuário autorizado", async () => {
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${a}';`);
    await db.query(
      "insert into jubarte_cards(user_id,account_id,name,closing_day,due_day) values ($1,$2,'Cartão',28,10)",
      [a, account],
    );
    await db.query(
      "insert into jubarte_preferences(user_id,card_mode) values ($1,'manual')",
      [a],
    );
    expect((await db.query("select * from jubarte_cards")).rows).toHaveLength(
      1,
    );
  });
  it("isola dados e bloqueia vínculo a conta de outra pessoa", async () => {
    await db.exec(`set request.jwt.claim.sub='${b}';`);
    expect((await db.query("select * from jubarte_cards")).rows).toHaveLength(
      0,
    );
    expect(
      (await db.query("select * from jubarte_preferences")).rows,
    ).toHaveLength(0);
    await expect(
      db.query(
        "insert into jubarte_cards(user_id,account_id,name,closing_day,due_day) values ($1,$2,'Outro',10,20)",
        [b, account],
      ),
    ).rejects.toThrow();
  });
  it("rejeita dias inválidos e contas arquivadas", async () => {
    await db.exec(`set request.jwt.claim.sub='${a}';`);
    await expect(
      db.query(
        "insert into jubarte_cards(user_id,account_id,name,closing_day,due_day) values ($1,$2,'Erro',0,20)",
        [a, account],
      ),
    ).rejects.toThrow();
    await db.query("update jubarte_accounts set archived=true where id=$1", [
      account,
    ]);
    await expect(
      db.query(
        "insert into jubarte_cards(user_id,account_id,name,closing_day,due_day) values ($1,$2,'Erro',1,20)",
        [a, account],
      ),
    ).rejects.toThrow();
  });
});
