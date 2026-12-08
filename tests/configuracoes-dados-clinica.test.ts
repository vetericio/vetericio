import assert from "node:assert/strict";
import test from "node:test";
import { contatosParaDocumento, selecionarDadosClinica, validarAjustesDadosClinica } from "../src/lib/dados-clinica-documentos.ts";

const rt = { clinicaAtiva: "clinica-a", adminGeral: false, podeEditarDocumentos: true };
const admin = { ...rt, adminGeral: true };
const membro = { ...rt, podeEditarDocumentos: false };
const novos = {
  endereco: " Rua Fictícia, 100 ", telefone: "3100000000", email: "clinica@example.com",
  razaoSocial: "Clínica Fictícia", cnpj: "FICTICIO", crmv: "CRMV-MG fictício", municipio: "Betim/MG",
};

test("RT pode alterar todos os campos de documentos, exceto o nome", () => {
  assert.deepEqual(validarAjustesDadosClinica(rt, "clinica-a", novos), { ...novos, endereco: "Rua Fictícia, 100" });
  assert.throws(() => validarAjustesDadosClinica(rt, "clinica-a", { ...novos, nome: "Nome" }), /Só o Admin Geral/);
  assert.throws(() => validarAjustesDadosClinica(rt, "clinica-a", { nome: "" }), /Só o Admin Geral/);
  assert.throws(() => validarAjustesDadosClinica(rt, "clinica-a", { email: "invalido" }), /e-mail válido/);
});

test("somente o administrador geral muda o nome, e somente na clínica ativa", () => {
  assert.deepEqual(validarAjustesDadosClinica(admin, "clinica-a", { nome: " Nome Fictício " }), { nome: "Nome Fictício" });
  assert.throws(() => validarAjustesDadosClinica(admin, "clinica-a", { nome: "  " }), /Informe o nome/);
  for (const perfil of [rt, admin]) {
    assert.throws(() => validarAjustesDadosClinica(perfil, "clinica-b", novos), /sua clínica ativa/);
  }
  assert.throws(() => validarAjustesDadosClinica(membro, "clinica-a", novos), /sua clínica ativa/);
});

test("o editor só aceita os campos de cadastro e os contatos vêm da identidade clínica", () => {
  assert.throws(() => validarAjustesDadosClinica(admin, "clinica-a", { plano: "Master" }));
  assert.throws(() => validarAjustesDadosClinica(rt, "clinica-a", { slug: "nova-url" }));
  const identidade = { ...novos, endereco: "Rua Fictícia, 100", nome: "Nome Fictício", logoUrl: "", site: "" };
  assert.equal(Object.keys(selecionarDadosClinica(identidade)).length, 8);
  assert.deepEqual(contatosParaDocumento(identidade), {
    endereco: "Rua Fictícia, 100", telefone: "3100000000", email: "clinica@example.com",
  });
  assert.deepEqual(contatosParaDocumento({endereco:"",telefone:"",email:""}), {endereco:"",telefone:"",email:""});
});
