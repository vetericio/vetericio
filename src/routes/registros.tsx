import { useDemoAlvorada } from "@/lib/demo-alvorada-context";
import { AVISO_DEMO_DOCUMENTOS } from "@/lib/demo-alvorada";
import { oricseStorage, oricseSession } from "@/lib/oricse-storage";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect,useState } from "react";
import { toast } from "sonner";
import { ListaRegistros } from "@/components/ListaRegistros";
import { ConfirmarAcao, usarConfirmacao } from "@/components/ConfirmarAcao";
import { IndiceAlfabetico } from "@/components/IndiceAlfabetico";
import { AtualizarEmBloco } from "@/components/AtualizarEmBloco";
import { AnimaisAtencao } from "@/components/AnimaisAtencao";
import { EvolucaoAnimais } from "@/components/EvolucaoAnimais";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { alteracoesDoRegistro } from "@/lib/ficha";
import { useRegistros } from "@/hooks/useRegistros";
import { usePlantaoAtual } from "@/hooks/usePlantaoAtual";
import { usePermissoes } from "@/hooks/usePermissoes";
import { useFinalizarPlantao } from "@/hooks/useFinalizarPlantao";
import {
  aplicarAtualizacao,
  formatarRegistro,
  formatarTodos,
  type ChaveAtualizavel,
  type Registro,
} from "@/lib/ficha";


import { AssinaturaPdfModal,type EscolhaAssinaturaPdf } from "@/components/AssinaturaPdfModal";
import { exportarPdf } from "@/lib/pdf";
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

