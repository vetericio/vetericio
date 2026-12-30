/** Padroniza apenas rótulos institucionais herdados; não usar para identificadores ou dados de usuários. */
export function rotuloResponsavel(texto: string): string {
  return texto
    .replace(/\bportal do tutor\b/gi, (m) => m === m.toUpperCase() ? "PORTAL DO RESPONSÁVEL PELO ANIMAL" : "Portal do Responsável pelo Animal")
    .replace(/\b(tutores|tutor)\b/gi, (m) => {
      const plural = m.toLowerCase() === "tutores";
      const texto = plural ? "responsáveis pelos animais" : "responsável pelo animal";
      return m === m.toUpperCase() ? texto.toUpperCase() : m[0] === m[0].toUpperCase() ? texto[0].toUpperCase() + texto.slice(1) : texto;
    });
}
