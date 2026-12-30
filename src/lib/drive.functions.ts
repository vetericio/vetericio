import { estadoQrNaEdicao, hashesQrDaReceita, noPrazoParaEditarReceita, receitaEditavelSchema } from "@/lib/receita-edicao";
import { clinicaComQrReceita, formatoSegredoReceita, hashReceita } from "@/lib/receita-consulta";
import { contaDemoAlvorada, exigirEmissaoDisponivel } from "@/lib/demo-alvorada";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PASTAS_DRIVE, PORTAL_PDF_MAX_BYTES, type DriveCategoria } from "@/lib/drive-storage";
import { clienteSupabaseUsuario, exigirPermissaoClinica } from "@/lib/permissao-clinica.server";

const CATEGORIAS = ["identidade","tutores","animais","exames","receitas","documentos","imagens","backups","portal-tutor","outros"] as const satisfies readonly DriveCategoria[];
const DEFAULT_ROOT_FOLDER_ID = "1YK5KPgXQCM1odC2axUg1Yj4J2Q0objQz";
const authSchema=z.object({accessToken:z.string().min(20)});
const clinicaSchema=authSchema.extend({clinicaId:z.string().uuid()});
const testarPastaSchema=clinicaSchema.extend({folderId:z.string().min(10),folderUrl:z.string().optional()});
const uploadSchema=clinicaSchema.extend({categoria:z.enum(CATEGORIAS),nome:z.string().min(1).max(220),mimeType:z.string().min(1).max(150).default("application/octet-stream"),base64:z.string().min(1).refine(v=>v.length<=28_000_000,"Arquivo muito grande"),visibilidade:z.enum(["interno","tutor","publico"]).default("interno"),entidadeTipo:z.string().max(80).optional(),entidadeId:z.string().max(180).optional(),metadata:z.record(z.unknown()).optional()});
const arquivoSchema=clinicaSchema.extend({registroId:z.string().min(1)});

