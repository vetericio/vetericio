import assert from "node:assert/strict";
import test from "node:test";
import {
  cancelarEspelhoCampanhaNoCalendarioGoogle,
  criarCalendarioCampanhasGoogle,
  ESCOPO_CALENDARIO_CAMPANHAS,
  espelharCampanhaNoCalendarioGoogle,
  NOME_CALENDARIO_CAMPANHAS,
} from "../src/lib/oricse-crm-campanha-calendar.server.ts";

const credencial = { accessToken: "token-ficticio", scope: ESCOPO_CALENDARIO_CAMPANHAS };
const calendarioId = "c_1234ab@group.calendar.google.com";
const dados = {
  calendarioId,
  campanhaId: "01234567-89ab-4def-9234-abcdef012345",
  agendadoPara: "2027-04-10T12:00:00.000Z",
};
const origem = "https://www.googleapis.com";
const pasta = "/calendar/v3/calendars/" + encodeURIComponent(calendarioId);
const calendario = {
  kind: "calendar#calendar",
  id: calendarioId,
  summary: NOME_CALENDARIO_CAMPANHAS,
  description: "Criado pelo Oricse para registrar horários de campanhas, sem dados dos contatos.",
  timeZone: "America/Sao_Paulo",
};
type Pedido = { url: URL; metodo: string; headers: Headers; body: Record<string, unknown> };

function simulador(...etapas: Array<(p: Pedido) => Response>) {
  const pedidos: Pedido[] = [];
  const erros: Error[] = [];
  const fetch: typeof globalThis.fetch = async (alvo, init) => {
    assert.equal(init?.redirect, "manual");
    const p = {
      url: new URL(String(alvo)),
      metodo: init?.method ?? "",
      headers: new Headers(init?.headers),
      body: init?.body ? JSON.parse(String(init.body)) : {},
    };
    assert.equal(p.url.origin, origem);
    assert.equal(p.headers.get("authorization"), "Bearer token-ficticio");
    const etapa = etapas[pedidos.length];
    pedidos.push(p);
    try {
      assert.ok(etapa, "Não deve chamar o Google além dos pedidos esperados");
      return etapa(p);
    } catch (erro) {
      erros.push(erro as Error);
      throw erro;
    }
  };
  return { pedidos, erros, fetch };
}

function conferirAgenda(p: Pedido) {
  assert.equal(p.metodo, "GET");
  assert.equal(p.url.pathname, pasta);
  return Response.json(calendario);
}

function eventoCriado(p: Pedido) {
  assert.equal(p.url.pathname, pasta + "/events");
  assert.equal(p.metodo, "POST");
  assert.equal(p.url.searchParams.get("sendUpdates"), "none");
  assert.deepEqual(Object.keys(p.body).sort(), [
    "end",
    "id",
    "reminders",
    "start",
    "summary",
    "transparency",
    "visibility",
  ]);
  assert.match(String(p.body.id), /^[0-9a-f]{64}$/);
  assert.notEqual(p.body.id, dados.campanhaId.replaceAll("-", ""));
  assert.equal(p.body.summary, "Campanha de e-mail agendada no Oricse");
  assert.deepEqual(p.body.reminders, { useDefault: false, overrides: [] });
  assert.equal(p.body.visibility, "private");
  assert.equal(p.body.transparency, "transparent");
  assert.deepEqual(p.body.start, { dateTime: dados.agendadoPara, timeZone: "America/Sao_Paulo" });
  assert.deepEqual(p.body.end, {
    dateTime: "2027-04-10T12:15:00.000Z",
    timeZone: "America/Sao_Paulo",
  });
  assert.match(p.url.searchParams.get("fields") ?? "", /attendees\(responseStatus\)/);
  assert.doesNotMatch(p.url.searchParams.get("fields") ?? "", /email|description|location/);
  return { ...p.body, id: String(p.body.id), status: "confirmed", etag: '"ficticio"' };
}

test("criação explícita pede uma única agenda secundária com o escopo limitado", async () => {
  const s = simulador((p) => {
    assert.equal(p.metodo, "POST");
    assert.equal(p.url.pathname, "/calendar/v3/calendars");
    assert.deepEqual(p.body, {
      summary: NOME_CALENDARIO_CAMPANHAS,
      description: calendario.description,
      timeZone: "America/Sao_Paulo",
    });
    return Response.json(calendario);
  });
  assert.deepEqual(await criarCalendarioCampanhasGoogle(credencial, s.fetch), { calendarioId });
  assert.equal(s.pedidos.length, 1);
  assert.deepEqual(s.erros, []);
  let chamadas = 0;
  await assert.rejects(
    criarCalendarioCampanhasGoogle(credencial, async () => {
      chamadas++;
      throw new Error("timeout/possível criação já aceita pelo Google");
    }),
    { codigo: "sem_confirmacao" },
  );
  assert.equal(chamadas, 1);
});

