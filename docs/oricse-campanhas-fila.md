# Fila de campanhas comerciais

Esta migração não ativa cron, não configura o Gmail e não envia mensagens. O fluxo deve permanecer desativado até que tenham sido configurados o worker, o opt-out público validado e a assinatura Google comercial. Nenhum dado de clínica é usado.

## Administração

Use a sessão real do Admin Geral (a identidade é `auth.uid()`, não um UUID recebido do cliente). No horário de Brasília, converta a seleção de data e hora para um ISO com deslocamento explícito e salve em `horario_desejado`.

1. Salve o rascunho com dados finais, inclusive a assinatura.
2. `oricse_crm_campanha_revisar({ p_rascunho })` retorna uma linha com `assinatura_revisao` e `total`. Mostre conteúdo, data/hora e o total para confirmação explícita. A assinatura de revisão amarra o conteúdo, o horário e o público (inclusive mudanças que preservam a contagem). Se forem zero ou mais de 5.000 contatos, não há agendamento válido.
3. Após a confirmação, `oricse_crm_campanha_agendar({ p_rascunho, p_assinatura_revisao, p_total })` retorna o UUID da campanha. No caso de timeout, a mesma requisição é idempotente. Se a revisão mudou, mostre uma nova prévia para confirmação; não gere outra assinatura e agende silenciosamente.
4. `oricse_crm_campanha_listar()` devolve só campanhas do autor autenticado e totais por situação, sem destinatários, corpo ou anexos. `oricse_crm_campanha_cancelar({ p_campanha })` retorna `{ cancelada, em_envio }`. O cancelamento não retroage após a barreira de envio.

Agendar cria um retrato imutável do rascunho e dos contatos que haviam consentido. Editar o rascunho depois não altera uma aprovação existente. O mesmo rascunho não pode gerar outra campanha. A caixa comercial aprovada é congelada com o agendamento.

## Worker (somente `service_role`)

1. `oricse_crm_campanha_reservar()` retorna no máximo um trabalho de envio. Compare `remetente` com a caixa associada à credencial e valide o conteúdo antes de qualquer tentativa. O retorno contém `campanha_id, contato_id, reserva_id, reserva_expira_em, remetente, destinatario, assunto, mensagem, assinatura, anexos`, dados transitórios, nunca para logs. Monte o opt-out de acordo com o consentimento e a campanha em questão.
2. Imediatamente antes do POST para o Gmail, chame `oricse_crm_campanha_confirmar_reserva({ p_reserva })`. Somente `true` autoriza uma tentativa única, dentro da validade retornada. Em timeout ou `false`, não envie e não tente confirmar outra vez enquanto a situação for desconhecida. Essa barreira verifica campanha ativa, caixa, autor, opt-in, endereço inalterado, opt-out e limite. A reserva expira em 90 segundos e a confirmação exige pelo menos 25 segundos restantes; mantenha o timeout de envio abaixo dessa margem.
3. Persista o resultado com `oricse_crm_campanha_concluir({ p_reserva, p_resultado, p_mensagem_id, p_conversa_id, p_tentar_em_segundos })`. Em `enviado`, use os IDs do Gmail; um recibo tardio confiável pode corrigir a linha `incerto`, sem remover a pausa global. `temporario` só vale para recusa explícita de limite sem envio e com espera de 60 a 86.400 segundos (máximo 3 tentativas no total). Use `recusado` para política, autorização ou rejeição definitiva e `incerto` para qualquer tentativa cujo resultado não seja confiável. Essas situações pausam a caixa, sem reenvio ou liberação automática.
4. A confirmação consome um lugar nas janelas de 50 tentativas por hora e 300 por dia, somadas entre campanhas. Esse limite é uma proteção interna, não contorna limites, recusas, políticas ou moderação do provedor. Antes da barreira, a expiração pode devolver o trabalho à fila; depois dela, a expiração só leva a `incerto`.
5. A etiqueta é outro trabalho: `oricse_crm_campanha_reservar_marcacao()` retorna no máximo `{ reserva_id, mensagem_id, reserva_expira_em, remetente }` de um recibo persistido. Compare a caixa e cheque a validade; altere só a mensagem identificada. Grave com `oricse_crm_campanha_marcar({ p_reserva, p_marcado })`. A falha da marcação tem retentativa independente e nunca chama o envio novamente. A marcação torna-se `falhou` depois de 5 tentativas.
6. O endpoint de descadastro precisa validar seu link assinado antes de invocar `oricse_crm_campanha_descadastrar({ p_campanha, p_contato })`. A função não revela dados. Só bloqueia o contato ainda associado ao e-mail daquele envio e remove a autorização registrada. A fila valida o opt-out novamente antes de enviar.

O motor não inclui desbloqueio automático, reenvio de destinatário incerto ou integração de agenda nesta migração. Qualquer desbloqueio precisa de uma operação futura, revisada, que documente a causa e jamais recoloque registros incertos na fila. Não há operação de envio em `GET`, no endpoint de descadastro ou na agenda.
