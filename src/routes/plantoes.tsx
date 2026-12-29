import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_DOCUMENTOS } from "@/lib/demo-alvorada";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect,useState } from "react";
import { toast } from "sonner";
import { ConfirmarAcao, usarConfirmacao } from "@/components/ConfirmarAcao";
import { usePlantoes } from "@/hooks/usePlantoes";
import { formatarEventoPlantao, formatarTodos, rotuloPlantao, type Plantao } from "@/lib/ficha";
import { nomeArquivoPdf, rotuloPlantaoPdfDe } from "@/lib/plantao";
import { usePermissoes } from "@/hooks/usePermissoes";
import { AssinaturaPdfModal,type EscolhaAssinaturaPdf } from "@/components/AssinaturaPdfModal";
import { exportarPdf } from "@/lib/pdf";
import { importarPlantaoDoPdf, type ResultadoImportacao } from "@/lib/importar-pdf";
import { useRef } from "react";
import { useCurvas } from "@/hooks/useCurvas";
import { useRegistros } from "@/hooks/useRegistros";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/plantoes")({
  head: () => ({
    meta: [
      { title: "Plantões salvos — Oricse" },
      {
        name: "description",
        content:
          "Histórico completo dos plantões da internação, com texto, cópia, exportação em PDF e exclusão.",
      },
      { property: "og:title", content: "Plantões salvos — Oricse" },
      {
        property: "og:description",
        content: "Consulte, copie e exporte em PDF os plantões da internação já fechados.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Plantoes,
});

function complementoDePlantao(p: Plantao) {
  const eventos = p.eventos ?? [];
  return [
    eventos.length ? "Eventos, ocorrências e passagens:\n" + eventos.map(formatarEventoPlantao).join("\n") : "",
    p.notas?.trim() ? "Notas na passagem:\n" + p.notas.trim() : "",
  ].filter(Boolean).join("\n\n");
}

function textoPlantao(p: Plantao) {
  return [formatarTodos(p.registros, { curvas: p.curvas, anamneses: p.anamneses }), complementoDePlantao(p)]
    .filter(Boolean).join("\n\n");
}

function Plantoes() {
  const demoAlvorada = useDemoAlvorada();
  const {clinicaId,usuarioId,adminGlobal,pode}=usePermissoes();
  const podeAssinar=Boolean(clinicaId&&usuarioId&&(adminGlobal||pode("consultorio.receituario")));
  const [escolhaPdf,setEscolhaPdf]=useState<EscolhaAssinaturaPdf|null>(null);
  const [gerandoPdf,setGerandoPdf]=useState(false);
  useEffect(()=>{setEscolhaPdf(null);},[clinicaId,usuarioId]);
  const { plantoes, setPlantoes } = usePlantoes();
  const [aberto, setAberto] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<string | null>(null);
  const { setCurvas } = useCurvas();
  const { setRegistros } = useRegistros();
  const entradaArquivo = useRef<HTMLInputElement | null>(null);
  const [previa, setPrevia] = useState<ResultadoImportacao | null>(null);
  const [lendo, setLendo] = useState(false);
  const confirmacao = usarConfirmacao();

  const escolherArquivo = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    setLendo(true);
    try {
      setPrevia(await importarPlantaoDoPdf(arquivo));
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível ler o PDF.");
    } finally {
      setLendo(false);
      if (entradaArquivo.current) entradaArquivo.current.value = "";
    }
  };

  const confirmarImportacao = () => {
    if (!previa) return;
    const { plantao } = previa;
    setPlantoes((ps) => [plantao, ...ps]);
    // Também entram na lista de internados: assim aparecem em animais e evolução.
    setRegistros((rs) => [...rs, ...plantao.registros.map((r) => ({ ...r, id: crypto.randomUUID() }))]);
    if (plantao.curvas?.length) {
      const novas = plantao.curvas;
      setCurvas((lista) => [...novas, ...lista]);
    }
    setPrevia(null);
    toast.success("Plantão importado.");
  };

  const copiar = async (p: Plantao) => {
    try {
      await navigator.clipboard.writeText(textoPlantao(p));
      toast.success("Texto copiado.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  };

  const pdf = async (p: Plantao,modo:"sem"|"imagem"|"a1") => {
    if (demoAlvorada) return void toast.info(AVISO_DEMO_DOCUMENTOS);
    if(gerandoPdf||(modo!=="sem"&&!podeAssinar))return;
    setGerandoPdf(true);
    try {
      const documento=await exportarPdf(p.registros, {
        semAssinatura:true,retornarBytes:modo!=="sem",
        ...(p.curvas ? { curvas: p.curvas } : {}),
        ...(p.anamneses ? { anamneses: p.anamneses } : {}),
        legenda: rotuloPlantaoPdfDe(p.data, p.turno),
        complemento: complementoDePlantao(p),
        arquivo: nomeArquivoPdf(p.data, p.turno),
      });
      if(modo==="sem")toast.success("PDF sem assinatura gerado.");
      else if(documento&&clinicaId&&usuarioId)setEscolhaPdf({modo,documento,clinicaId,usuarioId});
    } catch {
      toast.error("Não foi possível gerar o PDF.");
    }finally{setGerandoPdf(false);}
  };

  const visualizarPdf = async (p: Plantao) => {
    if (demoAlvorada) return void toast.info(AVISO_DEMO_DOCUMENTOS);
    try {
      await exportarPdf(p.registros, {
        ...(p.curvas ? { curvas: p.curvas } : {}),
        ...(p.anamneses ? { anamneses: p.anamneses } : {}),
        legenda: rotuloPlantaoPdfDe(p.data, p.turno),
        complemento: complementoDePlantao(p),
        arquivo: nomeArquivoPdf(p.data, p.turno),
        semAssinatura:true,visualizar: true,
      });
    } catch {
      toast.error("Não foi possível visualizar o PDF.");
    }
  };

  const baixarTodos = async () => {
    if (demoAlvorada) return void toast.info(AVISO_DEMO_DOCUMENTOS);
    if (plantoes.length === 0) {
      toast.info("Nenhum plantão salvo para baixar.");
      return;
    }
    try {
      for (let i = 0; i < plantoes.length; i++) {
        const p = plantoes[i]!;
        setBaixando(`${i + 1} de ${plantoes.length}`);
        await exportarPdf(p.registros, {
        semAssinatura:true,
        ...(p.curvas ? { curvas: p.curvas } : {}),
          legenda: rotuloPlantaoPdfDe(p.data, p.turno),
        complemento: complementoDePlantao(p),
          arquivo: nomeArquivoPdf(p.data, p.turno),
        });
        await new Promise((r) => setTimeout(r, 400));
      }
      toast.success("Todos os plantões foram baixados.", {
        description: "Se algum arquivo não apareceu, libere downloads múltiplos no navegador.",
      });
    } catch {
      toast.error("Não foi possível baixar todos os PDFs.");
    } finally {
      setBaixando(null);
    }
  };

  const apagarTodos = () => {
    if (!plantoes.some((p) => !p.turnoChave)) {
      toast.info("Não há plantões importados ou antigos para remover.");
      return;
    }
    confirmacao.pedir({
      titulo: "Remover plantões antigos/importados?",
      descricao:
        "Os novos turnos arquivados ficam preservados. Exporte os antigos antes de prosseguir.",
      acao: "Apagar tudo",
      palavra: "APAGAR",
      destrutivo: true,
      onConfirmar: () => {
        const copia = plantoes;
        setPlantoes((anteriores) => anteriores.filter((p) => p.turnoChave));
        toast.success("Todos os plantões foram apagados.", {
          duration: 6000,
          action: {
            label: "Desfazer",
            onClick: () => {
              setPlantoes(copia);
              toast.success("Plantões de volta.");
            },
          },
        });
      },
    });
  };

  const excluir = (p: Plantao) => {
    if (p.turnoChave) return;
    confirmacao.pedir({
      titulo: "Excluir este plantão?",
      descricao: `${rotuloPlantao(p)} — ${p.registros.length} animal(is). Você tem 6 segundos para desfazer.`,
      acao: "Excluir plantão",
      destrutivo: true,
      onConfirmar: () => {
        setPlantoes((ps) => ps.filter((x) => x.id !== p.id));
        toast.success("Plantão excluído.", {
          duration: 6000,
          action: {
            label: "Desfazer",
            onClick: () => {
              setPlantoes((ps) => (ps.some((x) => x.id === p.id) ? ps : [p, ...ps]));
              toast.success("Plantão de volta.");
            },
          },
        });
      },
    });
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6">
      <h2 className="font-display text-lg font-semibold text-foreground">
        Plantões salvos ({plantoes.length})
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Novos turnos encerrados são arquivados na clínica. Encerrar o turno não encerra a internação.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={baixarTodos}
          disabled={baixando !== null}
          className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
        >
          {baixando ? `Baixando ${baixando}...` : "Baixar todos sem assinatura (PDF)"}
        </button>
        <input
          ref={entradaArquivo}
          type="file"
          accept="application/pdf"
          className="hidden"
          onChange={(e) => escolherArquivo(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => entradaArquivo.current?.click()}
          disabled={lendo}
          className="rounded-lg bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/70 disabled:opacity-60"
        >
          {lendo ? "Lendo PDF..." : "Importar plantão (PDF)"}
        </button>
        <button
          type="button"
          onClick={apagarTodos}
          className="rounded-lg bg-destructive/10 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/20"
        >
          Remover antigos/importados
        </button>
      </div>

      <AlertDialog open={Boolean(previa)} onOpenChange={(o) => !o && setPrevia(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Importar este plantão?</AlertDialogTitle>
            <AlertDialogDescription>
              Encontrei {previa?.animais}{" "}
              {previa?.animais === 1 ? "animal" : "animais"}
              {previa?.curvas ? ` e ${previa.curvas} ${previa.curvas === 1 ? "curva" : "curvas"}` : ""}{" "}
              no PDF de {previa ? rotuloPlantao(previa.plantao) : ""}. Os dados entram no histórico e
              passam a aparecer em animais, evolução e curvas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarImportacao}>Importar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {plantoes.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Nenhum plantão salvo ainda. Feche um plantão na página de animais registrados.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {plantoes.map((p) => (
            <article key={p.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-foreground">{rotuloPlantao(p)}</h3>
                  <p className="text-xs text-muted-foreground">
                    {p.registros.length} {p.registros.length === 1 ? "animal" : "animais"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAberto(aberto === p.id ? null : p.id)}
                    className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground hover:bg-secondary/70"
                  >
                    {aberto === p.id ? "Fechar" : "Ver texto"}
                  </button>
                  <button
                    type="button"
                    onClick={() => copiar(p)}
                    className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground hover:bg-secondary/70"
                  >
                    Copiar
                  </button>
                  <button
                    type="button"
                    onClick={() => visualizarPdf(p)}
                    className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground hover:bg-secondary/70"
                  >
                    Visualizar PDF
                  </button>
                  <button
                    type="button"
                    disabled={gerandoPdf} onClick={() => pdf(p,"sem")}
                    className="rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    Sem assinatura
                  </button>
                  {podeAssinar&&<><button type="button" disabled={gerandoPdf} onClick={()=>void pdf(p,"imagem")} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">Assinar com imagem</button>
                  <button type="button" disabled={gerandoPdf} onClick={()=>void pdf(p,"a1")} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">Assinar com certificado A1</button></>}
                  {!p.turnoChave && <button
                    type="button"
                    onClick={() => excluir(p)}
                    className="rounded-lg bg-destructive/10 px-2.5 py-1 text-xs font-semibold text-destructive hover:bg-destructive/20"
                  >
                    Excluir
                  </button>}
                </div>
              </div>

              {aberto === p.id && (
                <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-secondary p-3 font-sans text-sm leading-relaxed text-foreground">
                  {textoPlantao(p)}
                </pre>
              )}
            </article>
          ))}
        </div>
      )}

      {escolhaPdf&&<AssinaturaPdfModal escolha={escolhaPdf} fechar={()=>setEscolhaPdf(null)}/>}
      <ConfirmarAcao pedido={confirmacao.pedido} onFechar={confirmacao.fechar} />
    </main>
  );
}
