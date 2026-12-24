import type { EspecieBulario } from "./bulario";
import { FICHAS_DOCUMENTAIS } from "./bulario-fichas-dados";

export type ApresentacaoCalculo = {
  id: string;
  rotulo: string;
  mg: number;
  unidade: "mL" | "comprimido";
};
export type EsquemaCalculo = { id: string; rotulo: string; minimo: number; maximo: number };
type Configuracao = {
  apresentacoes: readonly ApresentacaoCalculo[];
  esquemas: readonly EsquemaCalculo[];
  base?: string;
  via: "Oral" | "Subcutânea";
  fonte: string;
  registro: string;
};
const cp = (
  mg: number,
  rotulo = `${String(mg).replace(".", ",")} mg/comprimido`,
): ApresentacaoCalculo => ({
  id: String(mg),
  rotulo,
  mg,
  unidade: "comprimido",
});
const ml = (mg: number, rotulo = `${String(mg).replace(".", ",")} mg/mL`): ApresentacaoCalculo => ({
  id: String(mg),
  rotulo,
  mg,
  unidade: "mL",
});
const esquema = (id: string, rotulo: string, minimo: number, maximo = minimo): EsquemaCalculo => ({
  id,
  rotulo,
  minimo,
  maximo,
});

// Só produtos, espécies e concentrações explicitamente revisados na fonte vinculada.
// Não usar para gotas, pipetas, UI, doses fixas, esquemas por faixa de peso ou misturas de ativos
// cuja dose conjunta não é definida na bula. Nunca arredondar para administração.
const configs: Record<string, Configuracao> = {
  clinbacter: {
    via: "Oral",
    fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2021/05/4020676-Clinbacter.pdf",
    registro: "SP 000292-5.000019",
    apresentacoes: [cp(75), cp(150), cp(300)],
    esquemas: [esquema("12h", "A cada 12 horas", 10)],
  },
  zelotril: {
    via: "Oral",
    fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4007902-Zelotril-150-mg.pdf",
    registro: "8.908",
    apresentacoes: [cp(150)],
    esquemas: [esquema("24h", "Dose diária", 5)],
  },
  convenia: {
    via: "Subcutânea",
    fonte:
      "https://www.zoetis.com.br/_locale-assets/arquivos/animais-de-companhia/bula-convenia.pdf",
    registro: "9.364",
    apresentacoes: [ml(80, "80 mg/mL, após reconstituição correta")],
    esquemas: [esquema("unica", "Dose única (consultar regra específica da bula)", 8)],
  },
  "cerenia-inj": {
    via: "Subcutânea",
    fonte:
      "https://www2.zoetis.com.br/content/pt/pages/Especies/Caes-e-Gatos/Veterinario/Bulario/_assets/cerenia-injetavel.pdf",
    registro: "SP 000072-8.000036",
    apresentacoes: [ml(10)],
    esquemas: [esquema("agudo", "Vômito agudo, a cada 24 horas", 1)],
  },
  "agemoxi-cl": {
    via: "Oral",
    fonte: "https://agener.com.br/wp-content/uploads/2020/03/4018330-Agemoxi-CL.pdf",
    registro: "SP 000292-5.000009",
    apresentacoes: [
      cp(50, "40 mg + 10 mg (50 mg totais)"),
      cp(250, "200 mg + 50 mg (250 mg totais)"),
    ],
    esquemas: [esquema("12h", "A cada 12 horas, faixa da bula", 12.5, 25)],
    base: "Soma de amoxicilina e ácido clavulânico, conforme a bula desta associação.",
  },
  doxitrat: {
    via: "Oral",
    fonte: "https://agener.com.br/wp-content/uploads/2021/01/BU-DOXITRAT-80MG-E-200MG.pdf",
    registro: "7.372 (80 mg); 8.366 (200 mg)",
    apresentacoes: [cp(80), cp(200)],
    esquemas: [
      esquema("12h", "Esquema geral, a cada 12 horas", 5),
      esquema("24h", "Esquema geral, a cada 24 horas", 10),
    ],
  },
  "flamavet-caes": {
    via: "Oral",
    fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4026975-Flamavet.pdf",
    registro: "SP 000292-5.000030",
    apresentacoes: [cp(0.5), cp(2)],
    esquemas: [
      esquema("inicio", "Primeiro dia", 0.2),
      esquema("manutencao", "Dias seguintes", 0.1),
    ],
  },
  "flamavet-gatos": {
    via: "Oral",
    fonte:
      "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4027053-BU-FLAMAVET-GATOS-2-3.pdf",
    registro: "SP 000292-5.000029",
    apresentacoes: [cp(0.2)],
    esquemas: [
      esquema("inicio", "Primeiro dia", 0.1),
      esquema("manutencao", "Dias seguintes", 0.05),
    ],
  },
  carproflan: {
    via: "Oral",
    fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2020/01/4036484-Carproflan-75mg.pdf",
    registro: "SP 000292-5.000066",
    apresentacoes: [cp(75)],
    esquemas: [esquema("24h", "Uma vez ao dia", 4.4), esquema("12h", "Duas vezes ao dia", 2.2)],
  },
};
// A presença de uma ficha documentada não autoriza o cálculo de uma nova espécie.
// Cada chave é uma associação específica revisada: produto, espécie, via, fonte e registro.
// A configuração de cada associação lista exclusivamente apresentações e esquemas conferidos
// para aquele conjunto. Uma ampliação de espécie exige nova entrada explícita nesta lista.
const configsPorEspecie: Readonly<Record<string, Partial<Record<EspecieBulario, Configuracao>>>> = {
  clinbacter: { Canina: configs.clinbacter, Felina: configs.clinbacter },
  zelotril: { Canina: configs.zelotril, Felina: configs.zelotril },
  convenia: { Canina: configs.convenia, Felina: configs.convenia },
  "cerenia-inj": { Canina: configs["cerenia-inj"] },
  "agemoxi-cl": { Canina: configs["agemoxi-cl"], Felina: configs["agemoxi-cl"] },
  doxitrat: { Canina: configs.doxitrat, Felina: configs.doxitrat },
  "flamavet-caes": { Canina: configs["flamavet-caes"] },
  "flamavet-gatos": { Felina: configs["flamavet-gatos"] },
  carproflan: { Canina: configs.carproflan },
};
export function configuracaoCalculo(produto: string, especie: EspecieBulario): Configuracao | null {
  if (!Object.hasOwn(configsPorEspecie, produto)) return null;
  const grupo = configsPorEspecie[produto];
  if (!Object.hasOwn(grupo, especie)) return null;
  const config = grupo[especie];
  const doc = FICHAS_DOCUMENTAIS[produto]?.[especie];
  if (
    !config ||
    !doc ||
    doc.status !== "documentado" ||
    doc.via !== config.via ||
    doc.fonte !== config.fonte ||
    doc.registro !== config.registro
  )
    return null;
  return config;
}

