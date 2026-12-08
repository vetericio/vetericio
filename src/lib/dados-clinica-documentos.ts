import { z } from "zod";
import type { IdentidadeDocumento } from "./modelos-documentos";

export const camposDadosClinica = [
  ["nome", "Nome da clínica", 160], ["razaoSocial", "Razão social", 220], ["cnpj", "CNPJ", 40],
  ["crmv", "Registro do estabelecimento no CRMV", 70], ["endereco", "Endereço completo", 350],
  ["municipio", "Município/UF", 120], ["telefone", "Telefone", 70], ["email", "E-mail da clínica", 160],
] as const;

export const dadosPapelSchema = z.object({
  nome: z.string().trim().max(160),
  razaoSocial: z.string().trim().max(220),
  cnpj: z.string().trim().max(40),
  crmv: z.string().trim().max(70),
  endereco: z.string().trim().max(350),
  telefone: z.string().trim().max(70),
  email: z.string().trim().max(160),
  municipio: z.string().trim().max(120),
}).strict();
export type DadosClinicaDocumento = z.infer<typeof dadosPapelSchema>;

export function selecionarDadosClinica(identidade: IdentidadeDocumento): DadosClinicaDocumento {
  return Object.fromEntries(camposDadosClinica.map(([chave]) => [chave, identidade[chave]])) as DadosClinicaDocumento;
}

export function validarAjustesDadosClinica(
  ctx: { clinicaAtiva: string; adminGeral: boolean; podeEditarDocumentos: boolean },
  clinicaId: string, dados: unknown,
): Partial<DadosClinicaDocumento> {
  if (ctx.clinicaAtiva !== clinicaId || !ctx.podeEditarDocumentos)
    throw new Error("Você só pode alterar os dados da sua clínica ativa.");
  const ajuste = dadosPapelSchema.partial().parse(dados);
  if (ajuste.nome !== undefined && !ctx.adminGeral)
    throw new Error("Só o Admin Geral pode alterar o nome da clínica.");
  if (ajuste.nome === "") throw new Error("Informe o nome da clínica.");
  if (ajuste.email && !z.string().email().safeParse(ajuste.email).success)
    throw new Error("Informe um e-mail válido para a clínica.");
  return ajuste;
}

export function contatosParaDocumento(identidade: Pick<IdentidadeDocumento, "endereco" | "telefone" | "email">) {
  return { endereco: identidade.endereco, telefone: identidade.telefone, email: identidade.email };
}
