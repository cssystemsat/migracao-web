import { descartarDescricao, descricaoAlterada, estadoDescricao } from "./descricao";
import { descartarDiagnostico, diagnosticoAlterado, estadoDiagnostico } from "./diagnostico";
import { descartarObjetivos, estadoObjetivos } from "./objetivos";

// Saída da aba Implantação ou do cliente (podeSair, tela/estadoFicha.ts).
// Conferir e descartar são passos separados: a pessoa pode desistir de sair, e
// aí nenhum dos rascunhos (descrição, diagnóstico e objetivos) pode ter se perdido.

// Só vale rascunho do cliente aberto.
export function conferirSaidaImplantacao(clienteId: number | undefined) {
  const descricao = estadoDescricao();
  const diagnostico = estadoDiagnostico();
  const objetivos = estadoObjetivos();
  const daDescricao = descricao.clienteId === clienteId;
  const doDiagnostico = diagnostico.clienteId === clienteId;
  const dosObjetivos = objetivos.clienteId === clienteId;
  if (daDescricao && descricao.salvando) {
    alert("Aguarde o salvamento da descrição da implantação terminar.");
    return false;
  }
  if (doDiagnostico && diagnostico.salvando) {
    alert("Aguarde o salvamento do diagnóstico de implantação terminar.");
    return false;
  }
  if (dosObjetivos && objetivos.salvando) {
    alert("Aguarde o salvamento dos objetivos de Implantação terminar.");
    return false;
  }
  const onde = new Intl.ListFormat("pt-BR").format([
    daDescricao && descricaoAlterada() && "na descrição da implantação",
    doDiagnostico && diagnosticoAlterado() && "no diagnóstico de implantação",
    dosObjetivos && objetivos.alterado && "nos objetivos de Implantação",
  ].filter((x) => typeof x === "string"));
  return !onde || confirm(`Há alterações ${onde} que ainda não foram salvas. Descartar?`);
}

export function descartarRascunhosImplantacao() {
  descartarDescricao();
  descartarDiagnostico();
  descartarObjetivos();
}
