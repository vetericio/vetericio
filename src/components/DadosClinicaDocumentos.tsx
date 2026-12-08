import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { obterDadosDocumentoClinica, salvarDadosDocumentoClinica } from "@/lib/configuracoes-clinica.functions";
import { tokenConfiguracoesClinica } from "@/lib/configuracoes-clinica-ui";
import { camposDadosClinica, type DadosClinicaDocumento } from "@/lib/dados-clinica-documentos";
import { useDemoAlvorada } from "@/lib/demo-alvorada-context";

export function DadosClinicaDocumentos({ clinicaId }: { clinicaId: string }) {
  const [inicial, setInicial] = useState<DadosClinicaDocumento | null>(null);
  const [dados, setDados] = useState<DadosClinicaDocumento | null>(null);
  const [podeEditarNome, setPodeEditarNome] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState(false);
  const demo = useDemoAlvorada();
  useEffect(() => {
    let ativo = true;
    tokenConfiguracoesClinica()
      .then(accessToken => obterDadosDocumentoClinica({ data: { accessToken, clinicaId } }))
      .then(r => {
        if (!ativo) return;
        setInicial(r.dados);
        setDados(r.dados);
        setPodeEditarNome(r.podeEditarNome);
      })
      .catch(e => { if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível carregar os dados."); });
    return () => { ativo = false; };
  }, [clinicaId]);
  const alteracoes = dados && inicial ? Object.fromEntries(camposDadosClinica
    .filter(([chave]) => (chave !== "nome" || podeEditarNome) && dados[chave].trim() !== inicial[chave])
    .map(([chave]) => [chave, dados[chave].trim()])) : {};
  async function salvar() {
    if (demo || salvando || !Object.keys(alteracoes).length) return;
    setErro("");
    setSucesso(false);
    setSalvando(true);
    try {
      const accessToken = await tokenConfiguracoesClinica();
      await salvarDadosDocumentoClinica({ data: { accessToken, clinicaId, dados: alteracoes } });
      if (inicial) {
        const atualizados = { ...inicial, ...alteracoes };
        setInicial(atualizados);
        setDados(atualizados);
      }
      setSucesso(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar os dados da clínica.");
    } finally {
      setSalvando(false);
    }
  }
  return <section className="rounded-xl border bg-card p-4 sm:p-5">
    <h2 className="text-lg font-semibold">Clínica</h2>
    <p className="mb-4 mt-1 text-sm text-muted-foreground">Os dados abaixo saem nas novas receitas e documentos. Não alteram arquivos já emitidos.</p>
    {!dados && !erro && <p role="status">Carregando dados da clínica…</p>}
    {dados && <form onSubmit={e => { e.preventDefault(); void salvar(); }}>
      <fieldset disabled={salvando || Boolean(demo)} className="grid gap-3 sm:grid-cols-2">
        {camposDadosClinica.map(([chave, rotulo, max]) => <label key={chave} className={`text-sm font-medium ${chave === "endereco" ? "sm:col-span-2" : ""}`}>
          {rotulo}
          <input type={chave === "email" ? "email" : chave === "telefone" ? "tel" : "text"} required={chave === "nome"}
            readOnly={chave === "nome" && !podeEditarNome} maxLength={max} value={dados[chave]}
            onChange={e => { setDados({ ...dados, [chave]: e.target.value }); setSucesso(false); setErro(""); }}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3 font-normal read-only:opacity-70" />
          {chave === "nome" && !podeEditarNome && <span className="mt-1 block text-xs text-muted-foreground">Só o Admin Geral pode alterar.</span>}
        </label>)}
      </fieldset>
      <button type="submit" disabled={!Object.keys(alteracoes).length || salvando || Boolean(demo)}
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
        <Save size={16} />{salvando ? "Salvando…" : "Salvar dados da clínica"}
      </button>
    </form>}
    {erro && <p role="alert" className="mt-3 text-sm text-destructive">{erro}</p>}
    {sucesso && <p role="status" className="mt-3 text-sm">Dados salvos para os próximos documentos.</p>}
  </section>;
}
