import { useEffect, useState } from "react";
import { supabaseBanco } from "@/integrations/supabase/client";
import { importarAssinaturaGoogleCrm } from "@/lib/oricse-crm-gmail.functions";
import { AdminProgress } from "@/components/admin/AdminProgress";
import { CrmCampanhaEditor, type DadosCrmCampanhaEditor } from "./CrmCampanhaEditor";

const rascunhos = () => (supabaseBanco as any).from("oricse_crm_campanhas_rascunhos");
const contatos = () => (supabaseBanco as any).from("oricse_crm_comercial_contatos");
const tipos = new Set(["application/pdf","image/jpeg","image/png"]);
const maxAnexos = 2 * 1024 * 1024;
type Linha = { id: string; assunto: string; criado_em: string };

async function arquivoParaRascunho(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binario = "";
  for (let i=0; i<bytes.length; i+=8192) binario+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return { nome:file.name.slice(0,180), tipo:file.type, base64:btoa(binario) };
}

// Não há envio nem ação Gmail nesta etapa. O horário gravado é apenas uma intenção.
export function CrmCampanhas({ revisao }: { revisao: number }) {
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
        const [d,e]=await Promise.all([
          rascunhos().select("id,assunto,criado_em").order("criado_em",{ ascending:false }).order("id",{ ascending:false }).limit(20),
          contatos().select("id",{ count:"exact",head:true }).not("autorizacao_email_em","is",null).eq("nao_contatar",false).is("excluido_em",null).neq("email",""),
        ]);
        if(d.error||e.error) throw new Error();
        if(ativo){setLinhas(d.data??[]);setTotal(e.count??0);}
      } catch {if(ativo)setErro("Não foi possível carregar as campanhas.");}
      finally {if(ativo)setCarregando(false);}
    })();
    return ()=>{ativo=false};
  },[revisao,atualizacao]);

  async function importarAssinatura() {
    const {data,error}=await supabaseBanco.auth.getSession();
    if(error||!data.session?.access_token) throw new Error("Entre novamente no Admin Geral.");
    const r=await importarAssinaturaGoogleCrm({data:{accessToken:data.session.access_token}});
    if(r.tipo!=="importada") throw new Error("Assinatura indisponível.");
    return r.assinatura;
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
    <CrmCampanhaEditor key={chaveEditor} rascunhoInicial={aberto?.dados} totalElegiveis={total} onSalvarRascunho={salvar} onImportarAssinatura={importarAssinatura} podeAgendar={false} />
    {abrindo && <AdminProgress label="Abrindo rascunho…" />}
    {carregando && <AdminProgress label="Carregando rascunhos e contatos autorizados…" />}
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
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
