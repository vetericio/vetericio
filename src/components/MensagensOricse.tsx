import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Check, CheckCheck, ChevronLeft, ChevronRight, Download, MessageCircle, Paperclip, Plus, Search, Send, WifiOff, X } from "lucide-react";
import { supabaseBanco } from "@/integrations/supabase/client";
import { supabase } from "@/integrations/supabase/client";
import { enviarAnexoMensagemDrive, baixarAnexoMensagemDrive } from "@/lib/drive.functions";

type Props = { admin?: boolean; clinicaId?: string | null; children?: ReactNode };
type Anexo = { id: string; nome: string; mime: string; tamanho: number };
type Mensagem = { id: string; lado: "usuario" | "oricse"; texto: string; criada_em: string; lida: boolean; anexos?: Anexo[] };
type Destino = { clinica_id: string; clinica_nome: string; usuario_id: string; usuario_nome: string };
type Conversa = Destino & { id: string; atualizada_em: string; previa: string; nao_lidas: number };
type Selecao = { id: string; titulo: string; subtitulo: string };
type RPC = { rpc: (nome: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string } | null }> };

const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const DATA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" });
const PAGINA = 30;
const TAMANHO_HISTORICO = 50;
const MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]);
const ACEITOS = ".pdf,.jpg,.jpeg,.png,.webp,.txt,.docx,.xlsx";
const INPUT = "w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
const BOTAO = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const BOTAO_BORDA = BOTAO + " border border-border hover:bg-muted";
const BOTAO_PRIMARIO = BOTAO + " bg-primary text-primary-foreground hover:bg-primary/90";

function lerArquivoBase64(arquivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => typeof leitor.result === "string" ? resolve(leitor.result) : reject(new Error("Arquivo inválido."));
    leitor.onerror = () => reject(new Error("Não foi possível ler o anexo."));
    leitor.readAsDataURL(arquivo);
  });
}

class CaixaErro extends Error {
  constructor(readonly codigo?: string) {
    super(codigo === "42501"
      ? "A Caixa de mensagens não está disponível para esta conta."
      : codigo === "22023"
        ? "Confira a mensagem ou aguarde um instante antes de tentar de novo."
        : "Não foi possível conectar à Caixa de mensagens. Tente novamente.");
  }
}
async function chamar<T>(nome: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabaseBanco as unknown as RPC).rpc(nome, args);
  if (error) throw new CaixaErro(error.code);
  return data as T;
}
function falha(erro: unknown) {
  return erro instanceof CaixaErro ? erro.message : "Não foi possível conectar à Caixa de mensagens. Tente novamente.";
}
function juntar(anteriores: Mensagem[], novas: Mensagem[]) {
  const mapa = new Map(anteriores.map((item) => [item.id, item]));
  novas.forEach((item) => mapa.set(item.id, item));
  return [...mapa.values()].sort((a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id));
}
function iniciais(nome: string) {
  return nome.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "O";
}
function Avatar({ nome, oricse = false }: { nome: string; oricse?: boolean }) {
  if (oricse) return <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full border border-border p-1" style={{ backgroundColor: "#fff" }} aria-label="ORICSE">
    <img src="/oricse-favicon-192.png" alt="" className="size-full object-contain" style={{ backgroundColor: "#fff" }} />
  </span>;
  return <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{iniciais(nome)}</span>;
}

export function MensagensOricse({ admin = false, clinicaId = null, children }: Props) {
  if (admin) return <Caixa key="admin" admin interno={false} clinicaId={null}>{children}</Caixa>;
  // Desmonta as conversas ao trocar de clínica; não reaproveita dados do contexto anterior.
  return <CaixaPerfis key={clinicaId ?? "sem-clinica"} clinicaId={clinicaId}>{children}</CaixaPerfis>;
}

function CaixaPerfis({ clinicaId, children }: { clinicaId: string | null; children?: ReactNode }) {
  const [aba, setAba] = useState<"internas" | "suporte">("internas");
  if (!clinicaId) return <div className="grid gap-4">{children}<p className="rounded-2xl border p-5 text-sm text-muted-foreground">Selecione uma clínica para abrir a Caixa de mensagens.</p></div>;
  return <div className="mx-auto grid w-full max-w-6xl gap-4">
    {children}
    <nav className="flex flex-wrap gap-2" aria-label="Tipo de conversa">
      <button type="button" aria-current={aba === "internas" ? "page" : undefined}
        className={aba === "internas" ? BOTAO_PRIMARIO : BOTAO_BORDA} onClick={() => setAba("internas")}>Equipe da clínica</button>
      <button type="button" aria-current={aba === "suporte" ? "page" : undefined}
        className={aba === "suporte" ? BOTAO_PRIMARIO : BOTAO_BORDA} onClick={() => setAba("suporte")}>Atendimento ORICSE</button>
    </nav>
    <Caixa key={aba} admin={false} interno={aba === "internas"} clinicaId={clinicaId} />
  </div>;
}

