/** Lê imagens que já estão no aparelho, sem fetch e sem mudar a política de rede. */
export function decodificarImagemDaAssinatura(dataUrl: string): { bytes: Uint8Array; tipo: "png" | "jpg" } {
  const match = /^data:image\/(png|jpeg|jpg);base64,([a-z\d+/]+={0,2})$/i.exec(dataUrl);
  if (!match) throw new Error("Use uma imagem PNG ou JPEG.");
  const bytes = Uint8Array.from(atob(match[2]!), letra => letra.charCodeAt(0));
  const tipo = match[1]?.toLowerCase() === "png" ? "png" : "jpg";
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
  const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (tipo === "png" ? !png : !jpg) throw new Error("O conteúdo da imagem não confere com o formato informado.");
  return { bytes, tipo };
}
