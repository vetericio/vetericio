import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import test from "node:test";

const pglite = process.env.ORICSE_PGLITE;
test("séries de visualizações, timezone, extremos e acesso exclusivo do Worker", { skip: !pglite }, async () => {
  const { PGlite } = await import(pathToFileURL(pglite));
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role;");
    await db.exec(readFileSync(new URL("../supabase/migrations/20261130183156_oricse_visualizacoes_site.sql", import.meta.url), "utf8"));
    const consulta = async (tipo = "dia", deslocamento = 0, data = null) =>
      (await db.query("select public.oricse_relatorio_visualizacoes_site($1,$2,$3) as r", [tipo, deslocamento, data])).rows[0].r;
    const vazio = await consulta();
    assert.deepEqual([vazio.inicio, vazio.total, vazio.serie, vazio.melhorDia, vazio.piorDia], [null, 0, [], null, null]);
    const base = "date_trunc('day', now() at time zone 'America/Sao_Paulo')";
    for (const [dias, hora, fonte, cidade, n] of [
      [25, 20, "Instagram", "Belo Horizonte · MG · BR", 2],
      [3, 23, "Google", "Belo Horizonte · MG · BR", 12],
      [1, 0, "E-mail", "Cidade não identificada", 3],
    ]) await db.query(`insert into private.oricse_visualizacoes_site_hora
      select t, $1, $2, t + interval '30 minutes', $3
      from (select (${base} - $4::integer * interval '1 day' + $5::integer * interval '1 hour') at time zone 'America/Sao_Paulo' as t) q`,
    [fonte, cidade, n, dias, hora]);
    await db.exec("set role service_role; select public.oricse_registrar_visualizacao_site('E-mail','Cidade não identificada'); select public.oricse_registrar_visualizacao_site('E-mail','Cidade não identificada'); reset role;");
    const r = await consulta();
    assert.equal(r.total, 19);
    assert.equal(r.hoje, 2);
    assert.equal(r.hora, 2);
    assert.equal(r.melhorDia.total, 12);
    assert.equal(r.piorDia.total, 0);
    assert.equal(r.piorDia.empates,22);
    assert.deepEqual(r.origem.map(x=>[x.nome,x.total]), [["Google",12],["E-mail",5],["Instagram",2]]);
    assert.equal(r.cidades[0].total,14);
    assert.equal(r.serie.length,15);
    assert.equal(r.temAnteriores,true);
    assert.equal((await consulta("dia",15)).serie.length,11);
    assert.equal((await consulta("hora",0,r.melhorDia.periodo)).serie[0].total,12);
    assert.equal((await consulta("semana")).serie.reduce((t,p)=>t+p.total,0),19);
    assert.equal((await consulta("mes")).serie.reduce((t,p)=>t+p.total,0),19);
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(consulta(), /permission denied/);
      await assert.rejects(db.exec("select public.oricse_registrar_visualizacao_site('Google','Belo Horizonte');"), /permission denied/);
      await db.exec("reset role");
    }
  } finally { await db.close(); }
});
