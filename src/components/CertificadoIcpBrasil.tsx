import { useEffect, useRef, useState } from "react";
import { ShieldCheck, FileKey2 } from "lucide-react";
import { usePermissoes } from "@/hooks/usePermissoes";
import { tokenConfiguracoesClinica } from "@/lib/configuracoes-clinica-ui";
import { obterIdentidadeA1, carregarConfiancaA1, consultarModoA1, consultarCofreA1, salvarCofreA1, excluirCofreA1 } from "@/lib/documento-clinico.functions";
import { supabase } from "@/integrations/supabase/client";
import type { IdentidadeA1, ResumoA1 } from "@/lib/icp-brasil-local";
import type { EnvelopeA1, DetalhesA1 } from "@/lib/icp-brasil-envelope";
import { EmitirPdfIcp } from "@/components/EmitirPdfIcp";
import { SelecionarArquivo } from "@/components/SelecionarArquivo";
import { guardarA1Sessao, lerA1Sessao, removerA1Sessao } from "@/lib/icp-brasil-sessao";

function PainelDetalhesA1({detalhes}:{detalhes:DetalhesA1|null|undefined}){
  if(!detalhes)return <p className="text-sm text-muted-foreground">Os dados completos não foram registrados na versão anterior. Use Substituir para conferir o certificado novamente.</p>;
  const dt=(v:string)=>new Date(v).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
  const itens=[["Titular",detalhes.titular],["CPF final",detalhes.cpfFinal],["Registro profissional",detalhes.crmv],["Tipo","e-CPF A1"],["Autoridade certificadora",detalhes.emissor],["Empresa / organização emissora",detalhes.organizacao],["País da emissão",detalhes.pais],["Número de série",detalhes.serial],["Válido desde",dt(detalhes.inicio)],["Vencimento",dt(detalhes.fim)],["Algoritmo da chave pública",detalhes.algoritmoChave],["Algoritmo do certificado",detalhes.algoritmoCertificado],["Políticas do certificado",detalhes.politicas.join(", ")],["Impressão digital SHA-256",detalhes.fingerprintSha256]];
  return <div className="mt-2 rounded-xl border bg-muted/20 p-3"><h3 className="mb-2 font-semibold">Dados do certificado</h3><dl className="grid gap-2 sm:grid-cols-2">{itens.map(([k,v])=><div key={k} className="min-w-0"><dt className="text-xs font-medium text-muted-foreground">{k}</dt><dd className="break-all text-sm">{v||"Não informado no certificado"}</dd></div>)}</dl><p className="mt-3 text-xs text-muted-foreground">Cada assinatura verifica novamente o certificado, o titular, a validade e a revogação. A senha e a chave privada não são exibidas.</p></div>;
}
const LIMITE_ARQUIVO = 2 * 1024 * 1024;
type EstadoCofre="consultando"|"indisponivel"|"restrito"|"local"|"vazio"|"cadastrado";
export function CertificadoIcpBrasil({somenteCadastro=false,somenteEmissao=false,aoCadastrar,aoAbrirCadastro}: {somenteCadastro?:boolean;somenteEmissao?:boolean;aoCadastrar?:()=>void;aoAbrirCadastro?:()=>void}={}) {
  const { clinicaId, usuarioId, carregando } = usePermissoes();
  const [identidade, setIdentidade] = useState<IdentidadeA1 | null>(null);
  const [cofre,setCofre]=useState<EstadoCofre>("consultando");
  const [assinaturaDisponivel,setAssinaturaDisponivel]=useState(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [resumo, setResumo] = useState<ResumoA1 | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aceite, setAceite] = useState(false);
  const [senhaPreenchida,setSenhaPreenchida]=useState(false);
  const [substituir,setSubstituir]=useState(false);
  const [tentativa,setTentativa]=useState(0);
  const senhaRef = useRef<HTMLInputElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const timerRef = useRef<number | null>(null);
  const geracao = useRef(0);
  const [certSessao,setCertSessao]=useState<ReturnType<typeof lerA1Sessao>>(null);
  const [mostrarDetalhes,setMostrarDetalhes]=useState(false);
  const [detalhesCofre,setDetalhesCofre]=useState<DetalhesA1|null>(null);
  const [validadeCofre,setValidadeCofre]=useState<string|null>(null);
  const certificadoCofreValido=!!validadeCofre&&Date.parse(validadeCofre)>Date.now();
  const usaArquivo=cofre==="vazio"||substituir||(cofre==="local"&&!certSessao);

  function limparWorker() {
    workerRef.current?.terminate();
    workerRef.current = null;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }
  function limparArquivo() {
    geracao.current++;
    limparWorker();
    if (senhaRef.current) senhaRef.current.value = "";setSenhaPreenchida(false);
    if (arquivoRef.current) arquivoRef.current.value = "";
    setArquivo(null); setResumo(null); setAceite(false); setOcupado(false); setSubstituir(false);setMostrarDetalhes(false);
  }
  useEffect(() => {
    let ativo = true;
    limparArquivo(); setIdentidade(null); setCertSessao(null);setValidadeCofre(null);setDetalhesCofre(null);setAssinaturaDisponivel(false); setErro("");setCofre("consultando");
    if (!carregando && clinicaId && usuarioId) {
      void (async()=>{
        const accessToken=await tokenConfiguracoesClinica();
        const modo=await consultarModoA1({data:{accessToken,clinicaId}});
        if(!ativo)return;
        if(modo.modo==="restrito"){setCofre("restrito");return;}
        const d=await obterIdentidadeA1({data:{accessToken,clinicaId}});
        if(!ativo||d.userId!==usuarioId)return;
        setIdentidade(d);
        if(modo.modo==="local"){setCertSessao(lerA1Sessao(d.userId));setCofre("local");return;}
        const status=await consultarCofreA1({data:{accessToken,clinicaId}});
        if(ativo){setCofre(status.cadastrado?"cadastrado":"vazio");setAssinaturaDisponivel(status.assinaturaDisponivel);setValidadeCofre(status.validade);setDetalhesCofre(status.detalhes);}
      })().catch(() => {
        if (ativo) {setCofre("indisponivel");setErro("Não foi possível confirmar o cadastro profissional ou o cofre. Nenhum certificado foi recebido.");}
      });
    }
    const { data } = supabase.auth.onAuthStateChange(evento => {
      if (evento === "SIGNED_OUT" || evento === "USER_UPDATED") {
        ativo = false; removerA1Sessao(usuarioId);limparArquivo();setCertSessao(null);setValidadeCofre(null);setDetalhesCofre(null); setIdentidade(null);setCofre("indisponivel");
      }
    });
    return () => { ativo = false; geracao.current++; limparWorker(); data.subscription.unsubscribe(); };
  }, [clinicaId, usuarioId, carregando,tentativa]);

  async function conferir() {
    if (!identidade || !aceite || ocupado || !senhaRef.current?.value || !usaArquivo || !arquivo ||
        (usaArquivo && !arquivo) || !["vazio","cadastrado","local"].includes(cofre)) return;
    const senha = senhaRef.current.value; senhaRef.current.value = "";setSenhaPreenchida(false);
    const versao = ++geracao.current;
    setOcupado(true); setResumo(null); setErro("");
    try {
      const accessToken = await tokenConfiguracoesClinica();
      const atual = await obterIdentidadeA1({ data: { accessToken, clinicaId } });
      if (versao !== geracao.current) return;
      if (atual.userId !== identidade.userId || atual.cpf !== identidade.cpf) throw new Error("Perfil alterado");
      const { default: WorkerA1 } = await import("@/lib/icp-brasil.worker?worker");
      if (versao !== geracao.current) return;
      const w = new WorkerA1(); workerRef.current=w;
      const falha=()=>{if(versao!==geracao.current)return;limparWorker();setOcupado(false);setErro("Não foi possível conferir o certificado. Confira o arquivo, a senha e seu CPF cadastrado.");};
      w.onmessage = (e: MessageEvent<{ok:boolean;resumo?:ResumoA1;envelope?:EnvelopeA1}>) => {
        if(versao!==geracao.current)return;
        limparWorker();
        if(!e.data.ok||!e.data.resumo){falha();return;}
        const resultado=e.data.resumo;
        if(usaArquivo){
          if(!e.data.envelope){falha();return;}
          // Único upload: envelope AES-GCM, jamais o PKCS#12 ou a senha.
          const envelope=e.data.envelope;
          if(cofre==="local"){
            try {
              guardarA1Sessao(identidade.userId,envelope);
              limparArquivo();setCertSessao(lerA1Sessao(identidade.userId));setResumo(resultado);setErro("");aoCadastrar?.();
            }catch{setOcupado(false);setErro("Não foi possível salvar o certificado nesta sessão.");}
            return;
          }
          void(async()=>{
            const auth=await tokenConfiguracoesClinica();
            if(versao!==geracao.current)return;
            const salvo=await salvarCofreA1({data:{accessToken:auth,clinicaId,envelope,substituir}});
            if(versao!==geracao.current)return;
            if(!salvo.cadastrado)throw Error("Cadastro não confirmado");
            const confirmado=await consultarCofreA1({data:{accessToken:auth,clinicaId}});
            if(versao!==geracao.current)return;
            if(!confirmado.cadastrado||!confirmado.valido||confirmado.validade!==resultado.validade)throw Error("Cadastro não confirmado");
            limparArquivo();setCofre("cadastrado");setValidadeCofre(confirmado.validade);setDetalhesCofre(confirmado.detalhes);setAssinaturaDisponivel(confirmado.assinaturaDisponivel);setResumo(resultado);setErro("");aoCadastrar?.();
          })().catch(()=>{if(versao===geracao.current){setOcupado(false);setErro("O cofre não confirmou o cadastro. Confira novamente antes de substituir o arquivo.");}});
        }else{limparArquivo();setResumo(resultado);}
      };
      w.onerror=falha;timerRef.current=window.setTimeout(falha,90_000);
      if(usaArquivo && arquivo){
        const material=await carregarConfiancaA1({data:{accessToken,clinicaId}});
        if(versao!==geracao.current)return;
        const bytes=await arquivo.arrayBuffer();
        if(versao!==geracao.current){new Uint8Array(bytes).fill(0);return;}
        w.postMessage({modo:"cadastro",bytes,senha,identidade:atual,material},[bytes]);
      }
    } catch {
      if (versao !== geracao.current) return;
      limparArquivo();
      setErro("Não foi possível conferir o certificado. Nenhuma senha foi armazenada.");
    }
  }
  async function excluir(){
    if(!identidade||ocupado||cofre!=="cadastrado"||!window.confirm("Remover a cópia criptografada do seu certificado da ORICSE? Isso não revoga o certificado nem exclui sua cópia original."))return;
    const versao=++geracao.current;setOcupado(true);
    try{
      const accessToken=await tokenConfiguracoesClinica();
      if(versao!==geracao.current)return;
      await excluirCofreA1({data:{accessToken,clinicaId}});
      if(versao!==geracao.current)return;
      limparArquivo();setCofre("vazio");setValidadeCofre(null);setDetalhesCofre(null);setErro("");
    }catch{if(versao===geracao.current){setErro("Não foi possível remover a cópia. Tente novamente.");setOcupado(false);}}
  }

  if(cofre==="restrito")return <section aria-labelledby="icp-brasil-titulo" className="mx-auto mb-4 max-w-5xl rounded-xl border bg-card p-4"><h2 id="icp-brasil-titulo" className="font-semibold">Assinatura ICP-Brasil</h2><p className="text-sm text-muted-foreground">Em breve. Disponibilidade geral apos homologacao.</p></section>;
  if(somenteEmissao){
    const pronto=cofre==="local"?!!certSessao:cofre==="cadastrado"&&assinaturaDisponivel&&certificadoCofreValido;
    return <section className="mx-auto max-w-5xl space-y-3">
      {!pronto&&<div className="rounded-lg border p-3 text-sm"><p>{cofre==="consultando"?"Conferindo seu certificado…":cofre==="indisponivel"?"Não foi possível acessar o certificado.":"Cadastre seu certificado antes de assinar."}</p>{cofre!=="consultando"&&<button type="button" className="mt-2 rounded-lg border px-3 py-2 font-semibold" onClick={aoAbrirCadastro}>Inserir certificado A1</button>}</div>}
      <EmitirPdfIcp identidade={identidade} clinicaId={clinicaId} pronto={pronto} envelopeLocal={cofre==="local"?certSessao?.envelope:undefined} fluxoDireto/>
    </section>;
  }
  if(cofre==="local"&&identidade)return <section aria-labelledby="icp-brasil-titulo" className="mx-auto mb-4 max-w-5xl space-y-4 rounded-xl border bg-card p-4 sm:p-5">
    <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary"/><h2 id="icp-brasil-titulo" className="font-semibold">Assinatura ICP-Brasil</h2></div>
    <p className="text-sm">Titular: {identidade.nome} • {identidade.crmv}.</p>
    <p className="text-sm text-muted-foreground">Selecione seu certificado e informe a senha apenas para confirmar que ele pertence a você. Nesta modalidade, fica disponível somente durante a sessão.</p>
    {certSessao&&!substituir?<div className="rounded-lg border border-primary/30 p-3 text-sm">
      <strong className="text-primary">✓ Certificado salvo nesta sessão</strong><p>Validade: {new Date(certSessao.validade).toLocaleDateString("pt-BR")}</p>
      <button type="button" className="mt-2 rounded border px-3 py-2" onClick={()=>{removerA1Sessao(identidade.userId);limparArquivo();setCertSessao(null);}}>Remover desta sessão</button>
      <button type="button" aria-expanded={mostrarDetalhes} className="ml-2 mt-2 rounded border px-3 py-2" onClick={()=>setMostrarDetalhes(v=>!v)}>Detalhes</button>
      {mostrarDetalhes&&<PainelDetalhesA1 detalhes={certSessao.envelope.detalhes}/>}
    </div>:<div className="space-y-3 rounded-lg border p-3">
      <h3 className="font-semibold">Cadastrar certificado A1</h3><div className="text-sm font-medium">Certificado pessoal (.pfx ou .p12)
      <SelecionarArquivo inputRef={arquivoRef} accept=".pfx,.p12" rotulo="Selecionar certificado A1" nome={arquivo?.name} disabled={ocupado} onSelecionar={f=>{setErro("");setAceite(false);if(!f||! /\.(pfx|p12)$/i.test(f.name)||!f.size||f.size>LIMITE_ARQUIVO){setArquivo(null);if(f)setErro("Selecione um certificado A1 de até 2 MB.");}else setArquivo(f);}}/></div>
      <label className="block text-sm font-medium">Senha do certificado<input ref={senhaRef} type="password" autoComplete="off" maxLength={512} onChange={e=>setSenhaPreenchida(Boolean(e.currentTarget.value))} disabled={!arquivo||ocupado} className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"/></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={aceite} disabled={!arquivo||ocupado} onChange={e=>setAceite(e.target.checked)}/>Sou o titular e autorizo guardar a cópia cifrada somente nesta sessão.</label>
      <button type="button" disabled={!arquivo||!aceite||!senhaPreenchida||ocupado} onClick={()=>void conferir()} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">{ocupado?"Conferindo…":"Salvar certificado"}</button>
    </div>}
    {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
    {!somenteCadastro&&<EmitirPdfIcp identidade={identidade} clinicaId={clinicaId} pronto={!!certSessao} envelopeLocal={certSessao?.envelope} fluxoDireto/>}
  </section>;
  return <section aria-labelledby="icp-brasil-titulo" className="mx-auto mb-4 max-w-5xl space-y-4 rounded-xl border bg-card p-4 sm:p-5">
    <div className="flex flex-wrap items-center gap-2">
      <ShieldCheck aria-hidden="true" className="h-5 w-5 text-primary" />
      <h2 id="icp-brasil-titulo" className="flex-1 font-semibold">Assinatura ICP-Brasil</h2>
      <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">Cadastro pessoal A1</span>
    </div>
    <div className="rounded-xl bg-muted/40 p-3 text-sm">
      <p className="font-medium">{identidade ? "Certificado pessoal de " + identidade.nome : "Certificado exclusivo do profissional titular"}</p>
      {identidade && <p className="mt-1 text-xs text-muted-foreground">{identidade.crmv} • CPF final {identidade.cpf.replace(/\D/g, "").slice(-4)}</p>}
      <p className="mt-2 text-muted-foreground">Selecione seu e-CPF A1. A senha é usada só para conferir o titular e nunca fica salva.</p>
      <details className="mt-2"><summary className="cursor-pointer font-medium">Como protegemos seu certificado</summary>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
        <li>Cadastre apenas seu e-CPF A1 (.pfx ou .p12), nunca o de outro profissional ou o e-CNPJ da clínica.</li>
        <li>O arquivo é protegido no navegador antes de chegar ao cofre privado da ORICSE, com uma segunda camada de criptografia no servidor.</li>
        <li>A senha nunca é enviada nem armazenada. A senha é usada para conferir o titular no cadastro e solicitada novamente a cada assinatura.</li>
        <li>Guarde uma cópia de segurança do seu certificado fora da ORICSE. A cópia criptografada do cofre é eliminada após o vencimento; o arquivo original permanece com você. Não compartilhe a senha.</li>
      </ul></details>
    </div>
    <div className="space-y-3 rounded-lg border border-dashed p-3">
      {cofre==="consultando"&&<p role="status" className="text-sm text-muted-foreground">Verificando acesso ao seu cofre.</p>}
      {cofre==="indisponivel"&&<p role="alert" className="text-sm text-destructive">Cofre indisponível. Nenhum arquivo será recebido. <button className="underline" type="button" onClick={()=>setTentativa(t=>t+1)}>Tentar novamente</button></p>}
      {cofre==="cadastrado"&&!substituir&&<div className="flex flex-wrap items-center gap-2 text-sm"><div className="flex-1"><strong className={certificadoCofreValido?"text-primary":"text-destructive"}>{certificadoCofreValido?"✓ Certificado salvo no cofre":"Certificado vencido ou indisponível"}</strong>{validadeCofre&&<p>Validade: {new Date(validadeCofre).toLocaleDateString("pt-BR")}</p>}{certificadoCofreValido&&<p className="mt-1 text-xs text-muted-foreground">Disponível no seu perfil em outros dispositivos. Digite a senha apenas ao assinar.</p>}</div>
        <button disabled={ocupado} type="button" className="rounded border px-3 py-2" onClick={()=>{if(window.confirm("Substituir seu certificado cadastrado? A cópia anterior será substituída somente após nova conferência.")){setSubstituir(true);setResumo(null);setAceite(false);setMostrarDetalhes(false);}}}>Substituir</button>
        <button disabled={ocupado} type="button" onClick={()=>void excluir()} className="rounded border px-3 py-2">Remover</button>
        <button type="button" aria-expanded={mostrarDetalhes} className="rounded border px-3 py-2" onClick={()=>setMostrarDetalhes(v=>!v)}>Detalhes</button>
        {mostrarDetalhes&&<div className="basis-full"><PainelDetalhesA1 detalhes={detalhesCofre}/></div>}
      </div>}
      {(usaArquivo||cofre==="consultando"||cofre==="indisponivel")&&<div className="text-sm font-medium"><FileKey2 className="mr-1 inline h-4 w-4" /> Certificado A1 (.pfx ou .p12)
        <SelecionarArquivo inputRef={arquivoRef} accept=".pfx,.p12" rotulo="Selecionar certificado A1" nome={arquivo?.name} disabled={!identidade||ocupado||!usaArquivo} onSelecionar={f=>{
            setResumo(null);setErro("");setAceite(false);
            if(!f||! /\.(pfx|p12)$/i.test(f.name)||f.size===0||f.size>LIMITE_ARQUIVO){setArquivo(null);if(f)setErro("Selecione um arquivo .pfx ou .p12 de até 2 MB.");}
            else setArquivo(f);
          }}/>
      </div>}
      {usaArquivo&&<><label className="block text-sm font-medium">Senha do certificado (somente para conferir a titularidade)
        <input ref={senhaRef} type="password" autoComplete="off" maxLength={512} onChange={e=>setSenhaPreenchida(Boolean(e.currentTarget.value))} disabled={ocupado||!["cadastrado","vazio"].includes(cofre)||(usaArquivo&&!arquivo)}
          className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3" />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={aceite} disabled={ocupado||!["cadastrado","vazio"].includes(cofre)||(usaArquivo&&!arquivo)} onChange={e=>setAceite(e.target.checked)}/>
        Confirmo que sou o titular e autorizo guardar somente a cópia criptografada. A senha não será salva.
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!identidade||!aceite||!senhaPreenchida||ocupado||(usaArquivo&&!arquivo)||!["cadastrado","vazio"].includes(cofre)} onClick={() => void conferir()}
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {ocupado?"Conferindo e salvando…":"Verificar e salvar certificado"}
        </button>
        <button type="button" onClick={limparArquivo} disabled={ocupado} className="min-h-11 rounded-lg border px-3 text-sm">Cancelar</button>
      </div></>}
      {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
      {resumo&&<div role="status" className="rounded-lg border border-primary/30 p-3 text-sm"><strong>Titular e chave conferidos localmente.</strong>
        <p>{resumo.titular} • CPF final {resumo.cpfFinal} • Validade: {new Date(resumo.validade).toLocaleDateString("pt-BR")}</p>
        <p className="text-xs text-muted-foreground">Cópia criptografada no cofre. A chave aberta e a senha não ficam na sessão. A titularidade, a validade e a revogação serão conferidas novamente em cada assinatura.</p>
      </div>}
    </div>
    {!somenteCadastro&&<div className="grid gap-2 sm:grid-cols-2">
      <div className="rounded-lg border p-3 text-sm"><strong>Sem assinatura digital</strong><p className="mt-1 text-muted-foreground">Emita normalmente pelos receituários e documentos. A outra opcao do menu aplica imagem ou carimbo quando necessário.</p></div>
      <div className="rounded-lg border p-3 text-sm"><strong>Com assinatura digital A1</strong><p className="mt-1 text-muted-foreground">{assinaturaDisponivel?(certificadoCofreValido?"Confirme o PDF e digite sua senha antes de assinar.":"Salve um certificado válido para começar a assinar."):"Em homologação. A emissão qualificada será habilitada após validar a cadeia e revogação."} Nenhum documento será assinado automaticamente.</p></div>
    </div>}
    {!somenteCadastro&&<EmitirPdfIcp identidade={identidade} clinicaId={clinicaId} pronto={cofre==="cadastrado"&&!substituir&&assinaturaDisponivel&&certificadoCofreValido} fluxoDireto/>}
  </section>;
}
