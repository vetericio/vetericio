import { createFileRoute } from "@tanstack/react-router";
import { clinicaComQrReceita, consultaReceitaAutorizada, formatoChaveReceita, formatoSegredoReceita, hashReceita } from "@/lib/receita-consulta";
import { hashesQrDaReceita } from "@/lib/receita-edicao";
import { PORTAL_PDF_MAX_BYTES } from "@/lib/drive-storage";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};

function indisponivel() {
  return new Response("Receita indisponível. Confira o QR ou solicite a via válida à clínica.", {
    status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
  });
}

function abrirQr() {
  const nonce = crypto.randomUUID();
  // A chave não vai na URL enviada ao servidor. O GET nunca acessa dados do prontuário.
  return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Consulta de receita | ORICSE</title>
<main><h1>Consulta de receita</h1><p id="estado">Abrindo o PDF original…</p>
<noscript>Habilite JavaScript para abrir a receita pelo QR.</noscript>
<form id="consulta" method="post" action="/receita/consulta">
<input type="hidden" name="chave" id="chave"></form></main>
<script nonce="${nonce}">
const chave = location.hash.slice(1);
if (${formatoChaveReceita.toString()}.test(chave)) {
  history.replaceState(null, "", location.pathname);
  document.getElementById("chave").value = chave;
  document.getElementById("consulta").submit();
} else {
  document.getElementById("estado").textContent = "Escaneie o QR impresso na receita.";
}
</script></html>`, {
    headers: {
      ...headers, "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  });
}

async function consultarPdf(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return indisponivel();
  const body = request.body?.getReader();
  if (!body) return indisponivel();
  let form = "";
  let bytes = 0;
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const chunk = await body.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 128) { await body.cancel(); return indisponivel(); }
      form += decoder.decode(chunk.value, { stream: true });
    }
    form += decoder.decode();
  } catch { return indisponivel(); }
  const params = new URLSearchParams(form);
  const chave = params.get("chave") ?? "";
  if (Array.from(params).length !== 1 || !formatoChaveReceita.test(chave)) return indisponivel();
  const [registroId, segredo] = chave.split(".");

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: arquivo, error: erroArquivo } = await supabaseAdmin.from("drive_arquivos")
      .select("id,clinica_id,entidade_id,drive_file_id,tamanho_bytes,mime_type,metadata")
      .eq("id", registroId)
      .eq("entidade_tipo", "animal").eq("categoria", "receitas").eq("visibilidade", "interno").maybeSingle();
    if (!clinicaComQrReceita(arquivo?.clinica_id)) return indisponivel();
    const tamanho = Number(arquivo?.tamanho_bytes);
    if (erroArquivo || !arquivo?.drive_file_id || !arquivo.entidade_id || arquivo.mime_type !== "application/pdf"
      || !Number.isSafeInteger(tamanho) || tamanho < 5 || tamanho > PORTAL_PDF_MAX_BYTES) return indisponivel();
    const metadata = arquivo.metadata as Record<string, unknown> | null;
    if (!metadata || !hashesQrDaReceita(metadata).includes(await hashReceita(segredo))) return indisponivel();
    const digest = metadata.consulta_receita_pdf_sha256;
    if (typeof digest !== "string" || !formatoSegredoReceita.test(digest)) return indisponivel();
    const { data: receita, error } = await supabaseAdmin.from("oricse_portal_receitas")
      .select("id,tutor_id,tipo")
      .eq("id", arquivo.id).eq("drive_arquivo_id", arquivo.id)
      .eq("clinica_id", arquivo.clinica_id).eq("animal_id", arquivo.entidade_id)
      .eq("visivel_tutor", true).is("excluido_em", null).maybeSingle();
    if (error || !receita || !metadata || !consultaReceitaAutorizada(metadata, receita)) return indisponivel();

    const { driveAccessToken, driveFetch } = await import("@/lib/drive-kv.server");
    const token = await driveAccessToken("https://www.googleapis.com/auth/drive.readonly");
    const pdf = await driveFetch(token, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(arquivo.drive_file_id)}?alt=media`);
    const leitor = pdf.body?.getReader();
    if (!leitor) return indisponivel();
    const original = new Uint8Array(tamanho);
    let lidos = 0;
    for (;;) {
      const parte = await leitor.read();
      if (parte.done) break;
      if (lidos + parte.value.byteLength > tamanho) { await leitor.cancel(); return indisponivel(); }
      original.set(parte.value, lidos);
      lidos += parte.value.byteLength;
    }
    if (lidos !== tamanho || new TextDecoder().decode(original.subarray(0, 5)) !== "%PDF-"
      || await hashReceita(original.buffer) !== digest) return indisponivel();
    if (typeof metadata.receita_edicao_revisao === "string") {
      const { data: atual, error: erroAtual } = await supabaseAdmin.from("drive_arquivos")
        .select("id").eq("id", arquivo.id).eq("drive_file_id", arquivo.drive_file_id)
        .eq("metadata->>receita_edicao_revisao", metadata.receita_edicao_revisao)
        .is("metadata->>consulta_receita_revogada_em", null).maybeSingle();
      if (erroAtual || !atual) return indisponivel();
    }
    return new Response(original, {
      headers: {
        ...headers, "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="receita-original.pdf"',
        "Content-Security-Policy": "frame-ancestors 'none'",
      },
    });
  } catch {
    return indisponivel();
  }
}

export const Route = createFileRoute("/receita/consulta")({
  server: { handlers: { GET: abrirQr, POST: ({ request }) => consultarPdf(request) } },
});
