import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
const sessao=z.object({accessToken:z.string().min(20).max(8192)});
export const conexaoNicoDireto=createServerFn({method:"POST"})
 .validator((i:unknown)=>sessao.parse(i)).handler(async({data})=>{
   const {assinaturaDoAdmin}=await import("./oricse-nico-direto.server");
   return {ativa:Boolean(await assinaturaDoAdmin(data.accessToken))};
 });
export const notificarNicoDireto=createServerFn({method:"POST"})
 .validator((i:unknown)=>sessao.extend({id:z.string().uuid()}).parse(i)).handler(async({data})=>{
   const {entregarPedidoNico}=await import("./oricse-nico-direto.server");
   return {aceito:await entregarPedidoNico(data.accessToken,data.id)};
 });
