import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { BarraFiltros, BuscaFiltro, CampoFiltro, SelectFiltro, SwitchFiltro } from "./Filtros";
import { Combobox } from "./Combobox";
import { PeriodoFiltro } from "./PeriodoFiltro";

const VAZIO = { busca: "", csm: "", so: false, atalho: "ano", pessoa: "" };

// Estado calculado a partir do atual (não funcional), o caso mais frágil do
// "Limpar filtros": cada filtro limpa por cima do que o anterior deixou.
function Tela() {
  const [f, setF] = useState(VAZIO);
  const mudar = (p: Partial<typeof VAZIO>) => setF({ ...f, ...p });
  return (
    <>
      <BarraFiltros acoes={<button type="button">Novo</button>}>
        <BuscaFiltro rotulo="Buscar" valor={f.busca} aoMudar={(busca) => mudar({ busca })} placeholder="Nome" />
        <SelectFiltro rotulo="CSM" valor={f.csm} aoMudar={(csm) => mudar({ csm })} placeholder="Todos"
          opcoes={[{ valor: "ana", rotulo: "Ana (12)" }, { grupo: "Outros", opcoes: ["Bia"] }]} />
        <SwitchFiltro rotulo="Acompanhamento" texto="Só minhas" ligado={f.so} aoMudar={(so) => mudar({ so })} />
        <PeriodoFiltro valor={f.atalho} padrao="ano" textoAtivo="Tudo" aoMudar={(atalho) => mudar({ atalho })}
          atalhos={[{ valor: "ano", rotulo: "Esse ano" }, { valor: "tudo", rotulo: "Tudo" }]} />
        <CampoFiltro rotulo="Pessoa" ativo={f.pessoa || null} aoLimpar={() => mudar({ pessoa: "" })}>
          <Combobox opcoes={[{ valor: "u1", rotulo: "Bruno" }]} valor={f.pessoa} placeholder="Digite" aoMudar={(pessoa) => mudar({ pessoa })} />
        </CampoFiltro>
      </BarraFiltros>
      <output>{JSON.stringify(f)}</output>
    </>
  );
}
const estado = () => JSON.parse(document.querySelector("output")!.textContent!);

describe("BarraFiltros", () => {
  it("sem filtro: sem contador, sem chips e Limpar desabilitado", () => {
    render(<Tela />);
    expect(screen.queryByText(/filtros? ativos?/)).toBeNull();
    expect(screen.queryByRole("group", { name: "Filtros ativos" })).toBeNull();
    expect(screen.getByRole("button", { name: "Limpar filtros" })).toBeDisabled();
  });

  it("conta os ativos, mostra um chip por filtro e tira um de cada vez", () => {
    render(<Tela />);
    fireEvent.change(screen.getByLabelText("CSM"), { target: { value: "ana" } });
    expect(screen.getByText("1 filtro ativo")).toBeInTheDocument();
    expect(screen.getByLabelText("CSM").closest(".filtro")).toHaveClass("ativo");
    fireEvent.click(screen.getByLabelText("Só minhas"));
    expect(screen.getByText("2 filtros ativos")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro CSM: Ana" }));
    expect(estado()).toEqual({ ...VAZIO, so: true });
    expect(within(screen.getByRole("group", { name: "Filtros ativos" })).getAllByRole("button")).toHaveLength(1);
  });

  it("Limpar filtros volta tudo ao padrão de uma vez, inclusive o texto do combobox", () => {
    render(<Tela />);
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText("CSM"), { target: { value: "Bia" } });
    fireEvent.change(screen.getByLabelText("Período"), { target: { value: "tudo" } });
    fireEvent.change(screen.getByPlaceholderText("Digite"), { target: { value: "Bruno" } });
    expect(estado().pessoa).toBe("u1");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(estado()).toEqual(VAZIO);
    expect(screen.getByPlaceholderText("Digite")).toHaveValue("");
    expect(screen.queryByRole("group", { name: "Filtros ativos" })).toBeNull();
  });

  it("digitar no combobox um texto que não é opção não apaga o que foi digitado", () => {
    render(<Tela />);
    const campo = screen.getByPlaceholderText("Digite");
    fireEvent.change(campo, { target: { value: "Bruno" } });
    fireEvent.change(campo, { target: { value: "Brun" } });
    expect(campo).toHaveValue("Brun");
    expect(estado().pessoa).toBe("");
  });
});

describe("BuscaFiltro", () => {
  it('"/" foca a busca; × limpa e devolve o foco', () => {
    render(<Tela />);
    const busca = screen.getByLabelText("Buscar");
    fireEvent.keyDown(document.body, { key: "/" });
    expect(busca).toHaveFocus();
    fireEvent.change(busca, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(estado().busca).toBe("");
    expect(busca).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Limpar busca" })).toBeNull();
  });

  it('"/" digitado em outro campo ou com um modal aberto não rouba o foco', () => {
    render(<><Tela /><textarea aria-label="nota" /></>);
    screen.getByLabelText("nota").focus();
    fireEvent.keyDown(screen.getByLabelText("nota"), { key: "/" });
    expect(screen.getByLabelText("nota")).toHaveFocus();
    screen.getByLabelText("nota").blur();
    const modal = document.body.appendChild(document.createElement("div"));
    modal.className = "overlay";
    fireEvent.keyDown(document.body, { key: "/" });
    expect(screen.getByLabelText("Buscar")).not.toHaveFocus();
    modal.remove();
  });
});
