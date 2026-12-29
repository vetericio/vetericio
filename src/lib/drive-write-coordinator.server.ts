/**
 * Cloudflare Durable Object: single writer for all ORICSE Drive mutations.
 * Only coordination is held here. Clinical/financial records live exclusively
 * in the Google Drive files managed by the persistence functions.
 *
 * The classic fetch interface avoids client-side bundler imports of
 * cloudflare:workers and is available exclusively through a Worker binding.
 */
import { executarDriveDbInterno } from "@/lib/drive-db.functions";
import { salvarEstadoOricseInterno } from "@/lib/oricse-storage.functions";
import { SerialWriteQueue } from "@/lib/serial-write-queue";

export class OricseWriteCoordinator {
  private readonly writes = new SerialWriteQueue();
  private lastCommitMs = 0;

  async fetch(request: Request): Promise<Response> {
    if(request.method !== "POST" || new URL(request.url).pathname !== "/write") {
      return new Response("Not found", { status: 404 });
    }
    const payload = await request.json() as { kind?: string; input?: unknown };
    const result = await this.writes.run(async () => {
      try {
        if(payload.kind === "state") {
          return await salvarEstadoOricseInterno(payload.input as never);
        }
        if(payload.kind === "a1-retencao") {
          // Caminho interno do cron, sem identificador fornecido por cliente.
          const titular=process.env.ORICSE_A1_PILOT_USER_ID;
          if(process.env.ORICSE_A1_VAULT_ENABLED!=="true"||!titular||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(titular))return {excluido:false};
          const {excluirCofreVencido}=await import("@/lib/icp-brasil-cofre.server");
          return await excluirCofreVencido(titular);
        }
        if(payload.kind === "a1") {
          const { executarA1CofreInterno } = await import("@/lib/documento-clinico.functions");
          return await executarA1CofreInterno(payload.input);
        }
        if(payload.kind === "db") {
          this.lastCommitMs = Math.max(Date.now(), this.lastCommitMs + 1);
          return await executarDriveDbInterno(payload.input as never, true, new Date(this.lastCommitMs).toISOString());
        }
        throw new Error("Operação de coordenação inválida.");
      } catch (error: any) {
        return {
          data: null,
          error: {
            code: error?.code || "DRIVE_DB",
            message: error?.message || "Falha ao gravar no Google Drive.",
            field: error?.field,
            recordId: error?.recordId,
          },
          count: null,
        };
      }
    });
    return Response.json(result);
  }
}
