import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { AdminProgress } from "@/components/admin/AdminProgress";
import { linkWhatsAppComercial, MENSAGEM_ORICSE_WHATSAPP, STATUS_WHATSAPP, type StatusWhatsApp } from "@/lib/oricse-crm-whatsapp";

export function CrmWhatsAppContato({ numero, bloqueado, status, salvar }: {
  numero: string|null;
  bloqueado: boolean;
  status: StatusWhatsApp;
  salvar: (status: StatusWhatsApp)=>Promise<void>;
}) {
  const [mensagem, setMensagem] = useState(MENSAGEM_ORICSE_WHATSAPP);
  const [autorizou, setAutorizou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const link = linkWhatsAppComercial(numero,mensagem,autorizou,bloqueado);
  const estilo = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold disabled:opacity-50";
  async function registrar(proximo: StatusWhatsApp) {
    if (salvando || proximo===status || (proximo==="enviado" && (!autorizou || bloqueado || !numero))) return;
    setSalvando(true);
    try { await salvar(proximo); }
    finally { setSalvando(false); }
  }
  return <section className="mt-3 grid gap-3 rounded-xl border bg-muted/20 p-4" aria-label="WhatsApp do contato">
    <h4 className="flex items-center gap-2 text-sm font-bold"><MessageCircle size={17} aria-hidden="true"/> WhatsApp</h4>
    <p className="text-xs text-muted-foreground">Status: <strong>{STATUS_WHATSAPP[status]}</strong></p>
    {bloqueado || !numero ? <p className="text-sm">{bloqueado ? "Este contato pediu para não receber mensagens." : "Este contato não tem WhatsApp cadastrado."}</p> : <>
      <label className="grid gap-1 text-sm">Mensagem
        <textarea className="min-h-24 rounded-lg border bg-background px-3 py-2" value={mensagem} maxLength={800}
          onChange={(e)=>setMensagem(e.target.value)} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={autorizou} onChange={(e)=>setAutorizou(e.target.checked)}/>
        O contato autorizou receber mensagens do Oricse.
      </label>
      <div className="flex flex-wrap gap-2">
        {link ? <a className={estilo + " bg-emerald-700 text-white"} href={link} rel="noopener noreferrer" target="_blank">Abrir WhatsApp</a>
          : <button className={estilo} type="button" disabled>Abrir WhatsApp</button>}
        {status==="nao_enviado" && <button className={estilo} type="button" disabled={salvando || !autorizou}
          onClick={()=>void registrar("enviado")}>Marcar como enviado</button>}
      </div>
      <p className="text-xs text-muted-foreground">Confira se está no WhatsApp da empresa. Só marque como enviado depois de enviar por lá.</p>
    </>}
    {status==="enviado" && <button className={estilo+" justify-self-start"} type="button" disabled={salvando}
      onClick={()=>void registrar("nao_enviado")}>Voltar para Não enviado</button>}
    {salvando && <AdminProgress label="Salvando status do WhatsApp…" />}
  </section>;
}
