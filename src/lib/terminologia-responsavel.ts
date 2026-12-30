/** Padroniza apenas rótulos institucionais herdados; não usar para identificadores ou dados de usuários. */
export function rotuloResponsavel(texto: string): string {
  return texto
    .replace(/\b(portal\s+do\s+(?:tutor|responsável pelo animal)|tutores|tutor)\b/gi, (m) => {
      if (/^portal\s+do\s+/i.test(m)) return m === m.toUpperCase() ? "PORTAL DO TUTOR" : "Portal do Tutor";
      const plural = m.toLowerCase() === "tutores";
      const texto = plural ? "responsáveis pelos animais" : "responsável pelo animal";
      return m === m.toUpperCase() ? texto.toUpperCase() : m[0] === m[0].toUpperCase() ? texto[0].toUpperCase() + texto.slice(1) : texto;
    });
}
