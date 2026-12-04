import {useEffect, useRef, useState} from "react";
import {
  LIMITE_IMPORTACAO_NICO, LIMITE_PEDIDO_NICO, lerRascunhoNico, pedidoParaColarNoChat,
} from "@/lib/oricse-pesquisas-nico";
import type {Pesquisa} from "@/lib/oricse-pesquisas-ui";

type Props = {
  sessao: () => Promise<string>;
  onRascunho: (p: Pesquisa) => void;
  onFechar: () => void;
  estilos: {cartao: string; campo: string; botao: string; principal: string; aviso: string};
};

export function PedirNicoPesquisa({sessao, onRascunho, onFechar, estilos}: Props) {
  const [pedido, setPedido] = useState("");
  const [resposta, setResposta] = useState("");
  const [modo, setModo] = useState<"verificando" | "direto" | "manual">("verificando");
  const [mostrarManual, setMostrarManual] = useState(false);
  const [pedidoCopiavel, setPedidoCopiavel] = useState("");
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState("");
  const [status, setStatus] = useState("");
  const aberto = useRef(false);

  useEffect(() => {
    aberto.current = true;
    let ativo = true;
    void Promise.all([import("@/lib/oricse-pesquisas-nico.functions"), sessao()])
      .then(([nico, accessToken]) => nico.consultarNicoPesquisa({data:{accessToken}}))
      .then(r => {if (ativo) setModo(r.disponivel ? "direto" : "manual");})
      .catch(() => {if (ativo) setModo("manual");});
    return () => {ativo = false; aberto.current = false;};
  }, [sessao]);

  const valido = pedido.trim().length >= 10;

  async function gerar() {
    if (!valido || gerando || modo !== "direto") return;
    setGerando(true); setErro(""); setStatus("");
    try {
      const [nico, accessToken] = await Promise.all([import("@/lib/oricse-pesquisas-nico.functions"), sessao()]);
      const r = await nico.gerarPesquisaComNico({data:{accessToken, pedido:pedido.trim()}});
      if (!aberto.current) return;
      if (r.estado === "ok") onRascunho(r.pesquisa);
      else if (r.estado === "desligado") setModo("manual");
      else {
        setMostrarManual(true);
        setErro(r.estado === "limite" ? "O limite de geração de hoje foi atingido. Você pode pedir pelo ChatGPT." : "Não consegui gerar agora. Tente novamente ou use o ChatGPT.");
      }
    } catch {
      if (aberto.current) {setErro("Não consegui gerar agora. Confira sua sessão ou use o ChatGPT."); setMostrarManual(true);}
    } finally {if (aberto.current) setGerando(false);}
  }

  async function copiar() {
    if (!valido) return;
    const texto = pedidoParaColarNoChat(pedido);
    setErro("");
    try {
      await navigator.clipboard.writeText(texto);
      setStatus("Pedido copiado. Cole no seu chat com o Nico e traga a resposta para cá.");
      setPedidoCopiavel("");
    } catch {
      setStatus("Selecione e copie o pedido abaixo.");
      setPedidoCopiavel(texto);
    }
  }

  function importar() {
    if (!resposta.trim()) return;
    try {onRascunho(lerRascunhoNico(resposta));}
    catch {setErro("Não consegui importar. Copie a resposta completa, incluindo todas as perguntas.");}
  }

  const manual = modo === "manual" || mostrarManual;
  return <section className={estilos.cartao+" space-y-3"} aria-label="Pedir ao Nico">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-bold">Pedir ao Nico</h3>
        <p className="text-sm text-muted-foreground">Monte uma pesquisa nova para revisar. Nada é salvo nem enviado aqui.</p></div>
      <button type="button" className={estilos.botao} onClick={onFechar}>Fechar</button>
    </header>
    <label className="block space-y-1 text-sm font-semibold">O que você quer pesquisar?
      <textarea className={estilos.campo} rows={3} maxLength={LIMITE_PEDIDO_NICO} value={pedido} disabled={gerando}
        onChange={e=>{setPedido(e.target.value);setPedidoCopiavel("");setStatus("");}}
        placeholder="Ex.: Quero 5 perguntas para entender o que os assinantes acham do Portal do Tutor."/>
    </label>
    <p className="text-xs text-muted-foreground">Não inclua dados de pacientes, tutores, senhas ou informações pessoais.</p>
    {modo==="verificando"&&<p className="text-sm text-muted-foreground" role="status">Verificando o modo de geração…</p>}
    {modo==="direto"&&<>
      <p className="text-xs text-muted-foreground">Ao gerar, só o texto acima é enviado à OpenAI. Esta opção não acessa sua conversa com o Nico.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={estilos.principal} disabled={!valido||gerando} onClick={()=>void gerar()}>{gerando?"Montando…":"Gerar rascunho"}</button>
        {!mostrarManual&&<button type="button" disabled={gerando} className={estilos.botao} onClick={()=>setMostrarManual(true)}>Usar meu chat</button>}
      </div>
    </>}
    {erro&&<p className={estilos.aviso} role="alert">{erro}</p>}
    {manual&&<div className="space-y-3 rounded-xl border p-3">
      {modo==="manual"&&<p className="text-sm">A geração direta não está conectada. Você pode usar seu chat com o Nico e importar a resposta.</p>}
      <button type="button" className={estilos.botao} disabled={!valido||gerando} onClick={()=>void copiar()}>Copiar pedido para o Nico</button>
      {status&&<p className="text-sm" role="status">{status}</p>}
      {pedidoCopiavel&&<textarea className={estilos.campo} value={pedidoCopiavel} rows={4} readOnly aria-label="Pedido para copiar" onFocus={e=>e.currentTarget.select()}/>}
      <label className="block space-y-1 text-sm font-semibold">Resposta do Nico
        <textarea className={estilos.campo} rows={3} maxLength={LIMITE_IMPORTACAO_NICO} value={resposta} disabled={gerando}
          onChange={e=>setResposta(e.target.value)} placeholder="Cole aqui a resposta completa do chat."/>
      </label>
      <button type="button" className={estilos.principal} disabled={!resposta.trim()||gerando} onClick={importar}>Abrir rascunho no editor</button>
    </div>}
  </section>;
}
