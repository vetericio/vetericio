import { useEffect,useRef,useState } from "react";
import { AssinarDocumento } from "@/components/AssinarDocumento";
import { Dialog,DialogContent,DialogTitle,DialogDescription } from "@/components/ui/dialog";
import { ProtegidoPorSenha } from "@/components/ProtegidoPorSenha";
import { PaginasArquivoPdf } from "@/components/PaginasArquivoPdf";
import { tokenConfiguracoesClinica } from "@/lib/configuracoes-clinica-ui";
import { obterIdentidadeA1, consultarModoA1, carregarCofreA1, carregarConfiancaA1, registrarVerificacaoA1 } from "@/lib/documento-clinico.functions";
import type { IdentidadeA1, EtapaFalhaA1 } from "@/lib/icp-brasil-local";
import type { EnvelopeA1 } from "@/lib/icp-brasil-envelope";
import { gerarVerificacaoA1, cifrarPdfVerificacaoA1, A1_VERIFICACAO_PRAZO_DIAS } from "@/lib/icp-brasil-verificacao";
import { lerA1Sessao } from "@/lib/icp-brasil-sessao";
import { supabase } from "@/integrations/supabase/client";

type Pdf={bytes:Uint8Array;nome:string};
function mensagemFalhaA1(etapa?:EtapaFalhaA1|"motor"){
  switch(etapa){
    case "pdf":return "Este PDF não passou na conferência de segurança. Use o PDF original sem assinatura digital e sem conteúdo ativo.";
    case "senha":return "Não foi possível abrir o certificado com a senha informada. Confira a senha e tente novamente.";
    case "certificado":return "Não foi possível validar o certificado pessoal A1. Confira a validade e o CPF cadastrado.";
    case "confianca":return "Não foi possível confirmar a cadeia de confiança ou as listas de revogação. Nenhuma assinatura foi liberada.";
    case "assinatura":return "Não foi possível incorporar a assinatura a este PDF. O arquivo original permanece intacto.";
    case "verificacao":return "A assinatura não passou na verificação criptográfica final. Nenhum PDF assinado foi liberado.";
    default:return "O motor de assinatura não respondeu. Tente novamente em uma nova aba.";
  }
}
export function EmitirPdfIcp({identidade,clinicaId,pronto,documento,arquivoLocal,envelopeLocal,somenteA1=false,fluxoDireto=false,onAssinado}:{identidade:IdentidadeA1|null;clinicaId:string;pronto:boolean;documento?:Pdf;arquivoLocal?:File|null;envelopeLocal?:EnvelopeA1;somenteA1?:boolean;fluxoDireto?:boolean;onAssinado?:(pdf:Pdf)=>void|Promise<void>}){
  const [doc,setDoc]=useState<Pdf|null>(documento??null);
  const [imagem,setImagem]=useState<Pdf|null>(null);
  const [modo,setModo]=useState<"sem"|"com">(somenteA1||fluxoDireto?"com":"sem");
  const [aceite,setAceite]=useState(false),[ocupado,setOcupado]=useState(false),[erro,setErro]=useState("");
  const [senhaPreenchida,setSenhaPreenchida]=useState(false),[arquivoAssinado,setArquivoAssinado]=useState("");
  const senhaRef=useRef<HTMLInputElement>(null),workerRef=useRef<Worker|null>(null),versao=useRef(0),timer=useRef<number|null>(null);
  function limpar(){
    versao.current++;
    workerRef.current?.terminate();workerRef.current=null;
    if(timer.current!==null)window.clearTimeout(timer.current);timer.current=null;
    if(senhaRef.current)senhaRef.current.value="";setSenhaPreenchida(false);
  }
  useEffect(()=>{
    limpar();setImagem(null);setArquivoAssinado("");setDoc(documento??null);setAceite(false);setOcupado(false);setModo(somenteA1||fluxoDireto?"com":"sem");
    const {data}=supabase.auth.onAuthStateChange(ev=>{if(ev==="SIGNED_OUT"||ev==="USER_UPDATED"){limpar();setImagem(null);setArquivoAssinado("");setDoc(null);setAceite(false);setOcupado(false);}});
    return()=>{limpar();data.subscription.unsubscribe();};
  },[identidade?.userId,clinicaId,documento,somenteA1,fluxoDireto]);
  useEffect(()=>{limpar();setAceite(false);setOcupado(false);},[arquivoLocal,envelopeLocal]);
  useEffect(()=>{setAceite(false);if(senhaRef.current)senhaRef.current.value="";setSenhaPreenchida(false);},[modo,doc]);
  function baixar(bytes:Uint8Array,nome:string){
    const url=URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:"application/pdf"}));
    const a=document.createElement("a");a.href=url;a.download=nome;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
  }
  async function escolher(f:File|undefined){
    limpar();setImagem(null);setArquivoAssinado("");setDoc(null);setErro("");setAceite(false);setArquivoAssinado("");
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
    const v=++versao.current;setOcupado(true);setErro("");setArquivoAssinado("");
    try{
      const accessToken=await tokenConfiguracoesClinica();
      const atual=await obterIdentidadeA1({data:{accessToken,clinicaId}});
      if(v!==versao.current)return;
      if(atual.userId!==identidade.userId||atual.cpf!==identidade.cpf)throw Error();
      const [material,{default:WorkerAssina},modoAtual]=await Promise.all([
        carregarConfiancaA1({data:{accessToken,clinicaId}}),
        import("@/lib/icp-brasil-emissao.worker?worker"),
        consultarModoA1({data:{accessToken,clinicaId}})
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
      const verificacao=gerarVerificacaoA1(modoAtual.codigoCurto===true);const w=new WorkerAssina();workerRef.current=w;
      const concluir=async(ok:boolean,saida?:ArrayBuffer,etapa?:EtapaFalhaA1|"motor")=>{
        if(v!==versao.current)return;
        limpar();const geracao=versao.current;setAceite(false);
        try{
          if(ok&&saida){const pdf={bytes:new Uint8Array(saida),nome:doc.nome.replace(/\.pdf$/i,"")+"-assinado-A1.pdf"};const envelopePdf=await cifrarPdfVerificacaoA1(pdf.bytes,verificacao);if(geracao!==versao.current)return;const auth=await tokenConfiguracoesClinica();if(geracao!==versao.current)return;await registrarVerificacaoA1({data:{accessToken:auth,clinicaId,id:verificacao.id,prazoDias:verificacao.prazoDias,...envelopePdf}});if(geracao!==versao.current)return;await onAssinado?.(pdf);if(geracao===versao.current){baixar(pdf.bytes,pdf.nome);setArquivoAssinado(pdf.nome);}}
          else setErro(mensagemFalhaA1(etapa));
        }catch(e){if(geracao===versao.current)setErro(e instanceof Error?e.message:"Não foi possível confirmar o registro do PDF assinado.");}
        finally{if(geracao===versao.current)setOcupado(false);}
      };
      w.onmessage=(e:MessageEvent<{ok:boolean;pdf?:ArrayBuffer;etapa?:EtapaFalhaA1|"motor"}>)=>concluir(e.data.ok,e.data.pdf,e.data.etapa);
      w.onerror=()=>concluir(false);timer.current=window.setTimeout(()=>concluir(false),90_000);
      const pdf=Uint8Array.from(doc.bytes).buffer;
      w.postMessage({pdf,envelope,senha,identidade:atual,material,verificacao},[pdf]);
    }catch{
      if(v===versao.current){limpar();setOcupado(false);setErro("A assinatura não está disponível. O PDF original permanece intacto.");}
    }
  }
  if(fluxoDireto)return <section aria-label="Assinar PDF com A1" className="grid items-start gap-4 lg:grid-cols-2">
    {imagem&&<Dialog open onOpenChange={open=>{if(!open)setImagem(null);}}><DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto"><DialogTitle>Assinar com imagem</DialogTitle><DialogDescription>Adicione a imagem da assinatura e do carimbo. Não é uma assinatura digital ICP-Brasil.</DialogDescription><ProtegidoPorSenha area="assinar" titulo="Assinatura protegida"><AssinarDocumento documentoInicial={imagem}/></ProtegidoPorSenha></DialogContent></Dialog>}
    <div className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
      <h3 className="text-base font-semibold"><span className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground">1</span>Escolher PDF</h3>
      <label className="block rounded-lg border-2 border-dashed border-primary/30 bg-muted/20 p-4 text-sm font-medium">
        {doc?"Trocar o PDF":"Selecionar arquivo PDF"}
        <input type="file" accept=".pdf,application/pdf" disabled={ocupado} className="mt-3 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:font-medium file:text-primary-foreground" onChange={e=>void escolher(e.target.files?.[0])}/>
      </label>
      {doc?<><p role="status" className="break-all text-sm font-semibold text-primary">{doc.nome}</p>
        <div className="max-h-[440px] overflow-auto rounded-lg border p-2"><PaginasArquivoPdf key={doc.nome} bytes={doc.bytes} rotulo="PDF para conferência"/></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={ocupado} className="min-h-11 rounded-lg border px-3 text-sm font-semibold" onClick={()=>{limpar();setAceite(false);setImagem(doc);}}>Assinar com imagem</button>
          <button type="button" disabled={ocupado} className="min-h-11 rounded-lg border px-3 text-sm font-semibold" onClick={()=>baixar(doc.bytes,doc.nome)}>Sem assinatura</button>
        </div>
      </>:<p className="text-sm text-muted-foreground">Escolha o documento que deseja assinar (até 10 MB).</p>}
    </div>
    <div className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
      <h3 className="text-base font-semibold"><span className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground">2</span>Assinar com certificado A1</h3>
      <p role="status" className="rounded-lg bg-muted/40 p-3 text-sm">{pronto?"Certificado pronto para assinar.": "Cadastre seu certificado A1 acima para liberar a assinatura."}</p>
      <label className="block text-sm font-medium">Senha do certificado A1
        <input ref={senhaRef} type="password" autoComplete="off" maxLength={512} disabled={!pronto||!doc||ocupado} onChange={e=>setSenhaPreenchida(Boolean(e.currentTarget.value))} className="mt-1 block min-h-11 w-full rounded-lg border bg-background px-3 disabled:opacity-50"/>
      </label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={aceite} disabled={!pronto||!doc||ocupado} onChange={e=>setAceite(e.target.checked)}/>Revisei o documento e autorizo a assinatura em meu nome e a cópia cifrada acessível por código durante {A1_VERIFICACAO_PRAZO_DIAS} dias.</label>
      <button type="button" disabled={!doc||!aceite||!senhaPreenchida||ocupado||!pronto} onClick={()=>void assinar()} className="min-h-12 w-full rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{ocupado?"Assinando PDF. Aguarde...":"Assinar e baixar PDF"}</button>
      {arquivoAssinado&&<p role="status" className="break-all rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm font-medium text-primary">✓ PDF assinado: {arquivoAssinado}</p>}
      <p className="text-xs text-muted-foreground">O PDF assinado será baixado automaticamente. Guarde o original. O prazo do código não altera a validade do documento nem a guarda obrigatória. A senha não é armazenada. <a href="https://validar.iti.gov.br/" target="_blank" rel="noreferrer" className="underline">Validar no ITI</a>.</p>
    </div>
    {erro&&<p role="alert" className="text-sm text-destructive lg:col-span-2">{erro}</p>}
  </section>;
  return <section className="space-y-3 rounded-xl border bg-card p-4">
    <h3 className="font-semibold">{somenteA1?"Assinar com certificado A1":"Emitir PDF com ou sem assinatura digital"}</h3>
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
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={aceite} onChange={e=>setAceite(e.target.checked)}/>Revisei o documento e autorizo a assinatura em meu nome e a cópia cifrada acessível por código durante {A1_VERIFICACAO_PRAZO_DIAS} dias.</label>
        <button type="button" disabled={!doc||!aceite||ocupado||!pronto} onClick={()=>void assinar()} className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{ocupado?"Verificando e assinando":"Assinar e baixar PDF"}</button>
        <p className="text-xs text-muted-foreground">A cópia de verificação não substitui o arquivamento obrigatório do original nem altera os prazos legais do documento. Valide a assinatura no <a href="https://validar.iti.gov.br/" target="_blank" rel="noreferrer" className="underline">VALIDAR do ITI</a> quando necessário.</p>
      </div>
    }
    {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
  </section>;
}
