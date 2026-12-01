import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { cpfValido } from "@/lib/cpf";

const contexto = z.object({ accessToken: z.string().min(20), clinicaId: z.string().uuid() });
const alvo = contexto.extend({ userId: z.string().uuid() });
const cargo = z.enum(["rt", "veterinario", "auxiliar_estagiario", "recepcao"]);
const pessoa = z.object({
  nomeCompleto: z.string().trim().min(3).max(180),
  crmv: z.string().trim().max(40),
  crmvUf: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z]{2})?$/),
  cpf: z.string().trim().max(18),
  mapa: z.string().trim().max(70),
  telefone: z.string().trim().max(30),
  endereco: z.string().trim().max(350),
});
const cadastro = { email: z.string().trim().toLowerCase().email().max(180), papel: cargo, pessoa };
const novo = contexto.extend({
  ...cadastro,
  username: z.string().regex(/^[a-z0-9._-]{3,40}$/),
  password: z
    .string()
    .min(6)
    .max(72)
    .regex(/[a-z]/)
    .regex(/[A-Z]/)
    .regex(/\d/)
    .regex(/[^A-Za-z0-9]/),
});
const edicao = alvo.extend(cadastro);

function dadosPessoa(p: z.infer<typeof pessoa>) {
  const cpf = p.cpf.replace(/\D/g, "");
  if (p.cpf && !cpfValido(cpf)) throw new Error("CPF inválido.");
  return {
    nome_completo: p.nomeCompleto,
    crmv: p.crmv || null,
    crmv_uf: p.crmvUf || null,
    cpf: cpf || null,
    mapa: p.mapa || null,
    telefone: p.telefone || null,
    endereco: p.endereco || null,
  };
}

async function verificar(d: z.infer<typeof contexto>) {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await admin.auth.getUser(d.accessToken);
  if (error || !data.user) throw new Error("Sessão expirada. Entre novamente.");
  const ator = data.user.id;
  const [perfil, vinculo, clinica] = await Promise.all([
    admin.from("app_users").select("role").eq("user_id", ator).maybeSingle(),
    admin
      .from("clinica_usuarios")
      .select("papel,ativo")
      .eq("user_id", ator)
      .eq("clinica_id", d.clinicaId)
      .maybeSingle(),
    admin
      .from("clinicas")
      .select("id,nome")
      .eq("id", d.clinicaId)
      .eq("status", "ativa")
      .is("excluido_em", null)
      .maybeSingle(),
  ]);
  const global = perfil.data?.role === "admin";
  if (
    perfil.error ||
    vinculo.error ||
    clinica.error ||
    !clinica.data ||
    (!global && !(vinculo.data?.ativo && vinculo.data.papel === "rt"))
  ) {
    throw new Error("Apenas o RT desta clínica e o Admin da plataforma podem gerenciar os perfis.");
  }
  return { admin, ator, global, clinica: clinica.data };
}
class GravacaoRecusada extends Error {}

type Ctx = Awaited<ReturnType<typeof verificar>>;
async function cota(ctx: Ctx) {
  const [limite, ativos] = await Promise.all([
    (ctx.admin.rpc as any)("oricse_cota_perfis_clinica", { p_clinica_id: ctx.clinica.id }),
    ctx.admin
      .from("clinica_usuarios")
      .select("user_id", { count: "exact", head: true })
      .eq("clinica_id", ctx.clinica.id)
      .eq("ativo", true),
  ]);
  const max = limite.data?.limite;
  const ilimitado = limite.data?.ilimitado;
  if (
    limite.error ||
    typeof ilimitado !== "boolean" ||
    (!ilimitado && (!Number.isSafeInteger(max) || max < 1)) ||
    ativos.error ||
    ativos.count === null
  )
    throw new Error("Não foi possível consultar o limite do plano.");
  return { limite: ilimitado ? null : Number(max), ativos: ativos.count };
}
async function consultarAlvo(ctx: Ctx, userId: string) {
  const [v, p, outros] = await Promise.all([
    ctx.admin
      .from("clinica_usuarios")
      .select("papel,ativo")
      .eq("clinica_id", ctx.clinica.id)
      .eq("user_id", userId)
      .eq("ativo", true)
      .maybeSingle(),
    ctx.admin.from("app_users").select("username,email,role").eq("user_id", userId).maybeSingle(),
    ctx.admin
      .from("clinica_usuarios")
      .select("user_id", { count: "exact", head: true })
      .eq("user_id", userId)
      .neq("clinica_id", ctx.clinica.id),
  ]);
  if (
    v.error ||
    p.error ||
    outros.error ||
    !v.data ||
    !p.data ||
    p.data.role === "admin" ||
    (outros.count ?? 1) > 0 ||
    (!ctx.global && v.data.papel === "rt" && userId !== ctx.ator)
  )
    throw new Error("Este cadastro só pode ser ajustado pelo Admin da plataforma.");
  return { papel: v.data.papel, email: p.data.email || "", username: p.data.username || "" };
}
async function gravar(
  ctx: Ctx,
  id: string,
  acao: "criar" | "editar" | "excluir",
  dados?: {
    papel: string;
    email: string;
    username?: string;
    pessoa: ReturnType<typeof dadosPessoa>;
  },
) {
  // Tipo da RPC incorporado após a migração na geração de tipos do projeto.
  const { error } = await (ctx.admin.rpc as any)("oricse_perfis_equipe_gravar", {
    p_clinica: ctx.clinica.id,
    p_ator: ctx.ator,
    p_usuario: id,
    p_acao: acao,
    p_papel: dados?.papel ?? null,
    p_login: dados?.username ?? null,
    p_email: dados?.email ?? null,
    p_pessoa: dados?.pessoa ?? null,
  });
  if (error) {
    if (error.code === "23505") throw new GravacaoRecusada("Este @usuário já está em uso.");
    if (error.code === "42501" || (error.code === "23514" && /limite/i.test(error.message)))
      throw new GravacaoRecusada(error.message);
    if (/^(22|23|42)[A-Z0-9]{3}$/.test(error.code))
      throw new GravacaoRecusada("Não foi possível salvar o perfil. Tente novamente.");
    throw new Error("Não foi possível salvar o perfil. Tente novamente.");
  }
}

