/** Catálogo preliminar, independente de plataformas comerciais.
 * Fatos de identificação e links de bulas oficiais. Nenhuma dose, recomendação,
 * registro ativo inferido, ou substituição de medicamentos.
 */
export type EspecieBulario = "Canina" | "Felina" | "Bovina";
export type ProdutoBulario = {
  id: string;
  nome: string;
  ativo: string;
  laboratorio: string;
  classe: string;
  especies: readonly EspecieBulario[];
  apresentacoes: readonly string[];
  fonte: string;
  referenciaPublica?: string;
  conferidoEm: string;
};
const zoetis = "Zoetis";
const msd = "MSD Saúde Animal";
const ambos = ["Canina", "Felina"] as const;
const caes = ["Canina"] as const;
const gatos = ["Felina"] as const;
const produtos: Omit<ProdutoBulario, "conferidoEm">[] = [
  {
    id: "agemoxi-cl",
    nome: "Agemoxi CL",
    ativo: "Amoxicilina + ácido clavulânico (clavulanato de potássio)",
    laboratorio: "Agener União",
    classe: "Antimicrobiano",
    especies: ["Canina", "Felina"],
    apresentacoes: ["40 mg + 10 mg por comprimido", "200 mg + 50 mg por comprimido"],
    fonte: "https://agener.com.br/wp-content/uploads/2020/03/4018330-Agemoxi-CL.pdf",
  },
  {
    id: "ceftrat",
    nome: "Ceftrat",
    ativo: "Cefpodoxima",
    laboratorio: "Agener União",
    classe: "Antimicrobiano",
    especies: ["Canina"],
    apresentacoes: ["100 mg por comprimido", "200 mg por comprimido"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/antimicrobianos-pt/ceftrat-100mg/",
  },
  {
    id: "clinbacter",
    nome: "Clinbacter",
    ativo: "Cloridrato de clindamicina",
    laboratorio: "Agener União",
    classe: "Antimicrobiano",
    especies: ["Canina", "Felina"],
    apresentacoes: ["75 mg por comprimido", "150 mg por comprimido"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/antimicrobianos-pt/clinbacter/",
  },
  {
    id: "doxitrat",
    nome: "Doxitrat",
    ativo: "Doxiciclina (hiclato)",
    laboratorio: "Agener União",
    classe: "Antimicrobiano",
    especies: ["Canina", "Felina"],
    apresentacoes: ["50 mg por comprimido", "80 mg por comprimido", "200 mg por comprimido"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/antimicrobianos-pt/doxitrat/",
  },
  {
    id: "zelotril",
    nome: "Zelotril",
    ativo: "Enrofloxacina",
    laboratorio: "Agener União",
    classe: "Antimicrobiano",
    especies: ["Canina", "Felina"],
    apresentacoes: ["50 mg por comprimido", "150 mg por comprimido"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/antimicrobianos-pt/zelotril/",
  },
  {
    id: "carproflan",
    nome: "Carproflan",
    ativo: "Carprofeno",
    laboratorio: "Agener União",
    classe: "Anti-inflamatório não esteroidal",
    especies: ["Canina"],
    apresentacoes: ["25 mg por comprimido", "75 mg por comprimido", "100 mg por comprimido"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/linha-dor/carproflan/",
  },
  {
    id: "flamavet-caes",
    nome: "Flamavet comprimidos — cães",
    ativo: "Meloxicam",
    laboratorio: "Agener União",
    classe: "Anti-inflamatório não esteroidal",
    especies: ["Canina"],
    apresentacoes: ["0,5 mg por comprimido", "2 mg por comprimido"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/linha-dor/flamavet/",
  },
  {
    id: "flamavet-gatos",
    nome: "Flamavet comprimidos — gatos",
    ativo: "Meloxicam",
    laboratorio: "Agener União",
    classe: "Anti-inflamatório não esteroidal",
    especies: ["Felina"],
    apresentacoes: ["0,2 mg por comprimido"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/linha-dor/flamavet/",
  },
  {
    id: "flamavet-inj",
    nome: "Flamavet injetável",
    ativo: "Meloxicam",
    laboratorio: "Agener União",
    classe: "Anti-inflamatório não esteroidal",
    especies: ["Canina", "Felina"],
    apresentacoes: ["0,2% — injetável, frasco de 20 mL"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/linha-dor/flamavet-2/",
  },
  {
    id: "prednon",
    nome: "Prednon",
    ativo: "Prednisolona",
    laboratorio: "Agener União",
    classe: "Corticosteroide",
    especies: ["Canina"],
    apresentacoes: ["4 mg/mL — solução oral"],
    fonte: "https://agener.com.br/produtos/pequenos-animais/linha-dor/prednon/",
  },
  {
    id: "otocalm",
    nome: "Otocalm",
    ativo:
      "Gentamicina (sulfato) + tiabendazol + betametasona (valerato) + cloridrato de lidocaína",
    laboratorio: "Agener União",
    classe: "Otológico",
    especies: ambos,
    apresentacoes: ["Solução otológica — frasco de 14 mL"],
    fonte: "https://www.uniaoquimica.com.br/wp-content/uploads/2023/01/4036499-OTOCALM.pdf",
    referenciaPublica: "https://vetsmart.com.br/cg/produto/6021/otocalm",
  },
  {
    id: "endogard",
    nome: "Endogard",
    ativo: "Febantel + pirantel + praziquantel + ivermectina",
    laboratorio: "Virbac",
    classe: "Antiparasitário",
    especies: caes,
    apresentacoes: [
      "Endogard 2,5 — comprimido",
      "Endogard 10 — comprimido",
      "Endogard 30 — comprimido",
    ],
    fonte: "https://br.virbac.com/products/antiparasitarios-internos/endogard",
    referenciaPublica: "https://vetsmart.com.br/cg/produto/23/endogard",
  },
  {
    id: "milbemax-caes",
    nome: "Milbemax C",
    ativo: "Milbemicina oxima + praziquantel",
    laboratorio: "Elanco",
    classe: "Antiparasitário",
    especies: caes,
    apresentacoes: ["Comprimido — apresentação C 5 kg", "Comprimido — apresentação C 25 kg"],
    fonte: "https://meupet.elanco.com/br/nossos-produtos/milbemax/milbemax-caes",
    referenciaPublica: "https://vetsmart.com.br/cg/produto/135/milbemax%E9%82%83-c",
  },
  {
    id: "milbemax-gatos",
    nome: "Milbemax G",
    ativo: "Milbemicina oxima + praziquantel",
    laboratorio: "Elanco",
    classe: "Antiparasitário",
    especies: gatos,
    apresentacoes: ["4 mg + 10 mg por comprimido", "16 mg + 40 mg por comprimido"],
    fonte: "https://meupet.elanco.com/br/nossos-produtos/milbemax/milbemax-para-gatos",
    referenciaPublica: "https://vetsmart.com.br/cg/produto/3618/milbemax%E9%82%83-g",
  },
  {
    id: "cerenia-comp",
    nome: "Cerenia comprimidos",
    ativo: "Maropitant (citrato)",
    laboratorio: zoetis,
    classe: "Antiemético",
    especies: caes,
    apresentacoes: [
      "16 mg por comprimido",
      "24 mg por comprimido",
      "60 mg por comprimido",
      "160 mg por comprimido",
    ],
    fonte:
      "https://www2.zoetis.com.br/content/pt/pages/Especies/Caes-e-Gatos/Veterinario/Bulario/_assets/cerenia-comprimidos.pdf",
  },
  {
    id: "cerenia-inj",
    nome: "Cerenia solução injetável",
    ativo: "Maropitant (citrato)",
    laboratorio: zoetis,
    classe: "Antiemético",
    especies: caes,
    apresentacoes: ["10 mg/mL — solução injetável"],
    fonte:
      "https://www2.zoetis.com.br/content/pt/pages/Especies/Caes-e-Gatos/Veterinario/Bulario/_assets/cerenia-injetavel.pdf",
  },
  {
    id: "convenia",
    nome: "Convenia",
    ativo: "Cefovecina sódica",
    laboratorio: zoetis,
    classe: "Antimicrobiano",
    especies: ambos,
    apresentacoes: ["80 mg/mL após reconstituição conforme bula"],
    fonte:
      "https://www.zoetis.com.br/_locale-assets/arquivos/animais-de-companhia/bula-convenia.pdf",
  },
  {
    id: "synulox",
    nome: "Synulox comprimidos palatáveis",
    ativo: "Amoxicilina + clavulanato de potássio",
    laboratorio: zoetis,
    classe: "Antimicrobiano",
    especies: ambos,
    apresentacoes: [
      "50 mg (total dos ativos) por comprimido",
      "250 mg (total dos ativos) por comprimido",
    ],
    fonte: "https://www.zoetis.com.br/global-assets/private/synulox-comprimidos-palataveis.pdf",
  },
  {
    id: "revolution-6-caes",
    nome: "Revolution 6% — cães",
    ativo: "Selamectina",
    laboratorio: zoetis,
    classe: "Antiparasitário",
    especies: caes,
    apresentacoes: ["15 mg em 0,25 mL"],
    fonte:
      "https://www2.zoetis.com.br/content/pt/pages/Esp%C3%A9cies/Caes-e-Gatos/Veterinario/Bulario/_assets/revolution-6.pdf",
  },
  {
    id: "revolution-6-gatos",
    nome: "Revolution 6% — gatos",
    ativo: "Selamectina",
    laboratorio: zoetis,
    classe: "Antiparasitário",
    especies: gatos,
    apresentacoes: ["15 mg em 0,25 mL", "45 mg em 0,75 mL"],
    fonte:
      "https://www2.zoetis.com.br/content/pt/pages/Esp%C3%A9cies/Caes-e-Gatos/Veterinario/Bulario/_assets/revolution-6.pdf",
  },
  {
    id: "bravecto-trans-caes",
    nome: "Bravecto Transdermal cães",
    ativo: "Fluralaner",
    laboratorio: msd,
    classe: "Antiparasitário",
    especies: caes,
    apresentacoes: [
      "112,5 mg por pipeta",
      "250 mg por pipeta",
      "500 mg por pipeta",
      "1000 mg por pipeta",
      "1400 mg por pipeta",
    ],
    fonte: "https://www.msd-saude-animal.com.br/produto/bravecto-transdermal-caes/",
  },
  {
    id: "bravecto-trans-gatos",
    nome: "Bravecto Transdermal gatos",
    ativo: "Fluralaner",
    laboratorio: msd,
    classe: "Antiparasitário",
    especies: gatos,
    apresentacoes: ["112,5 mg por pipeta", "250 mg por pipeta", "500 mg por pipeta"],
    fonte: "https://www.msd-saude-animal.com.br/produto/bravecto-transdermal-gatos/",
  },
  {
    id: "bravecto-365",
    nome: "Bravecto 365",
    ativo: "Fluralaner",
    laboratorio: msd,
    classe: "Antiparasitário",
    especies: caes,
    apresentacoes: ["150 mg/mL — suspensão injetável"],
    fonte: "https://www.msd-saude-animal.com.br/produto/bravecto-365/",
  },
  {
    id: "caninsulin",
    nome: "Caninsulin",
    ativo: "Insulina suína",
    laboratorio: msd,
    classe: "Insulina",
    especies: ambos,
    apresentacoes: ["40 UI/mL — suspensão injetável"],
    fonte: "https://www.msd-saude-animal.com.br/produto/caninsulin/",
  },
  {
    id: "meticorten-5",
    nome: "Meticorten Veterinário",
    ativo: "Prednisona",
    laboratorio: msd,
    classe: "Corticosteroide",
    especies: ambos,
    apresentacoes: ["5 mg por comprimido"],
    fonte: "https://www.msd-saude-animal.com.br/produto/meticorten-veterinario-5-mg/",
  },
  {
    id: "meticorten-20",
    nome: "Meticorten Veterinário",
    ativo: "Prednisona",
    laboratorio: msd,
    classe: "Corticosteroide",
    especies: caes,
    apresentacoes: ["20 mg por comprimido"],
    fonte: "https://www.msd-saude-animal.com.br/produto/meticorten-veterinario-20-mg/",
  },
  {
    id: "panacur-10",
    nome: "Panacur 10%",
    ativo: "Fembendazol",
    laboratorio: msd,
    classe: "Antiparasitário",
    especies: ["Canina", "Bovina"],
    apresentacoes: ["10% — suspensão oral"],
    fonte: "https://www.msd-saude-animal.com.br/produto/panacur-10/",
  },
  {
    id: "apoquel",
    nome: "Apoquel",
    ativo: "Oclacitinib (maleato)",
    laboratorio: zoetis,
    classe: "Dermatologia",
    especies: caes,
    apresentacoes: ["3,6 mg por comprimido", "5,4 mg por comprimido", "16 mg por comprimido"],
    fonte:
      "https://www.zoetis.com.br/especies/animais-de-companhia/dezenvolve/especialidades/monografias/monografia_apoquel.pdf#page=20",
  },
];
export const BULARIO: readonly ProdutoBulario[] = produtos.map((p) => ({
  ...p,
  conferidoEm: "2026-12-23",
}));
const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");
export function buscarBulario(termo: string, especie?: string, classe?: string): ProdutoBulario[] {
  const tokens = normalizar(termo).trim().split(/\s+/).filter(Boolean);
  return BULARIO.filter(
    (p) =>
      (!especie || p.especies.some((e) => e === especie)) &&
      (!classe || p.classe === classe) &&
      tokens.every((t) =>
        normalizar(
          [p.nome, p.ativo, p.laboratorio, p.classe, ...p.apresentacoes].join(" "),
        ).includes(t),
      ),
  ).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id));
}
export function compativelBulario(p: ProdutoBulario, especie: string): boolean {
  return p.especies.some((e) => e === especie);
}
export function selecionarBulario(p: ProdutoBulario, apresentacao: string, especie: string) {
  const conhecido = BULARIO.find((x) => x.id === p.id);
  if (
    !conhecido ||
    !compativelBulario(conhecido, especie) ||
    !conhecido.apresentacoes.includes(apresentacao)
  )
    return null;
  return {
    medicamento: conhecido.nome,
    apresentacao,
    quantidade: "",
    quantidadeDispensar: "",
    forma: "",
    intervalo: "",
    dias: "",
    observacao: "",
  };
}
export function posologiaCatalogoPreenchida(item: {
  quantidade: string;
  forma: string;
  intervalo: string;
  intervaloOutro?: string;
  dias: string;
  posologiaEditada?: string;
}): boolean {
  if (item.posologiaEditada !== undefined) return Boolean(item.posologiaEditada.trim());
  return Boolean(
    item.quantidade.trim() &&
    item.forma &&
    item.intervalo &&
    (item.intervalo !== "outro" || item.intervaloOutro?.trim()),
  );
}
