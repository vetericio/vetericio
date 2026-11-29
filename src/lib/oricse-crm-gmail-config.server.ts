const campos = {
  id: "ORICSE_GMAIL_CRM_CLIENT_ID",
  segredo: "ORICSE_GMAIL_CRM_CLIENT_SECRET",
  conta: "ORICSE_GMAIL_CRM_CONTA",
  chave: "ORICSE_GMAIL_CRM_CHAVE",
} as const;

type Campo = (typeof campos)[keyof typeof campos];
type Fonte = Partial<Record<Campo, unknown>>;
export type PendenciaGmailCrm = { campo: Campo; motivo: "ausente" | "formato inválido" };

export function avaliarConfiguracaoGmailCrm(worker: Fonte | undefined, processo: Fonte) {
  const pendencias: PendenciaGmailCrm[] = [];
  const ler = (campo: Campo, normalizar: (s: string) => string = s => s, valido: (s: string) => boolean = () => true) => {
    const bruto = typeof worker?.[campo] === "string" ? worker[campo] : processo[campo];
    const valor = typeof bruto === "string" ? normalizar(bruto.trim()) : "";
    if (!valor) pendencias.push({campo, motivo:"ausente"});
    else if (!valido(valor)) pendencias.push({campo, motivo:"formato inválido"});
    return valor;
  };
  const clientId = ler(campos.id, undefined, s => /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(s));
  const clientSecret = ler(campos.segredo);
  const conta = ler(campos.conta, s => s.toLowerCase(), s => /^[^@\s]+@gmail\.com$/.test(s));
  const chaveCifrar = ler(campos.chave, s => s.replace(/=$/,"").replace(/\+/g,"-").replace(/\//g,"_"),
    s => /^[A-Za-z0-9_-]{43}$/.test(s));
  return {pendencias, config:pendencias.length ? null : {clientId,clientSecret,conta,chaveCifrar}};
}

export function diagnosticarConfiguracaoGmailCrm() {
  // Nitro expõe os bindings reais no Worker; process.env atende Node e é o fallback.
  const worker = (globalThis as typeof globalThis & {__env__?: Fonte}).__env__;
  return avaliarConfiguracaoGmailCrm(worker, process.env);
}
