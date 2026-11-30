import { useEffect, useState } from "react";
import { supabaseBanco } from "@/integrations/supabase/client";
import { consultarStatusGmailCrm, importarAssinaturaGoogleCrm } from "@/lib/oricse-crm-gmail.functions";
import { AdminProgress } from "@/components/admin/AdminProgress";
import { CrmCampanhaEditor, type DadosCrmCampanhaEditor } from "./CrmCampanhaEditor";

const rascunhos = () => (supabaseBanco as any).from("oricse_crm_campanhas_rascunhos");
const contatos = () => (supabaseBanco as any).from("oricse_crm_comercial_contatos");
const tipos = new Set(["application/pdf","image/jpeg","image/png"]);
const maxAnexos = 2 * 1024 * 1024;
type Linha = { id: string; assunto: string; criado_em: string };
type Campanha = {campanha_id:string; assunto:string; horario:string; estado:string; total:number; enviados:number;
  pendentes:number; excluidos:number; cancelados:number; recusados:number; incertos:number; marcados:number; marcacao_falhou:number;
  bloqueio_global?:string|null};
const rotulosCampanha:Record<string,string>={agendada:"Agendada",pausada:"Pausada",concluida:"Concluída",cancelada:"Cancelada"};
const exibirHorario=(valor:string)=>new Date(valor).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});
const chama = (rpc:string,args?:Record<string,unknown>) => (supabaseBanco as any).rpc(rpc,args);

async function arquivoParaRascunho(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binario = "";
  for (let i=0; i<bytes.length; i+=8192) binario+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return { nome:file.name.slice(0,180), tipo:file.type, base64:btoa(binario) };
}

