import assert from "node:assert/strict";
import test from "node:test";
import { importarAssinaturaCampanhaGmail } from "../src/lib/oricse-crm-campanha-assinatura.server.ts";

const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNsFElkYGBgYmBgYGBgAAAL0gD6X8WB1QAAAABJRU5ErkJggg==";
const gif = "R0lGODdhAgACAIEAAIEUYQAAAAAAAAAAACwAAAAAAgACAAAIBgABCAQQEAA7";
const jpeg =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzyiiivSPqz//Z";
const token = "ficticio";
const conta = "comercial@example.test";
const opcoes = { skip: typeof Reflect.get(globalThis, "HTMLRewriter") !== "function" };
const falhaFetch = () => {
  throw new Error("imagem não deveria causar acesso remoto");
};
const img = (src: string) => `<img src="${src}" onerror="alert(1)" alt="marca">`;
const imagem = (b64: string, tipo: string) =>
  new Response(
    Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
    { headers: { "Content-Type": tipo } },
  );

function simulador(
  html: string,
  origemImagem: (u: URL, init?: RequestInit) => Response = falhaFetch,
  alias = false,
) {
  const acessos: URL[] = [];
  const erros: unknown[] = [];
  const requisicao: typeof fetch = async (req, init) => {
    const u = new URL(String(req));
    const headers = new Headers(init?.headers);
    acessos.push(u);
    if (u.hostname === "gmail.googleapis.com") {
      assert.equal(headers.get("authorization"), "Bearer ficticio");
      return Response.json({
        sendAsEmail: alias ? "atendimento@oricse.com.br" : conta,
        isPrimary: true,
        verificationStatus: "accepted",
        signature: html,
      });
    }
    try {
      assert.equal(init?.redirect, "manual");
      assert.equal(init?.credentials, "omit");
      assert.equal(init?.referrerPolicy, "no-referrer");
      assert.equal(headers.has("authorization"), false);
      assert.equal(headers.has("cookie"), false);
      assert.equal(headers.has("referer"), false);
      return origemImagem(u, init);
    } catch (e) {
      erros.push(e);
      throw e;
    }
  };
  return {
    acessos,
    erros,
    importar: () => importarAssinaturaCampanhaGmail(token, conta, requisicao, alias),
  };
}

test(
  "assinatura só de imagem importa PNG, JPEG e GIF sem enviar HTML ou src à interface",
  opcoes,
  async () => {
    const s = simulador(
      img("data:image/png;base64," + png) +
        img("data:image/jpeg;base64," + jpeg) +
        img("data:image/gif;base64," + gif),
    );
    assert.deepEqual(await s.importar(), {
      tipo: "importada",
      assinatura: "",
      imagens: [
        { nome: "assinatura-1.png", tipo: "image/png", base64: png },
        { nome: "assinatura-2.jpg", tipo: "image/jpeg", base64: jpeg },
        { nome: "assinatura-3.gif", tipo: "image/gif", base64: gif },
      ],
    });
    assert.equal(s.acessos.length, 1);
  },
);

test(
  "copia imagens Google públicas da assinatura verificada, sem credencial ou fragmento",
  opcoes,
  async () => {
    const s = simulador(
      "<div>Equipe</div>" +
        "<div hidden>" +
        img("https://ci3.googleusercontent.com/mail-sig/escondido") +
        "</div>" +
        img(
          "https://ci3.googleusercontent.com/proxy/copia-publica#https://origem.example.test/privado",
        ) +
        img("https://drive.google.com/uc?export=view&amp;id=fixture_123456789") +
        img("https://lh3.googleusercontent.com/docsz/publico-ABC123?authuser=0"),
      (u) => {
        if (u.hostname === "ci3.googleusercontent.com") {
          assert.equal(u.pathname, "/proxy/copia-publica");
          assert.equal(u.hash, "");
          return imagem(png, "image/png");
        }
        if (u.hostname === "drive.usercontent.google.com") {
          assert.equal(u.pathname, "/download");
          assert.equal(u.searchParams.get("id"), "fixture_123456789");
          assert.equal(u.searchParams.get("export"), "download");
          return imagem(jpeg, "application/octet-stream");
        }
        assert.equal(u.href, "https://lh3.googleusercontent.com/docsz/publico-ABC123");
        return imagem(gif, "image/gif");
      },
      true,
    );
    const r = await s.importar();
    assert.deepEqual(r, {
      tipo: "importada",
      assinatura: "Equipe",
      imagens: [
        { nome: "assinatura-1.png", tipo: "image/png", base64: png },
        { nome: "assinatura-2.jpg", tipo: "image/jpeg", base64: jpeg },
        { nome: "assinatura-3.gif", tipo: "image/gif", base64: gif },
      ],
    });
    assert.equal(s.acessos.length, 4);
    assert.deepEqual(s.erros, []);
    assert.doesNotMatch(JSON.stringify(r), /https|src=|onerror/);
  },
);

