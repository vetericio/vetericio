export const origemMetricasCalc = "https://oricse.com.br";
export const rotaColetarCalc = "/api/public/calculadora/acessos";
export const rotaLerCalc = "/api/admin/calculadora/acessos";
export const paginasCalc = ["vitrine","fluidos","transfusao","norepinefrina"] as const;
export const acoesCalc = ["abrir","aceitar","recusar","pulso","calcular","limpar","conhecer"] as const;
export type PaginaCalc = (typeof paginasCalc)[number];
export type AcaoCalc = (typeof acoesCalc)[number];
const uu = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuidCalc = (v: unknown) => typeof v === "string" && uu.test(v) ? v : null;
type EventoCalc = { acao:AcaoCalc; pagina:PaginaCalc; abertura: string|null; segundos:number };
export function validarEventoCalc(v: unknown): EventoCalc | null {
  if (!v || typeof v!=="object" || Array.isArray(v)) return null;
  const x=v as Record<string,unknown>;
  if(Object.keys(x).some(k=>!["acao","pagina","abertura","segundos"].includes(k)))return null;
  if(!acoesCalc.includes(x.acao as AcaoCalc)||!paginasCalc.includes(x.pagina as PaginaCalc))return null;
  const abertura=uuidCalc(x.abertura);
  const segundos=x.segundos??0;
  if ((x.abertura!=null&&!abertura)||typeof segundos!=="number"||!Number.isInteger(segundos)||segundos<0||segundos>30)return null;
  if(["pulso","calcular","limpar","conhecer"].includes(x.acao as string)&&!abertura)return null;
  return {acao:x.acao as AcaoCalc,pagina:x.pagina as PaginaCalc,abertura,segundos};
}
export function reduzirIpCalc(ip: string | null): string | null {
  if(!ip || ip.length>45)return null;
  if(ip.startsWith("::ffff:") && ip.includes("."))ip=ip.slice(7);
  if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)){
    const partes=ip.split(".").map(Number);
    if(partes.some(n=>n>255))return null;
    return partes.slice(0,3).join(".")+".0/24";
  }
  if(!/^[0-9a-f:]+$/i.test(ip))return null;
  const lados=ip.toLowerCase().split("::");
  if(lados.length>2)return null;
  const a=lados[0]?lados[0].split(":"):[];
  const b=lados.length===2&&lados[1]?lados[1].split(":"):[];
  if([...a,...b].some(p=>!(/^[0-9a-f]{1,4}$/.test(p))))return null;
  if(lados.length===1&&a.length!==8||lados.length===2&&a.length+b.length>=8)return null;
  const grupos=[...a,...Array(8-a.length-b.length).fill("0"),...b].slice(0,3).map(p=>parseInt(p,16).toString(16));
  return grupos.join(":")+"::/48";
}

export type PainelAcessosCalc = {
  desde:string; atualizado:string; desdeTotal:string|null; total:number; navegadores:number; retornos:number; tempoMedio:number;
  paginas: Partial<Record<PaginaCalc,number>>;
  lista: { id:string; abriu_em:string; pagina:PaginaCalc; cidade:string|null; regiao:string|null; pais:string|null; rede:string|null;
    ativo_s:number; aberturas_navegador:number; acoes:{em:string;acao:"calcular"|"limpar"|"conhecer"}[] }[];
};
