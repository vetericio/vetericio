import { Plus, Trash2 } from "lucide-react";
import { vacinasPorEspecie } from "@/data/vacinas";
import { especieDocumento, vacinaDocumentoVazia, type TipoDocumentoVacinacao, type VacinaDocumento } from "@/lib/documentos-vacinacao";

export type LinhaVacina = VacinaDocumento & { id: number };
let idLinha = 0;

export function VacinasDocumento({ tipo, especie, vacinas, onChange, disabled }: {
  tipo: TipoDocumentoVacinacao;
  especie: string;
  vacinas: LinhaVacina[];
  onChange: (vacinas: LinhaVacina[]) => void;
  disabled: boolean;
}) {
  const opcoes = vacinasPorEspecie(especieDocumento(especie)).filter(v => v.nome !== "Outra vacina");
  const campo = "mt-1 min-h-11 w-full min-w-0 rounded-lg border bg-background px-3 text-sm font-normal";
  return <fieldset className="space-y-3 rounded-xl border p-3 sm:p-4" disabled={disabled}>
    <legend className="px-1 text-sm font-semibold">Vacinas no documento</legend>
    <p className="text-sm text-muted-foreground">Só as vacinas adicionadas aqui aparecem no PDF. Isso não altera a carteira de vacinação.</p>
    {vacinas.map((vacina, i) => {
      const atualizar = (dados: Partial<VacinaDocumento>) => onChange(vacinas.map(v => v.id === vacina.id ? { ...v, ...dados } : v));
      return <section key={vacina.id} aria-label={`Vacina ${i + 1}`} className="space-y-3 rounded-lg border bg-muted/20 p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Vacina {i + 1}</h4>
          <button type="button" aria-label={`Remover vacina ${i + 1}`} onClick={() => onChange(vacinas.filter(v => v.id !== vacina.id))}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border bg-background px-3 text-xs font-medium"><Trash2 size={15}/> Remover</button>
        </div>
        {opcoes.length > 0 && <label className="block text-sm font-medium">Preencher pelo catálogo
          <select className={campo} value="" onChange={e => {
            if (!e.target.value) return;
            const selecionada = opcoes[Number(e.target.value)];
            if (selecionada) atualizar({nome: selecionada.nome, fabricante: selecionada.fabricante ?? "",
              antirrabica: selecionada.grupo === "Raiva" || selecionada.grupo === "Quádrupla felina + raiva"});
          }}>
            <option value="">Escolher uma vacina (opcional)</option>
            {opcoes.map((v, index) => <option value={index} key={v.nome}>{v.nome}{v.fabricante ? " · " + v.fabricante : ""}</option>)}
          </select>
        </label>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Nome da vacina *
            <input className={campo} value={vacina.nome} onChange={e => atualizar({nome: e.target.value, antirrabica: false})} maxLength={100} />
          </label>
          <label className="text-sm font-medium">Fabricante *
            <input className={campo} value={vacina.fabricante} onChange={e => atualizar({fabricante: e.target.value})} maxLength={100} />
          </label>
          <label className="text-sm font-medium">Lote ou partida *
            <input className={campo} value={vacina.lote} onChange={e => atualizar({lote: e.target.value})} maxLength={60} />
          </label>
          <label className="text-sm font-medium">Aplicada em *
            <input className={campo} type="date" value={vacina.aplicacao} onChange={e => atualizar({aplicacao: e.target.value})} />
          </label>
          <label className="text-sm font-medium">Dose{tipo === "vacina" ? " *" : ""}
            <input className={campo} value={vacina.dose} onChange={e => atualizar({dose: e.target.value})} maxLength={50} />
          </label>
          <label className="text-sm font-medium">Fabricada em{tipo === "vacina" ? " *" : ""}
            <input className={campo} type="date" value={vacina.fabricacao} onChange={e => atualizar({fabricacao: e.target.value})} />
          </label>
          <label className="text-sm font-medium">Validade do produto{tipo === "vacina" ? " *" : ""}
            <input className={campo} type="date" value={vacina.validadeProduto} onChange={e => atualizar({validadeProduto: e.target.value})} />
          </label>
          <label className="text-sm font-medium">Imunização válida até{tipo === "transito" && vacina.antirrabica ? " *" : ""}
            <input className={campo} type="date" value={vacina.imunizacaoAte} onChange={e => atualizar({imunizacaoAte: e.target.value})} />
          </label>
          <label className="text-sm font-medium">Próxima dose prevista (opcional)
            <input className={campo} type="date" value={vacina.retorno} onChange={e => atualizar({retorno: e.target.value})} />
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={vacina.antirrabica} onChange={e => atualizar({antirrabica: e.target.checked})} className="h-4 w-4 accent-primary"/>
            Esta vacina inclui proteção antirrábica
          </label>
        </div>
      </section>;
    })}
    <button type="button" disabled={disabled || vacinas.length >= 20} className="inline-flex min-h-11 items-center gap-2 rounded-lg border bg-background px-3 text-sm font-semibold disabled:opacity-50"
      onClick={() => onChange([...vacinas, { ...vacinaDocumentoVazia(), id: ++idLinha }])}><Plus size={17}/> Adicionar vacina</button>
  </fieldset>;
}
