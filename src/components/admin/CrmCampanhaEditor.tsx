import {CrmMensagemRica,htmlComImagensMensagem,type ImagemMensagem} from "./CrmMensagemRica";
import {lerMensagem,referenciasMensagem} from "@/lib/oricse-crm-mensagem";
import { LIMITE_ARQUIVOS_CAMPANHA, LIMITE_IMAGENS_ASSINATURA, TIPOS_ANEXOS_CAMPANHA,nomeArquivoSeguro,tipoAnexoCampanha, TIPOS_IMAGENS_ASSINATURA, tamanhoBase64, lerArquivoCampanha, imagemAssinaturaVisivel, type ArquivoCampanhaBase64 } from "@/lib/oricse-crm-campanha-arquivos";
import { CalendarClock, Eye, FilePlus2, Mail, Paperclip, Trash2 } from "lucide-react";
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { AdminProgress } from "@/components/admin/AdminProgress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const ZONA = "America/Sao_Paulo";
const MAX_ANEXOS = 5;
const MAX_BYTES = LIMITE_ARQUIVOS_CAMPANHA;
const campo = "min-h-11 w-full rounded-lg border bg-background px-3 text-sm disabled:opacity-60";
const botao =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm font-semibold disabled:opacity-50";
const primario =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50";

export type DadosCrmCampanhaEditor = {
  assunto: string;
  mensagem: string;
  assinatura: string;
  imagensMensagem?:ImagemMensagem[];
  assinaturaImagens?:ArquivoCampanhaBase64[];
  anexos: File[];
  /** ISO UTC, convertido da data e hora de Brasília, ou null em rascunho. */
  agendadoPara: string | null;
};

type Props = {
  totalElegiveis: number;
  abrirDireto?: boolean;
  onPrepararRevisao?: (dados: DadosCrmCampanhaEditor) => Promise<{total:number;amostra:readonly {email:string;nome?:string|null;novo_cadastro?:boolean}[]}>;
  assinaturaInicial?: string;
  rascunhoInicial?: DadosCrmCampanhaEditor;
  podeAgendar?: boolean;
  permitirArquivos?: boolean;
  permitirImagens?: boolean;
  onImportarAssinatura?: () => Promise<{assinatura:string;imagens?:ArquivoCampanhaBase64[];imagensOmitidas?:number}|{aviso:string}>;
  onSalvarRascunho?: (dados: DadosCrmCampanhaEditor) => Promise<void>;
  onAgendar?: (dados: DadosCrmCampanhaEditor) => Promise<void>;
};

