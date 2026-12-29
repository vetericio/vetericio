import { prepararCadastroA1Local, conferirCofreA1Local, type IdentidadeA1 } from "./icp-brasil-local";
import type { MaterialConfiancaA1 } from "./icp-brasil-confianca";
import type { EnvelopeA1 } from "./icp-brasil-envelope";
type Pedido = { modo: "cadastro"; bytes: ArrayBuffer; senha: string; identidade: IdentidadeA1; material: MaterialConfiancaA1 } |
  { modo: "abrir"; envelope: EnvelopeA1; senha: string; identidade: IdentidadeA1 };
self.addEventListener("message", async (event: MessageEvent<Pedido>) => {
  const p=event.data;
  try {
    if(p.modo==="cadastro"){
      if (!p.material) {new Uint8Array(p.bytes).fill(0);throw Error("Confianca indisponivel");}
      const resultado=await prepararCadastroA1Local(new Uint8Array(p.bytes),p.senha,p.identidade,p.material);
      self.postMessage({ok:true,...resultado});
    }else{
      const resumo=await conferirCofreA1Local(p.envelope,p.senha,p.identidade);
      self.postMessage({ok:true,resumo});
    }
  } catch {
    self.postMessage({ok:false});
  } finally { self.close(); }
});
