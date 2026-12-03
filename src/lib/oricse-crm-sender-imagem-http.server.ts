import {supabaseAdmin} from "../integrations/supabase/client.server";
import {obterChaveDescadastroCrm} from "./oricse-crm-campanha-descadastro-cofre.server";
import {lerImagemSender,validarPedidoImagemSender} from "./oricse-crm-sender-imagens";

export async function responderImagemCampanhaSender(req:Request){
  const ausente=()=>new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
  if(req.method!=="GET"&&req.method!=="HEAD")return new Response(null,{status:405,headers:{Allow:"GET, HEAD","Cache-Control":"no-store"}});
  const url=new URL(req.url);
  if(url.origin!=="https://oricse.com.br"||!url.searchParams.has("s"))return ausente();
  const alvo=await validarPedidoImagemSender(url,await obterChaveDescadastroCrm());
  if(!alvo)return ausente();
  const {data,error}=await (supabaseAdmin as any).from("oricse_crm_campanhas_agendadas")
    .select("anexos").eq("id",alvo.id).eq("provedor","sender").maybeSingle();
  if(error||!data||!Array.isArray(data.anexos))return ausente();
  const imagem=lerImagemSender(data.anexos[alvo.indice]);
  if(!imagem)return ausente();
  return new Response(req.method==="HEAD"?null:new Blob([imagem.dados]),{headers:{
    "Content-Type":imagem.tipo,"Content-Length":String(imagem.dados.byteLength),
    "Cache-Control":"public, max-age=3600","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
  }});
}