export function decimalPositivo(valor: string): number | null {
  const texto = valor.trim();
  // Não aceitar expoente, separadores de milhares, múltiplos separadores ou valor incompleto.
  if (!/^\d{1,7}(?:[.,]\d{1,8})?$/.test(texto)) return null;
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(texto)) return null; // ponto ambíguo com separador de milhares
  const n = Number(texto.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function calcularSimulacao(input: {
  produto: string;
  especie: EspecieBulario;
  apresentacao: string;
  esquema: string;
  peso: string;
  doseEscolhida: string;
  testeConfirmado: boolean;
}): {
  mg: number;
  quantidade: number;
  unidade: ApresentacaoCalculo["unidade"];
  dose: number;
} | null {
  if (!input.testeConfirmado) return null;
  const config = configuracaoCalculo(input.produto, input.especie);
  if (!config) return null;
  const a = config.apresentacoes.find((x) => x.id === input.apresentacao);
  const e = config.esquemas.find((x) => x.id === input.esquema);
  const peso = decimalPositivo(input.peso);
  if (!a || !e || peso === null) return null;
  const dose = e.minimo === e.maximo ? e.minimo : decimalPositivo(input.doseEscolhida);
  if (dose === null || dose < e.minimo || dose > e.maximo) return null;
  const mg = peso * dose;
  const quantidade = mg / a.mg;
  if (!Number.isFinite(mg) || mg <= 0 || !Number.isFinite(quantidade) || quantidade <= 0)
    return null;
  return { mg, quantidade, unidade: a.unidade, dose };
}
export const formatarNumero = (valor: number) =>
  new Intl.NumberFormat("pt-BR", { maximumSignificantDigits: 12, useGrouping: false }).format(
    valor,
  );
