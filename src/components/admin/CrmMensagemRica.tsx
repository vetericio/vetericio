import {useEffect,useId,useRef,useState,type ClipboardEvent,type DragEvent} from "react";
import {Bold,Italic,Underline,Strikethrough,ImagePlus,Link2,List,ListOrdered,AlignLeft,AlignCenter,AlignRight,RemoveFormatting,Undo2,Redo2} from "lucide-react";
import {coresMensagem,exibirHtmlMensagem,fontesMensagem,imagemCorpoId,lerMensagem,limiteMensagem,linkMensagem,referenciasMensagem,salvarMensagem,type NoMensagem} from "@/lib/oricse-crm-mensagem";
import {tipoAnexoCampanha,lerArquivoCampanha,MAX_IMAGENS_CORPO,tamanhoBase64,type ArquivoCampanhaBase64} from "@/lib/oricse-crm-campanha-arquivos";
export type ImagemMensagem=ArquivoCampanhaBase64&{imagemCorpo:string};

function nosDom(raiz: HTMLElement):NoMensagem[]{
 const canon:Record<string,string>={strong:"b",em:"i",strike:"s",del:"s"};
 const permitidos=new Set(["div","p","br","b","i","u","s","ul","ol","li","blockquote","a","font"]);
 let contagem=0;
 function visitar(n:Node,d:number):NoMensagem[]{
  if(++contagem>3000||d>28)throw new Error("Formatação muito complexa.");
  if(n.nodeType===3)return n.textContent?[n.textContent]:[];
  if(!(n instanceof HTMLElement))return [];
  let t=n.tagName.toLowerCase();t=canon[t]??t;
  if(t==="img"){const a=n.dataset.imagem;return a&&imagemCorpoId.test(a)?[{t,a}]:[];}
  if(t==="br")return [{t}];
  const ns=Array.from(n.childNodes).flatMap(y=>visitar(y,d+1));
  if(!permitidos.has(t))return ns;
  const x:Exclude<NoMensagem,string>={t,n:ns};
  if(t==="a"){const a=linkMensagem(n.getAttribute("href")??"");if(!a)return ns;x.a=a;}
  if(t==="font"){x.f=n.getAttribute("face")??undefined;x.z=n.getAttribute("size")??undefined;x.c=n.getAttribute("color")??undefined;}
  if(t==="div"||t==="p")x.al=n.style.textAlign||n.getAttribute("align")||undefined;
  return [x];
 }
 return Array.from(raiz.childNodes).flatMap(n=>visitar(n,1));
}
export function htmlComImagensMensagem(valor:string,imagens:ImagemMensagem[],editor=false){
 const nos=lerMensagem(valor);
 if(!nos)return exibirHtmlMensagem([valor],()=>undefined,editor);
 return exibirHtmlMensagem(nos,(id)=>{
  const x=imagens.find(a=>a.imagemCorpo===id);
  return x&&/^image\/(png|jpeg|gif|webp)$/.test(x.tipo)&&/^[A-Za-z0-9+/]+=*$/.test(x.base64)
   ?{src:"data:"+x.tipo+";base64,"+x.base64,alt:x.nome}:undefined;
 },editor);
}
const ferramentas=[
 ["Negrito","bold",Bold],["Itálico","italic",Italic],["Sublinhado","underline",Underline],
 ["Tachado","strikeThrough",Strikethrough],["Lista com marcadores","insertUnorderedList",List],
 ["Lista numerada","insertOrderedList",ListOrdered],["Alinhar à esquerda","justifyLeft",AlignLeft],
 ["Centralizar","justifyCenter",AlignCenter],["Alinhar à direita","justifyRight",AlignRight],
 ["Limpar formatação","removeFormat",RemoveFormatting],["Desfazer","undo",Undo2],["Refazer","redo",Redo2]
] as const;

