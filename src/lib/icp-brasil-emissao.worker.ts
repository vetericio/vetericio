import { assinarPdfComCofreA1, FalhaEmissaoA1, type IdentidadeA1 } from "./icp-brasil-local";
import type { EnvelopeA1 } from "./icp-brasil-envelope";
import type { VerificacaoA1 } from "./icp-brasil-verificacao";
import type { MaterialConfiancaA1 } from "./icp-brasil-confianca";
import wasmUrl from "@signature-kit/pdf-core/pdf-core.wasm?url";
type Pedido={pdf:ArrayBuffer;envelope:EnvelopeA1;senha:string;identidade:IdentidadeA1;material:MaterialConfiancaA1;verificacao?:VerificacaoA1};
self.addEventListener("message",async(e:MessageEvent<Pedido>)=>{
  const p=e.data;
  try{
    const r=await fetch(wasmUrl,{credentials:"same-origin"});
    if(!r.ok)throw Error();
    const moduloPdf=await WebAssembly.compile(await r.arrayBuffer());
    const pdf=await assinarPdfComCofreA1({...p,pdf:new Uint8Array(p.pdf),moduloPdf});
    const saida=Uint8Array.from(pdf).buffer;
    self.postMessage({ok:true,pdf:saida},{transfer:[saida]});
  }catch(falha){self.postMessage({ok:false,etapa:falha instanceof FalhaEmissaoA1?falha.etapa:"motor"});}
  finally{self.close();}
});
