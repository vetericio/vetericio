export const ETAPAS = {
  novo: "Novo",
  em_contato: "Em contato",
  demonstracao: "Demonstração",
  proposta: "Proposta",
  cliente: "Cliente",
  encerrado: "Encerrado",
} as const;

export type Etapa = keyof typeof ETAPAS;
export const STATUS_EMAIL = {
  nao_enviado: "Não enviado",
  enviado: "Enviado",
  nao_respondido: "Não respondido",
  respondido: "Respondido",
} as const;
export type StatusEmail = keyof typeof STATUS_EMAIL;
export type LinhaContato = { nome: string; cidade: string | null; uf: string | null; email: string; whatsapp: string | null };
export const ESTADOS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const UFS = new Set(ESTADOS);
const texto = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
export const chave = (value: unknown) =>
  texto(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

function separarRepetidosNaLista(linhas: LinhaContato[]) {
  const novos: LinhaContato[] = [];
  const repetidosNaLista: { linha: LinhaContato; email?: LinhaContato; whatsapp?: LinhaContato }[] = [];
  const emails = new Map<string, LinhaContato>();
  const numeros = new Map<string, LinhaContato>();
  for (const linha of linhas) {
    const email = emails.get(linha.email);
    const whatsapp = linha.whatsapp ? numeros.get(linha.whatsapp) : undefined;
    if (email || whatsapp) {
      repetidosNaLista.push({ linha, email, whatsapp });
      continue;
    }
    emails.set(linha.email, linha);
    if (linha.whatsapp) numeros.set(linha.whatsapp, linha);
    novos.push(linha);
  }
  return { novos, repetidosNaLista };
}

export function lerLinhasComerciais(rows: readonly (readonly unknown[])[]) {
  const index = rows.findIndex((r, i) => i < 12 && r.some((c) => ["email", "emailcomercial"].includes(chave(c))));
  if (index < 0) throw new Error("Não encontrei a linha de cabeçalho com a coluna E-mail.");
  const header = rows[index].map(chave);
  const col = (...keys: string[]) => header.findIndex((value) => keys.includes(value));
  const nomeCol = col("nome", "estabelecimento", "nomedoestabelecimento");
  const cidadeUfCol = col("cidadeestado", "cidadeuf", "municipiouf");
  const cidadeCol = col("cidade", "municipio");
  const ufCol = col("uf", "estado");
  const emailCol = col("email", "emailcomercial");
  const whatsCol = col("whatsapp");
  const dados = rows.slice(index + 1).filter((r) => r.some((v) => texto(v)));
  if (!dados.length || dados.length > 1500) throw new Error("A planilha deve ter de 1 a 1.500 contatos.");
  const candidatos: LinhaContato[] = [];
  let invalidos = 0;
  for (const row of dados) {
    const email = texto(row[emailCol]).toLowerCase();
    const nome = texto(row[nomeCol]) || email;
    let cidade = texto(row[cidadeCol]);
    let uf = texto(row[ufCol]).toUpperCase();
    if (cidadeUfCol >= 0 || (!uf && cidade)) {
      const original = cidadeUfCol >= 0 ? texto(row[cidadeUfCol]) : cidade;
      const m = original.match(/^(.*?)\s*[\/–-]\s*([A-Za-z]{2})$/);
      cidade = m?.[1].trim() ?? original;
      uf = (m?.[2] ?? "").toUpperCase();
    }
    const telefone = texto(row[whatsCol]);
    const numero = telefone.replace(/\D/g, "");
    const whatsapp = numero.length === 10 || numero.length === 11 ? "55" + numero : numero;
    if (nome.length > 254 || cidade.length > 120 || (uf && !UFS.has(uf)) ||
        email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        (telefone && !/^55[1-9]\d{9,10}$/.test(whatsapp))) {
      invalidos++;
      continue;
    }
    candidatos.push({ nome, cidade: cidade || null, uf: uf || null, email, whatsapp: whatsapp || null });
  }
  const { novos: validos, repetidosNaLista } = separarRepetidosNaLista(candidatos);
  return { validos, invalidos, duplicados: repetidosNaLista.length, candidatos };
}


export function lerEmailsColados(value: string) {
  return lerLinhasComerciais([["E-mail"], ...value.split(/[;,\r\n]+/).map((email) => [email.trim()])]);
}

export type ContatoCadastrado = Pick<LinhaContato, "nome" | "email" | "whatsapp"> & {
  id: string;
  excluido_em: string | null;
};
type CampoDuplicado = "email" | "whatsapp";
type ConsultaDuplicado = (campo: CampoDuplicado, valores: string[]) => Promise<ContatoCadastrado[]>;

export async function conferirDuplicadosComerciais(linhas: LinhaContato[], buscar: ConsultaDuplicado) {
  const consultas: { campo: CampoDuplicado; valores: string[] }[] = [];
  for (const campo of ["email", "whatsapp"] as const) {
    const valores = [...new Set(linhas.map((linha) => linha[campo]).filter((v): v is string => !!v))];
    let grupo: string[] = [];
    let tamanho = 0;
    const fechar = () => {
      if (grupo.length) consultas.push({ campo, valores: grupo });
      grupo = [];
      tamanho = 0;
    };
    for (const valor of valores) {
      // Filtros PostgREST usam uma sintaxe de lista. Valores com caracteres
      // ambíguos são enviados em uma consulta de igualdade, nunca interpolados.
      if (!/^[a-zA-Z0-9.@_+%-]+$/.test(valor)) {
        consultas.push({ campo, valores: [valor] });
        continue;
      }
      const custo = new URLSearchParams({ v: valor }).toString().length + 8;
      if (tamanho + custo > 2600 || grupo.length >= 80) fechar();
      grupo.push(valor);
      tamanho += custo;
    }
    fechar();
  }

  const porEmail = new Map<string, ContatoCadastrado>();
  const porWhatsApp = new Map<string, ContatoCadastrado>();
  async function processarConsultas() {
    while (consultas.length) {
      const consulta = consultas.shift();
      if (!consulta) return;
      for (const contato of await buscar(consulta.campo, consulta.valores)) {
        porEmail.set(contato.email, contato);
        if (contato.whatsapp) porWhatsApp.set(contato.whatsapp, contato);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, consultas.length) }, processarConsultas));

  const candidatosNovos: LinhaContato[] = [];
  const existentes: { linha: LinhaContato; email?: ContatoCadastrado; whatsapp?: ContatoCadastrado }[] = [];
  for (const linha of linhas) {
    const email = porEmail.get(linha.email);
    const whatsapp = linha.whatsapp ? porWhatsApp.get(linha.whatsapp) : undefined;
    if (email || whatsapp) existentes.push({ linha, email, whatsapp });
    else candidatosNovos.push(linha);
  }
  // Só descarta repetições internas depois de retirar os registros existentes.
  return { ...separarRepetidosNaLista(candidatosNovos), existentes };
}
