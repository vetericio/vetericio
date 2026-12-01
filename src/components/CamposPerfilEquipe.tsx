export type DadosPessoa = {
  nomeCompleto: string;
  crmv: string;
  crmvUf: string;
  cpf: string;
  mapa: string;
  telefone: string;
  endereco: string;
};
export const pessoaVazia = (): DadosPessoa => ({
  nomeCompleto: "",
  crmv: "",
  crmvUf: "",
  cpf: "",
  mapa: "",
  telefone: "",
  endereco: "",
});
export function CamposPessoa({
  value,
  onChange,
}: {
  value: DadosPessoa;
  onChange: (valor: DadosPessoa) => void;
}) {
  const atualizar = (campo: keyof DadosPessoa, valor: string) =>
    onChange({ ...value, [campo]: valor });
  const campos: { campo: keyof DadosPessoa; rotulo: string; placeholder: string }[] = [
    { campo: "nomeCompleto", rotulo: "Nome completo *", placeholder: "Nome e sobrenome" },
    { campo: "cpf", rotulo: "CPF", placeholder: "000.000.000-00" },
    { campo: "crmv", rotulo: "CRMV (número)", placeholder: "Número do registro" },
    { campo: "crmvUf", rotulo: "CRMV (UF)", placeholder: "MG" },
    { campo: "mapa", rotulo: "Registro MAPA", placeholder: "Se aplicável" },
    { campo: "telefone", rotulo: "Telefone / WhatsApp", placeholder: "(31) 99999-9999" },
  ];
  return (
    <>
      {campos.map(({ campo, rotulo, placeholder }) => (
        <label key={campo} className="text-sm font-semibold">
          {rotulo}
          <input
            value={value[campo]}
            onChange={(e) => atualizar(campo, e.target.value)}
            placeholder={placeholder}
            maxLength={campo === "cpf" ? 14 : undefined}
            className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"
            autoComplete={campo === "nomeCompleto" ? "name" : campo === "telefone" ? "tel" : "off"}
          />
        </label>
      ))}
      <label className="text-sm font-semibold md:col-span-2">
        Endereço
        <input
          value={value.endereco}
          onChange={(e) => atualizar("endereco", e.target.value)}
          placeholder="Rua, número, complemento, bairro, cidade, UF e CEP"
          className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"
          autoComplete="street-address"
        />
      </label>
    </>
  );
}

export function limparUsuario(valor: string) {
  return valor
    .replace(/^@+/, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9._-]/g, "");
}