test("recusa agenda principal, outro provedor, escopo amplo e data impossível antes de chamar o Google", async () => {
  const s = simulador();
  for (const id of [
    "primary",
    "caixa@example.test",
    "../../calendars/primary",
    "agent@other.example",
  ]) {
    await assert.rejects(
      espelharCampanhaNoCalendarioGoogle(credencial, { ...dados, calendarioId: id }, s.fetch),
      {
        codigo: "entrada_invalida",
      },
    );
  }
  for (const invalido of ["2027-02-29T12:00:00Z", "2027-04-10", "2027-04-10T12:00:00-03:00"]) {
    await assert.rejects(
      espelharCampanhaNoCalendarioGoogle(credencial, { ...dados, agendadoPara: invalido }, s.fetch),
      {
        codigo: "entrada_invalida",
      },
    );
  }
  await assert.rejects(
    criarCalendarioCampanhasGoogle(
      {
        ...credencial,
        scope: ESCOPO_CALENDARIO_CAMPANHAS + " https://www.googleapis.com/auth/calendar",
      },
      s.fetch,
    ),
    { codigo: "acesso_negado" },
  );
  assert.equal(s.pedidos.length, 0);
});

test("evento contém só título genérico, horário, ID e opções sem notificações", async () => {
  const s = simulador(conferirAgenda, (p) => Response.json(eventoCriado(p)));
  const extras = {
    ...dados,
    assunto: "SIGILOSO",
    destinatario: "cliente@example.test",
    corpo: "SIGILOSO",
  };
  const r = await espelharCampanhaNoCalendarioGoogle(credencial, extras, s.fetch);
  assert.equal(r.eventoId, s.pedidos[1].body.id);
  assert.equal(r.jaExistia, false);
  assert.doesNotMatch(JSON.stringify(s.pedidos), /SIGILOSO|cliente@example/);
  assert.deepEqual(s.erros, []);
});

test("agenda com identificação divergente não recebe alterações", async () => {
  const s = simulador(() => Response.json({ ...calendario, description: "Outra agenda" }));
  await assert.rejects(espelharCampanhaNoCalendarioGoogle(credencial, dados, s.fetch), {
    codigo: "calendario_divergente",
  });
  assert.deepEqual(
    s.pedidos.map((p) => p.metodo),
    ["GET"],
  );
});

test("resposta inconclusiva ou conflito é reconciliado pelo ID, sem repetir inserção", async () => {
  for (const status of [409, 503]) {
    let esperado: ReturnType<typeof eventoCriado>;
    const s = simulador(
      conferirAgenda,
      (p) => {
        esperado = eventoCriado(p);
        return new Response(null, { status });
      },
      (p) => {
        assert.equal(p.metodo, "GET");
        assert.equal(p.url.pathname, pasta + "/events/" + esperado.id);
        const inicioComFuso = { dateTime: "2027-04-10T09:00:00-03:00" };
        return Response.json({ ...esperado, start: inicioComFuso });
      },
    );
    const r = await espelharCampanhaNoCalendarioGoogle(credencial, dados, s.fetch);
    assert.equal(r.jaExistia, true);
    assert.equal(r.eventoId, s.pedidos[1].body.id);
    assert.deepEqual(s.erros, []);
  }
});

test("desvio de redirecionamento e evento divergente nunca criam uma segunda escrita", async () => {
  const redir = simulador(
    conferirAgenda,
    () =>
      new Response(null, {
        status: 307,
        headers: { location: "https://exemplo.invalid/repassar" },
      }),
  );
  await assert.rejects(espelharCampanhaNoCalendarioGoogle(credencial, dados, redir.fetch), {
    codigo: "resposta_inesperada",
  });
  assert.equal(redir.pedidos.length, 2);
  let esperado: ReturnType<typeof eventoCriado>;
  const conflito = simulador(
    conferirAgenda,
    (p) => {
      esperado = eventoCriado(p);
      return new Response(null, { status: 409 });
    },
    () => Response.json({ ...esperado, start: { dateTime: "2027-04-10T11:00:00Z" } }),
  );
  await assert.rejects(espelharCampanhaNoCalendarioGoogle(credencial, dados, conflito.fetch), {
    codigo: "evento_divergente",
  });
  assert.deepEqual(
    conflito.pedidos.map((p) => p.metodo),
    ["GET", "POST", "GET"],
  );
});

test("cancela apenas a projeção exata e usa exclusão condicional sem notificar", async () => {
  const criar = simulador(conferirAgenda, (p) => Response.json(eventoCriado(p)));
  const espelho = await espelharCampanhaNoCalendarioGoogle(credencial, dados, criar.fetch);
  const original = eventoCriado(criar.pedidos[1]);
  const s = simulador(
    conferirAgenda,
    (p) => {
      assert.equal(p.url.pathname, pasta + "/events/" + espelho.eventoId);
      return Response.json(original);
    },
    (p) => {
      assert.equal(p.metodo, "DELETE");
      assert.equal(p.url.pathname, pasta + "/events/" + espelho.eventoId);
      assert.equal(p.headers.get("if-match"), '"ficticio"');
      assert.equal(p.url.searchParams.get("sendUpdates"), "none");
      return new Response(null, { status: 204 });
    },
  );
  assert.deepEqual(await cancelarEspelhoCampanhaNoCalendarioGoogle(credencial, dados, s.fetch), {
    eventoId: espelho.eventoId,
    jaAusente: false,
  });
  assert.deepEqual(s.erros, []);
  const entrouConvidado = simulador(conferirAgenda, () =>
    Response.json({
      ...original,
      attendees: [{ responseStatus: "needsAction" }],
    }),
  );
  await assert.rejects(
    cancelarEspelhoCampanhaNoCalendarioGoogle(credencial, dados, entrouConvidado.fetch),
    {
      codigo: "evento_divergente",
    },
  );
  assert.deepEqual(
    entrouConvidado.pedidos.map((p) => p.metodo),
    ["GET", "GET"],
  );
});
