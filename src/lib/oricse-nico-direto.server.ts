import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {contaDemoAlvorada} from "./demo-alvorada";
import {abrirCofreNico,avisarNico} from "./oricse-nico-eventos.server";

export async function assinaturaDoAdmin(token:string){
 const r=await supabaseAdmin.auth.getUser(token);
 if(r.error||!r.data?.user||contaDemoAlvorada(r.data.user))return null;
 const s=await supabaseAdmin.rpc("oricse_nico_assinatura_ativa",{p_titular:r.data.user.id});
 if(s.error||!s.data?.id||!s.data?.conexao||typeof s.data.url!=="string"||typeof s.data.cifrado!=="string")return null;
 return s.data as {id:string;conexao:string;url:string;cifrado:string};
}
export async function entregarPedidoNico(token:string,id:string){
 try{
  const a=await assinaturaDoAdmin(token);if(!a)return false;
  const p=await supabaseAdmin.rpc("oricse_nico_pesquisa_ler",{p_conexao:a.conexao,p_id:id});
  if(p.data?.id!==id||typeof p.data.criado_em!=="string")return false;
  const lim=await supabaseAdmin.rpc("oricse_nico_limitar",{p_conexao:a.conexao,p_acao:"entregar"});
  if(lim.data!==true)return false;
  return await avisarNico(a.url,a.id,await abrirCofreNico(a.cifrado,a.id),id,p.data.criado_em);
 }catch{return false;}
}
