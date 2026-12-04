import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { LIMITE_PEDIDO_NICO } from "./oricse-pesquisas-nico";

const auth = z.object({ accessToken: z.string().min(20).max(8192) });
const entrada = auth.extend({ pedido: z.string().trim().min(10).max(LIMITE_PEDIDO_NICO) });

export const consultarNicoPesquisa = createServerFn({ method: "POST" })
  .validator((value: unknown) => auth.parse(value))
  .handler(async ({data}) => {
    const { autorizarNicoPesquisa, chaveNicoPesquisa } = await import("./oricse-pesquisas-nico.server");
    await autorizarNicoPesquisa(data.accessToken);
    return { disponivel: Boolean(chaveNicoPesquisa()) };
  });

export const gerarPesquisaComNico = createServerFn({ method: "POST" })
  .validator((value: unknown) => entrada.parse(value))
  .handler(async ({data}) => {
    const nico = await import("./oricse-pesquisas-nico.server");
    const { admin } = await nico.autorizarNicoPesquisa(data.accessToken);
    const chave = nico.chaveNicoPesquisa();
    if (!chave) return { estado: "desligado" } as const;
    const limite = await admin.rpc("oricse_rate_limit_allow", {
      p_escopo: "pesquisas-nico-v1", p_chave: "plataforma",
      p_limite: 25, p_janela_segundos: 86400,
    });
    if (limite.error) return { estado: "falhou" } as const;
    if (limite.data !== true) return { estado: "limite" } as const;
    try {
      const pesquisa = await nico.pedirRascunhoOpenAI(chave, data.pedido);
      return { estado: "ok", pesquisa } as const;
    } catch {
      return { estado: "falhou" } as const;
    }
  });
