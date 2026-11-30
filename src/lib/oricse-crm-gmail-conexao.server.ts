import { verificarCaixaGmail } from "./oricse-crm-gmail-metadata.server.ts";
import { ErroTrocaGmailCrm, novoDesafioGmailCrm, renovarAcessoGmailCrm, trocarCodigoGmailCrm, urlConsentimentoGmailCrm, type ModoGmailCrm } from "./oricse-crm-gmail-oauth.server.ts";

type DesafioSalvo = { hash: string; adminId: string; expira: number; verifierCifrado: string; modo: ModoGmailCrm };
/** Implementação futura por serviço interno. Consumir deve remover e retornar numa só transação. */
export interface CofreGmailCrm {
  guardarDesafio(dados: DesafioSalvo): Promise<void>;
  consumirDesafio(hash: string): Promise<DesafioSalvo | null>;
  guardarConexao(dados: { conta: string; autorizadoPor: string; refreshCifrado: string; modo: ModoGmailCrm }): Promise<void>;
}
type Config = { clientId: string; clientSecret: string; conta: string; chaveCifrar: string };
export class ErroRetornoGmailCrm extends Error {
  readonly etapa: "sessao" | "validacao" | "google" | "conta" | "salvar";
  constructor(etapa: ErroRetornoGmailCrm["etapa"], mensagem: string) {
    super(mensagem);
    this.etapa = etapa;
  }
}
const cod = (s: string) => new TextEncoder().encode(s);
const decoder = new TextDecoder();
const base64url = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join("")).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")), c=>c.charCodeAt(0));
const hash = async (s: string) => base64url(new Uint8Array(await crypto.subtle.digest("SHA-256",cod(s))));
const adConexao=(conta: string, modo: ModoGmailCrm)=>modo==="leitura"?`gmail-crm:${conta}`:`gmail-crm:${conta}:${modo}`;
const adDesafio=(hash: string, adminId: string, modo: ModoGmailCrm)=>modo==="leitura"?`desafio:${hash}:${adminId}`:`desafio:${hash}:${adminId}:${modo}`;
async function chave(s: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(s)) throw new Error("Gmail: armazenamento seguro não configurado.");
  const b=bytes(s);
  if (b.length !== 32) throw new Error("Gmail: armazenamento seguro não configurado.");
  return crypto.subtle.importKey("raw", b, {name:"AES-GCM"}, false, ["encrypt","decrypt"]);
}
async function cifrar(valor: string, ad: string, segredo: string) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const resultado=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:cod(ad)},await chave(segredo),cod(valor));
  return `v1.${base64url(iv)}.${base64url(new Uint8Array(resultado))}`;
}
async function decifrar(valor: string, ad: string, segredo: string) {
  const [versao,iv,cipher,...resto]=valor.split(".");
  if(versao!=="v1" || !iv || !cipher || resto.length || bytes(iv).length !== 12) throw new Error("Autorização inválida.");
  return decoder.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(iv),additionalData:cod(ad)},await chave(segredo),bytes(cipher)));
}

export async function obterAcessoGmailCrm(config: Config, refreshCifrado: string, requisicao: typeof fetch = fetch, modo: ModoGmailCrm = "leitura") {
  const ad=adConexao(config.conta,modo);
  const atual=await decifrar(refreshCifrado,ad,config.chaveCifrar);
  const renovado=await renovarAcessoGmailCrm(config,atual,requisicao,modo);
  return {accessToken:renovado.accessToken,
    novoRefreshCifrado:renovado.refreshToken && renovado.refreshToken!==atual
      ? await cifrar(renovado.refreshToken,ad,config.chaveCifrar) : null};
}

export function criarConexaoGmailCrm(config: Config, cofre: CofreGmailCrm, adminAtivo: (adminId: string)=>Promise<boolean>,
  requisicao: typeof fetch = fetch, agora = Date.now) {
  // Voltar a validar a sessão/role na entrada HTTP. Nunca confie em um ID apresentado pelo navegador.
  return {
    async iniciar(adminId: string, modo: ModoGmailCrm = "leitura") {
      if (!await adminAtivo(adminId)) throw new Error("Acesso restrito ao Admin Geral.");
      const d=await novoDesafioGmailCrm();
      const desafioHash=await hash(d.state);
      const url=urlConsentimentoGmailCrm(config,d,modo);
      await cofre.guardarDesafio({
        hash:desafioHash, adminId, modo, expira:agora()+600_000,
        verifierCifrado:await cifrar(d.verifier,adDesafio(desafioHash,adminId,modo),config.chaveCifrar),
      });
      // A camada HTTP grava browserState em cookie HttpOnly, SameSite=Lax, Secure, com validade de 10 minutos.
      return {url,browserState:d.state};
    },
    async concluir(dados: {state: string; browserState: string | undefined; code: string}) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(dados.state) || dados.browserState !== dados.state ||
          !dados.code || dados.code.length>2048) throw new Error("Autorização inválida.");
      const desafioHash=await hash(dados.state);
      const desafio=await cofre.consumirDesafio(desafioHash);
      if (!desafio || desafio.hash!==desafioHash || !Number.isFinite(desafio.expira) || desafio.expira<=agora() || !await adminAtivo(desafio.adminId)) {
        throw new ErroRetornoGmailCrm("sessao","Autorização vencida. Abra o CRM e tente novamente.");
      }
      const verifier=await decifrar(desafio.verifierCifrado,adDesafio(desafioHash,desafio.adminId,desafio.modo),config.chaveCifrar);
      const tokens=await trocarCodigoGmailCrm(config,{code:dados.code,verifier},requisicao,desafio.modo)
        .catch(erro=>{if(erro instanceof ErroTrocaGmailCrm) throw erro;
          throw new ErroRetornoGmailCrm("google","O Google não concluiu a troca da autorização.");});
      const conta=await verificarCaixaGmail(tokens.accessToken,config.conta,requisicao)
        .catch(erro=>{
          if(erro instanceof Error && erro.message==="Autorize somente a conta comercial cadastrada.") {
            throw new ErroRetornoGmailCrm("conta","Autorize somente a conta comercial cadastrada.");
          }
          throw new ErroRetornoGmailCrm("validacao","A caixa comercial não pôde ser confirmada.");
        });
      const refreshCifrado=await cifrar(tokens.refreshToken,adConexao(conta,desafio.modo),config.chaveCifrar);
      await cofre.guardarConexao({conta,autorizadoPor:desafio.adminId,refreshCifrado,modo:desafio.modo})
        .catch(()=>{throw new ErroRetornoGmailCrm("salvar","A conexão não pôde ser salva.");});
      return {conta};
    },
  };
}
