export const ESPERA_ATUALIZACAO_MS = 30 * 60 * 1000;

type Eventos = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/**
 * A atualização de código é separada da autenticação e do acesso aos dados.
 * Uma aba que continua em uso não pode trocar de build enquanto o usuário edita.
 * Não guarda conteúdo de formulário, identidade, credenciais nem arquivos.
 */
export function criarJanelaAtualizacao(agora: () => number = Date.now) {
  let ultimaAtividade = agora();
  return {
    marcarAtividade() { ultimaAtividade = agora(); },
    podeAtualizar(visivel: boolean) {
      return visivel && agora() - ultimaAtividade >= ESPERA_ATUALIZACAO_MS;
    },
  };
}

export function observarAtividadeAtualizacao(
  documento: Eventos & { readonly visibilityState: DocumentVisibilityState },
  janela: Eventos,
  verificar: () => void,
  agora: () => number = Date.now,
) {
  const controle = criarJanelaAtualizacao(agora);
  const eventos = ["pointerdown", "keydown", "input", "change", "submit", "touchstart", "scroll"] as const;
  const atividade = () => controle.marcarAtividade();
  const voltar = () => {
    if (documento.visibilityState === "hidden") atividade();
    else verificar();
  };
  const foco = () => verificar();
  for (const evento of eventos) documento.addEventListener(evento, atividade, { capture: true });
  janela.addEventListener("blur", atividade);
  janela.addEventListener("focus", foco);
  documento.addEventListener("visibilitychange", voltar);
  return {
    podeAtualizar: () => controle.podeAtualizar(documento.visibilityState === "visible"),
    limpar() {
      for (const evento of eventos) documento.removeEventListener(evento, atividade, { capture: true });
      janela.removeEventListener("blur", atividade);
      janela.removeEventListener("focus", foco);
      documento.removeEventListener("visibilitychange", voltar);
    },
  };
}
