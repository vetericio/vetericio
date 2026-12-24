import evidencias from "../../docs/banco-medicamentos/apresentacoes-oficiais.json" with {type:"json"};

export type EvidenciaApresentacao = {
  principio_ativo: string;
  especies_bula: string[];
  marca: string;
  apresentacao: string;
  fonte_url: string;
  fonte_complementar_url?: string;
  registro_declarado: string | null;
  nota: string;
  status: string;
  marcas_historicas_substituidas?: string[];
};

export type ConflitoApresentacao = {
  principio_ativo: string;
  especies_bula: string[];
  marca: string;
  fonte_url: string;
  registro_declarado: string | null;
  nota: string;
  status: string;
  marcas_historicas_excluidas?: string[];
  especies_afetadas?: string[];
};

export function evidenciasApresentacoes(principio: string, especie: string) {
  const oficiais = (evidencias.itens as EvidenciaApresentacao[]).filter(
    (item) => item.principio_ativo === principio && item.especies_bula.includes(especie),
  );
  const conflitos = (evidencias.exclusoes_conflitos as ConflitoApresentacao[]).filter(
    (item) => item.principio_ativo === principio &&
      (item.especies_afetadas ? item.especies_afetadas.includes(especie) :
        item.status !== "felino_pendente" || especie === "gato"),
  );
  const marcasOcultas = new Set([
    ...oficiais.flatMap((item) => item.marcas_historicas_substituidas ?? []),
    ...conflitos.flatMap((item) => item.marcas_historicas_excluidas ?? []),
  ].map((marca) => marca.trim().toLowerCase()));
  return { oficiais, conflitos, marcasOcultas };
}