// Não há envio nem ação Gmail nesta etapa. O horário gravado é apenas uma intenção.
export function CrmCampanhas({ revisao }: { revisao: number }) {
  const [autorizadas,setAutorizadas]=useState(false);
  const [espelhos,setEspelhos]=useState<Record<string,string>>({});
  const [campanhas,setCampanhas]=useState<Campanha[]>([]);
  const [cancelarId,setCancelarId]=useState<string|null>(null);
  const [cancelando,setCancelando]=useState(false);
  const [total, setTotal] = useState(0);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [atualizacao, setAtualizacao] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [chaveEditor, setChaveEditor] = useState(0);
  const [aberto, setAberto] = useState<{id:string;dados:DadosCrmCampanhaEditor} | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [remover, setRemover] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState(false);
  useEffect(()=>{
    let ativo=true;
    setCarregando(true);
    setErro("");
    void (async ()=>{
      try {
        const [d,e,c,g,auth]=await Promise.all([
          rascunhos().select("id,assunto,criado_em").order("criado_em",{ ascending:false }).order("id",{ ascending:false }).limit(20),
          contatos().select("id",{ count:"exact",head:true }).not("autorizacao_email_em","is",null).eq("nao_contatar",false).is("excluido_em",null).neq("email",""),
          chama("oricse_crm_campanha_listar"),
          chama("oricse_crm_campanha_espelhos"),
          supabaseBanco.auth.getSession().then(({data})=>data.session?.access_token
            ? consultarStatusGmailCrm({data:{accessToken:data.session.access_token}}).catch(()=>null) : null),
        ]);
        if(d.error||e.error||c.error) throw new Error();
        if(ativo){setLinhas(d.data??[]);setTotal(e.count??0);setCampanhas(c.data??[]);setEspelhos(Object.fromEntries((g.data??[]).map((x:{campanha_id:string;google_estado:string})=>[x.campanha_id,x.google_estado])));setAutorizadas(auth?.campanhas===true);}
      } catch {if(ativo)setErro("Não foi possível carregar as campanhas.");}
      finally {if(ativo)setCarregando(false);}
    })();
    return ()=>{ativo=false};
  },[revisao,atualizacao]);

  async function importarAssinatura() {
    const {data,error}=await supabaseBanco.auth.getSession();
    if(error||!data.session?.access_token) throw new Error("Entre novamente no Admin Geral.");
    const r=await importarAssinaturaGoogleCrm({data:{accessToken:data.session.access_token}});
    if(r.tipo==="importada")return {assinatura:r.assinatura};
    if(r.tipo==="sem_assinatura")return {aviso:r.motivo==="sem_texto"
      ? "O Gmail devolveu a assinatura sem texto copiável. Se for uma imagem, ela não é importada neste campo."
      : "O Gmail não devolveu a assinatura padrão de novos e-mails. Confira o campo Para novos e-mails nas configurações do Gmail."};
    return {aviso:r.motivo==="autorizacao"
      ? "O Gmail recusou a leitura da assinatura. Você pode colar a assinatura no CRM sem mexer na original."
      : "O Gmail não confirmou a consulta da assinatura. Você pode colar a assinatura no CRM sem mexer na original."};
  }
  async function salvar(dados: DadosCrmCampanhaEditor) {
    const { anexos } = dados;
    if(anexos.length>5 || anexos.some(f=>f.size===0||!tipos.has(f.type)) ||
        anexos.reduce((n,f)=>n+f.size,0)>maxAnexos) {
      throw new Error("Anexe até 5 arquivos PDF ou imagens JPG/PNG, com até 2 MB no total.");
    }
    const campos={assunto:dados.assunto.trim(),mensagem:dados.mensagem.trim(),
      assinatura:dados.assinatura.trim(),anexos:await Promise.all(anexos.map(arquivoParaRascunho)),
      horario_desejado:dados.agendadoPara};
    const query=aberto ? rascunhos().update(campos).eq("id",aberto.id) : rascunhos().insert(campos);
    const {data,error}=await query.select("id").single();
    if(error||!data?.id) throw new Error("Não foi possível salvar o rascunho.");
    if(!aberto)setAberto({id:data.id,dados});
    setAtualizacao(n=>n+1);
    return data.id as string;
  }
  async function agendar(dados: DadosCrmCampanhaEditor) {
    if(!autorizadas||!dados.agendadoPara||!total)throw new Error("Autorize o Gmail e confira quem vai receber.");
    const id=await salvar(dados);
    const {data,error}=await chama("oricse_crm_campanha_revisar",{p_rascunho:id});
    const previa=data?.[0];
    if(error||!previa||previa.total!==total)throw new Error("A lista de destinatários mudou. Revise antes de agendar.");
    const final=await chama("oricse_crm_campanha_agendar",{p_rascunho:id,p_assinatura_revisao:previa.assinatura_revisao,p_total:previa.total});
    if(final.error||typeof final.data!=="string")throw new Error("Agendamento não confirmado. Confira a lista antes de tentar de novo.");
    setAberto(null);
    setAtualizacao(n=>n+1);
  }
  async function cancelar(campanhaId:string) {
    setCancelando(true);
    setErro("");
    try {
      const {data,error}=await chama("oricse_crm_campanha_cancelar",{p_campanha:campanhaId});
      if(error||!data?.[0]?.cancelada)throw new Error();
      setCancelarId(null);
      setAtualizacao(n=>n+1);
    } catch {setErro("Não foi possível cancelar. Atualize a lista e confira.");}
    finally {setCancelando(false);}
  }
  async function abrir(id: string) {
    setAbrindo(true);
    setErro("");
    try {
      const {data,error}=await rascunhos().select("id,assunto,mensagem,assinatura,anexos,horario_desejado").eq("id",id).single();
      if(error||!data)throw new Error();
      const anexos=(data.anexos as Array<{nome:string;tipo:string;base64:string}>).map(a=>
        new File([Uint8Array.from(atob(a.base64),c=>c.charCodeAt(0))],a.nome,{type:a.tipo}));
      setChaveEditor(n=>n+1);
      setAberto({id,dados:{assunto:data.assunto,mensagem:data.mensagem,assinatura:data.assinatura,anexos,agendadoPara:data.horario_desejado}});
    } catch {setErro("Não foi possível abrir o rascunho.");}
    finally {setAbrindo(false);}
  }
  async function excluir(id: string) {
    setRemovendo(true);
    setErro("");
    try {
      const {data,error}=await rascunhos().delete().eq("id",id).select("id").single();
      if(error||data?.id!==id) throw new Error();
      setRemover(null);
      if(aberto?.id===id){setAberto(null);setChaveEditor(n=>n+1);}
      setAtualizacao(n=>n+1);
    } catch {setErro("Não foi possível excluir o rascunho.");}
    finally {setRemovendo(false);}
  }
  return <section className="grid gap-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Campanhas de e-mail">
    {aberto && <button type="button" className="justify-self-start rounded-lg border px-3 py-2 text-sm"
      onClick={()=>{setAberto(null);setChaveEditor(n=>n+1);}}>Novo rascunho</button>}
    <CrmCampanhaEditor key={chaveEditor} rascunhoInicial={aberto?.dados} totalElegiveis={total} onSalvarRascunho={async d=>{await salvar(d)}} onImportarAssinatura={importarAssinatura} onAgendar={agendar} podeAgendar={autorizadas && !carregando} />
    {abrindo && <AdminProgress label="Abrindo rascunho…" />}
    {carregando && <AdminProgress label="Carregando rascunhos e contatos autorizados…" />}
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    <div className="grid gap-2 border-t pt-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">Campanhas agendadas</h4>
        <button type="button" disabled={carregando} className="text-sm font-semibold underline" onClick={()=>setAtualizacao(n=>n+1)}>Atualizar lista</button>
      </div>
      {cancelando && <AdminProgress label="Cancelando campanha…" />}
      {!carregando && !campanhas.length && <p className="text-sm text-muted-foreground">Nenhuma campanha agendada.</p>}
      {campanhas.map(c=>{
        const processados=c.total-c.pendentes;
        return <div key={c.campanha_id} className="grid gap-2 rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <strong className="break-all">{c.assunto}</strong>
            <span>{rotulosCampanha[c.estado]??"Em revisão"} · {exibirHorario(c.horario)}</span>
          </div>
          <progress className="h-2 w-full" max={Math.max(1,c.total)} value={Math.max(0,processados)} aria-label="Progresso da campanha" />
          <p>{c.enviados} enviados de {c.total}{c.pendentes>0 ? ` · ${c.pendentes} pendentes` : ""}{c.incertos>0 ? ` · ${c.incertos} sem confirmação` : ""}
            {c.marcacao_falhou>0 ? ` · ${c.marcacao_falhou} com marcador pendente` : ""}</p>
          {espelhos[c.campanha_id]==="espelhado" && <p className="text-muted-foreground">No Google Calendário</p>}
          {espelhos[c.campanha_id]==="falhou" && <p className="text-destructive">Não foi possível atualizar o Google Calendário.</p>}
          {c.bloqueio_global && <p className="text-destructive">A fila está pausada. Confira os envios sem confirmação antes de retomar.</p>}
          {["agendada","pausada"].includes(c.estado) && (cancelarId===c.campanha_id
            ? <div className="flex flex-wrap items-center gap-3"><span>Os e-mails já enviados não podem ser recolhidos.</span>
              <button type="button" disabled={cancelando} className="text-destructive underline" onClick={()=>void cancelar(c.campanha_id)}>Confirmar cancelamento</button>
              <button type="button" disabled={cancelando} onClick={()=>setCancelarId(null)}>Voltar</button></div>
            : <button type="button" className="justify-self-start text-destructive underline" onClick={()=>setCancelarId(c.campanha_id)}>Cancelar campanha</button>)}
        </div>;
      })}
    </div>
    {linhas.length>0 && <div className="grid gap-2 border-t pt-3">
      <h4 className="font-semibold">Últimos rascunhos</h4>
      {linhas.map(l=><div key={l.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button type="button" className="break-all text-left font-medium underline underline-offset-2" disabled={abrindo} onClick={()=>void abrir(l.id)}>{l.assunto}</button>
        {remover===l.id ? <span className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border px-3 py-2" onClick={()=>setRemover(null)} disabled={removendo}>Cancelar</button>
          <button type="button" className="rounded-lg border px-3 py-2 text-destructive" onClick={()=>void excluir(l.id)} disabled={removendo}>Confirmar exclusão</button>
        </span> : <button type="button" className="rounded-lg border px-3 py-2" onClick={()=>setRemover(l.id)}>Excluir rascunho</button>}
      </div>)}
    </div>}
  </section>;
}
