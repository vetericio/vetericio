import { z } from "zod";
import { clinicaComQrReceita, consultaReceitaAutorizada, formatoSegredoReceita } from "@/lib/receita-consulta";

const campo = z.string().max(500);
const item = z.object({
  id: campo, medicamento: campo, apresentacao: campo, quantidadeDispensar: z.string().max(80).optional(), quantidade: campo,
  forma: campo, intervalo: campo, intervaloOutro: campo.optional(),
  posologiaEditada: z.string().max(2500).optional(), dias: campo, observacao: z.string().max(2500),
});
export const receitaEditavelSchema = z.object({
  paciente: campo, tutor: campo, telefoneTutor: campo, nascimentoTutor: campo, cpfTutor: campo,
  enderecoTutor: campo, idade: campo, especie: campo, outraEspecie: campo, raca: campo,
  sexo: campo, peso: campo, data: campo, endereco: campo, pelagem: campo, castrado: campo,
  microchip: campo, itens: z.array(item).min(1).max(50),
  observacoes: z.string().max(8000),
}).refine(dados => dados.itens.some(i => i.medicamento.trim()), "Informe um medicamento.");

export type ReceitaEditavel = z.infer<typeof receitaEditavelSchema>;

export const RECEITA_EDICAO_PRAZO_MS = 24 * 60 * 60 * 1000;
export function noPrazoParaEditarReceita(criadaEm: unknown, agora = Date.now()): boolean {
  const idade = typeof criadaEm === "string" ? agora - Date.parse(criadaEm) : NaN;
  return idade >= 0 && idade < RECEITA_EDICAO_PRAZO_MS;
}

export function hashesQrDaReceita(metadata: Record<string, unknown>): string[] {
  const lista = [metadata.consulta_receita_hash, ...(Array.isArray(metadata.consulta_receita_hashes) ? metadata.consulta_receita_hashes : [])];
  return [...new Set(lista.filter((v): v is string => typeof v === "string" && formatoSegredoReceita.test(v)))];
}

/** Nunca reativa um QR revogado, vencido ou com metadados parciais. */
export function estadoQrNaEdicao(
  clinicaId: string, metadata: Record<string, unknown>,
  receita: { tutor_id: string | null; tipo: string; visivel_tutor: boolean | null; created_at: string | null },
  agora = Date.now(),
): "manter" | "gerar" | "nenhum" {
  if (!clinicaComQrReceita(clinicaId) || receita.tipo !== "normal" || !receita.tutor_id ||
    receita.visivel_tutor !== true || !noPrazoParaEditarReceita(receita.created_at, agora) ||
    metadata.consulta_receita_revogada_em != null || metadata.consulta_receita_revogada_por != null) return "nenhum";
  if (hashesQrDaReceita(metadata).length > 0) {
    return consultaReceitaAutorizada(metadata, receita, agora) ? "manter" : "nenhum";
  }
  return Object.keys(metadata).some(chave => chave.startsWith("consulta_receita_")) ? "nenhum" : "gerar";
}
