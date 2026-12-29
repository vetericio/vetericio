const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
export async function tokenCofreA1() {
  const id=process.env.ORICSE_A1_DRIVE_CLIENT_ID;
  const secret=process.env.ORICSE_A1_DRIVE_CLIENT_SECRET;
  const refresh=process.env.ORICSE_A1_DRIVE_REFRESH_TOKEN;
  if(!id||!secret||!refresh)throw Error("Cofre indisponivel.");
  const r=await fetch(TOKEN_URL,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({client_id:id,client_secret:secret,refresh_token:refresh,grant_type:"refresh_token",scope:SCOPE}),
    redirect:"error",signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error("Cofre indisponivel.");
  const p=await r.json() as Record<string,unknown>;
  if(typeof p.access_token!=="string"||!p.access_token||String(p.token_type).toLowerCase()!=="bearer"||
    p.scope!==SCOPE||typeof p.expires_in!=="number"||!Number.isFinite(p.expires_in)||p.expires_in<=0)
    throw Error("Escopo do cofre nao confirmado.");
  return p.access_token;
}
export async function driveCofreA1(token:string,url:string,init:RequestInit={}) {
  const parsed=new URL(url);
  if(parsed.protocol!=="https:"||parsed.hostname!=="www.googleapis.com"||
    !/^\/(?:upload\/)?drive\/v3\/files(?:\/[A-Za-z0-9_-]+)?$/.test(parsed.pathname))throw Error("Destino invalido.");
  const headers=new Headers(init.headers);headers.set("authorization","Bearer "+token);
  const response=await fetch(url,{...init,headers,redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error("Cofre indisponivel.");
  return response;
}
