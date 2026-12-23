import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CampoCalendario, lerData } from "./CampoCalendario";

function Campo({ inicial, aoMudar, ...resto }: { modo?: "mes" | "dia"; inicial: string; min?: string; max?: string; aoMudar: (v: string) => void }) {
  const [v, setV] = useState(inicial);
  return <CampoCalendario {...resto} rotulo="Data" valor={v} aoMudar={(x) => { setV(x); aoMudar(x); }} />;
}
const campo = () => screen.getByLabelText("Data");

describe("CampoCalendario", () => {
  it("entende os jeitos comuns de digitar", () => {
    for (const t of ["12/2026", "122026", "dez 2026", "Dezembro/26", "12/26", "2026-12"]) expect(lerData(t, "mes")).toBe("2026-12");
    for (const t of ["05/12/2026", " 5/12/2026 ", "05122026", "5-12-26", "2026-12-5T10:00", "05/12/2026 10:30"]) expect(lerData(t, "dia")).toBe("2026-12-05");
    for (const t of ["13/2026", "abc", ""]) expect(lerData(t, "mes")).toBeNull();
    for (const t of ["31/02/2026", "março"]) expect(lerData(t, "dia")).toBeNull();
    expect(lerData("12/20", "mes", true)).toBeNull(); // ainda digitando o ano
  });

  it("mês: clicar abre o calendário, muda de ano e escolhe", () => {
    const aoMudar = vi.fn();
    render(<Campo modo="mes" inicial="2026-12" aoMudar={aoMudar} />);
    expect(campo()).toHaveValue("Dez 2026");
    fireEvent.click(campo());
    expect(screen.getByLabelText("Dezembro de 2026")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByLabelText("Ano anterior"));
    fireEvent.click(screen.getByLabelText("Março de 2025"));
    expect(aoMudar).toHaveBeenCalledExactlyOnceWith("2025-03");
    expect(campo()).toHaveValue("Mar 2025");
    expect(document.querySelector(".calendario")).toBeNull();
  });

  it("digitar vale com a data completa; errado volta ao anterior; apagar limpa", () => {
    const aoMudar = vi.fn();
    render(<Campo inicial="2026-01-05" aoMudar={aoMudar} />);
    fireEvent.change(campo(), { target: { value: "10/02/20" } });
    expect(aoMudar).not.toHaveBeenCalled();
    fireEvent.change(campo(), { target: { value: "10/02/2026" } });
    expect(aoMudar).toHaveBeenCalledExactlyOnceWith("2026-02-10");
    fireEvent.change(campo(), { target: { value: "99/99" } });
    fireEvent.blur(campo());
    expect(campo()).toHaveValue("10/02/2026");
    fireEvent.change(campo(), { target: { value: "" } });
    fireEvent.blur(campo());
    expect(aoMudar).toHaveBeenLastCalledWith("");
  });

  it("colar uma data troca o valor inteiro", () => {
    const aoMudar = vi.fn();
    render(<Campo inicial="2026-01-05" aoMudar={aoMudar} />);
    const colar = createEvent.paste(campo(), { clipboardData: { getData: () => "03/04/2026 08:00" } });
    fireEvent(campo(), colar);
    expect(colar.defaultPrevented).toBe(true);
    expect(aoMudar).toHaveBeenCalledExactlyOnceWith("2026-04-03");
  });

  it("fora de min/max não dá para escolher nem digitar", () => {
    const aoMudar = vi.fn();
    render(<Campo inicial="2026-12-23" min="2026-12-20" max="2026-12-25" aoMudar={aoMudar} />);
    fireEvent.click(campo());
    expect(screen.getByLabelText("19/12/2026")).toBeDisabled();
    expect(screen.getByLabelText("25/12/2026")).toBeEnabled();
    fireEvent.change(campo(), { target: { value: "26/12/2026" } });
    fireEvent.blur(campo());
    expect(aoMudar).not.toHaveBeenCalled();
    expect(campo()).toHaveValue("23/12/2026");
  });

  it("Esc fecha só o calendário; escolher não aciona o label nem a linha em volta", () => {
    const aoMudar = vi.fn(), linha = vi.fn(), marcar = vi.fn(), esc = vi.fn();
    document.addEventListener("keydown", esc);
    render(<div onClick={(e) => { if (!(e.target as Element).closest("input")) linha(); }}>
      <label><input type="checkbox" aria-label="feito" onChange={marcar} /><Campo inicial="2026-12-23" aoMudar={aoMudar} /></label></div>);
    fireEvent.click(campo());
    fireEvent.click(screen.getByLabelText("Próximo mês"));
    fireEvent.click(screen.getByText("Janeiro 2027"));
    fireEvent.keyDown(campo(), { key: "Escape" });
    expect(document.querySelector(".calendario")).toBeNull();
    expect(esc.mock.calls.every(([e]) => e.defaultPrevented)).toBe(true);
    fireEvent.click(campo());
    fireEvent.click(screen.getByLabelText("01/12/2026"));
    expect(aoMudar).toHaveBeenCalledExactlyOnceWith("2026-12-01");
    expect(linha).not.toHaveBeenCalled();
    expect(marcar).not.toHaveBeenCalled();
    document.removeEventListener("keydown", esc);
  });
});
