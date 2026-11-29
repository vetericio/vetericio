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
  const validos: LinhaContato[] = [];
  let invalidos = 0;
  let duplicados = 0;
  const emails = new Set<string>();
  const numeros = new Set<string>();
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
    if (emails.has(email) || (whatsapp && numeros.has(whatsapp))) {
      duplicados++;
      continue;
    }
    emails.add(email);
    if (whatsapp) numeros.add(whatsapp);
    validos.push({ nome, cidade: cidade || null, uf: uf || null, email, whatsapp: whatsapp || null });
  }
  return { validos, invalidos, duplicados };
}


export function lerEmailsColados(value: string) {
  return lerLinhasComerciais([["E-mail"], ...value.split(/[;,\r\n]+/).map((email) => [email.trim()])]);
}
