// O banco continua armazenando texto. A edição rica usa um envelope versionado sem HTML livre.
const prefixo="ORICSE-MSG/1\n";
export const fontesMensagem=["Arial","Verdana","Georgia","Times New Roman","Courier New"] as const;
export const tamanhosMensagem={"2":"13px","3":"16px","4":"20px","5":"25px","6":"32px"} as const;
export const coresMensagem=["#202124","#512236","#1868ae","#137333","#b3261e"] as const;
export const imagemCorpoId=/^[a-f0-9]{32}$/;
const tipos=new Set(["div","p","br","b","i","u","s","ul","ol","li","blockquote","a","font","img"]);
export type NoMensagem=string|{t:string;a?:string;f?:string;z?:string;c?:string;al?:string;n?:NoMensagem[]};
export const limiteMensagem=30_000;
const escape=(x:string)=>x.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
export function linkMensagem(s:string){
 if(s.length>1500||/[\s\p{Cc}\p{Cf}]/u.test(s))return null;
 try{
  const u=new URL(s);
  if(u.protocol==="https:"&&u.hostname&&!u.username&&!u.password)return u.href;
  if(u.protocol==="mailto:"&&!u.search&&!u.hash&&/^[A-Za-z0-9._+\-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(u.pathname))return u.href;
 }catch{}
 return null;
}
export function lerMensagem(valor:string):NoMensagem[]|null {
 if(!valor.startsWith(prefixo))return null;
 if(valor.length>limiteMensagem)throw new Error("Mensagem grande demais.");
 const entrada:unknown=JSON.parse(valor.slice(prefixo.length));
 let quantidade=0;
 function limpar(n:unknown,d:number):NoMensagem{
  if(++quantidade>3000||d>28)throw new Error("Formatação muito complexa.");
  if(typeof n==="string"){if(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(n))throw new Error("Texto inválido.");return n;}
  if(!n||typeof n!=="object"||Array.isArray(n))throw new Error("Nó inválido.");
  const v=n as Record<string,unknown>;
  if(typeof v.t!=="string"||!tipos.has(v.t))throw new Error("Formatação inválida.");
  const x:Exclude<NoMensagem,string>={t:v.t};
  if(v.t==="img"){
   if(typeof v.a!=="string"||!imagemCorpoId.test(v.a))throw new Error("Imagem inválida.");
   return {...x,a:v.a};
  }
  if(v.t==="br")return x;
  if(!Array.isArray(v.n))throw new Error("Conteúdo inválido.");
  if(v.t==="a"){
   const a=typeof v.a==="string"?linkMensagem(v.a):null;
   if(!a)throw new Error("Link inválido.");x.a=a;
  }
  if(v.t==="font"){
   if(typeof v.f==="string"&&(fontesMensagem as readonly string[]).includes(v.f))x.f=v.f;
   if(typeof v.z==="string"&&Object.hasOwn(tamanhosMensagem,v.z))x.z=v.z;
   if(typeof v.c==="string"&&(coresMensagem as readonly string[]).includes(v.c))x.c=v.c;
  }
  if((v.t==="div"||v.t==="p")&&typeof v.al==="string"&&["left","center","right"].includes(v.al))x.al=v.al;
  x.n=v.n.map(y=>limpar(y,d+1));
  return x;
 }
 if(!Array.isArray(entrada))throw new Error("Mensagem inválida.");
 return entrada.map(n=>limpar(n,1));
}
export const salvarMensagem=(nos:NoMensagem[])=>prefixo+JSON.stringify(nos);
export function referenciasMensagem(nos:NoMensagem[]):Set<string>{
 const ids=new Set<string>();
 function visitar(n:NoMensagem){if(typeof n!=="string"){if(n.t==="img"&&n.a)ids.add(n.a);n.n?.forEach(visitar);}}
 nos.forEach(visitar);return ids;
}
export function exibirTextoMensagem(nos:NoMensagem[], imagem:(id:string)=>string=()=>"[Imagem]"){
 function linha(n:NoMensagem):string{
  if(typeof n==="string")return n;
  if(n.t==="img")return "\n"+imagem(n.a!)+ "\n";
  if(n.t==="br")return "\n";
  let s=(n.n??[]).map(linha).join("");
  if(n.t==="a"&&s.trim()!==n.a)s+=" ("+n.a+")";
  return ["div","p","li","blockquote","ul","ol"].includes(n.t)?s+"\n":s;
 }
 return nos.map(linha).join("").trim();
}
/** Fontes e estilos enumerados; o único src vem de IDs mapeados pelo editor/transporte. */
export function exibirHtmlMensagem(nos:NoMensagem[], imagem:(id:string)=>{src:string;alt:string}|undefined, editor=false){
 function html(n:NoMensagem):string{
  if(typeof n==="string")return escape(n).replace(/\r\n?|\n/g,"<br>");
  if(n.t==="img"){
   const i=imagem(n.a!);
   if(!i)throw new Error("Imagem não encontrada.");
   return '<img'+(editor?' data-imagem="'+n.a+'"':'')+' src="'+escape(i.src)+'" alt="'+escape(i.alt)+'" style="display:block;max-width:100%;height:auto">';
  }
  if(n.t==="br")return "<br>";
  const internos=(n.n??[]).map(html).join("");
  if(n.t==="a")return '<a href="'+escape(n.a!)+'">'+internos+'</a>';
  if(n.t==="font"){
   if(editor)return '<font'+(n.f?' face="'+n.f+'"':'')+(n.z?' size="'+n.z+'"':'')+(n.c?' color="'+n.c+'"':'')+'>'+internos+'</font>';
   const css=[n.f&&"font-family:"+n.f,n.z&&"font-size:"+tamanhosMensagem[n.z as keyof typeof tamanhosMensagem],n.c&&"color:"+n.c].filter(Boolean).join(";");
   return '<span style="'+css+'">'+internos+'</span>';
  }
  return "<"+n.t+(n.al?' align="'+n.al+'"':'')+">"+internos+"</"+n.t+">";
 }
 return nos.map(html).join("");
}
