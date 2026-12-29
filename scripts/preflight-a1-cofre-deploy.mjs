// Production deployment only. No secret contents are logged; this step never reads an A1 file.
import { tokenCofreA1, driveCofreA1 } from "../src/lib/icp-brasil-drive-oauth.server.ts";
const k=process.env.ORICSE_A1_VAULT_KEY||"";
if(!/^[A-Za-z0-9+/]{43}=$/.test(k)||Buffer.from(k,"base64").length!==32)throw Error("Chave protegida do cofre ausente ou inválida.");
try{
  const token=await tokenCofreA1();
  const r=await driveCofreA1(token,"https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=nextPageToken&pageSize=1");
  await r.json();
  console.log("Cofre A1: acesso ao espaço exclusivo confirmado.");
}catch{throw Error("Não foi possível confirmar o escopo exclusivo do cofre.");}
