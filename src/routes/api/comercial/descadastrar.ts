import { createFileRoute } from "@tanstack/react-router";

const origem = "https://oricse.com.br";
const limiteCorpo = 4096;
const motivos = {
  nao_interessa: "Não tenho interesse",
  frequencia: "Recebo e-mails com muita frequência",
  conteudo: "O conteúdo não é relevante para mim",
  nao_solicitei: "Não solicitei esses e-mails",
  ja_uso_outro: "Já uso outra solução",
  nao_uso_mais: "Não uso mais este serviço",
  destinatario_errado: "Este e-mail não é o destinatário certo",
  momento: "Não é o momento",
  preco: "O preço não atende ao que procuro",
  preferencia_canal: "Prefiro outro canal de contato",
  outros: "Outros",
} as const;

const css = `
:root{color-scheme:light;--ameixa:#4b2032;--vinho:#71354e;--texto:#30242a;--suave:#64545d;--linha:#e6d7d8;--areia:#fbf3e9;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;min-height:100vh;background:linear-gradient(150deg,#f5e5e8 0%,#fcf5ed 48%,#fffaf5 100%);color:var(--texto)}
main{width:min(100% - 2rem,36rem);margin:0 auto;padding:clamp(1.5rem,7vw,5rem) 0}
article{overflow:hidden;border:1px solid var(--linha);border-radius:1.6rem;background:#fff;box-shadow:0 16px 52px #4720321b}
header{position:relative;isolation:isolate;overflow:hidden;padding:clamp(1.5rem,5vw,2.35rem);background:var(--ameixa);color:#fff}
header::after{position:absolute;z-index:-1;top:-7rem;right:-5rem;width:17rem;height:17rem;border:2.5rem solid #623047;border-radius:100%;content:""}
.marca{display:inline-flex;align-items:center;gap:.5rem;margin:0 0 1rem;font-size:.8rem;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#ffdfca}
.marca::before{width:.65rem;height:.65rem;border:1px solid #ffdfca;transform:rotate(45deg);content:""}
h1{margin:0;font-size:clamp(1.75rem,5vw,2.45rem);line-height:1.06;letter-spacing:-.035em}
.conteudo{padding:clamp(1.25rem,4vw,2.2rem)}
p{margin:0;line-height:1.6}
.intro{color:var(--suave)}
form{display:grid;gap:1.05rem;margin-top:1.4rem}
label{display:block;margin-bottom:.42rem;font-size:.94rem;font-weight:700}
input,select,textarea{display:block;width:100%;min-height:2.85rem;padding:.65rem .8rem;border:1px solid #d7c5ce;border-radius:.8rem;background:#fff;color:var(--texto);font:inherit}
input[readonly]{background:#faf4ef;color:#522d40}
textarea{min-height:5.4rem;resize:vertical}
:where(input,select,textarea,button):focus-visible{outline:3px solid #a4476d;outline-offset:3px}
.ajuda{margin-top:.38rem;font-size:.84rem;color:var(--suave)}
.detalhe{display:none}
form:has(#motivo option[value="outros"]:checked) .detalhe{display:block}
.action{display:grid;gap:.65rem;margin-top:.35rem}
button{min-height:3rem;padding:.65rem 1rem;border:0;border-radius:.9rem;background:var(--vinho);color:white;font:inherit;font-weight:750;cursor:pointer}
button:hover{background:var(--ameixa)}
.privacidade{margin:.9rem 0 0;color:var(--suave);font-size:.78rem;text-align:center}
@media(min-width:32rem){button{justify-self:start}}
`;

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'sha256-hQyE81R5HHyUXcN9vKILd0khG21WTJHIveMWcQukd08='; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

