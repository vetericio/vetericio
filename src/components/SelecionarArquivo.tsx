import { useRef, type RefObject } from "react";
import { FolderOpen } from "lucide-react";

/** Botão explícito em português, sem depender do idioma do navegador. */
export function SelecionarArquivo({accept,nome,disabled=false,rotulo="Selecionar arquivo",onSelecionar,inputRef}:{accept:string;nome?:string|null;disabled?:boolean;rotulo?:string;onSelecionar:(f:File|undefined)=>void;inputRef?:RefObject<HTMLInputElement|null>}){
  const interno=useRef<HTMLInputElement>(null);
  const ref=inputRef??interno;
  return <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
    <input ref={ref} type="file" accept={accept} hidden disabled={disabled} aria-label={rotulo} onChange={e=>onSelecionar(e.currentTarget.files?.[0])}/>
    <button type="button" disabled={disabled} onClick={()=>{if(ref.current){ref.current.value="";ref.current.click();}}} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-primary/40 bg-card px-4 py-2 text-sm font-semibold text-primary shadow-sm transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50">
      <FolderOpen aria-hidden="true" className="h-4 w-4"/> Selecionar arquivo
    </button>
    <span role="status" className="min-w-0 flex-1 break-all text-sm text-muted-foreground">{nome||"Nenhum arquivo selecionado"}</span>
  </div>;
}
