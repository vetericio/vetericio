// Somente dados transitórios explicitamente selecionados pelos formulários.
// Nenhum acesso a armazenamento do navegador, rede ou estado financeiro.
type Escopo = { usuarioId: string; clinicaId: string; rota: string; entidade: string };
type Entrada = { conteudo: string; venceEm: number };
const DURACAO_MS = 4 * 60 * 60 * 1000;
const MAX_RASCUNHOS = 24;
const MAX_CARACTERES = 256_000;

export function criarMemoriaRascunhos(agora: () => number = Date.now) {
  const entradas = new Map<string, Entrada>();
  let titular = "";
  let geracao = 0;
  function limpar() {
    entradas.clear();
    geracao += 1;
  }
  function definirTitular(usuarioId: string) {
    if (usuarioId !== titular) {
      limpar();
      titular = usuarioId;
    }
  }
  function abrir<T>(escopo: Escopo) {
    if (!titular || escopo.usuarioId !== titular || !escopo.clinicaId || !escopo.rota || !escopo.entidade) return null;
    const chave = JSON.stringify([escopo.usuarioId, escopo.clinicaId, escopo.rota, escopo.entidade]);
    const emitida = geracao;
    const valido = () => emitida === geracao && titular === escopo.usuarioId;
    return {
      valido,
      ler(): T | null {
        if (!valido()) return null;
        const entrada = entradas.get(chave);
        if (!entrada || entrada.venceEm <= agora()) {
          entradas.delete(chave);
          return null;
        }
        try { return JSON.parse(entrada.conteudo) as T; } catch { entradas.delete(chave); return null; }
      },
      guardar(valor: T): boolean {
        if (!valido()) return false;
        const conteudo = JSON.stringify(valor);
        if (!conteudo || conteudo.length > MAX_CARACTERES) return false;
        const instante = agora();
        for (const [k, entrada] of entradas) if (entrada.venceEm <= instante) entradas.delete(k);
        entradas.delete(chave);
        while (entradas.size >= MAX_RASCUNHOS) {
          const primeira = entradas.keys().next().value;
          if (primeira === undefined) break;
          entradas.delete(primeira);
        }
        entradas.set(chave, { conteudo, venceEm: instante + DURACAO_MS });
        return true;
      },
      descartar() {
        if (valido()) entradas.delete(chave);
      },
    };
  }
  return { definirTitular, abrir, limpar };
}

const memoria = criarMemoriaRascunhos();
export function definirTitularRascunhos(usuarioId: string) {
  if (typeof window !== "undefined") memoria.definirTitular(usuarioId);
}
export function limparRascunhosNavegacao() {
  if (typeof window !== "undefined") memoria.limpar();
}
export function abrirRascunhoNavegacao<T>(escopo: Escopo) {
  return typeof window !== "undefined" ? memoria.abrir<T>(escopo) : null;
}

// Dados derivados de um registro/modelo só voltam se a origem autorizada não mudou.
export function lerRascunhoDaOrigem<T extends { origem: string }>(
  memoria: { ler(): T | null; descartar(): void }, origem: string,
): T | null {
  const anterior = memoria.ler();
  if (!anterior) return null;
  if (anterior.origem === origem) return anterior;
  memoria.descartar();
  return null;
}
