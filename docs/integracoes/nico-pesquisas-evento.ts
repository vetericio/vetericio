// Contrato do emissor. Não registrar callback ou aceitar acesso antes de validar a conexão OAuth.
import { Buffer } from "node:buffer";

export const EVENTO_PESQUISA_NICO = "oricse.pesquisa.solicitada";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function destinoOficial(url: string, origensOficiais: ReadonlySet<string>): string {
  if (url.length > 2048 || !url.startsWith("https://")) throw new Error("Destino inválido.");
  const u = new URL(url);
  if (!origensOficiais.has(u.origin) || u.username || u.password || u.hash
    || !u.pathname.includes("/mcp-events/") || !/(^|\.)chatgpt\.com$/.test(u.hostname)) {
    throw new Error("Destino inválido.");
  }
  return u.href;
}

export async function eventoAssinado({
  pedidoId, assinatura, segredo, criadoEm, agora,
}: {pedidoId:string; assinatura:string; segredo:string; criadoEm:string; agora:number}) {
  if (!UUID.test(pedidoId) || !UUID.test(assinatura) || !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(segredo)) {
    throw new Error("Identificação de evento inválida.");
  }
  const segredoBytes = new Uint8Array(Buffer.from(segredo.slice(6),"base64"));
  if (segredoBytes.length < 24 || segredoBytes.length > 64 || !Number.isFinite(agora) || !Number.isFinite(Date.parse(criadoEm))) {
    throw new Error("Dados de evento inválidos.");
  }
  const eventId = "evt_" + pedidoId.toLowerCase();
  const body = JSON.stringify({eventId, name:EVENTO_PESQUISA_NICO, timestamp:new Date(criadoEm).toISOString(), data:{pedido_id:pedidoId}, cursor:null});
  const timestamp = String(Math.floor(agora / 1000));
  const chave = await crypto.subtle.importKey("raw",segredoBytes,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const mac = await crypto.subtle.sign("HMAC",chave,new TextEncoder().encode(eventId+"."+timestamp+"."+body));
  return {body,headers:{
    "Content-Type":"application/json","webhook-id":eventId,"webhook-timestamp":timestamp,
    "webhook-signature":"v1,"+Buffer.from(mac).toString("base64"),"X-MCP-Subscription-Id":assinatura,
  }};
}
