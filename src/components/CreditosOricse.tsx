/** Assinatura institucional compartilhada pelo site, sistema e Portal do Tutor. */
export function CreditosOricse({ linkMarca = false }: { linkMarca?: boolean }) {
  return (
    <div className="text-center">
      <p className="mb-1">
        <strong className="font-bold">
          {linkMarca ? (
            <a href="https://oricse.com.br" className="underline underline-offset-2">ORICSE</a>
          ) : (
            "ORICSE"
          )}
        </strong>
      </p>
      <p>Desenvolvido por Veterício Serviços Veterinários LTDA</p>
      <p>CNPJ 67.099.538/0001-76</p>
    </div>
  );
}
