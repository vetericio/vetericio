import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

export const consultarStatusSenderCrm = createServerFn({ method: "POST" })
  .validator((i: unknown) => z.object({ accessToken: z.string().min(20).max(4096) }).parse(i))
  .handler(async ({ data }) => {
    const { exigirAdminGmailCrm } = await import("./oricse-crm-gmail-runtime.server");
    const { diagnosticarConfiguracaoSenderCrm } = await import("./oricse-crm-sender-config.server");
    await exigirAdminGmailCrm(data.accessToken);
    setResponseHeader("Cache-Control", "no-store");
    const { configurado, pronto, pendencias, config } = diagnosticarConfiguracaoSenderCrm();
    if(!pronto||!config)return { configurado, pronto:false, pendencias };
    const { criarClienteSender } = await import("./oricse-crm-sender-api.server");
    try {
      await criarClienteSender(config.token).verificarToken();
      return { configurado, pronto:true, pendencias };
    } catch {
      return { configurado, pronto:false, pendencias:["A conta Sender não confirmou a conexão. Confira a chave no Worker."] };
    }
  });