export function CrmMensagemRica({valor,imagens,limiteBytes,ocupado,permitirImagens=true,onChange}:{
 valor:string;imagens:ImagemMensagem[];limiteBytes:number;ocupado:boolean;permitirImagens?:boolean;
 onChange:(valor:string,imagens:ImagemMensagem[],valida:boolean)=>void;
}){
 const id=useId(),dom=useRef<HTMLDivElement>(null),arquivo=useRef<HTMLInputElement>(null),selecao=useRef<Range|null>(null);
 const [erro,setErro]=useState(""),[carregando,setCarregando]=useState(false),[link,setLink]=useState<string|null>(null);
 const busy=useRef(false), init=useRef({valor,imagens});
 const [ativos,setAtivos]=useState<string[]>([]);
 useEffect(()=>{if(dom.current){try{const i=init.current;dom.current.innerHTML=htmlComImagensMensagem(i.valor,i.imagens,true);}catch{setErro("Não foi possível abrir a formatação desta mensagem.");}}},[]);
 function guardar(){
  const s=window.getSelection();
  if(s?.rangeCount&&dom.current?.contains(s.anchorNode)&&dom.current.contains(s.focusNode)){
   selecao.current=s.getRangeAt(0).cloneRange();
   setAtivos(ferramentas.slice(0,4).filter(([,c])=>document.queryCommandState(c)).map(([,c])=>c));
  }
 }
 function restaurar(){
  const root=dom.current;if(!root)return;
  root.focus();const s=window.getSelection();if(!s)return;
  const r=selecao.current;
  if(r&&root.contains(r.commonAncestorContainer)){s.removeAllRanges();s.addRange(r);}
  else{const novo=document.createRange();novo.selectNodeContents(root);novo.collapse(false);s.removeAllRanges();s.addRange(novo);}
 }
 function ler(available=imagens){
  if(!dom.current)return;
  try{
   const nos=nosDom(dom.current); const dados=salvarMensagem(nos);
   if(dados.length>limiteMensagem)throw new Error("A mensagem passou do limite de tamanho. Reduza o texto ou a formatação.");
   const validados=lerMensagem(dados)!;
   const ativos=referenciasMensagem(validados);
   const usadas=available.filter(x=>ativos.has(x.imagemCorpo));
   if(usadas.length!==ativos.size)throw new Error("Uma imagem não está disponível. Insira-a novamente.");
   const texto=dom.current.textContent?.trim();
   if(!texto&&!ativos.size){onChange("",available,true);return;}
   onChange(dados,available,true);setErro("");
  }catch(e){setErro(e instanceof Error?e.message:"Não foi possível ler a mensagem.");onChange(valor,available,false);}
 }
 function comando(c:string,arg?:string){
  if(ocupado||busy.current)return;
  restaurar();document.execCommand("styleWithCSS",false,"false");
  document.execCommand(c,false,arg);guardar();ler();
 }
 async function imagensNovas(arquivos:File[]){
  if(!arquivos.length||ocupado||busy.current||!permitirImagens)return;
  const root=dom.current;
  if(!root)return;
  const usadasAgora=new Set(Array.from(root.querySelectorAll<HTMLImageElement>("img[data-imagem]")).map(a=>a.dataset.imagem));
  const atuais=imagens.filter(x=>usadasAgora.has(x.imagemCorpo));
  if(atuais.length+arquivos.length>MAX_IMAGENS_CORPO ||
    arquivos.some(a=>!a.size||!/^image\/(png|jpeg|gif|webp)$/.test(a.type)) ||
    arquivos.reduce((a,x)=>a+x.size,0)>limiteBytes){
    setErro("Insira até 8 imagens PNG, JPEG, GIF ou WebP e respeite os 25 MB totais do e-mail.");return;
  }
  busy.current=true;setCarregando(true);onChange(valor,imagens,false);
  try{
   const novas=await Promise.all(arquivos.map(async ar=>{
    const ext=({"image/png":"png","image/jpeg":"jpg","image/gif":"gif","image/webp":"webp"} as Record<string,string>)[ar.type]!;
    const original=ar.name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}/\\]/gu,"_").trim();
    const nome=original.length<=80&&tipoAnexoCampanha(original)===ar.type?original:((original.split(".").slice(0,-1).join(".")||"imagem").slice(0,74)+"."+ext);
    return {...await lerArquivoCampanha(new File([ar],nome,{type:ar.type})),imagemCorpo:crypto.randomUUID().replace(/-/g,"")};
   }));
   restaurar();
   const parte=salvarMensagem(novas.map(x=>({t:"img",a:x.imagemCorpo})));
   document.execCommand("insertHTML",false,htmlComImagensMensagem(parte,novas,true)+"<br>");
   guardar();ler([...imagens,...novas]);
  }catch{setErro("Não consegui inserir a imagem. Confira o formato do arquivo.");onChange(valor,imagens,true);}
  finally{busy.current=false;setCarregando(false);}
 }
 function colar(e: ClipboardEvent<HTMLDivElement>){
  e.preventDefault();if(ocupado||busy.current)return;
  const fs=Array.from(e.clipboardData.files).filter(x=>x.type.startsWith("image/"));
  guardar();
  if(fs.length){void imagensNovas(fs);return;}
  const texto=e.clipboardData.getData("text/plain");
  if(texto){document.execCommand("insertText",false,texto);ler();}
 }
 function soltar(e:DragEvent<HTMLDivElement>){
  e.preventDefault();if(!e.dataTransfer.files.length)return;guardar();void imagensNovas(Array.from(e.dataTransfer.files));
 }
 function aplicarLink(){
  if(link===null)return;
  const url=linkMensagem(link.trim());
  if(!url){setErro("Use um endereço HTTPS ou mailto válido.");return;}
  restaurar();
  const s=window.getSelection();
  if(s?.isCollapsed){
   const a=document.createElement("a");a.href=url;a.textContent=url;
   document.execCommand("insertHTML",false,a.outerHTML);
  }else document.execCommand("createLink",false,url);
  guardar();setLink(null);ler();
 }
 const classe="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md px-2 text-sm hover:bg-primary/10 aria-pressed:bg-primary/15";
 const sel="min-h-9 max-w-full rounded-md border bg-background px-2 text-sm";
 return <div className="grid min-w-0 gap-1">
  <span id={id} className="text-sm font-semibold">Mensagem</span>
  <div className="grid min-w-0 rounded-xl border bg-background focus-within:ring-1 focus-within:ring-primary">
   <div ref={dom} role="textbox" aria-labelledby={id} aria-multiline="true" aria-describedby={id+"-ajuda"} contentEditable={!ocupado}
    suppressContentEditableWarning className="min-h-40 min-w-0 max-w-full break-words px-3 py-3 text-base outline-none [&_a]:text-primary [&_a]:underline [&_li]:ml-6 [&_ol]:list-decimal [&_ul]:list-disc"
    onBeforeInput={e=>{if(busy.current)e.preventDefault();}} onInput={()=>{if(!busy.current){guardar();ler();}}} onKeyUp={guardar} onMouseUp={guardar} onBlur={guardar}
    onPaste={colar} onDrop={soltar} onDragOver={e=>e.preventDefault()}
    onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();guardar();setLink("");}}}/>
   <div className="flex min-w-0 flex-wrap items-center gap-1 border-t bg-muted/40 p-2" role="group" aria-label="Formatação da mensagem">
    <select aria-label="Fonte" className={sel} value="" onChange={e=>comando("fontName",e.target.value)}>
     <option value="" disabled>Fonte</option>{fontesMensagem.map(x=><option key={x}>{x}</option>)}</select>
    <select aria-label="Tamanho do texto" className={sel} value="" onChange={e=>comando("fontSize",e.target.value)}>
     <option value="" disabled>Tamanho</option><option value="2">Pequeno</option><option value="3">Normal</option><option value="4">Grande</option><option value="5">Muito grande</option><option value="6">Título</option></select>
    <select aria-label="Cor do texto" className={sel} value="" onChange={e=>comando("foreColor",e.target.value)}>
     <option value="" disabled>Cor</option>{coresMensagem.map((c,i)=><option value={c} key={c}>{["Preto","Vinho","Azul","Verde","Vermelho"][i]}</option>)}</select>
    {ferramentas.map(([label,c,Icon],i)=><button type="button" key={c} className={classe} aria-label={label} title={label}
     aria-pressed={i<4?ativos.includes(c):undefined} onMouseDown={e=>e.preventDefault()} onClick={()=>comando(c)}><Icon size={17}/></button>)}
    <button type="button" aria-label="Inserir link" title="Inserir link" className={classe} onMouseDown={e=>e.preventDefault()} onClick={()=>{guardar();setLink("");}}><Link2 size={17}/></button>
    {permitirImagens && <><button type="button" className={classe+" gap-1 font-bold"} onMouseDown={e=>e.preventDefault()} onClick={()=>{guardar();arquivo.current?.click();}}><ImagePlus size={17}/> Inserir imagem</button>
    <input type="file" hidden ref={arquivo} multiple accept="image/png,image/jpeg,image/gif,image/webp" onChange={e=>{const fs=Array.from(e.currentTarget.files??[]);e.currentTarget.value="";void imagensNovas(fs);}}/></>}
   </div>
   {link!==null&&<div className="flex min-w-0 flex-wrap items-center gap-2 border-t p-2">
    <input className={sel+" min-w-0 flex-1"} aria-label="Endereço do link" value={link} onChange={e=>setLink(e.target.value)} placeholder="https://…"
     onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();aplicarLink();}}}/>
    <button type="button" className={classe} onClick={aplicarLink}>Aplicar</button><button type="button" className={classe} onClick={()=>setLink(null)}>Cancelar</button>
   </div>}
  </div>
  <p id={id+"-ajuda"} className="text-xs text-muted-foreground">{permitirImagens?"Formate o texto e insira, cole ou arraste imagens no corpo da mensagem.":"Formate o texto e adicione links. Campanhas pelo Sender não aceitam imagens incorporadas."}</p>
  {carregando&&<p role="status" className="text-sm">Inserindo imagem…</p>}
  {erro&&<p role="alert" className="text-sm text-destructive">{erro}</p>}
 </div>;
}
