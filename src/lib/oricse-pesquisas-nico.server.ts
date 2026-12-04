import { supabaseAdmin as admin } from "@/integrations/supabase/client.server";
import { contaDemoAlvorada } from "./demo-alvorada";
import { INSTRUCOES_PESQUISA_NICO, lerRascunhoNico } from "./oricse-pesquisas-nico";
import { TIPOS_PERGUNTA } from "./oricse-pesquisas-ui";

export async function autorizarNicoPesquisa(token: string) {
  const {data: sessao, error} = await admin.auth.getUser(token);
  const user = sessao.user;
  if (error || !user || contaDemoAlvorada(user)) throw new Error("Sessão inválida.");
  const perfil = await admin.from("app_users").select("role").eq("user_id", user.id).maybeSingle();
  if (perfil.error || perfil.data?.role !== "admin") throw new Error("Apenas o Admin Geral pode gerar rascunhos.");
  return { admin };
}

// Uma chave genérica de outro módulo não ativa uma integração com cobrança.
export const chaveNicoPesquisa = () => process.env["ORICSE_PESQUISAS_OPENAI_API_KEY"]?.trim() || null;

const pergunta = {
  type: "object", additionalProperties: false,
  required: ["tipo", "titulo", "obrigatoria", "opcoes", "min", "max"],
  properties: {
    tipo: {type: "string", enum: Object.keys(TIPOS_PERGUNTA)}, titulo: {type: "string"},
    obrigatoria: {type: "boolean"}, opcoes: {type: "array", items: {type: "string"}},
    min: {type: ["integer", "null"]}, max: {type: ["integer", "null"]},
  },
};

export async function pedirRascunhoOpenAI(chave: string, pedido: string, chamar = fetch) {
  const resposta = await chamar("https://api.openai.com/v1/responses", {
    method: "POST", signal: AbortSignal.timeout(30_000),
    headers: {"Content-Type": "application/json", Authorization: `Bearer ${chave}`},
    body: JSON.stringify({
      model: "gpt-4.1-mini", store: false, max_output_tokens: 3000,
      instructions: INSTRUCOES_PESQUISA_NICO, input: pedido,
      text: {format: {type: "json_schema", name: "rascunho_pesquisa", strict: true, schema: {
        type: "object", additionalProperties: false, required: ["titulo", "descricao", "perguntas"],
        properties: {titulo: {type: "string"}, descricao: {type: "string"}, perguntas: {type: "array", items: pergunta}},
      }}},
    }),
  });
  if (!resposta.ok) throw new Error("Não foi possível gerar o rascunho.");
  const dados = await resposta.json() as {status?: string; output?: {type?: string; role?: string; content?: {type?: string; text?: string}[]}[]};
  if (dados.status !== "completed") throw new Error("Sugestão incompleta.");
  const conteudo = dados.output?.filter(x => x.type === "message" && x.role === "assistant").flatMap(x => x.content ?? []) ?? [];
  if (conteudo.some(x => x.type === "refusal")) throw new Error("Sugestão indisponível.");
  return lerRascunhoNico(conteudo.filter(x => x.type === "output_text" && typeof x.text === "string").map(x => x.text).join(""));
}
