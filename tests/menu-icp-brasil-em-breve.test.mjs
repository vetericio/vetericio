import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const menu = readFileSync(new URL("../src/components/MenuLateral.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/routes/assinar.tsx", import.meta.url), "utf8");
const clinic = menu.slice(menu.indexOf('titulo: "Clínica veterinária"'), menu.indexOf('titulo: "Hotelzinho"'));
const signatures = menu.slice(menu.indexOf('titulo: "Assinaturas"'), menu.indexOf('titulo: "Módulo Fiscal"'));

test("Assinaturas é uma seção independente de Mais opções", () => {
  assert.match(signatures, /titulo: "Assinaturas"/);
  assert.doesNotMatch(clinic, /to: "\/assinar"/);
  assert.equal((menu.match(/rotulo: "Assinatura ICP-Brasil"/g)||[]).length,1);
  assert.equal((menu.match(/rotulo: "Assinatura e carimbo \(imagem\)"/g)||[]).length,1);
  const principal = /const ordemPrincipal = \[([^\]]+)\]/.exec(menu);
  assert.ok(principal);
  assert.doesNotMatch(principal[1], /Assinaturas/);
  assert.match(menu, /areasOpcionais = areas.filter\(\(area\) => !titulosPrincipais.has\(area.titulo\)\)/);
  assert.match(menu, /areasOpcionais.map\(renderArea\)/);
  assert.match(menu, /location.pathname === "\/assinar"\) setExpandido\("Assinaturas"\)/);
});
test("Dois caminhos com a mesma permissão, sem misturar imagem e ICP", () => {
  assert.match(signatures, /to: "\/assinar",\s*rotulo: "Assinatura ICP-Brasil",\s*permissao: "consultorio.receituario",\s*ancora: "icp-brasil-titulo"/);
  assert.match(signatures, /to: "\/assinar",\s*rotulo: "Assinatura e carimbo \(imagem\)",\s*permissao: "consultorio.receituario",\s*descricao: "Cadastrar e aplicar imagens"/);
  assert.match(menu,/hash=\{item\.ancora \|\| item\.abaHotel \|\| undefined\}/);
  assert.match(menu,/item\.to === "\/assinar"\s*\? location\.hash\.replace\(\/\^#\/, ""\) === \(item\.ancora \|\| ""\)/);
  assert.match(page,/hash==="icp-brasil-titulo"\?"cadastro":hash==="assinar-avulso-a1"\?"avulso":"imagem"/);
  assert.match(page,/modo==="cadastro"\?<CertificadoIcpBrasil key="cadastro" somenteCadastro\/>:modo==="avulso"\?<CertificadoIcpBrasil key="avulso" somenteEmissao[\s\S]*?<AssinarDocumento [^>]*\/>/);
  assert.match(readFileSync(new URL("../src/components/CertificadoIcpBrasil.tsx", import.meta.url), "utf8"), /id="icp-brasil-titulo"/);
});
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const card=read("src/components/CertificadoIcpBrasil.tsx");
const api=read("src/lib/documento-clinico.functions.ts"),vault=read("src/lib/icp-brasil-cofre.server.ts"),worker=read("src/lib/icp-brasil.worker.ts");
test("cofre autentica o titular, não usa arquivo ou senha no transporte",()=>{
  assert.match(api,/const userId=await autorizarProfissional\(admin,data.accessToken,data.clinicaId\)/);
  assert.match(api,/cofreA1Gravar = autenticacaoSchema.extend\(\{envelope:envelopeTransporte,substituir:z.boolean\(\)\}\).strict\(\)/);
  assert.match(card,/salvarCofreA1\(\{data:\{accessToken:auth,clinicaId,envelope,substituir\}\}\)/);
  assert.match(card,/w.postMessage\(\{modo:"cadastro",bytes,senha,identidade:atual,material\},\[bytes\]\)/);
  assert.match(worker,/prepararCadastroA1Local/);
  assert.doesNotMatch(card+worker,/localStorage|sessionStorage|indexedDB|console\./);
  assert.match(read("src/lib/icp-brasil-drive-oauth.server.ts"),/drive\.appdata/);
  assert.doesNotMatch(vault,/driveAccessToken|drive-kv\.server/);
  assert.match(vault,/spaces=appDataFolder/);
  assert.match(vault,/parents:\["appDataFolder"\]/);
  assert.doesNotMatch(vault,/permissions\?|-\/permissions|type:"anyone"|webViewLink|drivePath/);
  assert.match(vault,/ORICSE_A1_VAULT_KEY/);
  assert.match(vault,/additionalData:aad\(userId\)/);
  assert.match(card,/Sem assinatura digital/);assert.match(card,/Com assinatura digital A1/);
  assert.match(card,/Em homologação/);
});

test("fluxo simples: o certificado cifrado fica isolado na sessão do titular",async()=>{
  const ts=await import("typescript");
  const source=read("src/lib/icp-brasil-sessao.ts");
  assert.doesNotMatch(source,/localStorage|sessionStorage|indexedDB|fetch\(/);
  const memoria=new Map();globalThis.__a1Fixture={
    getItem:k=>memoria.get(k)??null,setItem:(k,v)=>memoria.set(k,v),removeItem:k=>memoria.delete(k)
  };
  const simulado=source
    .replace('import { oricseSession } from "@/lib/oricse-storage";','const oricseSession=globalThis.__a1Fixture;')
    .replace('import { validadeA1Ok, type EnvelopeA1 } from "@/lib/icp-brasil-envelope";','type EnvelopeA1={validade:string;cifrado:string};const validadeA1Ok=(v:string)=>Date.parse(v)>Date.now();');
  const {outputText}=ts.transpileModule(simulado,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
  const {lerA1Sessao,guardarA1Sessao,removerA1Sessao}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
  const antigo=globalThis.window;globalThis.window={};
  try{
    const envelope={validade:new Date(Date.now()+86400000).toISOString(),cifrado:"fixture-cifrada"};
    guardarA1Sessao("titular",envelope);
    assert.deepEqual(lerA1Sessao("titular")?.envelope,envelope);
    assert.equal(lerA1Sessao("outro"),null);
    removerA1Sessao("titular");assert.equal(lerA1Sessao("titular"),null);
    assert.throws(()=>guardarA1Sessao("titular",{...envelope,validade:"2020-01-01"}));
    assert.equal(memoria.size,0);
  }finally{if(antigo===undefined)delete globalThis.window;else globalThis.window=antigo;delete globalThis.__a1Fixture;}
});
test("três escolhas de emissão nas fichas com PDF final e proteção",()=>{
  for(const p of ["src/components/ModelosClinicosAtendimento.tsx","src/components/animal/DocumentoPreventivo.tsx","src/components/Receituario.tsx"]){
    const s=read(p);for(const rotulo of ["Assinar com imagem","Assinar com certificado A1","Sem assinatura"])assert.ok(s.includes(rotulo),p+" "+rotulo);
    assert.match(s,/documentoInicial=/);assert.match(s,/ProtegidoPorSenha area="assinar"/);
  }
  const receita=read("src/components/Receituario.tsx");
  assert.match(receita,/if\(semAssinatura\).*Nenhum registro de emissão foi criado/);
  assert.match(receita,/pdfAssinado \?\? documento\.output/);
  assert.match(receita,/await registrarReceita\(\{\.\.\.fluxo\.receita,nome:pdf\.nome\},sessao\.session\.access_token,base64\)/);
  assert.match(read("src/components/EmitirPdfIcp.tsx"),/await onAssinado\?\.\(pdf\)/);
  assert.match(read("src/components/AssinarDocumento.tsx"),/PREVIA-SEM-VALIDADE/);
});

test("assinador independente separa PDF de senha e não exige trocar modo",()=>{
  const emissor=read("src/components/EmitirPdfIcp.tsx");
  const direto=emissor.slice(emissor.indexOf("if(fluxoDireto)return"),emissor.indexOf('  return <section className="space-y-3'));
  assert.match(card,/envelopeLocal=\{certSessao\?\.envelope\} fluxoDireto/);
  assert.match(direto,/Escolher PDF[\s\S]*<SelecionarArquivo[\s\S]*Assinar com certificado A1[\s\S]*type="password"/);
  assert.match(direto,/disabled=\{!doc\|\|!aceite\|\|!senhaPreenchida\|\|ocupado\|\|!pronto\}/);
  assert.match(direto,/PDF assinado: \{arquivoAssinado\}/);
  assert.doesNotMatch(direto,/setModo|Em homologação/);
  assert.match(emissor,/somenteA1\|\|fluxoDireto\?"com":"sem"/);
  assert.match(emissor,/useEffect\(\(\)=>\{limpar\(\);setAceite\(false\);setOcupado\(false\);\},\[arquivoLocal,envelopeLocal\]\)/);
});

test("três formas nos documentos personalizados, relatórios e assinadores independentes",()=>{
  for(const p of ["src/routes/termos.tsx","src/routes/registros.tsx","src/routes/plantoes.tsx"]){
    const s=read(p);for(const rotulo of ["Assinar com imagem","Assinar com certificado A1","Sem assinatura"])assert.ok(s.includes(rotulo),p+" "+rotulo);
    assert.match(s,/AssinaturaPdfModal/);
    assert.match(s,/pode\("consultorio.receituario"\)/);
  }
  const modal=read("src/components/AssinaturaPdfModal.tsx");
  assert.match(modal,/clinicaId !== escolha.clinicaId/);
  assert.match(modal,/usuarioId !== escolha.usuarioId/);
  assert.match(modal,/ProtegidoPorSenha area="assinar"/);
  assert.match(modal,/EscolherEmissaoIcp/);
  assert.match(read("src/lib/pdf.ts"),/semAssinatura \|\| opcoes\?\.retornarBytes \? \{ assinatura: null, carimbo: null \}/);
  assert.match(read("src/routes/plantoes.tsx"),/semAssinatura:true,visualizar: true/);
  assert.match(read("src/components/PreparacaoTermosClinicos.tsx"),/demonstrativo: true/);
  assert.match(read("src/components/Receituario.tsx"),/fluxoDireto&&\(tipoReceita!=="normal"\|\|edicaoId\|\|edicao\)/);
  const assinatura=read("src/components/AssinarDocumento.tsx");
  assert.match(assinatura,/carregarPdfSemAssinatura\(bytes\)/);
  assert.match(assinatura,/aoEscolherA1&&doc\?\.bytes/);
  assert.match(assinatura,/itens.length>0/);
});

test("hub de assinaturas: três ações separadas; cadastro no cofre não solicita senha após salvar",()=>{
  for(const titulo of ["Inserir certificado A1","Assinar documento avulso com A1","Assinar com imagem e carimbo"])assert.ok(page.includes(titulo));
  assert.match(card,/\{usaArquivo&&<><label[^>]*>Senha do certificado \(somente para conferir a titularidade\)/);
  assert.match(card,/confirmado.cadastrado\|\|!confirmado.valido\|\|confirmado.validade!==resultado.validade/);
  assert.match(card,/somenteEmissao/);
  assert.doesNotMatch(card,/carregarCofreA1\(/);
});

test("o titular vê validade e detalhes da certificadora, sem senha ou chave privada",()=>{
 assert.match(card,/Empresa \/ organização emissora/);
 assert.match(card,/Impressão digital SHA-256/);
 assert.match(card,/aria-expanded=\{mostrarDetalhes\}/);
 assert.doesNotMatch(card,/privateKeyPem|certPem/);
});

test("seletor explícito de arquivos em português e nome selecionado",()=>{
 const seletor=read("src/components/SelecionarArquivo.tsx");
 assert.match(seletor,/type="file"[^>]*hidden/);
 assert.match(seletor,/Selecionar arquivo/);assert.match(seletor,/Nenhum arquivo selecionado/);
 assert.match(seletor,/ref.current.click\(\)/);
 assert.match(card,/<SelecionarArquivo/);
 assert.match(read("src/components/EmitirPdfIcp.tsx"),/<SelecionarArquivo/);
});
