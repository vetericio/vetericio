/** API de campanhas de marketing do Sender. Nunca usa a API transacional. */
const BASE = "https://api.sender.net/v2/";
const id = /^[A-Za-z0-9_-]{1,128}$/;
export const senderIdValido = (valor: unknown): valor is string => typeof valor === "string" && id.test(valor);
type Objeto = Record<string, unknown>;
type Requisicao = typeof fetch;

export class SenderErro extends Error {
  readonly status: number;
  constructor(status: number) { super("Sender não confirmou a operação de campanha."); this.status=status; }
}

export function criarClienteSender(token: string, requisicao: Requisicao = fetch) {
  if (!/^[A-Za-z0-9._~+/-]{20,4096}$/.test(token)) throw new Error("Sender não configurado.");
  async function chamar<T>(caminho: string, metodo: "GET"|"POST"|"DELETE" = "GET", corpo?: Objeto): Promise<T> {
    const url = new URL(caminho, BASE);
    if (url.origin !== "https://api.sender.net" || !url.pathname.startsWith("/v2/")) throw new Error("Endpoint Sender inválido.");
    const resp = await requisicao(url, {
      method:metodo, redirect:"manual", cache:"no-store", signal:AbortSignal.timeout(12_000),
      headers:{authorization:`Bearer ${token}`,accept:"application/json",...(corpo?{"content-type":"application/json"}:{})},
      ...(corpo?{body:JSON.stringify(corpo)}:{}),
    });
    if (!resp.ok) throw new SenderErro(resp.status);
    const bytes = await resp.arrayBuffer();
    if (bytes.byteLength > 512_000) throw new Error("Resposta Sender extensa demais.");
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  }
  const identificador = (valor: string) => {
    if (!senderIdValido(valor)) throw new Error("Identificador Sender inválido.");
    return valor;
  };
  async function paginas<T>(caminho: string, limiteMaximo=2600): Promise<T[]> {
    const resultado:T[]=[];
    for(let pagina=1;pagina<=30;pagina++) {
      const separador=caminho.includes("?")?"&":"?";
      const dado=await chamar<{data?:unknown;meta?:{last_page?:number}}>(`${caminho}${separador}page=${pagina}&limit=100`);
      if (!Array.isArray(dado.data) || dado.data.length>100 || resultado.length+dado.data.length>limiteMaximo ||
          !Number.isSafeInteger(dado.meta?.last_page) || (dado.meta!.last_page!>30))
        throw new Error("Paginação Sender não comprovada.");
      resultado.push(...dado.data as T[]);
      if(pagina>=dado.meta!.last_page!)return resultado;
    }
    throw new Error("Paginação Sender excedeu limite.");
  }
  return {
    async verificarToken() {
      const resposta=await chamar<{data?:unknown}>("campaigns?page=1&limit=1");
      if(!Array.isArray(resposta.data))throw new Error("Conta Sender indisponível.");
    },
    async criarGrupo(titulo:string) {
      const r=await chamar<{data?:{id?:unknown}}>("groups","POST",{title:titulo});
      if (!senderIdValido(r.data?.id)) throw new Error("Sender não confirmou o grupo.");
      return r.data.id;
    },
    async membros(grupo:string) {
      const registros=await paginas<{id?:unknown;email?:unknown;status?:{email?:unknown}}>(`groups/${identificador(grupo)}/subscribers`);
      const emails=new Map<string,{id:string;ativo:boolean}>();
      for(const r of registros) {
        if(!senderIdValido(r.id)||typeof r.email!=="string"||!r.email.includes("@"))throw new Error("Membro Sender inválido.");
        const email=r.email.toLowerCase();
        if(emails.has(email))throw new Error("Grupo Sender duplicado.");
        emails.set(email,{id:r.id,ativo:r.status?.email==="active"});
      }
      return emails;
    },
    async obterAssinante(email:string) {
      try {
        const r=await chamar<{data?:{status?:{email?:unknown}}}>(`subscribers/${encodeURIComponent(email)}`);
        return r.data?.status?.email==="active"?"ativo":"indisponivel";
      } catch (e) {if(e instanceof SenderErro && e.status===404)return "novo";throw e;}
    },
    async criarAssinante(email:string,grupo:string) {
      await chamar("subscribers","POST",{email,groups:[identificador(grupo)],trigger_automation:false});
    },
    async adicionar(grupo:string,emails:string[]) {
      await chamar(`subscribers/groups/${identificador(grupo)}`,"POST",{subscribers:emails,trigger_automation:false});
    },
    async remover(grupo:string,emails:string[]) {
      await chamar(`subscribers/groups/${identificador(grupo)}`,"DELETE",{subscribers:emails,trigger_automation:false});
    },
    async criarCampanha(d:{grupo:string; assunto:string; conteudo:string; remetente:string; titulo:string}) {
      const r=await chamar<{data?:{id?:unknown}}>("campaigns","POST",{
        title:d.titulo,subject:d.assunto,from:"Oricse",reply_to:d.remetente,
        content_type:"html",content:d.conteudo,groups:[identificador(d.grupo)],auto_followup_active:false,
      });
      if(!senderIdValido(r.data?.id))throw new Error("Sender não confirmou a campanha.");
      return r.data.id;
    },
    async iniciarCampanha(campanha:string) { await chamar(`campaigns/${identificador(campanha)}/send`,"POST"); },
    async estadoCampanha(campanha:string) {
      const r=await chamar<{data?:{status?:unknown}}>(`campaigns/${identificador(campanha)}`);
      if(typeof r.data?.status!=="string")throw new Error("Estado da campanha Sender indisponível.");
      return r.data.status;
    },
    async enviados(campanha:string) {
      const registros=await paginas<{recipient_id?:unknown;email?:unknown}>(`campaigns/${identificador(campanha)}/emails-sent`);
      const enviados=new Map<string,string>();
      for(const r of registros) {
        if(!senderIdValido(r.recipient_id)||typeof r.email!=="string"||!r.email.includes("@")||enviados.has(r.email.toLowerCase()))
          throw new Error("Recibo Sender inválido.");
        enviados.set(r.email.toLowerCase(),r.recipient_id);
      }
      return enviados;
    },
    async descadastros(campanha:string) {
      const registros=await paginas<{email?:unknown}>(`campaigns/${identificador(campanha)}/unsubscribes`);
      const emails=new Set<string>();
      for(const r of registros){
        if(typeof r.email!=="string"||!r.email.includes("@"))throw new Error("Descadastro Sender inválido.");
        emails.add(r.email.toLowerCase());
      }
      return emails;
    },
  };
}
