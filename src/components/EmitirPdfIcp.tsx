import { useEffect,useRef,useState } from "react";
import { PaginasArquivoPdf } from "@/components/PaginasArquivoPdf";
import { tokenConfiguracoesClinica } from "@/lib/configuracoes-clinica-ui";
import { obterIdentidadeA1, carregarCofreA1, carregarConfiancaA1 } from "@/lib/documento-clinico.functions";
import type { IdentidadeA1 } from "@/lib/icp-brasil-local";
import type { EnvelopeA1 } from "@/lib/icp-brasil-envelope";
import { lerA1Sessao } from "@/lib/icp-brasil-sessao";
import { supabase } from "@/integrations/supabase/client";

type Pdf={bytes:Uint8Array;nome:string};
export function EmitirPdfIcp({identidade,clinicaId,pronto,documento,arquivoLocal,envelopeLocal,somenteA1=false,onAssinado}:{identidade:IdentidadeA1|null;clinicaId:string;pronto:boolean;documento?:Pdf;arquivoLocal?:File|null;envelopeLocal?:EnvelopeA1;somenteA1?:boolean;onAssinado?:(pdf:Pdf)=>void|Promise<void>}){
  const [doc,setDoc]=useState<Pdf|null>(documento??null);
  const [modo,setModo]=useState<"sem"|"com">(somenteA1?"com":"sem");
  const [aceite,setAceite]=useState(false),[ocupado,setOcupado]=useState(false),[erro,setErro]=useState("");
  const senhaRef=useRef<HTMLInputElement>(null),workerRef=useRef<Worker|null>(null),versao=useRef(0),timer=useRef<number|null>(null);
  function limpar(){
    versao.current++;
    workerRef.current?.terminate();workerRef.current=null;
    if(timer.current!==null)window.clearTimeout(timer.current);timer.current=null;
    if(senhaRef.current)senhaRef.current.value="";
  }
  useEffect(()=>{
    limpar();setDoc(documento??null);setAceite(false);setOcupado(false);setModo(somenteA1?"com":"sem");
    const {data}=supabase.auth.onAuthStateChange(ev=>{if(ev==="SIGNED_OUT"||ev==="USER_UPDATED"){limpar();setDoc(null);setAceite(false);setOcupado(false);}});
    return()=>{limpar();data.subscription.unsubscribe();};
  },[identidade?.userId,clinicaId,documento,arquivoLocal,envelopeLocal,somenteA1]);
  useEffect(()=>{setAceite(false);if(senhaRef.current)senhaRef.current.value="";},[modo,doc]);
  function baixar(bytes:Uint8Array,nome:string){
    const url=URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:"application/pdf"}));
    const a=document.createElement("a");a.href=url;a.download=nome;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
  }
  async function escolher(f:File|undefined){
    limpar();setDoc(null);setErro("");setAceite(false);
    if(!f)return;
    if(!/\.pdf$/i.test(f.name)||f.size>10*1024*1024||f.size<5){setErro("Selecione um PDF de até 10 MB.");return;}
    if(/^PREVIA-SEM-VALIDADE/i.test(f.name)){setErro("Prévia demonstrativa não pode ser emitida como documento assinado.");return;}
    const v=versao.current;const bytes=new Uint8Array(await f.arrayBuffer());
    if(v!==versao.current)return;
    if(String.fromCharCode(...bytes.subarray(0,5))!=="%PDF-"){setErro("Arquivo PDF inválido.");return;}
    setDoc({bytes,nome:f.name.replace(/[^a-zA-Z0-9_.-]/g,"_")});
  }
  async function assinar(){
    if(!pronto||!identidade||!doc||!aceite||!senhaRef.current?.value||ocupado||modo!=="com")return;
    if(/^PREVIA-SEM-VALIDADE/i.test(doc.nome)){setErro("Prévia demonstrativa não pode ser assinada.");return;}
    const senha=senhaRef.current.value;senhaRef.current.value="";
    const v=++versao.current;setOcupado(true);setErro("");
    try{
      const accessToken=await tokenConfiguracoesClinica();
      const atual=await obterIdentidadeA1({data:{accessToken,clinicaId}});
      if(v!==versao.current)return;
      if(atual.userId!==identidade.userId||atual.cpf!==identidade.cpf)throw Error();
      const [material,{default:WorkerAssina}]=await Promise.all([
        carregarConfiancaA1({data:{accessToken,clinicaId}}),
        import("@/lib/icp-brasil-emissao.worker?worker")
      ]);
      if(v!==versao.current)return;
      let envelope:import("@/lib/icp-brasil-envelope").EnvelopeA1;
      if(envelopeLocal){const salvo=lerA1Sessao(atual.userId);if(!salvo||salvo.envelope.cifrado!==envelopeLocal.cifrado)throw Error("Certificado removido ou vencido.");envelope=salvo.envelope;}
      else if(arquivoLocal){
        const {default:WorkerCadastro}=await import("@/lib/icp-brasil.worker?worker");
        if(v!==versao.current)return;
        const bytes=await arquivoLocal.arrayBuffer();
        if(v!==versao.current){new Uint8Array(bytes).fill(0);return;}
        const cadastro=new WorkerCadastro();workerRef.current=cadastro;
        envelope=await new Promise<import("@/lib/icp-brasil-envelope").EnvelopeA1>((resolve,reject)=>{
          const finish=()=>{cadastro.terminate();if(workerRef.current===cadastro)workerRef.current=null;if(timer.current!==null)window.clearTimeout(timer.current);timer.current=null;};
          cadastro.onmessage=(ev:MessageEvent<{ok:boolean;envelope?:import("@/lib/icp-brasil-envelope").EnvelopeA1}>)=>{finish();if(ev.data.ok&&ev.data.envelope)resolve(ev.data.envelope);else reject(Error("Certificado nao conferido"));};
          cadastro.onerror=()=>{finish();reject(Error("Certificado nao conferido"));};
          timer.current=window.setTimeout(()=>{finish();reject(Error("Tempo de verificacao excedido"));},90_000);
          cadastro.postMessage({modo:"cadastro",bytes,senha,identidade:atual,material},[bytes]);
        });
      }else envelope=await carregarCofreA1({data:{accessToken,clinicaId}});
      if(v!==versao.current)return;
      const w=new WorkerAssina();workerRef.current=w;
      const concluir=async(ok:boolean,saida?:ArrayBuffer)=>{
        if(v!==versao.current)return;
        limpar();const geracao=versao.current;setAceite(false);
        try{
          if(ok&&saida){const pdf={bytes:new Uint8Array(saida),nome:doc.nome.replace(/\.pdf$/i,"")+"-assinado-A1.pdf"};await onAssinado?.(pdf);if(geracao===versao.current)baixar(pdf.bytes,pdf.nome);}
          else setErro("A assinatura não foi confirmada. Confira a senha, o certificado, a cadeia e as listas de revogação.");
        }catch(e){if(geracao===versao.current)setErro(e instanceof Error?e.message:"Não foi possível confirmar o registro do PDF assinado.");}
        finally{if(geracao===versao.current)setOcupado(false);}
      };
      w.onmessage=(e:MessageEvent<{ok:boolean;pdf?:ArrayBuffer}>)=>concluir(e.data.ok,e.data.pdf);
      w.onerror=()=>concluir(false);timer.current=window.setTimeout(()=>concluir(false),90_000);
      const pdf=Uint8Array.from(doc.bytes).buffer;
      w.postMessage({pdf,envelope,senha,identidade:atual,material},[pdf]);
    }catch{
      if(v===versao.current){limpar();setOcupado(false);setErro("A assinatura não está disponível. O PDF original permanece intacto.");}
    }
  }
  return <section className="space-y-3 rounded-xl border bg-card p-4">
    <h3 className="font-semibold">{somenteA1?"Assinar com A1":"Emitir PDF com ou sem assinatura digital"}</h3>
    <p className="text-sm text-muted-foreground">Escolha o modo de emissão. A assinatura A1 é pessoal e não substitui a assinatura do tutor quando exigida.</p>
    {!documento&&<label className="block text-sm font-medium">PDF final do documento<input type="file" accept=".pdf,application/pdf" disabled={ocupado} className="mt-2 block text-sm" onChange={e=>void escolher(e.target.files?.[0])}/></label>}
    {!somenteA1&&<div className="grid gap-2 sm:grid-cols-2">
      <button type="button" disabled={ocupado} aria-pressed={modo==="sem"} className={"rounded-lg border p-3 text-left text-sm "+(modo==="sem"?"border-primary bg-primary/10":"")} onClick={()=>setModo("sem")}>Sem nova assinatura digital</button>
      <button type="button" disabled={!pronto||ocupado} aria-pressed={modo==="com"} className={"rounded-lg border p-3 text-left text-sm disabled:opacity-50 "+(modo==="com"?"border-primary bg-primary/10":"")} onClick={()=>setModo("com")}>Com assinatura A1{!pronto&&<span className="block text-xs">Em homologação</span>}</button>
    </div>}
    {doc&&<PaginasArquivoPdf bytes={doc.bytes} rotulo="PDF para conferência"/>}
    {modo==="sem"?<button type="button" disabled={!doc||ocupado} className="rounded-lg border px-4 py-3 text-sm disabled:opacity-50" onClick={()=>doc&&baixar(doc.bytes,doc.nome)}>Baixar PDF original</button>:
      <div className="space-y-2">
        <label className="block text-sm font-medium">Senha do A1<input ref={senhaRef} type="password" autoComplete="off" maxLength={512} className="mt-1 block min-h-11 w-full rounded border bg-background px-3"/></label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={aceite} onChange={e=>setAceite(e.target.checked)}/>Revisei todas as páginas e autorizo somente esta assinatura, em meu nome.</label>
        <button type="button" disabled={!doc||!aceite||ocupado||!pronto} onClick={()=>void assinar()} className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{ocupado?"Verificando e assinando":"Assinar e baixar PDF"}</button>
        <p className="text-xs text-muted-foreground">O arquivo não será enviado ao portal do tutor nem arquivado automaticamente. Valide a assinatura no <a href="https://validar.iti.gov.br/" target="_blank" rel="noreferrer" className="underline">VALIDAR do ITI</a> quando necessário.</p>
      </div>
    }
    {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
  </section>;
}
