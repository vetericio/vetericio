import { calcularPublico } from "./calculos.mjs?seg=1";
const form = document.querySelector("[data-ferramenta]");
if (form instanceof HTMLFormElement) {
  const campo = (nome) => form.querySelector(`#${nome}`);
  const indicador=form.querySelector("#resultado");
  const dados=()=>Object.fromEntries(Array.from(form.querySelectorAll("[data-campo]"))
    .map(e=>[e.id,e.type==="checkbox"?(e.checked?"sim":""):e.value]));
  const nota=(text)=>{const p=document.createElement("p");p.textContent=text;return p;};
  function limparSaida() {
    indicador.replaceChildren(nota("Preencha os campos para calcular."));
    form.querySelectorAll("[aria-invalid]").forEach(el=>el.removeAttribute("aria-invalid"));
    form.querySelectorAll("[data-erro]").forEach(el=>el.textContent="");
  }
  function atualizarModo() {
    if(!campo("modo"))return;
    const m=campo("modo").value;
    campo("valor").value="";
    form.querySelector("#entrada-norep").hidden=!m;
    form.querySelector("#valor-rotulo").textContent=m==="dose"?"Dose prescrita (mcg/kg/min)":"Taxa de infusão (mL/h)";
    form.querySelector("#valor-ajuda").textContent=m==="dose"?"Digite a dose de norepinefrina base em microgramas, não em mg.":"Digite o valor em mL por hora, não em gotas por minuto.";
  }
  form.addEventListener("input",limparSaida);
  campo("modo")?.addEventListener("change",atualizarModo);
  form.addEventListener("reset",()=>{form.dispatchEvent(new CustomEvent("vitrine-acao",{detail:"limpar"}));queueMicrotask(()=>{limparSaida();atualizarModo();});});
  form.addEventListener("submit",event=>{
    event.preventDefault();limparSaida();
    const tipo=form.dataset.ferramenta;
    const r=calcularPublico(tipo,dados());
    if(!r.ok){
      const el=campo(r.campo);el?.setAttribute("aria-invalid","true");
      form.querySelector(`#${r.campo}-erro`).textContent=r.mensagem;el?.focus();return;
    }
    const valor=nota(new Intl.NumberFormat("pt-BR",tipo==="norep"?{useGrouping:false,maximumFractionDigits:6,maximumSignificantDigits:7}:{useGrouping:false,maximumFractionDigits:1}).format(r.valor)+" "+r.unidade);
    valor.className="valor";
    const detalhe=nota(r.detalhe);detalhe.className="detalhe";
    const rotulo=nota(r.rotulo);rotulo.className="rotulo";
    indicador.replaceChildren(rotulo,valor,detalhe);
    form.dispatchEvent(new CustomEvent("vitrine-acao",{detail:"calcular"}));
  });
}
