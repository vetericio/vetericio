import {test} from "node:test";
import assert from "node:assert/strict";
import {abaDaBuscaAdmin,buscaDaAbaAdmin,validarBuscaAdmin,secaoCrmDaBusca} from "../src/lib/admin-navigation.ts";
const read=s=>abaDaBuscaAdmin(validarBuscaAdmin(Object.fromEntries(new URLSearchParams(s))));
test("abas compartilháveis recarregam, inclusive fluxo programático de clínica",()=>{
 for(const a of ["dashboard","novas","clinicas","lixeira","planos","site","sistema","pagamentos","auditoria","crm-comercial","visualizacao-site","acessos-calculadoras","mensagens","pesquisas","bulario"]){
  assert.equal(abaDaBuscaAdmin(validarBuscaAdmin(buscaDaAbaAdmin(a))),a);
 }
 assert.equal(read("aba=paginas"),"site");
 assert.equal(read("aba=invalida"),"dashboard");
});
test("links legados e precedência são preservados",()=>{
 assert.equal(read("bulario=teste&aba=clinicas"),"bulario");
 assert.equal(read("comunicacao=pesquisas&aba=planos"),"pesquisas");
 assert.equal(read("visualizacao=calculadoras&aba=novas"),"acessos-calculadoras");
 assert.equal(read("gmail-crm=erro&gmail-etapa=navegador"),"crm-comercial");
 assert.equal(read("crm=consultar-campanha"),"crm-comercial");
 assert.equal(validarBuscaAdmin({"gmail-crm":"erro","gmail-etapa":"navegador"})["gmail-etapa"],"navegador");
 assert.equal(validarBuscaAdmin({"gmail-crm":"erro","gmail-etapa":"<script>"})["gmail-etapa"],undefined);
});

test("histórico CRM: ida, volta e retorno Gmail, inclusive remoção dos filtros",()=>{
 assert.deepEqual(["?aba=crm-comercial","?crm=campanhas","?crm=consultar-campanha","?gmail-crm=erro&gmail-etapa=navegador","?crm=consultar-campanha","?crm=campanhas","?aba=crm-comercial"].map(secaoCrmDaBusca),
  ["visao","campanhas","consultar-campanha","canais","consultar-campanha","campanhas","visao"]);
 assert.equal(secaoCrmDaBusca("?crm=campanhas&gmail-crm=continuar"),"canais");
 assert.equal(secaoCrmDaBusca("?crm=consultar-campanha&gmail-crm=erro"),"consultar-campanha");
});
