import dados from "../../docs/banco-medicamentos/prioridades-rotina-20261225.json";
import { textoDeLista, type MedicamentoCard } from "./bulario-cards";

export type CardInformativo = (typeof dados.informativos)[number];
export type CardDocumental = (typeof dados.produtos)[number];
type CardRotina = CardInformativo | CardDocumental;
const chave = (nome:string, especie:string) => nome + "\u0000" + especie;
const mapa = new Map<string,CardRotina>([
  ...dados.informativos.map(item => [chave(item.nome,item.especie),item] as const),
  ...dados.produtos.map(item => [chave(item.nome,item.especie),item] as const),
]);
const historicosMarca = [
  {nome:"Febantel + Pirantel + Praziquantel",especie:"cão",finalidade:"Associação anti-helmíntica. Consulte as fichas separadas de Drontal Plus e outros produtos, sem transferir teor ou dose."},
  {nome:"Febantel + Pirantel + Praziquantel",especie:"gato",finalidade:"Associação de Drontal Plus canina; a ficha histórica felina não comprova indicação ou dose para gatos."},
  {nome:"Pirantel + Praziquantel Felino",especie:"gato",finalidade:"Associação anti-helmíntica felina. Consulte a ficha própria Drontal Gatos comprimidos."},
  {nome:"Pirantel + Praziquantel Felino",especie:"cão",finalidade:"Formulação felina no registro histórico canino. Não usar como indicação canina."},
];
for (const item of historicosMarca) mapa.set(chave(item.nome,item.especie),{
  ...item, modo:"informativo", fontes:["https://vet.elanco.com/br/produtos/drontal"],
});
export function cardRotina(registro:Pick<MedicamentoCard,"principio_ativo"|"especie">):CardRotina|undefined {
  return mapa.get(chave(registro.principio_ativo,registro.especie));
}
export function cardDocumental(item:CardRotina):item is CardDocumental {
  return "protocolos" in item;
}
/** Mantém os registros de origem da base atual; adiciona apenas fichas documentais de produto na interface. */
export function catalogoRotina(originais:MedicamentoCard[]):MedicamentoCard[] {
  const registros=originais.map(original=>{
    const r={...original,nomes_comerciais:textoDeLista(original.nomes_comerciais),apresentacoes:textoDeLista(original.apresentacoes)};
    if (!/drontal/i.test(r.nomes_comerciais+";"+r.apresentacoes)) return r;
    // As apresentações Drontal são pesquisadas nas fichas próprias, não nos princípios isolados.
    const remover=(s:string)=>s.split(";").filter(v=>!/\bdrontal\b/i.test(v)).join(";");
    return {...r,nomes_comerciais:remover(r.nomes_comerciais),apresentacoes:remover(r.apresentacoes)};
  });
  for(const item of dados.produtos.filter(p=>!p.existente)){
    const vazio="Não informado na fonte";
    registros.push({
      principio_ativo:item.nome, nomes_comerciais:item.nome, classe_terapeutica:item.composicao, especie:item.especie,
      dose_mg_kg:"",dose_minima:vazio,dose_maxima:vazio,via:"",frequencia:"",apresentacoes:"",
      indicacoes:item.finalidade,contraindicacoes:"",interacoes:"",controle_especial:"",
      fonte_url:item.fontes[0],status_revisao:"referencia_documental",uso_clinico:"bloqueado",
      dose_legada_nao_validada:"",fonte_legada_url:"",registro_mapa_bula:item.registro??"",posologia_bula:"",
      observacoes_revisao:item.ressalva,data_revisao:dados.data,fonte_complementar_url:"",dose_conferida:"",
      apresentacoes_status:"documental",fonte_apresentacoes:"",doses_alternativas:"",fonte_dose_principal:"",
    });
  }
  return registros;
}
