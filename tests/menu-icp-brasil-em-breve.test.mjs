import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const menu=read("src/components/MenuLateral.tsx"),page=read("src/routes/assinar.tsx"),card=read("src/components/CertificadoIcpBrasil.tsx");
const api=read("src/lib/documento-clinico.functions.ts"),vault=read("src/lib/icp-brasil-cofre.server.ts"),worker=read("src/lib/icp-brasil.worker.ts");
test("ICP-Brasil abre conferência protegida e o Bulário permanece Em breve",()=>{
  const clinic=menu.slice(menu.indexOf('titulo: "Clínica veterinária"'),menu.indexOf('titulo: "Hotelzinho"'));
  assert.match(clinic,/to: "\/assinar",\s*rotulo: "Assinatura ICP-Brasil",\s*permissao: "consultorio.receituario"/);
  assert.match(page,/<ProtegidoPorSenha area="assinar"[\s\S]*?<CertificadoIcpBrasil \/>[\s\S]*?<AssinarDocumento \/>[\s\S]*?<\/ProtegidoPorSenha>/);
  assert.match(page,/demoAlvorada\) return/);
});
test("cofre autentica o titular, não usa arquivo ou senha no transporte",()=>{
  assert.match(api,/const userId=await autorizarProfissional\(admin,data.accessToken,data.clinicaId\)/);
  assert.match(api,/cofreA1Gravar = autenticacaoSchema.extend\(\{envelope:envelopeTransporte,substituir:z.boolean\(\)\}\).strict\(\)/);
  assert.match(card,/salvarCofreA1\(\{data:\{accessToken:auth,clinicaId,envelope,substituir\}\}\)/);
  assert.match(card,/w.postMessage\(\{modo:"cadastro",bytes,senha,identidade:atual\},\[bytes\]\)/);
  assert.match(worker,/prepararCadastroA1Local/);
  assert.doesNotMatch(card+worker,/localStorage|sessionStorage|indexedDB|console\./);
  assert.match(vault,/drive\.appdata/);
  assert.match(vault,/spaces=appDataFolder/);
  assert.match(vault,/parents:\["appDataFolder"\]/);
  assert.doesNotMatch(vault,/permissions\?|-\/permissions|type:"anyone"|webViewLink|drivePath/);
  assert.match(vault,/ORICSE_A1_VAULT_KEY/);
  assert.match(vault,/additionalData:aad\(userId\)/);
  assert.match(card,/Sem assinatura digital/);assert.match(card,/Com assinatura digital A1/);
  assert.match(card,/Em homologação/);
});