function escapar(texto: string) {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formulario(email: string | null) {
  const opcoes = Object.entries(motivos)
    .map(([chave, texto]) => `<option value="${chave}">${escapar(texto)}</option>`)
    .join("");
  return `<form method="post">
    ${email===null?"":`    <div>
      <label for="email">E-mail do descadastro</label>
      <input id="email" type="text" readonly value="${escapar(email)}" aria-describedby="email-ajuda">
      <p class="ajuda" id="email-ajuda">Este é o endereço associado ao link que você recebeu.</p>
    </div>`}
    <div>
      <label for="motivo">Por que você quer sair? (opcional)</label>
      <select id="motivo" name="motivo" aria-describedby="motivo-ajuda">
        <option value="">Prefiro não informar</option>${opcoes}
      </select>
      <p class="ajuda" id="motivo-ajuda">Você pode confirmar sem escolher um motivo.</p>
    </div>
    <div class="detalhe">
      <label for="detalhe">Quer contar mais? (opcional)</label>
      <textarea id="detalhe" name="detalhe" maxlength="300" aria-describedby="detalhe-ajuda"></textarea>
      <p class="ajuda" id="detalhe-ajuda">Até 300 caracteres. Evite incluir dados pessoais.</p>
    </div>
    <div class="action"><button type="submit">Confirmar descadastro</button></div>
  </form>`;
}

const pedirEmail = `<form method="post">
    <div><label for="email">Seu e-mail</label>
    <input id="email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="voce@exemplo.com"></div>
    <button type="submit">Pedir confirmação</button>
  </form>`;

function pagina(titulo: string, mensagem: string, status = 200, email?: string | null, pedir = false) {
  const tituloSeguro = escapar(titulo);
  return new Response(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${tituloSeguro} | Oricse</title><style>${css}</style></head>
    <body><main><article aria-labelledby="titulo"><header>
      <p class="marca">Oricse · Preferências de e-mail</p><h1 id="titulo">${tituloSeguro}</h1>
    </header><div class="conteudo">
      <p class="intro">${escapar(mensagem)}</p>${pedir ? pedirEmail : email !== undefined ? formulario(email) : ""}
    </div></article>${email !== undefined ? '<p class="privacidade">Confirmar aqui não altera sua assinatura do Oricse.</p>' : ""}</main></body></html>`,
    { status, headers },
  );
}

const invalida = () =>
  pagina("Link indisponível", "Use o link de descadastro da mensagem que recebeu.", 400);
const indisponivel = () =>
  pagina(
    "Tente novamente",
    "Não foi possível confirmar seu descadastro. Tente novamente pelo mesmo link.",
    503,
  );

async function verificarLink(url: URL) {
  const tokens = url.searchParams.getAll("token");
  if (url.origin!==origem || tokens.length!==1 || !/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{119}$/.test(tokens[0])) return null;
  const [{obterChaveDescadastroCrm,obterChaveLegadaDescadastroCrm},{verificarDescadastroCrm}]=await Promise.all([
    import("@/lib/oricse-crm-campanha-descadastro-cofre.server"),
    import("@/lib/oricse-crm-campanha-descadastro.server"),
  ]);
  const chave=await obterChaveDescadastroCrm().catch(()=>null);
  if(chave){
    const dados=await verificarDescadastroCrm(tokens[0],chave).catch(()=>null);
    if(dados)return dados;
  }
  // Compatibilidade com mensagens disparadas antes da chave exclusiva.
  const legado=obterChaveLegadaDescadastroCrm();
  return legado&&legado!==chave ? verificarDescadastroCrm(tokens[0],legado).catch(()=>null) : null;
}

async function dadosFormulario(request: Request) {
  if (!request.body) return new URLSearchParams();
  if (
    !/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get("content-type") ?? "")
  )
    return null;
  const tamanho = request.headers.get("content-length");
  if (tamanho !== null && Number(tamanho) > limiteCorpo) return null;
  const leitor = request.body.getReader();
  const decodificador = new TextDecoder();
  let texto = "";
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await leitor.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limiteCorpo) {
        await leitor.cancel().catch(() => {});
        return null;
      }
      texto += decodificador.decode(value, { stream: true });
    }
    return new URLSearchParams(texto + decodificador.decode());
  } catch {
    return null;
  } finally {
    leitor.releaseLock();
  }
}

const inicialPublico=()=>pagina(
  "Descadastrar de campanhas",
  "Digite o e-mail em que você recebe as campanhas do Oricse. Você vai precisar confirmar pelo seu e-mail.",
  200,undefined,true,
);
const solicitadoPublico=()=>pagina(
  "Confira seu e-mail",
  "Se esse endereço recebeu campanhas do Oricse e está apto a receber a confirmação, enviaremos um link válido por 30 minutos. Confira também a pasta de spam.",
  200,
);
const terminado=()=>pagina(
  "Descadastro confirmado",
  "Você não receberá novas campanhas comerciais do Oricse por e-mail.",
);

export async function solicitarPublico(request:Request,ctx?:{waitUntil(tarefa:Promise<unknown>):void}) {
  const url=new URL(request.url);
  if (request.method!=="POST" || url.origin!==origem || url.search || request.headers.get("origin")!==origem) return invalida();
  const campos=await dadosFormulario(request);
  if (!campos || campos.getAll("email").length!==1) return invalida();
  const publico=await import("@/lib/oricse-crm-descadastro-publico.server");
  const email=publico.normalizarEmailDescadastroPublico(campos.get("email"));
  if (!email) return pagina("Confira o e-mail","Digite um e-mail válido para continuar.",400,undefined,true);
  const processar=async()=>{
    try {
      const [{diagnosticarConfiguracaoSenderCrm},{obterChaveDescadastroCrm},{supabaseAdmin}]=await Promise.all([
        import("@/lib/oricse-crm-sender-config.server"),
        import("@/lib/oricse-crm-campanha-descadastro-cofre.server"),
        import("@/integrations/supabase/client.server"),
      ]);
      const config=diagnosticarConfiguracaoSenderCrm().config;
      const chave=await obterChaveDescadastroCrm();
      const ip=request.headers.get("cf-connecting-ip");
      if (!config || !chave || !ip || !/^[0-9a-f:.]{3,45}$/i.test(ip)) throw new Error("Confirmação indisponível.");
      const token=publico.gerarTokenDescadastroPublico();
      const [hashToken,hashOrigem]=await Promise.all([
        publico.hashTokenDescadastroPublico(token),publico.hashOrigemDescadastroPublico(chave,ip),
      ]);
      const {data,error}=await supabaseAdmin.rpc("oricse_crm_descadastro_solicitar",{
        p_email:email,p_token_hash:hashToken,p_origem_hash:hashOrigem,
      });
      if (error) throw new Error("Fila de confirmação indisponível.");
      if (data===true) await publico.enviarConfirmacaoDescadastroPublico(email,token,config.token);
    } catch {
      // Do not disclose which addresses are registered, or log their tokens or payloads.
      console.error("oricse_crm_descadastro_confirmacao_indisponivel");
    }
  };
  if (ctx) ctx.waitUntil(processar());
  else await processar();
  return solicitadoPublico();
}

const tipoLink=(url:URL)=>{
  if (url.origin!==origem) return "invalido";
  const chaves=Array.from(url.searchParams.keys());
  if (chaves.length===0) return "publico";
  if (chaves.length===1 && chaves[0]==="confirmar") return "confirmar";
  return url.searchParams.has("token") && !url.searchParams.has("confirmar") ? "pessoal" : "invalido";
};

export const Route = createFileRoute("/api/comercial/descadastrar")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url=new URL(request.url);
        const tipo=tipoLink(url);
        if (tipo==="publico") return inicialPublico();
        if (tipo==="confirmar") {
          const {tokenPublicoValido}=await import("@/lib/oricse-crm-descadastro-publico.server");
          if (!tokenPublicoValido(url.searchParams.get("confirmar")??"")) return invalida();
          return pagina("Confirme o descadastro","Confirme abaixo para parar de receber campanhas neste endereço.",200,null);
        }
        if (tipo==="invalido") return invalida();
        const dados = await verificarLink(url).catch(() => null);
        if (!dados) return invalida();
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data, error } = await supabaseAdmin.rpc(
            "oricse_crm_campanha_descadastro_contexto",
            {
              p_campanha: dados.campanha,
              p_contato: dados.contato,
            },
          );
          if (error) return indisponivel();
          const linha = Array.isArray(data) ? (data.length === 1 ? data[0] : null) : data;
          const email = linha?.email;
          if (!linha || (email !== null && (typeof email !== "string" || !email.trim() || email.length > 254))) {
            return invalida();
          }
          return pagina(
            "Descadastrar de campanhas",
            "Confirme se você não quiser receber novos e-mails comerciais do Oricse.",
            200,
            email ?? "Endereço vinculado à mensagem",
          );
        } catch {
          return indisponivel();
        }
      },
      POST: async ({ request }) => {
        const url = new URL(request.url);
        if (url.origin !== origem || request.headers.get("origin") !== origem) return invalida();
        const tipo=tipoLink(url);
        if (tipo==="publico") return solicitarPublico(request);
        if (tipo==="invalido") return invalida();
        const dados = tipo==="pessoal" ? await verificarLink(url).catch(() => null) : null;
        if (tipo==="pessoal" && !dados) return invalida();
        const campos = await dadosFormulario(request);
        if (!campos) return invalida();
        const valorMotivo = campos.get("motivo");
        const motivo = valorMotivo && Object.hasOwn(motivos, valorMotivo) ? valorMotivo : null;
        const detalhe =
          motivo === "outros"
            ? [...(campos.get("detalhe") ?? "").replaceAll("\0", "").replace(/\s+/g, " ").trim()]
                .slice(0, 300)
                .join("") || null
            : null;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          if (tipo==="confirmar") {
            const {tokenPublicoValido,hashTokenDescadastroPublico}=await import("@/lib/oricse-crm-descadastro-publico.server");
            const token=url.searchParams.get("confirmar")??"";
            if (!tokenPublicoValido(token)) return invalida();
            const {data,error}=await supabaseAdmin.rpc("oricse_crm_descadastro_confirmar",{
              p_token_hash:await hashTokenDescadastroPublico(token),p_motivo:motivo,p_detalhe:detalhe,
            });
            if (error) return indisponivel();
            return data===true?terminado():pagina("Link indisponível","O link já foi usado ou expirou. Abra a página de descadastro e peça outro link.",400);
          }
          if (!dados) return invalida();
          const { data, error } = await supabaseAdmin.rpc("oricse_crm_campanha_descadastrar_v2", {
            p_campanha: dados.campanha,
            p_contato: dados.contato,
            p_motivo: motivo,
            p_detalhe: detalhe,
          });
          if (error) return indisponivel();
          if (data !== true) return invalida();
          return terminado();
        } catch {
          return indisponivel();
        }
      },
    },
  },
});
