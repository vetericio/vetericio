export const STATUS_WHATSAPP = { nao_enviado: "Não enviado", enviado: "Enviado" } as const;
export type StatusWhatsApp = keyof typeof STATUS_WHATSAPP;
export const MENSAGEM_ORICSE_WHATSAPP = "Olá! Aqui é da equipe do Oricse. Nosso sistema ajuda clínicas veterinárias a organizar agenda e prontuários num só lugar. Quer ver como funciona? Peça uma demonstração: https://oricse.com.br/demonstracao";
export function linkWhatsAppComercial(numero: string | null, mensagem: string, autorizou: boolean, naoContatar: boolean) {
  const texto = mensagem.trim();
  if (naoContatar || !autorizou || !numero || !/^55[1-9]\d{9,10}$/.test(numero) || !texto || texto.length > 800) {
    return null;
  }
  const url = new URL(`https://wa.me/${numero}`);
  url.searchParams.set("text",texto);
  return url.toString();
}