export const listarPerfisEquipe = createServerFn({ method: "POST" })
  .validator((input: unknown) => contexto.parse(input))
  .handler(async ({ data }) => {
    const ctx = await verificar(data);
    const limites = await cota(ctx);
    const rows: Array<{ user_id: string; papel: string }> = [];
    for (let i = 0; ; i += 500) {
      const v = await ctx.admin
        .from("clinica_usuarios")
        .select("user_id,papel")
        .eq("clinica_id", ctx.clinica.id)
        .eq("ativo", true)
        .order("created_at")
        .order("user_id")
        .range(i, i + 499);
      if (v.error) throw new Error("Não foi possível carregar a equipe.");
      rows.push(...(v.data || []));
      if ((v.data || []).length < 500) break;
    }
    const perfis = new Map<
      string,
      { username: string | null; email: string | null; role: string }
    >();
    for (let i = 0; i < rows.length; i += 100) {
      const { data: p, error } = await ctx.admin
        .from("app_users")
        .select("user_id,username,email,role")
        .in(
          "user_id",
          rows.slice(i, i + 100).map((x) => x.user_id),
        );
      if (error) throw new Error("Não foi possível carregar os usuários da equipe.");
      for (const item of p || []) perfis.set(item.user_id, item);
    }
    return {
      ...limites,
      global: ctx.global,
      equipe: rows.map((r) => {
        const p = perfis.get(r.user_id);
        return {
          id: r.user_id,
          papel: r.papel,
          username: p?.username || "",
          email: p?.email || "",
          protegido: !p || p.role === "admin",
          proprio: r.user_id === ctx.ator,
        };
      }),
    };
  });

export const lerPerfilEquipe = createServerFn({ method: "POST" })
  .validator((input: unknown) => alvo.parse(input))
  .handler(async ({ data }) => {
    const ctx = await verificar(data),
      perfil = await consultarAlvo(ctx, data.userId);
    const { data: p, error } = await ctx.admin
      .from("oricse_pessoas")
      .select("nome_completo,crmv,crmv_uf,cpf,mapa,telefone,endereco")
      .eq("user_id", data.userId)
      .maybeSingle();
    if (error) throw new Error("Não foi possível carregar o cadastro.");
    return {
      ...perfil,
      pessoa: {
        nomeCompleto: p?.nome_completo || "",
        crmv: p?.crmv || "",
        crmvUf: p?.crmv_uf || "",
        cpf: p?.cpf || "",
        mapa: p?.mapa || "",
        telefone: p?.telefone || "",
        endereco: p?.endereco || "",
      },
    };
  });

export const criarPerfilEquipe = createServerFn({ method: "POST" })
  .validator((i: unknown) => novo.parse(i))
  .handler(async ({ data }) => {
    const ctx = await verificar(data),
      pessoa = dadosPessoa(data.pessoa);
    if (data.papel === "rt" && !ctx.global)
      throw new Error("Apenas o Admin da plataforma pode nomear outro RT.");
    const { limite, ativos } = await cota(ctx);
    if (limite !== null && ativos >= limite)
      throw new Error("O limite de perfis do plano foi atingido.");
    const { data: auth, error } = await ctx.admin.auth.admin.createUser({
      email: `${data.username}@vetericio.local`,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        username: data.username,
        contact_email: data.email,
        clinica_id: data.clinicaId,
        papel: data.papel,
      },
    });
    if (error || !auth.user) {
      if (error?.code === "email_exists" || error?.code === "user_already_exists")
        throw new Error("Este @usuário já está em uso.");
      throw new Error("Não foi possível criar o acesso. Confira os dados e tente novamente.");
    }
    try {
      await gravar(ctx, auth.user.id, "criar", { ...data, pessoa });
    } catch (e) {
      // Só compensa a conta recém-criada quando o banco confirmou que não gravou.
      // Em falha de comunicação pode ter havido commit, então não remove nada.
      if (e instanceof GravacaoRecusada) {
        const resultado = await ctx.admin
          .from("clinica_usuarios")
          .select("user_id", { count: "exact", head: true })
          .eq("user_id", auth.user.id);
        if (!resultado.error && resultado.count === 0)
          await ctx.admin.auth.admin.deleteUser(auth.user.id);
      }
      throw e;
    }
    return { ok: true };
  });
export const editarPerfilEquipe = createServerFn({ method: "POST" })
  .validator((i: unknown) => edicao.parse(i))
  .handler(async ({ data }) => {
    const ctx = await verificar(data);
    await consultarAlvo(ctx, data.userId);
    await gravar(ctx, data.userId, "editar", { ...data, pessoa: dadosPessoa(data.pessoa) });
    return { ok: true };
  });
export const excluirPerfilEquipe = createServerFn({ method: "POST" })
  .validator((i: unknown) => alvo.parse(i))
  .handler(async ({ data }) => {
    const ctx = await verificar(data);
    await gravar(ctx, data.userId, "excluir");
    return { ok: true };
  });