test(
  "avisa sobre fontes omitidas sem consultar host externo, proxy falsificado ou SVG",
  opcoes,
  async () => {
    const fontes = [
      "cid:logo",
      "blob:https://mail.google.com/123",
      "data:image/svg+xml;base64,PHN2Zy8+",
      "https://ci3.googleusercontent.com.atacante.example/proxy/testar123",
      "https://ci3.googleusercontent.com:444/proxy/testar123",
      "https://ci3.googleusercontent.com@atacante.example/proxy/testar123",
      "https://mail.google.com/mail/u/0?access_token=testar",
      "https://lh3.googleusercontent.com/redirect/testar123",
      "https://drive.google.com/file/d/fixture_123456789/view?resourcekey=chave",
      "http://ci3.googleusercontent.com/proxy/testar123",
      "data:image/jpeg;base64," + png,
    ];
    const s = simulador(
      fontes.map(img).join("") +
        '<img width="1" height="1" src="https://ci3.googleusercontent.com/mail-sig/testar123">',
    );
    assert.deepEqual(await s.importar(), {
      tipo: "sem_assinatura",
      motivo: "sem_texto",
      imagensOmitidas: 12,
    });
    assert.equal(s.acessos.length, 1);
  },
);

test("omite redirecionamento, login privado e falsificação por tipo ou bytes", opcoes, async () => {
  const s = simulador(
    "<p>Equipe Oricse</p>" +
      ["redir-publico", "drive-privado", "mime-falsificado"]
        .map((id) => img("https://ci3.googleusercontent.com/mail-sig/" + id))
        .join(""),
    (u) => {
      if (u.href.endsWith("redir-publico"))
        return Response.redirect("https://nao-seguir.example.test/logo.png");
      if (u.href.endsWith("drive-privado"))
        return new Response("<form>Login Google</form>", {
          headers: { "content-type": "text/html" },
        });
      return new Response("Não é PNG", { headers: { "content-type": "image/png" } });
    },
  );
  assert.deepEqual(await s.importar(), {
    tipo: "importada",
    assinatura: "Equipe Oricse",
    imagensOmitidas: 3,
  });
  assert.equal(s.acessos.length, 4);
  assert.deepEqual(s.erros, []);
});

test("limita a três consultas de imagem e cancela resposta acima do tamanho", opcoes, async () => {
  const s = simulador(
    Array.from({ length: 8 }, (_, i) =>
      img(`https://ci3.googleusercontent.com/mail-sig/teste-imagem-${i}`),
    ).join(""),
    (u) => {
      if (u.href.endsWith("-0"))
        return new Response("a", {
          headers: { "content-type": "image/png", "content-length": "262145" },
        });
      if (u.href.endsWith("-1"))
        return new Response(new Uint8Array(262145), { headers: { "content-type": "image/png" } });
      return imagem(png, "image/png");
    },
  );
  assert.deepEqual(await s.importar(), {
    tipo: "importada",
    assinatura: "",
    imagens: [{ nome: "assinatura-1.png", tipo: "image/png", base64: png }],
    imagensOmitidas: 7,
  });
  assert.equal(s.acessos.length, 4);
  assert.deepEqual(s.erros, []);
});

test("aceita atributo data maior que texto antigo e impõe 512 KiB agregados", opcoes, async () => {
  const pequeno = atob(png);
  // Fixture de imagem com um chunk auxiliar grande antes do marcador IEND.
  const carga = "descricao\0" + "a".repeat(180 * 1024);
  const tamanho = carga.length;
  const tipoECarga = "tEXt" + carga;
  let crc = -1;
  for (let i = 0; i < tipoECarga.length; i++) {
    crc ^= tipoECarga.charCodeAt(i);
    for (let b = 0; b < 8; b++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const bin32 = (n: number) =>
    String.fromCharCode(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const grande = btoa(
    pequeno.slice(0, -12) + bin32(tamanho) + tipoECarga + bin32(~crc) + pequeno.slice(-12),
  );
  const s = simulador(img("data:image/png;base64," + grande).repeat(3));
  const r = await s.importar();
  assert.equal(r.tipo, "importada");
  if (r.tipo !== "importada") return;
  assert.equal(r.assinatura, "");
  assert.equal(r.imagens?.length, 2);
  assert.equal(r.imagensOmitidas, 1);
  assert.equal(s.acessos.length, 1);
});
