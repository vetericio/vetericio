import { useEffect, useRef, useState } from "react";
import { ShieldCheck, FileKey2 } from "lucide-react";
import { usePermissoes } from "@/hooks/usePermissoes";
import { tokenConfiguracoesClinica } from "@/lib/configuracoes-clinica-ui";
import { obterIdentidadeA1, carregarConfiancaA1, consultarModoA1, consultarCofreA1, carregarCofreA1, salvarCofreA1, excluirCofreA1 } from "@/lib/documento-clinico.functions";
import { supabase } from "@/integrations/supabase/client";
import type { IdentidadeA1, ResumoA1 } from "@/lib/icp-brasil-local";
import type { EnvelopeA1 } from "@/lib/icp-brasil-envelope";
import { EmitirPdfIcp } from "@/components/EmitirPdfIcp";
import { guardarA1Sessao, lerA1Sessao, removerA1Sessao } from "@/lib/icp-brasil-sessao";

const LIMITE_ARQUIVO = 2 * 1024 * 1024;
type EstadoCofre="consultando"|"indisponivel"|"restrito"|"local"|"vazio"|"cadastrado";
export function CertificadoIcpBrasil({somenteCadastro=false,aoCadastrar}: {somenteCadastro?:boolean;aoCadastrar?:()=>void}={}) {
  const { clinicaId, usuarioId, carregando } = usePermissoes();
  const [identidade, setIdentidade] = useState<IdentidadeA1 | null>(null);
  const [cofre,setCofre]=useState<EstadoCofre>("consultando");
  const [assinaturaDisponivel,setAssinaturaDisponivel]=useState(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [resumo, setResumo] = useState<ResumoA1 | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aceite, setAceite] = useState(false);
  const [substituir,setSubstituir]=useState(false);
  const [tentativa,setTentativa]=useState(0);
  const senhaRef = useRef<HTMLInputElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const timerRef = useRef<number | null>(null);
  const geracao = useRef(0);
  const [certSessao,setCertSessao]=useState<ReturnType<typeof lerA1Sessao>>(null);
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
    if (senhaRef.current) senhaRef.current.value = "";
    if (arquivoRef.current) arquivoRef.current.value = "";
    setArquivo(null); setResumo(null); setAceite(false); setOcupado(false); setSubstituir(false);
  }
  useEffect(() => {
    let ativo = true;
    limparArquivo(); setIdentidade(null); setCertSessao(null); setErro("");setCofre("consultando");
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
        if(ativo){setCofre(status.cadastrado?"cadastrado":"vazio");setAssinaturaDisponivel(status.assinaturaDisponivel);}
      })().catch(() => {
        if (ativo) {setCofre("indisponivel");setErro("Não foi possível confirmar o cadastro profissional ou o cofre. Nenhum certificado foi recebido.");}
      });
    }
    const { data } = supabase.auth.onAuthStateChange(evento => {
      if (evento === "SIGNED_OUT" || evento === "USER_UPDATED") {
        ativo = false; removerA1Sessao(usuarioId);limparArquivo();setCertSessao(null); setIdentidade(null);setCofre("indisponivel");
      }
    });
    return () => { ativo = false; geracao.current++; limparWorker(); data.subscription.unsubscribe(); };
  }, [clinicaId, usuarioId, carregando,tentativa]);

  async function conferir() {
    if (!identidade || !aceite || ocupado || !senhaRef.current?.value ||
        (usaArquivo && !arquivo) || !["vazio","cadastrado","local"].includes(cofre)) return;
    const senha = senhaRef.current.value; senhaRef.current.value = "";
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
            await salvarCofreA1({data:{accessToken:auth,clinicaId,envelope,substituir}});
            if(versao!==geracao.current)return;
            limparArquivo();setCofre("cadastrado");setResumo(resultado);setErro("");aoCadastrar?.();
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
      }else{
        const envelope=await carregarCofreA1({data:{accessToken,clinicaId}});
        if(versao!==geracao.current)return;
        w.postMessage({modo:"abrir",envelope,senha,identidade:atual});
      }
    } catch {
      if (versao !== geracao.current) return;
      limparArquivo();
      setErro("Não foi possível conferir o certificado. Nenhuma senha foi armazenada.");
    }
  }
  async function excluir(){
    if(!identidade||ocupado||cofre!=="cadastrado"||!window.confirm("Remover a cópia criptografada do seu certificado da ORICSE? Isso não revoga o certificado nem exclui sua cópia original."))return;
    setOcupado(true);
    try{
      const accessToken=await tokenConfiguracoesClinica();
      await excluirCofreA1({data:{accessToken,clinicaId}});
      limparArquivo();setCofre("vazio");setErro("");
    }catch{setErro("Não foi possível remover a cópia. Tente novamente.");setOcupado(false);}
  }

  if(cofre==="restrito")return <section aria-labelledby="icp-brasil-titulo" className="mx-auto mb-4 max-w-5xl rounded-xl border bg-card p-4"><h2 id="icp-brasil-titulo" className="font-semibold">Assinatura ICP-Brasil</h2><p className="text-sm text-muted-foreground">Em breve. Disponibilidade geral apos homologacao.</p></section>;
  if(cofre==="local"&&identidade)return <section aria-labelledby="icp-brasil-titulo" className="mx-auto mb-4 max-w-5xl space-y-4 rounded-xl border bg-card p-4 sm:p-5">
    <div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary"/><h2 id="icp-brasil-titulo" className="font-semibold">Assinatura ICP-Brasil</h2><span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">Piloto individual</span></div>
    <p className="text-sm">Titular: {identidade.nome} • {identidade.crmv}.</p>
    <p className="text-sm text-muted-foreground">O certificado fica cifrado nesta sessão e pode ser usado em outros documentos. O cofre permanente ainda está em preparação.</p>
    {certSessao&&!substituir?<div className="rounded-lg border border-primary/30 p-3 text-sm">
      <strong>Certificado salvo nesta sessão</strong><p>Validade: {new Date(certSessao.validade).toLocaleDateString("pt-BR")}</p>
      <button type="button" className="mt-2 rounded border px-3 py-2" onClick={()=>{removerA1Sessao(identidade.userId);limparArquivo();setCertSessao(null);}}>Remover desta sessão</button>
    </div>:<div className="space-y-3 rounded-lg border p-3">
      <label className="block text-sm font-medium">Certificado pessoal (.pfx ou .p12)<input ref={arquivoRef} type="file" accept=".pfx,.p12" disabled={ocupado} className="mt-2 block w-full text-sm" onChange={e=>{const f=e.target.files?.[0];setErro("");setAceite(false);if(!f||! /\.(pfx|p12)$/i.test(f.name)||!f.size||f.size>LIMITE_ARQUIVO){e.target.value="";setArquivo(null);if(f)setErro("Selecione um certificado A1 de até 2 MB.");}else setArquivo(f);}}/></label>
      <label className="block text-sm font-medium">Senha do certificado<input ref={senhaRef} type="password" autoComplete="off" maxLength={512} disabled={!arquivo||ocupado} className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"/></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={aceite} disabled={!arquivo||ocupado} onChange={e=>setAceite(e.target.checked)}/>Sou o titular e autorizo guardar a cópia cifrada somente nesta sessão.</label>
      <button type="button" disabled={!arquivo||!aceite||ocupado} onClick={()=>void conferir()} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">{ocupado?"Conferindo…":"Salvar certificado"}</button>
    </div>}
    {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
    {!somenteCadastro&&<EmitirPdfIcp identidade={identidade} clinicaId={clinicaId} pronto={!!certSessao} envelopeLocal={certSessao?.envelope}/>}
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
      <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
        <li>Cadastre apenas seu e-CPF A1 (.pfx ou .p12), nunca o de outro profissional ou o e-CNPJ da clínica.</li>
        <li>O arquivo é protegido no navegador antes de chegar ao cofre privado da ORICSE, com uma segunda camada de criptografia no servidor.</li>
        <li>A senha nunca é enviada nem armazenada. Cada abertura e, após homologação, cada assinatura exige sua senha pessoal.</li>
        <li>Guarde uma cópia de segurança do seu certificado fora da ORICSE. A cópia criptografada do cofre é eliminada após o vencimento; o arquivo original permanece com você. Não compartilhe a senha.</li>
      </ul>
    </div>
    <div className="space-y-3 rounded-lg border border-dashed p-3">
      {cofre==="consultando"&&<p role="status" className="text-sm text-muted-foreground">Verificando acesso ao seu cofre.</p>}
      {cofre==="indisponivel"&&<p role="alert" className="text-sm text-destructive">Cofre indisponível. Nenhum arquivo será recebido. <button className="underline" type="button" onClick={()=>setTentativa(t=>t+1)}>Tentar novamente</button></p>}
      {cofre==="cadastrado"&&!substituir&&<div className="flex flex-wrap items-center gap-2 text-sm"><strong className="flex-1 text-primary">Certificado cadastrado no cofre</strong>
        <button disabled={ocupado} type="button" className="rounded border px-3 py-2" onClick={()=>{if(window.confirm("Substituir seu certificado cadastrado? A cópia anterior será substituída somente após nova conferência.")){setSubstituir(true);setResumo(null);setAceite(false);}}}>Substituir</button>
        <button disabled={ocupado} type="button" onClick={()=>void excluir()} className="rounded border px-3 py-2">Remover</button>
      </div>}
      {(usaArquivo||cofre==="consultando"||cofre==="indisponivel")&&<label className="block text-sm font-medium"><FileKey2 className="mr-1 inline h-4 w-4" /> Selecionar certificado A1
        <input ref={arquivoRef} type="file" accept=".pfx,.p12" disabled={!identidade||ocupado||!usaArquivo}
          className="mt-2 block w-full text-sm" onChange={e => {
            const f=e.target.files?.[0];setResumo(null);setErro("");setAceite(false);
            if(!f||! /\.(pfx|p12)$/i.test(f.name)||f.size===0||f.size>LIMITE_ARQUIVO){e.target.value="";setArquivo(null);if(f)setErro("Selecione um arquivo .pfx ou .p12 de até 2 MB.");}
            else setArquivo(f);
          }} />
      </label>}
      <label className="block text-sm font-medium">Senha do certificado
        <input ref={senhaRef} type="password" autoComplete="off" maxLength={512} disabled={ocupado||!["cadastrado","vazio"].includes(cofre)||(usaArquivo&&!arquivo)}
          className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3" />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={aceite} disabled={ocupado||!["cadastrado","vazio"].includes(cofre)||(usaArquivo&&!arquivo)} onChange={e=>setAceite(e.target.checked)}/>
        {usaArquivo?"Confirmo que sou o titular e autorizo guardar somente a cópia criptografada.":"Autorizo abrir meu certificado somente para conferência local."}
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!identidade||!aceite||ocupado||(usaArquivo&&!arquivo)||!["cadastrado","vazio"].includes(cofre)} onClick={() => void conferir()}
          className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {ocupado?"Conferindo":usaArquivo?"Cadastrar meu certificado":"Conferir certificado"}
        </button>
        <button type="button" onClick={limparArquivo} disabled={ocupado} className="min-h-11 rounded-lg border px-3 text-sm">Cancelar</button>
      </div>
      {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
      {resumo&&<div role="status" className="rounded-lg border border-primary/30 p-3 text-sm"><strong>Titular e chave conferidos localmente.</strong>
        <p>{resumo.titular} • CPF final {resumo.cpfFinal} • Validade: {new Date(resumo.validade).toLocaleDateString("pt-BR")}</p>
        <p className="text-xs text-muted-foreground">Cópia criptografada no cofre. A chave aberta e a senha não ficam na sessão. A validação de confiança e revogação ainda está em homologação.</p>
      </div>}
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="rounded-lg border p-3 text-sm"><strong>Sem assinatura digital</strong><p className="mt-1 text-muted-foreground">Emita normalmente pelos receituários e documentos. A outra opcao do menu aplica imagem ou carimbo quando necessário.</p></div>
      <div className="rounded-lg border p-3 text-sm"><strong>Com assinatura digital A1</strong><p className="mt-1 text-muted-foreground">{assinaturaDisponivel?"Confirme o PDF e digite sua senha antes de assinar.":"Em homologação. A emissão qualificada será habilitada após validar a cadeia e revogação."} Nenhum documento será assinado automaticamente.</p></div>
    </div>
    {!somenteCadastro&&<EmitirPdfIcp identidade={identidade} clinicaId={clinicaId} pronto={cofre==="cadastrado"&&assinaturaDisponivel}/>}
  </section>;
}