const horario = new Intl.DateTimeFormat("sv-SE", {
  timeZone: ZONA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const diaHora = new Intl.DateTimeFormat("pt-BR", {
  timeZone: ZONA,
  dateStyle: "short",
  timeStyle: "short",
});

function horarioLocal(valor?: string | null): string {
  if (!valor) return "";
  const instante = new Date(valor);
  if (!Number.isFinite(instante.getTime())) return "";
  const p = Object.fromEntries(
    horario.formatToParts(instante).map(({ type, value }) => [type, value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

function agendamentoCrmParaUtc(valor: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor)) return null;
  const alvo = Date.parse(valor + ":00Z");
  if (!Number.isFinite(alvo) || new Date(alvo).toISOString().slice(0, 16) !== valor) return null;
  let candidato = alvo;
  for (let n = 0; n < 4; n++) {
    const local = horarioLocal(new Date(candidato).toISOString());
    if (local === valor) return new Date(candidato).toISOString();
    const equivalente = Date.parse(local + ":00Z");
    if (!Number.isFinite(equivalente)) return null;
    candidato += alvo - equivalente;
  }
  return null;
}

function resumirAnexo(arquivo: File): string {
  if (arquivo.size < 1024) return `${arquivo.size} B`;
  if (arquivo.size < 1024 * 1024) return `${Math.ceil(arquivo.size / 1024)} KB`;
  return `${(arquivo.size / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

function ChamadaAgendar({ total }: { total: number }) {
  return (
    <p className="text-sm text-muted-foreground">
      {total === 1
        ? "1 contato autorizou receber campanhas."
        : `${total.toLocaleString("pt-BR")} contatos autorizaram receber campanhas.`}{" "}
      Cada contato recebe um e-mail individual. Quem pediu para não receber fica de fora.
    </p>
  );
}

export function CrmCampanhaEditor({
  totalElegiveis, abrirDireto=false, onPrepararRevisao,
  assinaturaInicial = "",
  rascunhoInicial,
  podeAgendar = false,
  permitirArquivos = true,
  permitirImagens = permitirArquivos,
  onImportarAssinatura,
  onSalvarRascunho,
  onAgendar,
}: Props) {
  const id = useId();
  const [abrir, setAbrir] = useState(abrirDireto || Boolean(rascunhoInicial));
  const [assunto, setAssunto] = useState(rascunhoInicial?.assunto ?? "");
  const [mensagem, setMensagem] = useState(rascunhoInicial?.mensagem ?? "");
  const [imagensMensagem,setImagensMensagem]=useState(rascunhoInicial?.imagensMensagem??[]);
  const [mensagemValida,setMensagemValida]=useState(true);
  const nosAtuais=(()=>{try{return lerMensagem(mensagem)}catch{return null;}})();
  const refsAtuais=nosAtuais?referenciasMensagem(nosAtuais):new Set<string>();
  const imagensUsadas=imagensMensagem.filter(x=>refsAtuais.has(x.imagemCorpo));
  const bytesCorpo=imagensUsadas.reduce((n,a)=>n+tamanhoBase64(a.base64),0);
  const [assinaturaImagens,setAssinaturaImagens]=useState<ArquivoCampanhaBase64[]>(rascunhoInicial?.assinaturaImagens??[]);
  const [assinatura, setAssinatura] = useState(rascunhoInicial?.assinatura ?? assinaturaInicial);
  const [data, setData] = useState(() => horarioLocal(rascunhoInicial?.agendadoPara));
  const [anexos, setAnexos] = useState<File[]>(() => [...(rascunhoInicial?.anexos ?? [])]);
  const [previa, setPrevia] = useState<{ dados: DadosCrmCampanhaEditor; total: number; amostra?:readonly {email:string;nome?:string|null;novo_cadastro?:boolean}[] } | null>(
    null,
  );
  const [revisado, setRevisado] = useState(false);
  const [falhaAnexo, setFalhaAnexo] = useState("");
  const [falha, setFalha] = useState("");
  const [retorno, setRetorno] = useState("");
  const [operacao, setOperacao] = useState<"salvar" | "agendar" | "assinatura" | "revisao" | null>(null);
  const emAndamento = useRef(false);
  const total = Number.isFinite(totalElegiveis) ? Math.max(0, Math.floor(totalElegiveis)) : 0;
  const liberado = Boolean(podeAgendar && onAgendar);
  const ocupado = operacao !== null;
  const campoAssinatura = assinatura.trim();

  function dadosAtuais(): DadosCrmCampanhaEditor {
    return {
      assunto: assunto.trim(),
      mensagem: mensagem.trim(),
      imagensMensagem:imagensUsadas,
      assinatura: campoAssinatura,
      assinaturaImagens:[...assinaturaImagens],
      anexos: [...anexos],
      agendadoPara: agendamentoCrmParaUtc(data),
    };
  }

  function escolherAnexos(evento: ChangeEvent<HTMLInputElement>) {
    if(ocupado||!mensagemValida)return;
    const novos = Array.from(evento.currentTarget.files || []).map(f=>{
      const tipo=tipoAnexoCampanha(f.name);return tipo?new File([f],f.name,{type:tipo}):f;
    });
    evento.currentTarget.value = "";
    if (!novos.length) return;
    const mesclados = [...anexos, ...novos];
    if (
      novos.some(
        (a) =>
          a.size <= 0 ||
          !nomeArquivoSeguro(a.name) || tipoAnexoCampanha(a.name)!==a.type,
      )
    ) {
      setFalhaAnexo(
        "Use arquivos nos formatos permitidos, não vazios, com nomes de até 80 caracteres.",
      );
      return;
    }
    if (mesclados.length > MAX_ANEXOS || mesclados.reduce((n, a) => n + a.size, 0) + assinaturaImagens.reduce((n,a)=>n+tamanhoBase64(a.base64),0) + bytesCorpo > MAX_BYTES) {
      setFalhaAnexo("Use até 5 anexos. Anexos e imagens da mensagem e da assinatura juntos não podem passar de 25 MB.");
      return;
    }
    setFalhaAnexo("");
    setAnexos(mesclados);
  }

  async function abrirPrevia(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if(emAndamento.current)return;
    const dados = dadosAtuais();
    setRetorno("");
    if (!dados.assunto || !dados.mensagem || !mensagemValida) {
      setFalha("Preencha o assunto e confira a mensagem para revisar.");
      return;
    }
    if (data && !dados.agendadoPara) {
      setFalha("Confira a data e o horário de Brasília.");
      return;
    }
    setFalha("");
    setRevisado(false);
    if(!onPrepararRevisao){setPrevia({ dados, total });return;}
    emAndamento.current=true;
    setOperacao("revisao");
    try {
      const conferido=await onPrepararRevisao(dados);
      setPrevia({dados,total:conferido.total,amostra:conferido.amostra});
    } catch {
      setFalha("O público ou o rascunho mudou. Confira os destinatários e tente revisar novamente.");
    } finally {
      emAndamento.current=false;setOperacao(null);
    }
  }

  async function salvarOuAgendar(acao: "salvar" | "agendar") {
    const callback = acao === "salvar" ? onSalvarRascunho : onAgendar;
    if (!callback || emAndamento.current) return;
    const dados = acao === "salvar" ? dadosAtuais() : previa?.dados;
    if (!dados || (acao==="salvar"&&!mensagemValida)) return;
    if (
      acao === "agendar" &&
      (!liberado ||
        !revisado ||
        !total ||
        total !== previa?.total ||
        !dados.agendadoPara ||
        Date.parse(dados.agendadoPara) <= Date.now())
    )
      return;
    setFalha("");
    setRetorno("");
    emAndamento.current = true;
    setOperacao(acao);
    try {
      await callback(dados);
      setRetorno(
        acao === "salvar"
          ? "Rascunho salvo."
          : "Campanha agendada. Nenhum e-mail foi enviado agora.",
      );
      if (acao === "agendar") {
        setPrevia(null);
        setRevisado(false);
        setAssunto("");
        setMensagem("");setImagensMensagem([]);
        setAssinaturaImagens([]);
        setData("");
        setAnexos([]);
        setFalhaAnexo("");
      }
    } catch {
      setFalha(
        acao === "salvar"
          ? "Não foi possível confirmar o rascunho."
          : "Não foi possível confirmar o agendamento. Confira as campanhas já agendadas antes de tentar outra vez.",
      );
    } finally {
      emAndamento.current = false;
      setOperacao(null);
    }
  }

  async function importarAssinatura() {
    if (!onImportarAssinatura || emAndamento.current) return;
    emAndamento.current = true;
    setOperacao("assinatura");
    setFalha("");
    setRetorno("");
    try {
      const retorno=await onImportarAssinatura();
      if("aviso" in retorno){setFalha(retorno.aviso);return;}
      const imagens=retorno.imagens??[];
      if(bytesCorpo+anexos.reduce((n,a)=>n+a.size,0)+imagens.reduce((n,a)=>n+tamanhoBase64(a.base64),0)>MAX_BYTES) {
        setFalha("Os anexos e a assinatura juntos passam de 25 MB. Reduza os arquivos e importe de novo.");return;
      }
      setAssinatura(retorno.assinatura);
      setAssinaturaImagens(imagens);
      setRetorno(imagens.length?"Assinatura importada com imagem. Confira na prévia.":"Assinatura em texto importada.");
      if(retorno.imagensOmitidas)setFalha(permitirImagens
        ? "O Gmail não liberou uma ou mais imagens. Você pode anexar a imagem da assinatura aqui."
        : "Imagens da assinatura foram omitidas, pois campanhas pelo Sender aceitam somente texto e links.");
    } catch {
      setFalha("Não foi possível consultar a assinatura agora. Se preferir, cole o texto no campo de assinatura.");
    } finally {
      emAndamento.current = false;
      setOperacao(null);
    }
  }

  async function escolherImagemAssinatura(evento:ChangeEvent<HTMLInputElement>) {
    const file=evento.currentTarget.files?.[0];evento.currentTarget.value="";
    if(!file||ocupado||emAndamento.current)return;
    const tamanho=assinaturaImagens.reduce((n,a)=>n+tamanhoBase64(a.base64),0)+file.size;
    if(!TIPOS_IMAGENS_ASSINATURA.some(t=>t===file.type)||!file.size||file.size>256*1024||
      assinaturaImagens.length>=3||tamanho>LIMITE_IMAGENS_ASSINATURA||bytesCorpo+anexos.reduce((n,a)=>n+a.size,0)+tamanho>MAX_BYTES){
      setFalha("Use até 3 imagens PNG, JPEG ou GIF, de até 256 KB cada e 512 KB no total da assinatura.");return;
    }
    emAndamento.current=true;setOperacao("assinatura");
    try {const arquivo=await lerArquivoCampanha(file); setAssinaturaImagens(a=>[...a,arquivo]);setFalha("");}
    catch {setFalha("Não foi possível ler a imagem. Confira se o arquivo é PNG, JPEG ou GIF.");}
    finally {emAndamento.current=false;setOperacao(null);}
  }

  const previaFutura = Boolean(
    previa?.dados.agendadoPara && Date.parse(previa.dados.agendadoPara) > Date.now(),
  );
  const publicoMudou = previa ? previa.total !== total : false;
  const progresso = operacao === "agendar" ? "Confirmando o agendamento…" : operacao === "assinatura" ? "Buscando assinatura do Gmail…" : operacao === "revisao" ? "Conferindo a lista final de destinatários…" : "Salvando o rascunho…";

  return (
    <section
      aria-labelledby={id + "-titulo"}
      className="grid gap-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <span className="rounded-xl bg-primary/10 p-2.5 text-primary">
            <Mail aria-hidden="true" size={20} />
          </span>
          <div>
            <h3 id={id + "-titulo"} className="font-bold">
              Campanhas por e-mail
            </h3>
            <p className="text-sm text-muted-foreground">
              Escreva a campanha, revise e escolha quando enviar.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={ocupado}
          className={botao}
          aria-expanded={abrir}
          aria-controls={id + "-form"}
          onClick={() => setAbrir(!abrir)}
        >
          {abrir ? "Fechar editor" : "Nova campanha"}
        </button>
      </div>
      {retorno && (
        <p role="status" className="rounded-lg bg-primary/10 p-3 text-sm font-semibold">
          {retorno}
        </p>
      )}
      {abrir && (
        <form id={id + "-form"} onSubmit={abrirPrevia} className="grid gap-4 border-t pt-4">
          <ChamadaAgendar total={total} />
          {!liberado && (
            <p className="rounded-lg border bg-muted/50 p-3 text-sm">
              Agendamento indisponível. Você pode revisar, mas nenhum e-mail será enviado.
            </p>
          )}
          <fieldset disabled={ocupado} className="grid gap-3">
            <label className="grid gap-1 text-sm font-semibold">
              Assunto
              <input
                className={campo}
                value={assunto}
                maxLength={160}
                required
                onChange={(e) => setAssunto(e.target.value)}
              />
            </label>
            <CrmMensagemRica valor={mensagem} imagens={imagensMensagem} ocupado={ocupado} permitirImagens={permitirImagens}
              limiteBytes={MAX_BYTES-bytesCorpo-anexos.reduce((n,f)=>n+f.size,0)-assinaturaImagens.reduce((n,f)=>n+tamanhoBase64(f.base64),0)}
              onChange={(valor,imagens,valida)=>{setMensagem(valor);setImagensMensagem(imagens);setMensagemValida(valida);}} />
            <label className="grid gap-1 text-sm font-semibold">
              Assinatura
              <textarea
                className={campo + " min-h-20 py-2"}
                value={assinatura}
                maxLength={1500}
                aria-describedby={id + "-assinatura"}
                onChange={(e) => setAssinatura(e.target.value)}
              />
              <span id={id + "-assinatura"} className="text-xs font-normal text-muted-foreground">
                Cole a assinatura que usa no Gmail. Ela será incluída no fim da mensagem.
              </span>
            </label>
            {onImportarAssinatura && <button type="button" disabled={ocupado} className={botao + " justify-self-start"}
              onClick={()=>void importarAssinatura()}>Importar assinatura do Gmail</button>}
            {permitirImagens && <label className="grid gap-1 text-sm font-semibold">
              Adicionar imagem à assinatura
              <input type="file" disabled={ocupado} accept={TIPOS_IMAGENS_ASSINATURA.join(",")} className={campo+" py-2"} onChange={escolherImagemAssinatura}/>
            </label>}
            {!!assinaturaImagens.length && <ul className="grid gap-2">
              {assinaturaImagens.map((a,i)=><li key={i} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
                {imagemAssinaturaVisivel(a)&&<img src={imagemAssinaturaVisivel(a)} alt={a.nome} className="max-h-28 max-w-full object-contain"/>}
                <button type="button" disabled={ocupado} className={botao} aria-label={"Remover "+a.nome}
                  onClick={()=>setAssinaturaImagens(xs=>xs.filter((_,j)=>i!==j))}>Remover imagem</button>
              </li>)}
            </ul>}
            {(permitirArquivos||anexos.length>0) && <div className="grid gap-2">
              {permitirArquivos && <label className="grid gap-1 text-sm font-semibold">
                <span className="inline-flex items-center gap-2">
                  <FilePlus2 aria-hidden="true" size={16} /> Anexos
                </span>
                <input
                  type="file"
                  multiple
                  accept={Object.keys(TIPOS_ANEXOS_CAMPANHA).map(x=>"."+x).join(",")}
                  aria-describedby={id + "-anexos"}
                  className={
                    campo +
                    " py-2 file:mr-2 file:rounded-md file:border-0 file:bg-primary/10 file:px-3 file:py-1 file:font-semibold"
                  }
                  onChange={escolherAnexos}
                />
              </label>}
              <p id={id + "-anexos"} className="text-xs text-muted-foreground">
                {permitirArquivos?"Até 5 anexos: PDF, imagens, Word, Excel, PowerPoint, TXT, CSV, MP3 e MP4. Limite total de 25 MB, incluindo as imagens no corpo e na assinatura.":"Remova os anexos deste rascunho antes de enviar pelo Sender."}
              </p>
              {falhaAnexo && (
                <p role="alert" className="text-sm text-destructive">
                  {falhaAnexo}
                </p>
              )}
              {anexos.length > 0 && (
                <ul className="grid gap-2">
                  {anexos.map((arquivo, indice) => (
                    <li
                      key={indice}
                      className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                    >
                      <span className="min-w-0 break-words text-sm">
                        {arquivo.name}{" "}
                        <span className="text-muted-foreground">({resumirAnexo(arquivo)})</span>
                      </span>
                      <button
                        type="button"
                        className={botao}
                        aria-label={`Remover ${arquivo.name}`}
                        onClick={() => {
                          setFalhaAnexo("");
                          setAnexos(anexos.filter((_, i) => i !== indice));
                        }}
                      >
                        <Trash2 aria-hidden="true" size={16} />
                        <span className="sr-only">Remover</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>}
            <label className="grid gap-1 text-sm font-semibold sm:max-w-xs">
              Data e horário de Brasília
              <input
                type="datetime-local"
                className={campo}
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </label>
          </fieldset>
          {falha && !previa && (
            <p role="alert" className="text-sm text-destructive">
              {falha}
            </p>
          )}
          {operacao && operacao !== "agendar" && <AdminProgress label={progresso} />}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={ocupado} className={primario}>
              <Eye aria-hidden="true" size={16} /> Revisar campanha
            </button>
            <button
              type="button"
              disabled={!onSalvarRascunho || ocupado || !assunto.trim() || !mensagem.trim() || !mensagemValida}
              className={botao}
              onClick={() => void salvarOuAgendar("salvar")}
            >
              Salvar rascunho
            </button>
          </div>
          {!onSalvarRascunho && (
            <p className="text-xs text-muted-foreground">
              Salvar rascunho está indisponível. Fechar a página descarta o texto.
            </p>
          )}
        </form>
      )}
      <Dialog
        open={previa !== null}
        onOpenChange={(aberto) => {
          if (!aberto && !ocupado) {
            setPrevia(null);
            setFalha("");
          }
        }}
      >
        {previa && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Revisar campanha</DialogTitle>
              <DialogDescription>
                Confira o e-mail e os destinatários antes de confirmar.
              </DialogDescription>
            </DialogHeader>
            <dl className="grid gap-2 rounded-lg bg-muted/50 p-3 text-sm">
              <div>
                <dt className="font-semibold">Assunto</dt>
                <dd className="break-words">{previa.dados.assunto}</dd>
              </div>
              <div>
                <dt className="font-semibold">Horário de Brasília</dt>
                <dd>
                  {previa.dados.agendadoPara
                    ? diaHora.format(new Date(previa.dados.agendadoPara))
                    : "Não escolhido"}
                </dd>
              </div>
              <div>
                <dt className="font-semibold">Destinatários</dt>
                <dd>{previa.total.toLocaleString("pt-BR")} contatos com autorização</dd>
              </div>
            </dl>
            {!!previa.amostra?.length && <details className="rounded-lg border p-3 text-sm" open={previa.total<=10}>
              <summary className="cursor-pointer font-semibold">{previa.total>10?"Amostra dos destinatários":"Destinatários conferidos"}</summary>
              <ul className="mt-2 grid gap-1 text-xs text-muted-foreground">
                {previa.amostra.slice(0,10).map(c=><li key={c.email} className="break-all">{c.nome&&c.nome!==c.email?c.nome+" · ":""}{c.email}{c.novo_cadastro?" · será cadastrado":""}</li>)}
              </ul>
            </details>}
            <div className="max-h-64 overflow-y-auto rounded-lg border p-3 text-sm">
              <div className="min-w-0 break-words [&_a]:underline [&_li]:ml-6 [&_ul]:list-disc [&_ol]:list-decimal" dangerouslySetInnerHTML={{__html:htmlComImagensMensagem(previa.dados.mensagem,previa.dados.imagensMensagem??[])}} />
              {previa.dados.assinatura && (
                <p className="mt-4 whitespace-pre-wrap break-words">{previa.dados.assinatura}</p>
              )}
            </div>
            {!!previa.dados.assinaturaImagens?.length && <div className="grid gap-2" aria-label="Imagens da assinatura">
              {previa.dados.assinaturaImagens.map((a,i)=>imagemAssinaturaVisivel(a)&&
                <img key={i} src={imagemAssinaturaVisivel(a)} alt={a.nome} className="max-h-36 max-w-full object-contain object-left"/>)}
            </div>}
            {previa.dados.anexos.length > 0 && (
              <ul className="grid gap-1 text-sm">
                {previa.dados.anexos.map((a, indice) => (
                  <li key={indice} className="flex gap-2 break-all">
                    <Paperclip aria-hidden="true" className="shrink-0" size={16} /> {a.name} (
                    {resumirAnexo(a)})
                  </li>
                ))}
              </ul>
            )}
            {liberado && (publicoMudou || !total || !previaFutura) && (
              <p className="text-sm text-muted-foreground">
                {publicoMudou
                  ? "O público mudou. Volte e revise novamente."
                  : !total
                    ? "Não há contatos com autorização para receber."
                    : "Volte e escolha um horário futuro."}
              </p>
            )}
            {liberado && total > 0 && !publicoMudou && previaFutura && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  className="mt-0.5 size-4"
                  type="checkbox"
                  checked={revisado}
                  disabled={ocupado}
                  onChange={(e) => setRevisado(e.target.checked)}
                />
                Revisei a mensagem e confirmo o agendamento.
              </label>
            )}
            {falha && (
              <p role="alert" className="text-sm text-destructive">
                {falha}
              </p>
            )}
            {operacao === "agendar" && <AdminProgress label={progresso} />}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={ocupado}
                className={botao}
                onClick={() => {
                  setPrevia(null);
                  setFalha("");
                }}
              >
                Voltar ao editor
              </button>
              <button
                type="button"
                className={primario}
                disabled={
                  !liberado || !revisado || !previaFutura || publicoMudou || !total || ocupado
                }
                onClick={() => void salvarOuAgendar("agendar")}
              >
                <CalendarClock aria-hidden="true" size={16} /> Agendar para {previa.total.toLocaleString("pt-BR")}
              </button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