export const Route = createFileRoute("/registros")({
  head: () => ({
    meta: [
      { title: "Animais registrados — Veterício" },
      {
        name: "description",
        content:
          "Lista dos animais avaliados na internação, com edição, exclusão, cópia, exportação em PDF e fechamento de plantão.",
      },
      { property: "og:title", content: "Animais registrados — Veterício" },
      {
        property: "og:description",
        content: "Consulte, edite, copie e exporte as avaliações de internação registradas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Registros,
});

function normalizar(texto: string) {
  return texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function Registros() {
  const demoAlvorada = useDemoAlvorada();
  const { registros, setRegistros, carregado } = useRegistros();
  const finalizar = useFinalizarPlantao();
  const { pode, clinicaId, usuarioId, adminGlobal, carregando: conferindoAcesso } = usePermissoes();
  const [escolhaPdf,setEscolhaPdf]=useState<EscolhaAssinaturaPdf|null>(null);
  const [gerandoPdf,setGerandoPdf]=useState(false);
  const podeAssinar=Boolean(clinicaId&&usuarioId&&(adminGlobal||pode("consultorio.receituario")));
  useEffect(()=>{setEscolhaPdf(null);},[clinicaId,usuarioId]);
  const { plantao } = usePlantaoAtual();
  const podeFinalizarPlantao = !!plantao && !conferindoAcesso && pode("internacao.plantoes") && pode("internacao.registrar");
  const navigate = useNavigate();
  const [busca, setBusca] = useState("");
  const [letraAtiva, setLetraAtiva] = useState<string | null>(null);
  const [obitoAlvo, setObitoAlvo] = useState<Registro | null>(null);
  const [obitoHora, setObitoHora] = useState("");
  const [obitoMotivo, setObitoMotivo] = useState("");
  const [blocoAberto, setBlocoAberto] = useState(false);
  const [assinarAberto, setAssinarAberto] = useState(false);
  const [assinadoEm, setAssinadoEm] = useState("");
  const confirmacao = usarConfirmacao();

  const aplicarBloco = (chave: ChaveAtualizavel, valores: Record<string, string>) => {
    let contador = 0;
    setRegistros((rs) =>
      rs.map((r) => {
        const valor = (valores[r.id] ?? "").trim();
        if (!valor || r.obito) return r;
        contador += 1;
        return aplicarAtualizacao(r, chave, valor);
      }),
    );
    setBlocoAberto(false);
    toast.success(
      contador === 1 ? "1 animal atualizado." : `${contador} animais atualizados.`,
    );
  };

  const horaAgora = () => {
    const d = new Date();

    return `${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const abrirObito = (r: Registro) => {
    if (r.obito) {
      confirmacao.pedir({
        titulo: "Desfazer o registro de óbito?",
        descricao: `${r.animal.trim()} volta a aparecer como internado. O resto da ficha continua igual.`,
        acao: "Desfazer óbito",
        onConfirmar: () => {
          setRegistros((rs) =>
            rs.map((x) => {
              if (x.id !== r.id) return x;
              const { obito: _removido, ...resto } = x;
              return resto as Registro;
            }),
          );
          toast.success("Registro de óbito desfeito.");
        },
      });
      return;
    }
    setObitoHora(horaAgora());
    setObitoMotivo("");
    setObitoAlvo(r);
  };

  const confirmarObito = () => {
    if (!obitoAlvo) return;
    const hora = obitoHora.trim() || horaAgora();
    const motivo = obitoMotivo.trim();
    setRegistros((rs) =>
      rs.map((x) => (x.id === obitoAlvo.id ? { ...x, obito: { hora, motivo } } : x)),
    );
    setObitoAlvo(null);
    toast.success("Óbito registrado na ficha.");
  };

  const ordenados = [...registros].sort((a, b) =>
    normalizar(a.animal).localeCompare(normalizar(b.animal), "pt-BR"),
  );
  const termo = normalizar(busca);
  const visiveis = termo
    ? ordenados.filter((r) => normalizar(r.animal).includes(termo))
    : ordenados;

  const inicialDe = (nome: string) => {
    const c = normalizar(nome).charAt(0).toUpperCase();
    return /[A-Z]/.test(c) ? c : "#";
  };
  const letras = Array.from(new Set(visiveis.map((r) => inicialDe(r.animal)))).sort((a, b) =>
    a === "#" ? 1 : b === "#" ? -1 : a.localeCompare(b, "pt-BR"),
  );

  const irParaLetra = (letra: string) => {
    if (letra === letraAtiva) {
      setLetraAtiva(null);
      return;
    }
    setLetraAtiva(letra);
    const alvo = visiveis.find((r) => inicialDe(r.animal) === letra);
    if (alvo) {
      document
        .getElementById(`animal-${alvo.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const finalizarPlantao = () => {
    if (!podeFinalizarPlantao) return;
    confirmacao.pedir({
      titulo: "Finalizar o plantão agora?",
      descricao: `O turno vai para o histórico. As ${registros.length} fichas, os horários, os alarmes e as anotações ficam na internação.`,
      acao: "Finalizar plantão",
      onConfirmar: finalizar,
    });
  };



  const apagarTudo = () => {
    if (registros.length === 0) {
      toast.info("Não há registros salvos.");
      return;
    }
    confirmacao.pedir({
      titulo: `Apagar os ${registros.length} animais desta lista?`,
      descricao:
        "Eles saem da lista de hoje deste aparelho. Você tem 6 segundos para desfazer depois.",
      acao: "Apagar tudo",
      palavra: "APAGAR",
      destrutivo: true,
      onConfirmar: () => {
        const copia = registros;
        setRegistros([]);
        toast.success("Todos os registros foram apagados.", {
          duration: 6000,
          action: {
            label: "Desfazer",
            onClick: () => {
              setRegistros(copia);
              toast.success("Registros de volta.");
            },
          },
        });
      },
    });
  };

  const copiarTexto = async (texto: string) => {
    // Quebra de linha CRLF: reconhecida por WhatsApp, Notas e outros apps.
    const normalizado = texto.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
    try {
      await navigator.clipboard.writeText(normalizado);
      toast.success("Texto copiado.");
    } catch {
      toast.error("Não foi possível copiar.");
    }
  };


  const agoraTexto = () =>
    new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

  const exportar = () => {
    setAssinadoEm(agoraTexto());
    setAssinarAberto(true);
  };

  const gerarPdf = async (modo:"sem"|"imagem"|"a1") => {
    if (demoAlvorada) return void toast.info(AVISO_DEMO_DOCUMENTOS);
    if(gerandoPdf||(modo!=="sem"&&!podeAssinar))return;
    const quando = assinadoEm.trim() || agoraTexto();
    setGerandoPdf(true);
    try {
      if(modo==="sem"){await exportarPdf(registros,{assinadoEm:quando,semAssinatura:true});toast.success("PDF sem assinatura gerado.");}
      else if(clinicaId&&usuarioId){const documento=await exportarPdf(registros,{assinadoEm:quando,semAssinatura:true,retornarBytes:true});if(documento)setEscolhaPdf({modo,documento,clinicaId,usuarioId});}
      setAssinarAberto(false);
    } catch {toast.error("Não foi possível gerar o PDF.");}
    finally{setGerandoPdf(false);}
  };

  const emAtencao = ordenados.filter((r) => alteracoesDoRegistro(r).length > 0);

  const onCopiar = (r: Registro) => copiarTexto(formatarRegistro(r));
  const onEditar = (r: Registro) => {
    oricseStorage.setItem("veterico-editar-id", r.id);
    navigate({ to: "/internacao" });
  };
  const onAtualizar = (r: Registro) => {
    oricseStorage.setItem("veterico-atualizar-id", r.id);
    navigate({ to: "/internacao" });
  };
  const onExcluir = (id: string) => {
    const alvo = registros.find((r) => r.id === id);
    if (!alvo) return;
    confirmacao.pedir({
      titulo: "Excluir esta ficha?",
      descricao: `${alvo.animal.trim() || "sem nome"} sai da lista de hoje. Você tem 6 segundos para desfazer.`,
      acao: "Excluir ficha",
      destrutivo: true,
      onConfirmar: () => {
        setRegistros((rs) => rs.filter((x) => x.id !== id));
        toast.success("Registro excluído.", {
          duration: 6000,
          action: {
            label: "Desfazer",
            onClick: () => {
              setRegistros((rs) => (rs.some((x) => x.id === id) ? rs : [...rs, alvo]));
              toast.success("Ficha de volta.");
            },
          },
        });
      },
    });
  };


  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6">
      <h2 className="font-display text-lg font-semibold text-foreground">
        Animais registrados{carregado ? ` (${registros.length})` : ""}
      </h2>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => navigate({ to: "/internacao" })}
          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Inserir aferições
        </button>
        {registros.length > 0 && (
          <button
            type="button"
            onClick={exportar}
            className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Exportar PDF
          </button>
        )}
        {registros.length > 0 && (
          <button
            type="button"
            onClick={() => setBlocoAberto(true)}
            className="rounded-xl bg-secondary px-3 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/70"
          >
            Atualizar em bloco
          </button>
        )}

        {plantao && (
          <button
            type="button"
            onClick={finalizarPlantao}
            disabled={!podeFinalizarPlantao}
            className="rounded-xl bg-secondary px-3 py-2 text-xs font-semibold text-secondary-foreground hover:bg-secondary/70"
          >
            Finalizar plantão
          </button>
        )}
        <button
          type="button"
          onClick={apagarTudo}
          className="rounded-xl bg-destructive px-3 py-2 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90"
        >
          Limpar todos os dados
        </button>
      </div>

      {registros.length > 0 && (
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Procurar animal pelo nome"
          className="mt-4 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
        />
      )}

      <Tabs defaultValue="todos" className="mt-4">
        <TabsList className="flex w-full flex-wrap">
          <TabsTrigger value="todos">Todos</TabsTrigger>
          <TabsTrigger value="atencao">Animais em atenção ({emAtencao.length})</TabsTrigger>
          <TabsTrigger value="evolucao">Evolução</TabsTrigger>
        </TabsList>

        <TabsContent value="todos">
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              {registros.length > 0 && visiveis.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  Nenhum animal encontrado com esse nome.
                </p>
              ) : (
                <ListaRegistros
                  registros={visiveis}
                  onCopiar={onCopiar}
                  onEditar={onEditar}
                  onObito={abrirObito}
                  onAtualizar={onAtualizar}
                  onExcluir={onExcluir}
                />

              )}
            </div>
            <IndiceAlfabetico letras={letras} ativa={letraAtiva} onSelecionar={irParaLetra} />
          </div>
        </TabsContent>

        <TabsContent value="atencao">
          <AnimaisAtencao
            registros={emAtencao}
            onCopiar={onCopiar}
            onEditar={onEditar}
            onObito={abrirObito}
            onAtualizar={onAtualizar}
            onExcluir={onExcluir}
          />
        </TabsContent>

        <TabsContent value="evolucao">
          <EvolucaoAnimais />
        </TabsContent>
      </Tabs>


      <AtualizarEmBloco
        aberto={blocoAberto}
        onFechar={() => setBlocoAberto(false)}
        registros={registros}
        onAplicar={aplicarBloco}
      />



      <AlertDialog open={Boolean(obitoAlvo)} onOpenChange={(o) => !o && setObitoAlvo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar óbito</AlertDialogTitle>
            <AlertDialogDescription>
              Confirmar que <strong>{obitoAlvo?.animal.trim()}</strong> foi a óbito? Informe a hora
              e o motivo para constar na ficha.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">Hora do óbito</span>
              <input
                value={obitoHora}
                onChange={(e) => setObitoHora(e.target.value)}
                placeholder="14h30"
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-base text-foreground outline-none focus:border-ring"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">Motivo</span>
              <textarea
                value={obitoMotivo}
                onChange={(e) => setObitoMotivo(e.target.value)}
                rows={3}
                placeholder="Parada cardiorrespiratória"
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
              />
            </label>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarObito}>Confirmar óbito</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={assinarAberto} onOpenChange={setAssinarAberto}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Data e hora do relatório</AlertDialogTitle>
            <AlertDialogDescription>
              Vem preenchido com agora. Você pode mudar antes de gerar o PDF.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <input
            value={assinadoEm}
            onChange={(e) => setAssinadoEm(e.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-base text-foreground outline-none focus:border-ring"
          />
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancelar</AlertDialogCancel>
            {podeAssinar&&<><button type="button" disabled={demoAlvorada||gerandoPdf} className="min-h-11 rounded-lg border px-3 text-sm font-semibold" onClick={()=>void gerarPdf("imagem")}>Assinar com imagem</button>
            <button type="button" disabled={demoAlvorada||gerandoPdf} className="min-h-11 rounded-lg border px-3 text-sm font-semibold" onClick={()=>void gerarPdf("a1")}>Assinar com certificado A1</button></>}
            <button type="button" disabled={demoAlvorada||gerandoPdf} className="min-h-11 rounded-lg border px-3 text-sm font-semibold" onClick={()=>void gerarPdf("sem")}>Sem assinatura</button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {escolhaPdf&&<AssinaturaPdfModal escolha={escolhaPdf} fechar={()=>setEscolhaPdf(null)}/>}
      <ConfirmarAcao pedido={confirmacao.pedido} onFechar={confirmacao.fechar} />



      {registros.length > 0 && (
        <section className="mt-8 rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-foreground">Texto exportado</h2>
            <button
              type="button"
              onClick={() => copiarTexto(formatarTodos(registros))}
              className="rounded-lg bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground hover:bg-secondary/70"
            >
              Copiar
            </button>
          </div>
          <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-xl bg-secondary p-3 font-sans text-sm leading-relaxed text-foreground">
            {formatarTodos(registros)}
          </pre>
        </section>
      )}
    </main>
  );
}