type SupabaseAdmin=Awaited<ReturnType<typeof carregarSupabaseAdmin>>;
async function carregarSupabaseAdmin(){const {supabaseAdmin}=await import("@/integrations/supabase/client.server");return supabaseAdmin;}
function rootFolderId(){return process.env["ORICSE_DRIVE_ROOT_FOLDER_ID"]||process.env["GOOGLE_DRIVE_ROOT_FOLDER_ID"]||DEFAULT_ROOT_FOLDER_ID;}
function base64Url(input:string|Buffer){const b=typeof input==="string"?Buffer.from(input,"utf8"):input;return b.toString("base64url");}
async function tokenServiceAccount(){const email=process.env["GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL"];const raw=process.env["GOOGLE_DRIVE_SERVICE_ACCOUNT_PRIVATE_KEY"];if(!email||!raw)return null;const key=raw.replace(/\\n/g,"\n");const now=Math.floor(Date.now()/1000);const h=base64Url(JSON.stringify({alg:"RS256",typ:"JWT"}));const p=base64Url(JSON.stringify({iss:email,scope:"https://www.googleapis.com/auth/drive",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600}));const u=`${h}.${p}`;const {createSign}=await import("node:crypto");const s=createSign("RSA-SHA256");s.update(u);s.end();const assertion=`${u}.${base64Url(s.sign(key))}`;const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});const j=await r.json() as {access_token?:string;error?:string;error_description?:string};if(!r.ok||!j.access_token)throw new Error(j.error_description||j.error||"Falha ao autenticar Google Drive.");return j.access_token;}
async function tokenOAuth(){const clientId=process.env["GOOGLE_DRIVE_CLIENT_ID"];const clientSecret=process.env["GOOGLE_DRIVE_CLIENT_SECRET"];const refreshToken=process.env["GOOGLE_DRIVE_REFRESH_TOKEN"];if(!clientId||!clientSecret||!refreshToken)return null;const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken,grant_type:"refresh_token"})});const j=await r.json() as {access_token?:string;error?:string;error_description?:string};if(!r.ok||!j.access_token)throw new Error(j.error_description||j.error||"Falha ao autenticar Google Drive.");return j.access_token;}
async function accessTokenGoogle(){return await tokenServiceAccount()||await tokenOAuth()||Promise.reject(new Error("Google Drive não está configurado no backend."));}
async function gfetch(token:string,url:string,init:RequestInit={}){const h=new Headers(init.headers);h.set("authorization",`Bearer ${token}`);const r=await fetch(url,{...init,headers:h});if(!r.ok)throw new Error(`Google Drive: ${r.status} ${await r.text().catch(()=>r.statusText)}`);return r;}
async function usuarioAutorizado(admin:SupabaseAdmin,accessToken:string,clinicaId:string){const {data:a,error}=await admin.auth.getUser(accessToken);if(error||!a.user)throw new Error("Sessão inválida ou expirada.");const uid=a.user.id;const demo=contaDemoAlvorada(a.user);const {data:p}=await admin.from("app_users").select("role").eq("user_id",uid).maybeSingle();if(p?.role==="admin")return{userId:uid,admin:true,demo};const {data:v}=await admin.from("clinica_usuarios").select("ativo").eq("clinica_id",clinicaId).eq("user_id",uid).eq("ativo",true).maybeSingle();if(!v)throw new Error("Você não tem acesso a esta clínica.");return{userId:uid,admin:false,demo};}
async function buscarOuCriarPasta(token:string,parentId:string,nome:string){const escaped=nome.replace(/'/g,"\\'");const q=encodeURIComponent(`'${parentId}' in parents and name='${escaped}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);const r=await gfetch(token,`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=10`);const j=await r.json() as {files?:Array<{id:string;name:string}>};const e=j.files?.find(x=>x.name===nome);if(e)return e.id;const c=await gfetch(token,"https://www.googleapis.com/drive/v3/files?fields=id",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:nome,mimeType:"application/vnd.google-apps.folder",parents:[parentId]})});return((await c.json()) as {id:string}).id;}
async function localizarArquivoNome(token:string,parentId:string,nome:string){const escaped=nome.replace(/'/g,"\\'");const q=encodeURIComponent(`'${parentId}' in parents and name='${escaped}' and trashed=false`);const r=await gfetch(token,`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=10`);const j=await r.json() as {files?:Array<{id:string;name:string;modifiedTime?:string}>};return j.files?.find(x=>x.name===nome)||null;}
async function lerJson<T>(token:string,fileId:string,padrao:T):Promise<T>{try{const r=await gfetch(token,`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);return JSON.parse(await r.text()) as T}catch{return padrao}}
async function salvarJson(token:string,parentId:string,nome:string,valor:unknown){const existente=await localizarArquivoNome(token,parentId,nome);const corpo=JSON.stringify(valor);if(existente){await gfetch(token,`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existente.id)}?uploadType=media`,{method:"PATCH",headers:{"content-type":"application/json;charset=utf-8"},body:corpo});return existente.id}const form=new FormData();form.append("metadata",new Blob([JSON.stringify({name:nome,parents:[parentId]})],{type:"application/json"}));form.append("file",new Blob([corpo],{type:"application/json"}),nome);const r=await gfetch(token,"https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",{method:"POST",body:form});return((await r.json()) as {id:string}).id;}
async function configFolder(token:string){const o=await buscarOuCriarPasta(token,rootFolderId(),".oricse");return buscarOuCriarPasta(token,o,"config");}
type DriveConfig={modo:"oricse"|"personalizado";root_folder_id:string|null;root_folder_url:string|null;status:string;updated_at:string};
async function lerConfig(token:string,clinicaId:string):Promise<DriveConfig|null>{const pasta=await configFolder(token);const a=await localizarArquivoNome(token,pasta,`clinica-${clinicaId}.json`);return a?lerJson<DriveConfig|null>(token,a.id,null):null;}
async function gravarConfig(token:string,clinicaId:string,cfg:DriveConfig){const pasta=await configFolder(token);await salvarJson(token,pasta,`clinica-${clinicaId}.json`,cfg);}
async function pastaPadrao(token:string,clinicaId:string){const clinicas=await buscarOuCriarPasta(token,rootFolderId(),"Clinicas");return buscarOuCriarPasta(token,clinicas,`clinica-${clinicaId}`);}
async function pastaRaizClinica(token:string,clinicaId:string){const cfg=await lerConfig(token,clinicaId);if(cfg?.modo==="personalizado"&&cfg.status==="conectado"&&cfg.root_folder_id)return{folderId:cfg.root_folder_id,modo:"personalizado" as const};const folderId=await pastaPadrao(token,clinicaId);if(!cfg||cfg.modo!=="oricse"||cfg.root_folder_id!==folderId)await gravarConfig(token,clinicaId,{modo:"oricse",root_folder_id:folderId,root_folder_url:`https://drive.google.com/drive/folders/${folderId}`,status:"conectado",updated_at:new Date().toISOString()});return{folderId,modo:"oricse" as const};}
async function validarPasta(token:string,id:string){const r=await gfetch(token,`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,webViewLink,capabilities(canAddChildren)`);const j=await r.json() as {id:string;name:string;mimeType:string;webViewLink?:string;capabilities?:{canAddChildren?:boolean}};if(j.mimeType!=="application/vnd.google-apps.folder")throw new Error("O destino informado não é uma pasta do Google Drive.");if(j.capabilities?.canAddChildren===false)throw new Error("A Oricse não tem permissão de escrita nessa pasta.");return j;}
async function tornarPublico(token:string,fileId:string){await gfetch(token,`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({role:"reader",type:"anyone"})});return`https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`;}
async function localizarPorRegistro(token:string,registroId:string){const escaped=registroId.replace(/'/g,"\\'");const q=encodeURIComponent(`appProperties has { key='oricseRegistroId' and value='${escaped}' } and trashed=false`);const r=await gfetch(token,`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size,webViewLink,appProperties)&pageSize=5`);const j=await r.json() as {files?:Array<any>};return j.files?.[0]||null;}

export const statusDrive=createServerFn({method:"POST"}).validator((i:unknown)=>authSchema.parse(i)).handler(async({data})=>{const admin=await carregarSupabaseAdmin();const {data:authData,error:authError}=await admin.auth.getUser(data.accessToken);if(authError||!authData.user)throw new Error("Sessão expirada.");const {data:perfil}=await admin.from("app_users").select("role").eq("user_id",authData.user.id).maybeSingle();if(perfil?.role!=="admin")throw new Error("Apenas a administração da plataforma pode consultar o status do Drive.");const sa=Boolean(process.env["GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL"]&&process.env["GOOGLE_DRIVE_SERVICE_ACCOUNT_PRIVATE_KEY"]);const oauth=Boolean(process.env["GOOGLE_DRIVE_CLIENT_ID"]&&process.env["GOOGLE_DRIVE_CLIENT_SECRET"]&&process.env["GOOGLE_DRIVE_REFRESH_TOKEN"]);return{configurado:sa||oauth,modo:sa?"service_account":oauth?"oauth":null,rootFolderId:rootFolderId()};});
export const obterConfigDriveClinica=createServerFn({method:"POST"}).validator((i:unknown)=>clinicaSchema.parse(i)).handler(async({data})=>{const admin=await carregarSupabaseAdmin();await usuarioAutorizado(admin,data.accessToken,data.clinicaId);const token=await accessTokenGoogle();const raiz=await pastaRaizClinica(token,data.clinicaId);const cfg=await lerConfig(token,data.clinicaId);return cfg||{modo:raiz.modo,root_folder_id:raiz.folderId,root_folder_url:`https://drive.google.com/drive/folders/${raiz.folderId}`,status:"conectado"};});
export const testarEConectarPastaDrive=createServerFn({method:"POST"}).validator((i:unknown)=>testarPastaSchema.parse(i)).handler(async({data})=>{const admin=await carregarSupabaseAdmin();await usuarioAutorizado(admin,data.accessToken,data.clinicaId);const token=await accessTokenGoogle();const p=await validarPasta(token,data.folderId);await gravarConfig(token,data.clinicaId,{modo:"personalizado",root_folder_id:p.id,root_folder_url:data.folderUrl||p.webViewLink||`https://drive.google.com/drive/folders/${p.id}`,status:"conectado",updated_at:new Date().toISOString()});return{ok:true,pasta:{id:p.id,nome:p.name,url:p.webViewLink||null}};});
export const voltarAoDrivePadrao=createServerFn({method:"POST"}).validator((i:unknown)=>clinicaSchema.parse(i)).handler(async({data})=>{const admin=await carregarSupabaseAdmin();await usuarioAutorizado(admin,data.accessToken,data.clinicaId);const token=await accessTokenGoogle();const id=await pastaPadrao(token,data.clinicaId);await gravarConfig(token,data.clinicaId,{modo:"oricse",root_folder_id:id,root_folder_url:`https://drive.google.com/drive/folders/${id}`,status:"conectado",updated_at:new Date().toISOString()});return{ok:true};});
async function enviarAoDrive(data: z.infer<typeof uploadSchema>, userId: string, bytes: Buffer, registroId: string = crypto.randomUUID()) {
  const token = await accessTokenGoogle();
  const raiz = await pastaRaizClinica(token, data.clinicaId);
  const pasta = await buscarOuCriarPasta(token, raiz.folderId, PASTAS_DRIVE[data.categoria]);
  const metadata = {
    name: data.nome,
    parents: [pasta],
    appProperties: {
      oricseRegistroId: registroId, clinicaId: data.clinicaId, categoria: data.categoria,
      visibilidade: data.visibilidade, entidadeTipo: data.entidadeTipo || "",
      entidadeId: data.entidadeId || "", enviadoPor: userId,
    },
    description: JSON.stringify(data.metadata || {}).slice(0, 12000),
  };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append("file", new Blob([new Uint8Array(bytes)], { type: data.mimeType }), data.nome);
  const resposta = await gfetch(token, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink", { method: "POST", body: form });
  const arquivo = await resposta.json() as { id: string; name: string; webViewLink?: string };
  const publicUrl = data.visibilidade === "publico" ? await tornarPublico(token, arquivo.id) : null;
  return {
    ok: true, registroId,
    arquivo: {
      id: registroId, driveId: arquivo.id, nome: arquivo.name,
      url: publicUrl || arquivo.webViewLink || `https://drive.google.com/open?id=${arquivo.id}`,
      publicUrl, pastaId: pasta, modo: raiz.modo,
    },
  };
}

async function enviarMensagemPrivadaAoDrive(data: z.infer<typeof envioMensagem>, clinicaId: string,
  userId: string, bytes: Buffer, token: string) {
  // A identidade do proprietário é configurada fora do código. Nunca deduzir
  // confiança a partir de um owner retornado por uma pasta de terceiros.
  const proprietario = (process.env["ORICSE_MENSAGENS_DRIVE_OWNER_EMAIL"] ||
    process.env["GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL"])?.trim().toLowerCase();
  if (!proprietario) throw new Error("Configure o proprietário do Drive privado de mensagens.");
  const permitidos = new Set([proprietario,
    process.env["GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL"]?.toLowerCase()].filter(Boolean));
  const confirmarPastaPrivada = async (id: string) => {
    const resposta = await gfetch(token,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=owners(emailAddress),permissions(type,emailAddress,role)`);
    const info = await resposta.json() as {
      owners?: Array<{emailAddress?:string}>;
      permissions?: Array<{type:string;emailAddress?:string;role:string}>;
    };
    if (!info.owners?.length || info.owners.some(p => !p.emailAddress || !permitidos.has(p.emailAddress.toLowerCase())) ||
      !info.permissions?.length || info.permissions.some(p =>
        p.type !== "user" || !p.emailAddress || !permitidos.has(p.emailAddress.toLowerCase()))) {
      throw new Error("A pasta do Drive tem compartilhamento incompatível com anexos privados.");
    }
  };
  await confirmarPastaPrivada(rootFolderId());
  const raiz = await buscarOuCriarPasta(token, rootFolderId(), "Mensagens-Privadas");
  await confirmarPastaPrivada(raiz);
  const clinica = await buscarOuCriarPasta(token, raiz, `clinica-${clinicaId}`);
  await confirmarPastaPrivada(clinica);
  const pasta = await buscarOuCriarPasta(token, clinica, `conversa-${data.conversaId}`);
  await confirmarPastaPrivada(pasta);
  const metadata = { name: data.nome, parents: [pasta], appProperties: {
    oricseRegistroId: data.anexoId, clinicaId, visibilidade: "interno",
    entidadeTipo: data.interno ? "mensagem-interna" : "mensagem-suporte",
    entidadeId: data.conversaId, enviadoPor: userId,
  } };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append("file", new Blob([new Uint8Array(bytes)], { type: data.mimeType }), data.nome);
  const resposta = await gfetch(token, "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
    { method: "POST", body: form });
  return ((await resposta.json()) as { id: string }).id;
}

export const enviarArquivoDrive = createServerFn({ method: "POST" })
  .validator((input: unknown) => uploadSchema.parse(input))
  .handler(async ({ data }) => {
    const admin = await carregarSupabaseAdmin();
    const usuario = await usuarioAutorizado(admin, data.accessToken, data.clinicaId);
    const bytes = Buffer.from(data.base64.replace(/^data:[^,]*;base64,/i, ""), "base64");
    if (["documentos", "exames", "receitas"].includes(data.categoria)) exigirEmissaoDisponivel(usuario.demo);
    return enviarAoDrive(data, usuario.userId, bytes);
  });

const tiposMensagem = ["application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"] as const;
const identidadeMensagem = authSchema.extend({
  conversaId: z.string().uuid(), anexoId: z.string().uuid(), interno: z.boolean(), admin: z.boolean(),
});
const envioMensagem = identidadeMensagem.extend({
  nome: z.string().min(1).max(160), mimeType: z.enum(tiposMensagem),
  base64: z.string().min(1).max(14_000_000),
});

async function acessoAnexoMensagem(data: z.infer<typeof identidadeMensagem>, acao: "inserir" | "ler") {
  const admin = await carregarSupabaseAdmin();
  const { data: auth, error: erroAuth } = await admin.auth.getUser(data.accessToken);
  if (erroAuth || !auth.user) throw new Error("Sessão inválida ou expirada.");
  const tabela = data.interno ? "oricse_mensagens_diretas_anexos" : "oricse_mensagens_anexos";
  const conversas = data.interno ? "oricse_mensagens_diretas" : "oricse_mensagens_conversas";
  const { data: anexo, error: erroAnexo } = await admin.from(tabela)
    .select("id,conversa_id,autor_id,mensagem_id,nome,mime,tamanho,drive_arquivo_id")
    .eq("id", data.anexoId).eq("conversa_id", data.conversaId).maybeSingle();
  const { data: conversa, error: erroConversa } = await admin.from(conversas)
    .select("id,clinica_id").eq("id", data.conversaId).maybeSingle();
  if (erroAnexo || erroConversa || !anexo || !conversa) throw new Error("Anexo não encontrado nesta conversa.");
  const usuario = clienteSupabaseUsuario(data.accessToken);
  const { data: autorizado, error: erroAcesso } = await usuario.rpc(
    data.interno ? "oricse_mensagens_diretas_storage" : "oricse_mensagens_anexo_storage",
    { p_nome: `${data.conversaId}/${data.anexoId}`, p_acao: acao },
  );
  if (erroAcesso || autorizado !== true || (acao === "inserir" &&
    (anexo.autor_id !== auth.user.id || anexo.mensagem_id !== null))) {
    throw new Error("Você não tem acesso a este anexo.");
  }
  return { admin, tabela, anexo, clinicaId: conversa.clinica_id, userId: auth.user.id };
}

function confirmarArquivoMensagem(arquivo: { appProperties?: Record<string,string>; mimeType?: string; size?: string },
  data: z.infer<typeof identidadeMensagem>, clinicaId: string, mime: string, tamanho: number) {
  const props = arquivo.appProperties;
  if (props?.clinicaId !== clinicaId || props?.oricseRegistroId !== data.anexoId ||
    props?.entidadeId !== data.conversaId ||
    props?.entidadeTipo !== (data.interno ? "mensagem-interna" : "mensagem-suporte") ||
    arquivo.mimeType !== mime || Number(arquivo.size) !== tamanho) {
    throw new Error("O arquivo não pertence a esta conversa.");
  }
}

export const enviarAnexoMensagemDrive = createServerFn({ method: "POST" })
  .validator((input: unknown) => envioMensagem.parse(input))
  .handler(async ({ data }) => {
    const { admin, tabela, anexo, clinicaId, userId } = await acessoAnexoMensagem(data, "inserir");
    const bruto = data.base64.replace(/^data:[^,]*;base64,/i, "");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(bruto)) throw new Error("Arquivo inválido.");
    const bytes = Buffer.from(bruto, "base64");
    if (!bytes.length || bytes.length > 10 * 1024 * 1024 || bytes.length !== anexo.tamanho ||
      data.nome !== anexo.nome || data.mimeType !== anexo.mime) throw new Error("Anexo diferente do reservado.");
    const chave = crypto.randomUUID();
    const usuario = clienteSupabaseUsuario(data.accessToken);
    const { data: jaConfirmado, error: erroClaim } = await usuario.rpc("oricse_mensagens_drive_claim", {
      p_conversa: data.conversaId, p_anexo: data.anexoId, p_interno: data.interno, p_chave: chave,
    });
    if (erroClaim) throw new Error("Upload em andamento ou anexo indisponível. Tente novamente.");
    const token = await accessTokenGoogle();
    let driveId = String(jaConfirmado || "");
    if (driveId) {
      const confirmado = await gfetch(token,
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,mimeType,size,appProperties`);
      confirmarArquivoMensagem(await confirmado.json(), data, clinicaId, anexo.mime, anexo.tamanho);
      return { ok: true };
    }
    try {
      const existente = await localizarPorRegistro(token, data.anexoId);
      if (existente) {
        confirmarArquivoMensagem(existente, data, clinicaId, anexo.mime, anexo.tamanho);
        driveId = existente.id;
      } else {
        driveId = await enviarMensagemPrivadaAoDrive(data, clinicaId, userId, bytes, token);
      }
      const { data: confirmado, error: erroConfirmacao } = await (admin as any).from(tabela)
        .update({ drive_arquivo_id: driveId, drive_claim: null, drive_claim_em: null })
        .eq("id", data.anexoId).eq("conversa_id", data.conversaId).eq("autor_id", userId)
        .eq("drive_claim", chave).is("drive_arquivo_id", null)
        .is("mensagem_id", null).select("id").maybeSingle();
      if (erroConfirmacao || !confirmado) throw new Error("Não foi possível confirmar o anexo.");
      return { ok: true };
    } catch (erro) {
      // A resposta do UPDATE pode ter se perdido depois de a transação confirmar.
      // Antes de remover um arquivo, conferir o ID persistido para não apagar um anexo enviado.
      const { data: estado, error: erroEstado } = await (admin as any).from(tabela)
        .select("drive_arquivo_id").eq("id", data.anexoId).maybeSingle();
      if (!erroEstado && estado?.drive_arquivo_id === driveId) return { ok: true };
      // Nunca apagar após erro de rede: o UPDATE ainda pode confirmar depois
      // da leitura. O retry reaproveita o arquivo pela propriedade do anexo.
      await (admin as any).from(tabela).update({ drive_claim: null, drive_claim_em: null })
        .eq("id", data.anexoId).eq("drive_claim", chave).is("drive_arquivo_id", null);
      throw erro;
    }
  });

export const baixarAnexoMensagemDrive = createServerFn({ method: "POST" })
  .validator((input: unknown) => identidadeMensagem.parse(input))
  .handler(async ({ data }) => {
    const { anexo, clinicaId } = await acessoAnexoMensagem(data, "ler");
    if (!anexo.drive_arquivo_id) {
      // Compatibilidade para anexos enviados antes da migração ou por uma aba
      // antiga. A política RLS do bucket também confere o JWT do usuário.
      const urlBase = process.env["ORICSE_SUPABASE_URL"] || process.env["SUPABASE_URL"] ||
        "https://mwrmfcyrdxfxssebgknz.supabase.co";
      const chavePublica = process.env["ORICSE_SUPABASE_PUBLISHABLE_KEY"] ||
        process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
        "sb_publishable_Y5qsG-0F69poaQjUnWxGKw_8WOydkZc";
      const bucket = data.interno ? "oricse-mensagens-internas" : "oricse-mensagens";
      const url = new URL(`/storage/v1/object/authenticated/${bucket}/${data.conversaId}/${data.anexoId}`, urlBase);
      const resposta = await fetch(url, { headers: { apikey: chavePublica,
        authorization: `Bearer ${data.accessToken}` }, signal: AbortSignal.timeout(15000) });
      if (!resposta.ok) throw new Error("Anexo legado não está disponível.");
      const bytes = Buffer.from(await resposta.arrayBuffer());
      if (bytes.length !== anexo.tamanho || bytes.length > 10 * 1024 * 1024) {
        throw new Error("Tamanho do anexo legado não confere.");
      }
      return { dataUrl: `data:${anexo.mime};base64,${bytes.toString("base64")}` };
    }
    const token = await accessTokenGoogle();
    const respostaArquivo = await gfetch(token,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(anexo.drive_arquivo_id)}?fields=id,mimeType,size,appProperties`);
    const arquivo = await respostaArquivo.json() as { id:string; mimeType:string; size:string; appProperties:Record<string,string> };
    confirmarArquivoMensagem(arquivo, data, clinicaId, anexo.mime, anexo.tamanho);
    if (arquivo.id !== anexo.drive_arquivo_id) throw new Error("Arquivo divergente da conversa.");
    const resposta = await gfetch(token,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(arquivo.id)}?alt=media`);
    const bytes = Buffer.from(await resposta.arrayBuffer());
    if (bytes.length !== anexo.tamanho) throw new Error("Tamanho do arquivo não confere.");
    return { dataUrl: `data:${anexo.mime};base64,${bytes.toString("base64")}` };
  });

const anexoPortalSchema = uploadSchema.pick({ accessToken: true, clinicaId: true, nome: true, base64: true }).extend({
  registroId: z.string().uuid(),
  animalId: z.string().uuid(),
  categoria: z.enum(["documentos", "exames", "receitas"]),
  tutorId: z.string().uuid().optional(),
  hashConsulta: z.string().regex(formatoSegredoReceita).optional(),
  tipoReceitaQr: z.enum(["normal", "especial"]).optional(),
  dadosEditaveis: receitaEditavelSchema.optional(),
}).refine(dados => dados.categoria !== "receitas" || Boolean(dados.tutorId), "Confirme o responsável pelo animal indicado na receita.")
  .refine(dados => !dados.dadosEditaveis || (dados.categoria === "receitas" && dados.tipoReceitaQr !== "especial"), "Somente receitas comuns podem ser editadas.")
  .refine(dados => Boolean(dados.hashConsulta) === Boolean(dados.tipoReceitaQr) &&
    (!dados.hashConsulta || dados.categoria === "receitas"), "QR disponível apenas para emissão de receitas.");

export const enviarAnexoPortal = createServerFn({ method: "POST" })
  .validator((input: unknown) => anexoPortalSchema.parse(input))
  .handler(async ({ data }) => {
    const bytes = Buffer.from(data.base64.replace(/^data:[^,]*;base64,/i, ""), "base64");
    if (bytes.byteLength > PORTAL_PDF_MAX_BYTES || bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new Error("Envie um arquivo PDF válido de até 20 MB.");
    }

    const admin = await carregarSupabaseAdmin();
    const { userId, demo } = await usuarioAutorizado(admin, data.accessToken, data.clinicaId);
    exigirEmissaoDisponivel(demo);
    if (data.hashConsulta && !clinicaComQrReceita(data.clinicaId)) {
      throw new Error("QR de receita ainda indisponível nesta clínica.");
    }
    if (data.categoria === "receitas") {
      await exigirPermissaoClinica(admin, userId, data.clinicaId, ["consultorio.receituario"], data.accessToken);
    } else {
      const usuario = clienteSupabaseUsuario(data.accessToken);
      const { data: permitido, error: erroPermissao } = await usuario.rpc("oricse_usuario_pode_permissao", {
        p_clinica_id: data.clinicaId, p_codigo: "consultorio.atendimentos",
      });
      if (erroPermissao || permitido !== true) throw new Error("Seu acesso não permite anexar documentos nesta clínica.");
    }
    const { data: animal, error: erroAnimal } = await admin.from("oricse_animais").select("id,tutor_id")
      .eq("id", data.animalId).eq("clinica_id", data.clinicaId).maybeSingle();
    if (erroAnimal || !animal) throw new Error("Animal não encontrado nesta clínica.");
    if (data.categoria === "receitas" && animal.tutor_id !== data.tutorId) {
      throw new Error("O responsável pelo animal mudou. Reabra a ficha para conferir o cadastro.");
    }

    const { data: anterior, error: erroAnterior } = await admin.from("drive_arquivos")
      .select("id,clinica_id,entidade_id,entidade_tipo,categoria,enviado_por")
      .eq("id", data.registroId).maybeSingle();
    if (erroAnterior) throw new Error("Não foi possível verificar o vínculo do PDF.");
    if (anterior) {
      if (anterior.clinica_id !== data.clinicaId || anterior.entidade_id !== data.animalId ||
          anterior.entidade_tipo !== "animal" || anterior.categoria !== data.categoria || anterior.enviado_por !== userId) {
        throw new Error("O anexo não pertence a esta ficha.");
      }
      return { arquivoId: anterior.id as string };
    }

    const arquivoPendente = data.categoria === "receitas"
      ? await localizarPorRegistro(await accessTokenGoogle(), data.registroId)
      : null;
    if (arquivoPendente) {
      const propriedades = arquivoPendente.appProperties;
      if (propriedades?.clinicaId !== data.clinicaId || propriedades.enviadoPor !== userId ||
          propriedades.entidadeTipo !== "animal" || propriedades.entidadeId !== data.animalId ||
          propriedades.categoria !== data.categoria || arquivoPendente.mimeType !== "application/pdf") {
        throw new Error("O anexo não pertence a esta ficha.");
      }
    }
    const arquivo = arquivoPendente
      ? { driveId: arquivoPendente.id, nome: arquivoPendente.name, pastaId: null }
      : (await enviarAoDrive({
          ...data, mimeType: "application/pdf", visibilidade: "interno",
          entidadeTipo: "animal", entidadeId: data.animalId,
        }, userId, bytes, data.registroId)).arquivo;
    const metadata = {
      ...(data.dadosEditaveis && clinicaComQrReceita(data.clinicaId) ? {
        receita_edicao_v1: data.dadosEditaveis, receita_edicao_revisao: "0",
      } : {}),
      ...(data.hashConsulta ? {
      consulta_receita_hash: data.hashConsulta,
      consulta_receita_emissao: {
        versao: 1, tutor_id: data.tutorId!, tipo: data.tipoReceitaQr!,
        registrada_por: userId, registrada_em: new Date().toISOString(),
      },
      consulta_receita_pdf_sha256: await hashReceita(Uint8Array.from(bytes).buffer),
      } : {}),
    };
    const { error } = await admin.from("drive_arquivos").insert({
      ...(Object.keys(metadata).length ? { metadata } : {}),
      id: data.registroId, clinica_id: data.clinicaId, categoria: data.categoria,
      nome: arquivo.nome, mime_type: "application/pdf", tamanho_bytes: bytes.byteLength,
      drive_file_id: arquivo.driveId, drive_folder_id: arquivo.pastaId,
      visibilidade: "interno", entidade_tipo: "animal", entidade_id: data.animalId, enviado_por: userId,
    });
    if (error) throw new Error("O PDF foi enviado, mas não foi possível vinculá-lo ao cadastro do animal. Tente salvar novamente.");
    return { arquivoId: data.registroId };
  });

const editarReceitaSchema = clinicaSchema.extend({ registroId: z.string().uuid() });

async function receitaComumParaEditar(data: z.infer<typeof editarReceitaSchema>) {
  if (!clinicaComQrReceita(data.clinicaId)) throw new Error("Edição de receitas ainda indisponível nesta clínica.");
  const admin = await carregarSupabaseAdmin();
  const { userId, demo } = await usuarioAutorizado(admin, data.accessToken, data.clinicaId);
  exigirEmissaoDisponivel(demo);
  await exigirPermissaoClinica(admin, userId, data.clinicaId, ["consultorio.receituario"], data.accessToken);
  const { data: receita, error } = await admin.from("oricse_portal_receitas")
    .select("id,animal_id,tutor_id,drive_arquivo_id,tipo,numero,emitida_em,created_at,visivel_tutor,motivo_ocultacao,motivo_outro")
    .eq("id", data.registroId).eq("clinica_id", data.clinicaId).eq("tipo", "normal")
    .is("numero", null).is("excluido_em", null).maybeSingle();
  if (error || !receita || receita.drive_arquivo_id !== data.registroId) throw new Error("Receita comum não encontrada.");
  if (!noPrazoParaEditarReceita(receita.created_at)) throw new Error("O prazo de 24 horas para editar esta receita terminou.");
  const { data: animal, error: erroAnimal } = await admin.from("oricse_animais").select("tutor_id")
    .eq("id", receita.animal_id).eq("clinica_id", data.clinicaId).maybeSingle();
  if (erroAnimal || !animal || !receita.tutor_id || animal.tutor_id !== receita.tutor_id)
    throw new Error("O responsável pelo animal ou o vínculo da ficha mudou. Não é possível editar esta receita.");
  const { data: arquivo, error: erroArquivo } = await admin.from("drive_arquivos")
    .select("metadata,drive_file_id,nome,enviado_por,tamanho_bytes")
    .eq("id", receita.id).eq("clinica_id", data.clinicaId).eq("entidade_id", receita.animal_id)
    .eq("entidade_tipo", "animal").eq("categoria", "receitas").eq("visibilidade", "interno")
    .eq("mime_type", "application/pdf").eq("enviado_por", userId).maybeSingle();
  if (erroArquivo || !arquivo?.drive_file_id) throw new Error("Apenas o veterinário que emitiu esta receita pode editá-la.");
  const metadata = (arquivo.metadata || {}) as Record<string, import("@/integrations/supabase/types").Json>;
  const ficha = receitaEditavelSchema.safeParse(metadata.receita_edicao_v1);
  const revisao = typeof metadata.receita_edicao_revisao === "string" ? metadata.receita_edicao_revisao : null;
  if (revisao !== null && !ficha.success) throw new Error("Não foi possível carregar o formulário da receita.");
  return { admin, userId, receita, arquivo, metadata, ficha: ficha.success ? ficha.data : null, revisao };
}

async function lerOriginalParaEditar(driveId: string, tamanho: number) {
  if (!Number.isSafeInteger(tamanho) || tamanho < 5 || tamanho > PORTAL_PDF_MAX_BYTES)
    throw new Error("Não foi possível conferir o PDF original. Abra a via na ficha antes de corrigir.");
  const resposta = await gfetch(await accessTokenGoogle(),
    "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(driveId) + "?alt=media");
  const leitor = resposta.body?.getReader();
  if (!leitor) throw new Error("PDF original indisponível.");
  const bytes = Buffer.alloc(tamanho);
  let offset = 0;
  for (;;) {
    const parte = await leitor.read();
    if (parte.done) break;
    if (offset + parte.value.byteLength > tamanho) {
      await leitor.cancel();
      throw new Error("Não foi possível conferir o PDF original.");
    }
    bytes.set(parte.value, offset);
    offset += parte.value.byteLength;
  }
  if (offset !== tamanho || bytes.subarray(0, 5).toString("ascii") !== "%PDF-")
    throw new Error("PDF original inválido ou incompleto.");
  return bytes.toString("base64");
}

export const abrirEdicaoReceita = createServerFn({ method: "POST" })
  .validator((input: unknown) => editarReceitaSchema.parse(input))
  .handler(async ({data}) => {
    const { receita, ficha, revisao, metadata, arquivo } = await receitaComumParaEditar(data);
    const original = ficha ? null : {
      nome: String(arquivo.nome || "receita-original.pdf"),
      base64: await lerOriginalParaEditar(arquivo.drive_file_id, Number(arquivo.tamanho_bytes)),
    };
    const estadoQr = estadoQrNaEdicao(data.clinicaId, metadata, receita);
    return {
      ficha, revisao, original, dataEmissao: String(receita.emitida_em || "").slice(0, 10), animalId: String(receita.animal_id), tutorId: String(receita.tutor_id),
      visivelTutor: Boolean(receita.visivel_tutor), motivoOcultacao: String(receita.motivo_ocultacao || ""),
      motivoOutro: String(receita.motivo_outro || ""), comQr: estadoQr !== "nenhum", qrNovo: estadoQr === "gerar",
    };
  });

async function lixeiraPdfSubstituido(driveId: string) {
  try {
    await gfetch(await accessTokenGoogle(), "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(driveId), {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ trashed: true }),
    });
    return true;
  } catch { return false; }
}

export const salvarEdicaoReceita = createServerFn({ method: "POST" })
  .validator((input: unknown) => editarReceitaSchema.extend({
    revisao: z.string().min(1).max(40).nullable(), dadosEditaveis: receitaEditavelSchema,
    base64: uploadSchema.shape.base64, hashConsulta: z.string().regex(formatoSegredoReceita).optional(),
  }).parse(input))
  .handler(async ({data}) => {
    const contexto = await receitaComumParaEditar(data);
    const { admin, userId, receita, arquivo, metadata, revisao } = contexto;
    if (revisao !== data.revisao) throw new Error("A receita foi alterada em outra tela. Abra novamente.");
    const dataEsperada = contexto.ficha?.data || String(receita.emitida_em || "").slice(0, 10).split("-").reverse().join("/");
    if (data.dadosEditaveis.data !== dataEsperada) {
      throw new Error("A data original da receita não pode ser alterada.");
    }
    const hashes = hashesQrDaReceita(metadata);
    const estadoQr = estadoQrNaEdicao(data.clinicaId, metadata, receita);
    const qrAtivo = estadoQr !== "nenhum";
    if (qrAtivo !== Boolean(data.hashConsulta)) throw new Error("O estado do QR mudou. Abra a receita novamente.");
    const bytes = Buffer.from(data.base64.replace(/^data:[^,]*;base64,/i, ""), "base64");
    if (bytes.byteLength > PORTAL_PDF_MAX_BYTES || bytes.subarray(0, 5).toString("ascii") !== "%PDF-")
      throw new Error("PDF inválido.");
    const atual = crypto.randomUUID();
    const substituto = (await enviarAoDrive({
      accessToken: data.accessToken, clinicaId: data.clinicaId, categoria: "receitas", nome: arquivo.nome,
      base64: data.base64, mimeType: "application/pdf", visibilidade: "interno",
      entidadeTipo: "animal", entidadeId: receita.animal_id,
    }, userId, bytes, atual)).arquivo;
    // Não publicar edições feitas depois das 24 horas ou com dados de ficha alterados durante o upload.
    const segundaLeitura = await receitaComumParaEditar(data).catch(() => null);
    if (!segundaLeitura || segundaLeitura.revisao !== revisao ||
        segundaLeitura.receita.visivel_tutor !== receita.visivel_tutor ||
        segundaLeitura.metadata.consulta_receita_revogada_em !== metadata.consulta_receita_revogada_em ||
        estadoQrNaEdicao(data.clinicaId, segundaLeitura.metadata, segundaLeitura.receita) !== estadoQr) {
      await lixeiraPdfSubstituido(substituto.driveId);
      throw new Error("O prazo ou o estado da receita mudou. Abra novamente.");
    }
    const atualizado = new Date().toISOString();
    const dadosArquivo = {
      ...metadata, receita_edicao_v1: data.dadosEditaveis, receita_edicao_revisao: atual,
      receita_edicao_em: atualizado, receita_edicao_por: userId,
      ...(data.hashConsulta && estadoQr === "gerar" ? {
        consulta_receita_hash: data.hashConsulta,
        consulta_receita_emissao: {
          versao: 1, tutor_id: receita.tutor_id, tipo: receita.tipo,
          registrada_por: userId, registrada_em: receita.created_at,
        },
        consulta_receita_ativada_em: atualizado,
      } : {}),
      ...(data.hashConsulta ? {
        consulta_receita_hashes: [...new Set([...hashes, data.hashConsulta])],
        consulta_receita_pdf_sha256: await hashReceita(Uint8Array.from(bytes).buffer),
      } : {}),
    };
    const { data: gravado, error: erroGravacao } = await admin.rpc("oricse_confirmar_correcao_receita", {
      p_clinica: data.clinicaId, p_receita: receita.id, p_emissor: userId,
      p_drive_antigo: arquivo.drive_file_id, p_revisao: revisao,
      p_revogada_em: metadata.consulta_receita_revogada_em ?? null, p_visivel: receita.visivel_tutor,
      p_drive_novo: substituto.driveId, p_pasta_nova: substituto.pastaId, p_tamanho: bytes.byteLength,
      p_metadata: dadosArquivo, p_resumo: data.dadosEditaveis.itens.map(item => item.medicamento.trim()).filter(Boolean).join(", "),
    });
    if (erroGravacao || gravado !== true) {
      // Não apagar o novo arquivo se a confirmação do banco foi ambígua.
      if (!erroGravacao) await lixeiraPdfSubstituido(substituto.driveId);
      throw new Error("Não foi possível confirmar a edição da receita. Reabra para conferir.");
    }
    const somenteAtual = await lixeiraPdfSubstituido(arquivo.drive_file_id);
    return { revisao: atual, somenteAtual };
  });

// Invalida o QR de forma permanente sem mudar a via privada no prontuário ou no Portal.
export const revogarQrReceita = createServerFn({ method: "POST" })
  .validator((input: unknown) => authSchema.extend({
    clinicaId: z.string().uuid(), registroId: z.string().uuid(),
  }).parse(input))
  .handler(async ({ data }) => {
    const admin = await carregarSupabaseAdmin();
    const { userId, demo } = await usuarioAutorizado(admin, data.accessToken, data.clinicaId);
    exigirEmissaoDisponivel(demo);
    await exigirPermissaoClinica(admin, userId, data.clinicaId, ["consultorio.receituario"], data.accessToken);
    const { data: receita, error: erroReceita } = await admin.from("oricse_portal_receitas")
      .select("animal_id,drive_arquivo_id").eq("id", data.registroId).eq("clinica_id", data.clinicaId).maybeSingle();
    if (erroReceita || !receita || receita.drive_arquivo_id !== data.registroId) throw new Error("Receita não encontrada.");
    const arquivoDaReceita = () => admin.from("drive_arquivos");
    const { data: arquivo, error: erroArquivo } = await arquivoDaReceita().select("metadata")
      .eq("id", data.registroId).eq("clinica_id", data.clinicaId).eq("entidade_id", receita.animal_id)
      .eq("entidade_tipo", "animal").eq("categoria", "receitas").eq("visibilidade", "interno").maybeSingle();
    if (erroArquivo || !arquivo) throw new Error("PDF arquivado não encontrado.");
    const metadata = arquivo.metadata as Record<string, import("@/integrations/supabase/types").Json> | null;
    if (metadata?.consulta_receita_revogada_em) return { revogado: true };
    const hash = metadata?.consulta_receita_hash;
    if (typeof hash !== "string" || !formatoSegredoReceita.test(hash)) return { revogado: false };
    const { consulta_receita_hash: _hash, consulta_receita_hashes: _hashes, ...auditoria } = metadata!;
    let revogar = arquivoDaReceita().update({ metadata: {
      ...auditoria, consulta_receita_revogada_em: new Date().toISOString(), consulta_receita_revogada_por: userId,
    } }).eq("id", data.registroId).eq("clinica_id", data.clinicaId).eq("entidade_id", receita.animal_id)
      .eq("entidade_tipo", "animal").eq("categoria", "receitas").eq("visibilidade", "interno")
      .eq("metadata->>consulta_receita_hash", hash);
    revogar = typeof metadata?.receita_edicao_revisao === "string"
      ? revogar.eq("metadata->>receita_edicao_revisao", metadata.receita_edicao_revisao)
      : revogar.is("metadata->>receita_edicao_revisao", null);
    const { data: atualizado, error } = await revogar.select("id").maybeSingle();
    if (error || !atualizado) throw new Error("Não foi possível confirmar a revogação. Tente novamente.");
    return { revogado: true };
  });

export const localizarArquivoDrive=createServerFn({method:"POST"}).validator((i:unknown)=>arquivoSchema.parse(i)).handler(async({data})=>{const admin=await carregarSupabaseAdmin();await usuarioAutorizado(admin,data.accessToken,data.clinicaId);const token=await accessTokenGoogle();const a=await localizarPorRegistro(token,data.registroId);if(!a)throw new Error("Arquivo não encontrado no Google Drive.");if(a.appProperties?.clinicaId!==data.clinicaId || String(a.appProperties?.entidadeTipo||"").startsWith("mensagem-"))throw new Error("Arquivo não disponível por esta rota.");return{registroId:data.registroId,driveId:a.id,nome:a.name,mimeType:a.mimeType,size:a.size?Number(a.size):null,url:a.webViewLink||`https://drive.google.com/open?id=${a.id}`,appProperties:a.appProperties||{}};});
export const excluirArquivoDrive=createServerFn({method:"POST"}).validator((i:unknown)=>arquivoSchema.parse(i)).handler(async({data})=>{const admin=await carregarSupabaseAdmin();await usuarioAutorizado(admin,data.accessToken,data.clinicaId);const token=await accessTokenGoogle();const a=await localizarPorRegistro(token,data.registroId);if(!a)return{ok:true};if(a.appProperties?.clinicaId!==data.clinicaId || String(a.appProperties?.entidadeTipo||"").startsWith("mensagem-"))throw new Error("Arquivo não disponível por esta rota.");await gfetch(token,`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(a.id)}`,{method:"DELETE"});return{ok:true};});


// Acesso privado a miniaturas do OricStúdio: arquivo não fica público no Google Drive.
export const visualizarImagemPrivadaDrive = createServerFn({ method: "POST" })
  .validator((i: unknown) => arquivoSchema.parse(i))
  .handler(async ({ data }) => {
    const admin = await carregarSupabaseAdmin();
    await usuarioAutorizado(admin, data.accessToken, data.clinicaId);
    const token = await accessTokenGoogle();
    const arquivo = await localizarPorRegistro(token, data.registroId);
    if (!arquivo || arquivo.appProperties?.clinicaId !== data.clinicaId ||
        String(arquivo.appProperties?.entidadeTipo || "").startsWith("mensagem-")) {
      throw new Error("Mídia não encontrada nesta clínica.");
    }
    const tipos = ["image/jpeg", "image/png", "image/webp"];
    if (!tipos.includes(String(arquivo.mimeType))) {
      throw new Error("Este arquivo não possui prévia de imagem.");
    }
    if (Number(arquivo.size || 0) > 5 * 1024 * 1024) {
      throw new Error("Prévia indisponível para arquivos acima de 5 MB.");
    }
    const resposta = await gfetch(token,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(arquivo.id)}?alt=media`);
    const bytes = Buffer.from(await resposta.arrayBuffer());
    if (bytes.byteLength > 5 * 1024 * 1024) {
      throw new Error("Imagem maior que o limite de prévia.");
    }
    return { dataUrl: `data:${arquivo.mimeType};base64,${bytes.toString("base64")}` };
  });


/**
 * Fornece bytes diretamente ao gateway assinado de publicação Meta.
 * Nunca chama autorização do navegador: o gateway valida o ticket HMAC,
 * a licença e o registro de mídia antes de invocar esta função.
 */
export async function baixarMidiaOricstudioServidor(clinicaId:string,registroId:string) {
  if(!/^[0-9a-f-]{36}$/i.test(registroId))throw new Error("Identificador de mídia inválido.");
  const token=await accessTokenGoogle();
  const arquivo=await localizarPorRegistro(token,registroId);
  if(!arquivo || arquivo.appProperties?.clinicaId!==clinicaId ||
     arquivo.appProperties?.entidadeTipo!=="oricstudio")
    throw new Error("Arquivo não pertence ao OricStudio deste ambiente.");
  if(!["image/jpeg","video/mp4","video/quicktime"].includes(String(arquivo.mimeType)))
    throw new Error("Para publicar, converta as mídias em JPEG ou MP4.");
  if(Number(arquivo.size||0)>100*1024*1024)
    throw new Error("Arquivo acima do limite autorizado para publicação.");
  const resposta=await gfetch(token,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(arquivo.id)}?alt=media`);
  return new Response(resposta.body,{
    headers:{
      "Content-Type":String(arquivo.mimeType),
      "Cache-Control":"private, no-store",
      "X-Content-Type-Options":"nosniff",
      ...(arquivo.size?{"Content-Length":String(arquivo.size)}:{}),
    }
  });
}

const midiaSistemaSchema = authSchema.extend({
  nome: z.string().min(1).max(220),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "video/mp4", "video/quicktime"]),
  base64: z.string().min(1).max(18_000_000),
});
const registroMidiaSistemaSchema = authSchema.extend({ registroId: z.string().uuid() });

async function exigirAdminOricStudio(accessToken: string) {
  const admin = await carregarSupabaseAdmin();
  const { data: auth, error } = await admin.auth.getUser(accessToken);
  if (error || !auth.user?.id) throw new Error("Sessão inválida ou expirada.");
  const { data: perfil, error: erroPerfil } = await admin.from("app_users")
    .select("role").eq("user_id", auth.user.id).maybeSingle();
  if (erroPerfil || perfil?.role !== "admin") {
    throw new Error("OricStúdio da ORICSE restrito à Administração Geral.");
  }
  return { admin, userId: auth.user.id };
}

/** Biblioteca privada da plataforma, separada do Drive de cada clínica. */
export const enviarMidiaSistemaOricStudio = createServerFn({ method: "POST" })
  .validator((input: unknown) => midiaSistemaSchema.parse(input))
  .handler(async ({ data }) => {
    const { admin, userId } = await exigirAdminOricStudio(data.accessToken);
    const base64 = data.base64.replace(/^data:[^;]+;base64,/, "");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new Error("Arquivo inválido.");
    const bytes = Buffer.from(base64, "base64");
    if (!bytes.length || bytes.length > 12 * 1024 * 1024) {
      throw new Error("Arquivo inválido ou acima do limite de 12 MB.");
    }

    const token = await accessTokenGoogle();
    const pastaRaiz = await buscarOuCriarPasta(token, rootFolderId(), "OricStudio-Sistema");
    const pasta = await buscarOuCriarPasta(token, pastaRaiz, "Biblioteca");
    const registroId = crypto.randomUUID();
    const metadata = {
      name: data.nome,
      parents: [pasta],
      appProperties: {
        oricseRegistroId: registroId,
        oricstudioAmbiente: "sistema",
        enviadoPor: userId,
        visibilidade: "interno",
      },
    };
    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
    form.append("file", new Blob([new Uint8Array(bytes)], { type: data.mimeType }), data.nome);
    const resposta = await gfetch(token,
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
      { method: "POST", body: form });
    const arquivo = await resposta.json() as { id: string };

    const { error } = await admin.from("oricstudio_sistema_midias").insert({
      id: registroId,
      nome: data.nome,
      tipo: data.mimeType.startsWith("video/") ? "video" : "imagem",
      caminho_privado: registroId,
    });
    if (error) {
      await gfetch(token, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(arquivo.id)}`,
        { method: "DELETE" }).catch(() => null);
      throw new Error("Não foi possível registrar a mídia da ORICSE.");
    }
    return { registroId };
  });

export const visualizarMidiaSistemaOricStudio = createServerFn({ method: "POST" })
  .validator((input: unknown) => registroMidiaSistemaSchema.parse(input))
  .handler(async ({ data }) => {
    const { admin } = await exigirAdminOricStudio(data.accessToken);
    const { data: registro, error } = await admin.from("oricstudio_sistema_midias")
      .select("caminho_privado,tipo").eq("id", data.registroId).maybeSingle();
    if (error || !registro || registro.tipo !== "imagem") throw new Error("Mídia não encontrada.");

    const token = await accessTokenGoogle();
    const arquivo = await localizarPorRegistro(token, registro.caminho_privado);
    if (!arquivo || arquivo.appProperties?.oricstudioAmbiente !== "sistema") {
      throw new Error("Arquivo não pertence à biblioteca privada da ORICSE.");
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(String(arquivo.mimeType))) {
      throw new Error("Prévia indisponível para este formato.");
    }
    if (Number(arquivo.size || 0) > 5 * 1024 * 1024) throw new Error("Prévia acima do limite de 5 MB.");

    const resposta = await gfetch(token,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(arquivo.id)}?alt=media`);
    const bytes = Buffer.from(await resposta.arrayBuffer());
    if (bytes.length > 5 * 1024 * 1024) throw new Error("Prévia acima do limite de 5 MB.");
    return { dataUrl: `data:${arquivo.mimeType};base64,${bytes.toString("base64")}` };
  });

export const excluirMidiaSistemaOricStudio = createServerFn({ method: "POST" })
  .validator((input: unknown) => registroMidiaSistemaSchema.parse(input))
  .handler(async ({ data }) => {
    const { admin } = await exigirAdminOricStudio(data.accessToken);
    const { data: registro, error } = await admin.from("oricstudio_sistema_midias")
      .select("caminho_privado").eq("id", data.registroId).maybeSingle();
    if (error || !registro) throw new Error("Mídia não encontrada.");

    const token = await accessTokenGoogle();
    const arquivo = await localizarPorRegistro(token, registro.caminho_privado);
    if (arquivo) {
      if (arquivo.appProperties?.oricstudioAmbiente !== "sistema") {
        throw new Error("Arquivo não pertence à biblioteca privada da ORICSE.");
      }
      await gfetch(token, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(arquivo.id)}`,
        { method: "DELETE" });
    }
    const { error: erroDelete } = await admin.from("oricstudio_sistema_midias")
      .delete().eq("id", data.registroId);
    if (erroDelete) throw new Error("Não foi possível remover a mídia da ORICSE.");
    return { ok: true };
  });

// Anexos de pesquisas ficam fora das pastas compartilhadas de clínicas.
// O Drive recebe apenas conteúdo cifrado e nomes aleatórios; acesso/escopo é decidido pelo banco.
const pesquisaAnexoUploadSchema=authSchema.extend({
  clinicaId:z.string().uuid(),pesquisaId:z.string().uuid(),perguntaId:z.string().uuid(),
  nome:z.string().trim().min(1).max(160),mime:z.enum(["application/pdf","image/jpeg","image/png","image/webp"]),
  base64:z.string().min(4).max(13_981_016).regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
const pesquisaAnexoDownloadSchema=authSchema.extend({anexoId:z.string().uuid()});
const nomeAnexoPesquisa=(s:string)=>s.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,"_").trim();
const driveIdPesquisa=/^[A-Za-z0-9_-]{10,160}$/;

export const enviarAnexoPesquisa=createServerFn({method:"POST"}).validator((i:unknown)=>pesquisaAnexoUploadSchema.parse(i)).handler(async({data})=>{
  const admin=await carregarSupabaseAdmin();
  const {data:auth,error:authError}=await admin.auth.getUser(data.accessToken);
  const uid=auth.user?.id;
  if(authError||!uid||contaDemoAlvorada(auth.user))throw new Error("Sessão inválida.");
  const escopo={p_id:data.pesquisaId,p_clinica_id:data.clinicaId,p_pergunta_id:data.perguntaId};
  const cliente=clienteSupabaseUsuario(data.accessToken);
  const {data:permitido,error:erroPermissao}=await cliente.rpc("oricse_pesquisa_pode_enviar_anexo",escopo);
  if(erroPermissao||permitido!==true)throw new Error("Você não pode anexar arquivos a esta pesquisa.");
  const [{cifrarAnexoPesquisa},{obterChaveDescadastroCrm}]=await Promise.all([
    import("@/lib/oricse-pesquisa-anexo-crypto.server"),
    import("@/lib/oricse-crm-campanha-descadastro-cofre.server"),
  ]);
  const chave=await obterChaveDescadastroCrm();
  if(!chave)throw new Error("Anexos privados indisponíveis.");
  const nome=nomeAnexoPesquisa(data.nome);
  if(!nome)throw new Error("Nome de arquivo inválido.");
  const bytes=Uint8Array.from(Buffer.from(data.base64,"base64"));
  const cifrado=await cifrarAnexoPesquisa(bytes,chave,nome,data.mime);
  const token=await accessTokenGoogle();
  let driveId:string|undefined;
  try{
    const plataforma=await buscarOuCriarPasta(token,rootFolderId(),"Plataforma");
    const pasta=await buscarOuCriarPasta(token,plataforma,"Pesquisas privadas");
    const nomeDrive=crypto.randomUUID()+".oricse";
    const corpo=new FormData();
    corpo.append("metadata",new Blob([JSON.stringify({name:nomeDrive,parents:[pasta],appProperties:{oricseTipo:"pesquisa-anexo-v1"}})],{type:"application/json"}));
    corpo.append("file",new Blob([cifrado],{type:"application/octet-stream"}),nomeDrive);
    const res=await gfetch(token,"https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",{method:"POST",body:corpo});
    const arq=await res.json() as {id?:string};
    if(!arq.id||!driveIdPesquisa.test(arq.id))throw new Error("Anexo não confirmado.");
    driveId=arq.id;
    const {data:id,error}=await admin.rpc("oricse_pesquisa_registrar_anexo",{
      ...escopo,p_usuario_id:uid,p_drive_id:driveId,p_nome:nome,p_mime:data.mime,p_tamanho:bytes.length,
    });
    if(error||typeof id!=="string"||!/^[0-9a-f-]{36}$/.test(id)){
      // A remoção é segura apenas quando o servidor recusou com confirmação.
      // Um timeout não autoriza apagar um arquivo cujo cadastro possa ter sido confirmado.
      if(!error||("code" in error&&/^(22023|23505|42501|P0001)$/.test(error.code))) {
        await gfetch(token,`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}`,{method:"DELETE"}).catch(()=>null);
      }
      throw new Error("Não foi possível registrar o anexo.");
    }
    return {id,pergunta_id:data.perguntaId,nome,mime:data.mime,tamanho:bytes.length};
  }catch{
    throw new Error("Não foi possível salvar o anexo privado.");
  }
});

export const baixarAnexoPesquisa=createServerFn({method:"POST"}).validator((i:unknown)=>pesquisaAnexoDownloadSchema.parse(i)).handler(async({data})=>{
  const admin=await carregarSupabaseAdmin();
  const {data:auth,error:authError}=await admin.auth.getUser(data.accessToken);
  const uid=auth.user?.id;
  if(authError||!uid||contaDemoAlvorada(auth.user))throw new Error("Sessão inválida.");
  const {data:detalhe,error}=await admin.rpc("oricse_pesquisa_anexo_detalhe",{p_anexo_id:data.anexoId,p_usuario_id:uid});
  const [{decifrarAnexoPesquisa,mimesAnexoPesquisa,limiteAnexoPesquisa},{obterChaveDescadastroCrm}]=await Promise.all([
    import("@/lib/oricse-pesquisa-anexo-crypto.server"),
    import("@/lib/oricse-crm-campanha-descadastro-cofre.server"),
  ]);
  const arquivo=z.object({drive_id:z.string().regex(driveIdPesquisa),nome:z.string().min(1).max(160),mime:z.enum(mimesAnexoPesquisa),tamanho:z.number().int().min(1).max(limiteAnexoPesquisa)}).safeParse(detalhe);
  if(error||!arquivo.success)throw new Error("Anexo privado indisponível.");
  const {drive_id,nome,mime,tamanho}=arquivo.data;
  const chave=await obterChaveDescadastroCrm();
  if(!chave)throw new Error("Anexo privado indisponível.");
  try{
    const token=await accessTokenGoogle();
    const meta=await gfetch(token,`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(drive_id)}?fields=size,appProperties,trashed`);
    const info=await meta.json() as {size?:string;trashed?:boolean;appProperties?:Record<string,string>};
    if(info.trashed||info.appProperties?.oricseTipo!=="pesquisa-anexo-v1"||Number(info.size)!==tamanho+32)throw new Error();
    const resp=await gfetch(token,`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(drive_id)}?alt=media`);
    const leitor=resp.body?.getReader();
    if(!leitor)throw new Error();
    const bytes=new Uint8Array(tamanho+32);
    let pos=0;
    try{
      for(;;){
        const l=await leitor.read();if(l.done)break;
        if(pos+l.value.length>bytes.length){await leitor.cancel().catch(()=>{});throw new Error();}
        bytes.set(l.value,pos);pos+=l.value.length;
      }
    }finally{leitor.releaseLock();}
    if(pos!==bytes.length)throw new Error();
    const claro=await decifrarAnexoPesquisa(bytes,chave,nome,mime,tamanho);
    return {base64:Buffer.from(claro).toString("base64"),mime,nome};
  }catch{
    throw new Error("Não foi possível abrir o anexo privado.");
  }
});

// A ativação testa o Drive com dados fictícios; só libera anexos após leitura e limpeza.
export const ativarAnexosPesquisas=createServerFn({method:"POST"}).validator((i:unknown)=>authSchema.parse(i)).handler(async({data})=>{
  const admin=await carregarSupabaseAdmin();
  const {data:auth,error:authError}=await admin.auth.getUser(data.accessToken);
  const uid=auth.user?.id;
  if(authError||!uid||contaDemoAlvorada(auth.user))throw new Error("Sessão inválida.");
  const {data:perfil,error:perfilError}=await admin.from("app_users").select("role").eq("user_id",uid).maybeSingle();
  if(perfilError||perfil?.role!=="admin")throw new Error("Só o Admin Geral pode ativar os anexos.");
  const [{cifrarAnexoPesquisa,decifrarAnexoPesquisa},{obterChaveDescadastroCrm}]=await Promise.all([
    import("@/lib/oricse-pesquisa-anexo-crypto.server"),
    import("@/lib/oricse-crm-campanha-descadastro-cofre.server"),
  ]);
  const chave=await obterChaveDescadastroCrm();
  if(!chave)throw new Error("A chave de anexos não está disponível.");
  const token=await accessTokenGoogle();
  const plataforma=await buscarOuCriarPasta(token,rootFolderId(),"Plataforma");
  const pasta=await buscarOuCriarPasta(token,plataforma,"Pesquisas privadas");
  const nome="teste-ficticio.pdf",mime="application/pdf";
  const amostra=new TextEncoder().encode("%PDF-1.7\nORICSE: prova de armazenamento com dados fictícios.");
  const cifrado=await cifrarAnexoPesquisa(amostra,chave,nome,mime);
  const nomeDrive=crypto.randomUUID()+".teste.oricse";
  const corpo=new FormData();
  corpo.append("metadata",new Blob([JSON.stringify({name:nomeDrive,parents:[pasta],appProperties:{oricseTipo:"pesquisa-anexo-teste-v1"}})],{type:"application/json"}));
  corpo.append("file",new Blob([cifrado],{type:"application/octet-stream"}),nomeDrive);
  const res=await gfetch(token,"https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",{method:"POST",body:corpo});
  const arq=await res.json() as {id?:string};
  if(!arq.id||!driveIdPesquisa.test(arq.id))throw new Error("Não foi possível verificar o Drive privado.");
  const caminho=`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(arq.id)}`;
  try{
    const meta=await gfetch(token,caminho+"?fields=size,appProperties");
    const info=await meta.json() as {size?:string;appProperties?:Record<string,string>};
    if(info.appProperties?.oricseTipo!=="pesquisa-anexo-teste-v1"||Number(info.size)!==cifrado.length)throw new Error("Teste privado inválido.");
    const resposta=await gfetch(token,caminho+"?alt=media");
    const pacote=new Uint8Array(await resposta.arrayBuffer());
    const claro=await decifrarAnexoPesquisa(pacote,chave,nome,mime,amostra.length);
    if(!amostra.every((b,i)=>claro[i]===b))throw new Error("O teste de leitura não foi confirmado.");
  }finally{
    await gfetch(token,caminho,{method:"DELETE"});
  }
  const {error}=await admin.from("oricse_config").upsert({chave:"pesquisas_anexos_privados_v1",valor:{ativo:true}}, {onConflict:"chave"});
  if(error)throw new Error("Não foi possível liberar os anexos para as pesquisas.");
  return {ativo:true};
});
