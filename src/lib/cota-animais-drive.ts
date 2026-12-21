export type RegistroDrive = { id: string; criadoEm: string };

/** Inclui todo o período vigente e qualquer ID já existente tocado pelo PUT. */
export function filtrarHistoricoCotaAnimaisDrive(
  animais: (RegistroDrive & { clinica_id: string })[],
  clinicaId: string,
  ids: string[],
  inicioEm: string,
): RegistroDrive[] {
  const afetados = new Set(ids);
  const inicio = Date.parse(inicioEm);
  return animais
    .filter((a) => a.clinica_id === clinicaId && (afetados.has(a.id) || Date.parse(a.criadoEm) >= inicio))
    .map(({ id, criadoEm }) => ({ id, criadoEm }));
}
