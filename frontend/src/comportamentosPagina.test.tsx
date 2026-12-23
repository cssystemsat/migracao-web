import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { BarraFiltros, CampoFiltro } from "./componentes/Filtros";
import { iniciarComportamentosPagina, isoDaDataColada } from "./comportamentosPagina";

beforeAll(() => iniciarComportamentosPagina());

describe("colar data", () => {
  it("entende dd/mm/aaaa, dd-mm-aaaa e aaaa-mm-dd", () => {
    expect(isoDaDataColada(" 5/3/2026 ")).toBe("2026-03-05");
    expect(isoDaDataColada("05-03-2026")).toBe("2026-03-05");
    expect(isoDaDataColada("2026-3-5T10:00")).toBe("2026-03-05");
    expect(isoDaDataColada("março")).toBeNull();
  });

  it("colar num campo de data do React chama o onChange", () => {
    function Campo() {
      const [v, setV] = useState("");
      return <><input type="date" aria-label="data" value={v} onChange={(e) => setV(e.target.value)} /><p>valor {v}</p></>;
    }
    render(<Campo />);
    const evento = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
    evento.clipboardData = { getData: () => "31/12/2026" };
    screen.getByLabelText("data").dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
    expect(screen.getByText("valor 2026-12-31")).toBeTruthy();
  });
});

describe("barra de filtros", () => {
  function Tela() {
    const [etapa, setEtapa] = useState("");
    const [busca, setBusca] = useState("");
    return (
      <>
        <BarraFiltros>
          <CampoFiltro rotulo="Etapa">
            <select aria-label="etapa" value={etapa} onChange={(e) => setEtapa(e.target.value)}>
              <option value="">Todas</option><option value="a">A</option>
            </select>
          </CampoFiltro>
          <CampoFiltro rotulo="Busca"><input aria-label="busca" value={busca} onChange={(e) => setBusca(e.target.value)} /></CampoFiltro>
          <div className="filtros-acoes"><button type="button">Exportar</button></div>
        </BarraFiltros>
        <p>filtro [{etapa}|{busca}]</p>
      </>
    );
  }

  it("destaca o filtro ativo, mostra Limpar filtros nas ações e limpa pelo onChange da tela", () => {
    render(<Tela />);
    expect(document.querySelector(".filtros-limpar")).toBeNull();
    fireEvent.change(screen.getByLabelText("etapa"), { target: { value: "a" } });
    fireEvent.input(screen.getByLabelText("busca"), { target: { value: "x" } });
    expect(screen.getByText("filtro [a|x]")).toBeTruthy();
    expect(screen.getByLabelText("etapa").closest(".filtro")!.classList.contains("ativo")).toBe(true);
    const limpar = document.querySelector(".filtros-acoes > .filtros-limpar") as HTMLButtonElement;
    expect(limpar.classList.contains("hidden")).toBe(false);
    fireEvent.click(limpar);
    expect(screen.getByText("filtro [|]")).toBeTruthy();
    expect(screen.getByLabelText("etapa").closest(".filtro")!.classList.contains("ativo")).toBe(false);
    expect(limpar.classList.contains("hidden")).toBe(true);
  });
});