function Caixa({ admin, interno, clinicaId, children }: { admin: boolean; interno: boolean; clinicaId: string | null; children?: ReactNode }) {
  const [selecao, setSelecao] = useState<Selecao | null>(null);
  const [lista, setLista] = useState<Conversa[]>([]);
  const [destinos, setDestinos] = useState<Destino[]>([]);
  const [nova, setNova] = useState(false);
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(0);
  const [proxima, setProxima] = useState(false);
  const [lendoLista, setLendoLista] = useState(true);
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState("");
  const [recarga, setRecarga] = useState(0);
  const [online, setOnline] = useState(true);
  const [historico, setHistorico] = useState<Mensagem[]>([]);
  const [lendo, setLendo] = useState(false);
  const [anteriores, setAnteriores] = useState(false);
  const [lendoAnteriores, setLendoAnteriores] = useState(false);
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const seletor = useRef<HTMLInputElement>(null);
  const historicoRef = useRef<HTMLDivElement>(null);
  const leitura = useRef<{ id: string; ate: string } | null>(null);
  const leituraPendente = useRef(false);
  const emSelecao = useRef<Selecao | null>(null);
  const envio = useRef<{ id: string; corpo: string; chave: string; arquivos: File[]; ids: string[];
    pendente?: string } | null>(null);
  const ocupado = useRef(false);
  const meuLado = admin ? "oricse" : "usuario";
  const id = selecao?.id ?? null;

  function abrir(novaSelecao: Selecao | null) {
    emSelecao.current = novaSelecao;
    leitura.current = null;
    envio.current = null;
    setHistorico([]);
    setTexto("");
    setArquivos([]);
    setAnteriores(false);
    setLendoAnteriores(false);
    setErro("");
    setLendo(!!novaSelecao);
    setSelecao(novaSelecao);
  }

  useEffect(() => {
    const verificar = () => setOnline(navigator.onLine);
    verificar();
    window.addEventListener("online", verificar);
    window.addEventListener("offline", verificar);
    return () => {
      window.removeEventListener("online", verificar);
      window.removeEventListener("offline", verificar);
      emSelecao.current = null;
    };
  }, []);

  useEffect(() => {
    if (admin || interno || !clinicaId || !online) return;
    let atual = true;
    setAbrindo(true);
    void chamar<string>("oricse_mensagens_abrir", { p_clinica: clinicaId }).then((conversaId) => {
      if (atual && !emSelecao.current) abrir({ id: conversaId, titulo: "Atendimento ORICSE", subtitulo: "Conversa privada com a equipe do ORICSE" });
    }).catch((e: unknown) => { if (atual) setErro(falha(e)); })
      .finally(() => { if (atual) setAbrindo(false); });
    return () => { atual = false; };
  }, [admin, interno, clinicaId, online, recarga]);

  useEffect(() => {
    if ((!admin && !interno) || !online || (interno && !clinicaId)) return;
    let atual = true;
    let ocupada = false;
    setLendoLista(true);
    const carregar = async (modoSilencioso = false) => {
      if (!atual || ocupada || (modoSilencioso && document.visibilityState !== "visible")) return;
      ocupada = true;
      try {
        const args = { p_busca: busca.trim(), p_pagina: pagina };
        if (nova) {
          const linhas = interno
            ? (await chamar<Destino[]>("oricse_mensagens_diretas_colegas", { p_clinica: clinicaId })).filter((d) =>
                !busca.trim() || d.usuario_nome.toLowerCase().includes(busca.trim().toLowerCase()))
            : await chamar<Destino[]>("oricse_mensagens_destinatarios", args);
          if (!atual) return;
          setDestinos(linhas.slice(0, PAGINA));
          setProxima(linhas.length > PAGINA);
        } else {
          const linhas = interno
            ? (await chamar<Conversa[]>("oricse_mensagens_diretas_conversas", { p_clinica: clinicaId })).filter((c) =>
                !busca.trim() || c.usuario_nome.toLowerCase().includes(busca.trim().toLowerCase()))
            : await chamar<Conversa[]>("oricse_mensagens_conversas_listar", args);
          if (!atual) return;
          setLista(linhas.slice(0, PAGINA));
          setProxima(linhas.length > PAGINA);
        }
      } catch (e) {
        if (atual && !modoSilencioso) setErro(falha(e));
        if (atual && e instanceof CaixaErro && e.codigo === "42501") {
          setLista([]);
          setDestinos([]);
          setProxima(false);
          abrir(null);
          setErro(falha(e));
        }
      } finally {
        ocupada = false;
        if (atual) setLendoLista(false);
      }
    };
    const debounce = window.setTimeout(() => { void carregar(); }, 200);
    const relogio = !nova ? window.setInterval(() => { void carregar(true); }, 10_000) : null;
    return () => { atual = false; window.clearTimeout(debounce); if (relogio !== null) window.clearInterval(relogio); };
  }, [admin, interno, clinicaId, busca, nova, online, pagina, recarga]);

  useEffect(() => {
    if (!id || !online) return;
    const conversaId = id;
    let atual = true;
    let ocupada = false;
    let primeira = true;
    const carregar = async (silencioso = false) => {
      if (!atual || ocupada || (silencioso && document.visibilityState !== "visible")) return;
      ocupada = true;
      try {
        const linhas = interno
          ? await chamar<Mensagem[]>("oricse_mensagens_diretas_listar", { p_conversa: conversaId })
          : await chamar<Mensagem[]>("oricse_mensagens_listar", { p_conversa: conversaId, p_admin: admin });
        if (!atual || emSelecao.current?.id !== conversaId) return;
        const pane = historicoRef.current;
        const seguir = primeira || !pane || pane.scrollHeight - pane.scrollTop - pane.clientHeight < 100;
        setHistorico((prev) => juntar(prev, linhas.slice(0, TAMANHO_HISTORICO)));
        if (primeira) setAnteriores(linhas.length > TAMANHO_HISTORICO);
        primeira = false;
        if (seguir) requestAnimationFrame(() => {
          if (atual && historicoRef.current) historicoRef.current.scrollTop = historicoRef.current.scrollHeight;
        });
      } catch (e) {
        if (atual && (!silencioso || (e instanceof CaixaErro && e.codigo === "42501"))) setErro(falha(e));
        if (atual && e instanceof CaixaErro && e.codigo === "42501") setHistorico([]);
      } finally {
        ocupada = false;
        if (atual) setLendo(false);
      }
    };
    const aoVoltar = () => { void carregar(true); };
    void carregar();
    const relogio = window.setInterval(aoVoltar, 7_000);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      atual = false;
      window.clearInterval(relogio);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [admin, interno, id, online, recarga]);

  function marcarSeVisivel(ate: string | undefined) {
    const pane = historicoRef.current;
    const conversa = emSelecao.current;
    if (!ate || !conversa || !pane || document.visibilityState !== "visible" ||
      pane.scrollHeight - pane.scrollTop - pane.clientHeight >= 100 || leituraPendente.current ||
      (leitura.current?.id === conversa.id && leitura.current.ate === ate)) return;
    leituraPendente.current = true;
    void chamar<void>(interno ? "oricse_mensagens_diretas_lida" : "oricse_mensagens_marcar_lida",
      interno ? { p_conversa: conversa.id, p_ate: ate } : {
        p_conversa: conversa.id, p_admin: admin, p_ate: ate,
      }).then(() => {
      if (emSelecao.current?.id === conversa.id) {
        leitura.current = { id: conversa.id, ate };
        if (admin || interno) setLista((prev) => prev.map((item) => item.id === conversa.id ? { ...item, nao_lidas: 0 } : item));
      }
    }).catch(() => {}).finally(() => { leituraPendente.current = false; });
  }

  const maisRecente = historico.at(-1)?.id;
  useEffect(() => {
    if (!online || !maisRecente) return;
    const timer = window.setTimeout(() => marcarSeVisivel(maisRecente), 120);
    const aoVoltar = () => marcarSeVisivel(maisRecente);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", aoVoltar); };
    // O disparo só muda se chegar uma mensagem nova ou a conexão voltar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, maisRecente, online]);

  async function verAnteriores() {
    if (!id || !historico[0] || lendoAnteriores) return;
    const inicio = historico[0].id;
    const pane = historicoRef.current;
    const altura = pane?.scrollHeight ?? 0;
    const topo = pane?.scrollTop ?? 0;
    setLendoAnteriores(true);
    try {
      const linhas = interno
        ? await chamar<Mensagem[]>("oricse_mensagens_diretas_listar", { p_conversa: id, p_antes: inicio })
        : await chamar<Mensagem[]>("oricse_mensagens_listar", { p_conversa: id, p_admin: admin, p_antes: inicio });
      if (emSelecao.current?.id !== id) return;
      setHistorico((prev) => juntar(prev, linhas.slice(0, TAMANHO_HISTORICO)));
      setAnteriores(linhas.length > TAMANHO_HISTORICO);
      requestAnimationFrame(() => { if (pane && emSelecao.current?.id === id) pane.scrollTop = topo + pane.scrollHeight - altura; });
    } catch (e) { if (emSelecao.current?.id === id) setErro(falha(e)); }
    finally { if (emSelecao.current?.id === id) setLendoAnteriores(false); }
  }

  async function iniciar(destino: Destino) {
    if (abrindo || !online) return;
    setAbrindo(true);
    try {
      const conversa = interno
        ? await chamar<string>("oricse_mensagens_diretas_abrir", { p_clinica: destino.clinica_id, p_alvo: destino.usuario_id })
        : await chamar<string>("oricse_mensagens_abrir", { p_clinica: destino.clinica_id, p_alvo: destino.usuario_id });
      abrir({ id: conversa, titulo: destino.usuario_nome, subtitulo: destino.clinica_nome });
      setNova(false);
      setBusca("");
      setPagina(0);
    } catch (e) { setErro(falha(e)); }
    finally { setAbrindo(false); }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const corpo = texto.trim();
    if (!id || (!corpo && !arquivos.length) || !online || ocupado.current) return;
    ocupado.current = true;
    const tentativa = envio.current?.id === id && envio.current.corpo === corpo &&
      envio.current.arquivos.length === arquivos.length && envio.current.arquivos.every((f, i) => f === arquivos[i])
      ? envio.current : { id, corpo, chave: crypto.randomUUID(), arquivos: [...arquivos], ids: [] };
    envio.current = tentativa;
    setErro("");
    setEnviando(true);
    try {
      const accessToken = (await supabase.auth.getSession()).data.session?.access_token;
      if (!accessToken) throw new Error("Faça login novamente antes de anexar arquivos.");
      for (let indice = tentativa.ids.length; indice < tentativa.arquivos.length; indice++) {
        const arquivo = tentativa.arquivos[indice];
        const nome = arquivo.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").trim().slice(0, 160) || "arquivo";
        const anexoId = tentativa.pendente || await chamar<string>(interno ? "oricse_mensagens_diretas_reservar" : "oricse_mensagens_anexo_reservar",
          interno ? { p_conversa: id, p_nome: nome, p_mime: arquivo.type, p_tamanho: arquivo.size } :
            { p_conversa: id, p_admin: admin, p_nome: nome, p_mime: arquivo.type, p_tamanho: arquivo.size });
        tentativa.pendente = anexoId;
        try {
          await enviarAnexoMensagemDrive({ data: {
            accessToken, conversaId: id, anexoId, interno, admin,
            nome, mimeType: arquivo.type as never, base64: await lerArquivoBase64(arquivo),
          }});
        } catch {
          throw new Error("Não foi possível anexar o arquivo. Tente novamente.");
        }
        tentativa.ids.push(anexoId);
        tentativa.pendente = undefined;
      }
      const item = interno
        ? await chamar<Mensagem>("oricse_mensagens_diretas_enviar", {
          p_conversa: id, p_texto: corpo, p_chave: tentativa.chave, p_anexos: tentativa.ids,
        })
        : tentativa.ids.length
          ? await chamar<Mensagem>("oricse_mensagens_enviar_com_anexos", {
            p_conversa: id, p_admin: admin, p_texto: corpo, p_chave: tentativa.chave, p_anexos: tentativa.ids,
          })
          : await chamar<Mensagem>("oricse_mensagens_enviar", {
            p_conversa: id, p_admin: admin, p_texto: corpo, p_chave: tentativa.chave,
          });
      if (emSelecao.current?.id === id) {
        envio.current = null;
        setHistorico((prev) => juntar(prev, [item]));
        setTexto((prev) => prev.trim() === corpo ? "" : prev);
        setArquivos([]);
        if (seletor.current) seletor.current.value = "";
        requestAnimationFrame(() => {
          if (emSelecao.current?.id === id && historicoRef.current) historicoRef.current.scrollTop = historicoRef.current.scrollHeight;
        });
      }
    } catch (e) { if (emSelecao.current?.id === id) setErro(e instanceof Error && !(e instanceof CaixaErro) ? e.message : falha(e)); }
    finally { ocupado.current = false; setEnviando(false); }
  }

  function selecionarArquivos(lista: FileList | null) {
    if (!lista?.length) return;
    const novos = [...lista];
    if (arquivos.length + novos.length > 3) { setErro("Selecione até 3 arquivos por mensagem."); return; }
    if (novos.some((f) => !MIME.has(f.type) || f.size < 1 || f.size > 10 * 1024 * 1024)) {
      setErro("Use PDF, imagem, TXT, DOCX ou XLSX, com até 10 MB por arquivo."); return;
    }
    envio.current = null;
    setArquivos((prev) => [...prev, ...novos]);
    setErro("");
    if (seletor.current) seletor.current.value = "";
  }

  async function baixar(anexo: Anexo, conversaId: string) {
    let url: string;
    try {
      const accessToken = (await supabase.auth.getSession()).data.session?.access_token;
      if (!accessToken) throw new Error("Sessão expirada.");
      const resposta = await baixarAnexoMensagemDrive({ data: { accessToken, conversaId, anexoId: anexo.id, interno, admin } });
      const base64 = resposta.dataUrl.split(",", 2)[1];
      if (!base64) throw new Error("Arquivo inválido.");
      const bytes = Uint8Array.from(atob(base64), caractere => caractere.charCodeAt(0));
      url = URL.createObjectURL(new Blob([bytes], { type: anexo.mime }));
    } catch { setErro("Não foi possível baixar o anexo."); return; }
    const link = document.createElement("a");
    link.href = url;
    link.download = anexo.nome;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function alternarNova() { setNova((v) => !v); setBusca(""); setPagina(0); setErro(""); }

  if (!admin && !clinicaId) {
    return <div className="grid gap-4">{children}<p className="rounded-2xl border p-5 text-sm text-muted-foreground">Selecione uma clínica para abrir a Caixa de mensagens.</p></div>;
  }

  return (
    <section className="mx-auto grid w-full max-w-6xl gap-4 text-foreground" aria-label="Caixa de mensagens">
      {children}
      {!online && <p role="status" className="flex items-center gap-2 rounded-xl border bg-muted/40 px-4 py-2 text-sm"><WifiOff className="size-4" aria-hidden="true" />Sem conexão. As conversas anteriores ficam guardadas no ORICSE.</p>}
      {erro && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-2 text-sm">
        <span>{erro}</span>
        <button type="button" className={BOTAO_BORDA} onClick={() => { setErro(""); setRecarga((v) => v + 1); }}>Tentar novamente</button>
      </div>}
      <div className={"grid min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm " + ((admin || interno) ? "md:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)]" : "")}>
        {(admin || interno) && (
          <aside aria-label={nova ? "Destinatários" : "Conversas"} className={"min-w-0 md:border-r " + (selecao ? "hidden md:block" : "")}>
            <div className="grid gap-3 border-b p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold">{nova ? "Nova conversa" : "Conversas"}</h2>
                <button type="button" className={BOTAO_BORDA} onClick={alternarNova}>
                  {nova ? <><ArrowLeft className="size-4" aria-hidden="true" />Voltar</> : <><Plus className="size-4" aria-hidden="true" />Nova</>}
                </button>
              </div>
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <span className="sr-only">Buscar por nome ou clínica</span>
                <input className={INPUT + " pl-9"} placeholder="Buscar nome ou clínica" value={busca} maxLength={120}
                  onChange={(event) => { setBusca(event.target.value); setPagina(0); }} />
              </label>
            </div>
            <ul className="max-h-[61dvh] min-h-48 divide-y overflow-y-auto">
              {lendoLista ? <li className="p-4 text-sm text-muted-foreground">Carregando...</li> :
                nova ? destinos.length === 0 ? <li className="p-4 text-sm text-muted-foreground">Nenhum usuário disponível.</li> :
                  destinos.map((item) => (
                    <li key={item.clinica_id + item.usuario_id}>
                      <button type="button" disabled={abrindo || !online} onClick={() => { void iniciar(item); }}
                        className="flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted disabled:opacity-50">
                        <Avatar nome={item.usuario_nome} />
                        <span className="grid min-w-0 flex-1"><span className="truncate text-sm font-semibold">{item.usuario_nome}</span><span className="truncate text-xs text-muted-foreground">{item.clinica_nome}</span></span>
                      </button>
                    </li>
                  )) : lista.length === 0 ? <li className="p-4 text-sm text-muted-foreground">Nenhuma conversa encontrada.</li> :
                  lista.map((item) => (
                    <li key={item.id}>
                      <button type="button" aria-current={item.id === id ? "true" : undefined} onClick={() => abrir({ id: item.id, titulo: item.usuario_nome, subtitulo: item.clinica_nome })}
                        className={"flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted " + (item.id === id ? "bg-muted/70" : "")}>
                        <Avatar nome={item.usuario_nome} />
                        <span className="grid min-w-0 flex-1">
                          <span className="truncate text-sm font-semibold">{item.usuario_nome}</span>
                          <span className="truncate text-xs text-muted-foreground">{item.clinica_nome} · {item.previa}</span>
                        </span>
                        {item.nao_lidas > 0 && <span aria-label={item.nao_lidas + " mensagens não lidas"} className="shrink-0 rounded-full bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground">{item.nao_lidas >= 100 ? "99+" : item.nao_lidas}</span>}
                      </button>
                    </li>
                  ))}
            </ul>
            {(pagina > 0 || proxima) && <div className="flex items-center justify-between gap-2 border-t p-3">
              <button type="button" aria-label="Página anterior" className={BOTAO_BORDA} disabled={pagina === 0 || lendoLista} onClick={() => setPagina((v) => Math.max(0, v - 1))}><ChevronLeft className="size-4" aria-hidden="true" /></button>
              <span className="text-xs text-muted-foreground">Página {pagina + 1}</span>
              <button type="button" aria-label="Próxima página" className={BOTAO_BORDA} disabled={!proxima || lendoLista} onClick={() => setPagina((v) => v + 1)}><ChevronRight className="size-4" aria-hidden="true" /></button>
            </div>}
          </aside>
        )}
        {selecao ? (
          <div className="flex h-[min(72dvh,46rem)] min-h-[23rem] min-w-0 flex-col">
            <header className="flex min-w-0 items-center gap-3 border-b bg-card px-3 py-3 sm:px-5">
              {(admin || interno) && <button type="button" aria-label="Voltar às conversas" className={BOTAO_BORDA + " md:hidden"} onClick={() => abrir(null)}><ArrowLeft className="size-4" aria-hidden="true" /></button>}
              <Avatar nome={selecao.titulo} oricse={!admin && !interno} />
              <div className="min-w-0"><h2 className="truncate text-sm font-semibold sm:text-base">{selecao.titulo}</h2><p className="truncate text-xs text-muted-foreground">{selecao.subtitulo}</p></div>
            </header>
            <div ref={historicoRef} onScroll={() => { if (online) marcarSeVisivel(maisRecente); }} className="min-h-0 flex-1 overflow-y-auto bg-muted/35 px-3 py-4 sm:px-6">
              {anteriores && <div className="mb-4 text-center"><button type="button" className={BOTAO_BORDA} disabled={lendoAnteriores || !online} onClick={() => { void verAnteriores(); }}>{lendoAnteriores ? "Carregando..." : "Carregar mensagens anteriores"}</button></div>}
              {lendo ? <p role="status" className="mt-5 text-center text-sm text-muted-foreground">Abrindo conversa...</p> :
                historico.length === 0 ? <p className="mt-5 text-center text-sm text-muted-foreground">Nenhuma mensagem ainda. Escreva abaixo para começar.</p> :
                  <ol className="grid gap-2" aria-label="Histórico de mensagens">
                    {historico.map((item, indice) => {
                      const data = new Date(item.criada_em);
                      const antes = historico[indice - 1];
                      const novoDia = !antes || DATA.format(data) !== DATA.format(new Date(antes.criada_em));
                      const minha = item.lado === meuLado;
                      return <li key={item.id} className="min-w-0">
                        {novoDia && <p className="my-3 text-center text-xs font-medium text-muted-foreground"><time dateTime={item.criada_em}>{DATA.format(data)}</time></p>}
                        <div className={"flex " + (minha ? "justify-end" : "justify-start")}>
                          <div className={"max-w-[88%] rounded-2xl px-3 py-2 text-sm shadow-sm sm:max-w-[75%] " + (minha ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border border-border bg-card text-card-foreground")}>
                            {item.texto && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{item.texto}</p>}
                            {!!item.anexos?.length && <div className="mt-1 grid gap-1">
                              {item.anexos.map((anexo) => <button key={anexo.id} type="button"
                                className="flex min-w-0 items-center gap-2 rounded-lg border border-current/30 px-2 py-2 text-left hover:bg-muted/20"
                                title={`Baixar ${anexo.nome}`} onClick={() => { void baixar(anexo, selecao.id); }}>
                                <Download className="size-4 shrink-0" aria-hidden="true" />
                                <span className="min-w-0 truncate">{anexo.nome}</span>
                                <span className="shrink-0 text-xs opacity-75">{Math.ceil(anexo.tamanho / 1024)} KB</span>
                              </button>)}
                            </div>}
                            <p className="mt-1 flex items-center justify-end gap-1 text-[11px] opacity-85">
                              <time dateTime={item.criada_em}>{HORA.format(data)}</time>
                              {minha && (item.lida ? <CheckCheck className="size-3.5" aria-label="Lida" /> : <Check className="size-3.5" aria-label="Enviada" />)}
                            </p>
                          </div>
                        </div>
                      </li>;
                    })}
                  </ol>}
            </div>
            <form className="flex shrink-0 flex-wrap items-end gap-2 border-t bg-card p-3 sm:p-4" onSubmit={(event) => { void enviar(event); }}>
              {!!arquivos.length && <div className="flex w-full flex-wrap gap-2" aria-label="Arquivos selecionados">
                {arquivos.map((arquivo, indice) => <span key={indice} className="inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-xs">
                  <Paperclip className="size-3.5 shrink-0" aria-hidden="true" /><span className="max-w-48 truncate">{arquivo.name}</span>
                  <button type="button" className="rounded p-1 hover:bg-muted" aria-label={`Remover ${arquivo.name}`} disabled={enviando}
                    onClick={() => { envio.current = null; setArquivos((prev) => prev.filter((_, i) => i !== indice)); }}><X className="size-3.5" /></button>
                </span>)}
              </div>}
              <input ref={seletor} type="file" className="sr-only" multiple accept={ACEITOS} aria-label="Selecionar arquivos"
                onChange={(event) => selecionarArquivos(event.target.files)} />
              <button type="button" className={BOTAO_BORDA + " min-h-11 shrink-0"} title="Anexar arquivos" aria-label="Anexar arquivos"
                disabled={enviando || !online || arquivos.length >= 3} onClick={() => seletor.current?.click()}>
                <Paperclip className="size-4" aria-hidden="true" />
              </button>
              <label className="min-w-0 flex-1">
                <span className="sr-only">Mensagem</span>
                <textarea autoComplete="off" className={INPUT + " block min-h-11 resize-none"} placeholder="Escreva sua mensagem" rows={2} maxLength={4000} value={texto} disabled={enviando}
                  onChange={(event) => setTexto(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }} />
              </label>
              <button type="submit" className={BOTAO_PRIMARIO + " min-h-11 shrink-0"} aria-label={enviando ? "Enviando" : "Enviar mensagem"} disabled={(!texto.trim() && !arquivos.length) || enviando || !online}>
                <Send className="size-4" aria-hidden="true" /><span className="hidden sm:inline">{enviando ? "Enviando" : "Enviar"}</span>
              </button>
            </form>
          </div>
        ) : (
          <div className={"min-h-[24rem] place-items-center p-6 text-center " + ((admin || interno) ? "hidden md:grid" : "grid")}>
            <div className="grid justify-items-center gap-2">
              <MessageCircle className="size-10 text-primary" aria-hidden="true" />
              <p className="font-semibold">{admin || interno ? "Abra uma conversa" : "Atendimento ORICSE"}</p>
              <p className="text-sm text-muted-foreground">{admin || interno ? "Escolha uma conversa ou inicie uma nova." : abrindo ? "Abrindo sua conversa..." : "Sua conversa aparece aqui quando a conexão estiver disponível."}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
