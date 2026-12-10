import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { tarefaFalsa } from "../testes/tarefa";
import { TarefaCard } from "./TarefaCard";
import { TarefaLista } from "./TarefaLista";

const HOJE = "2026-12-10";

describe("TarefaCard", () => {
  it("mostra título, pill do status, cliente, responsável, prazo e Privada", () => {
    window.irParaFicha = vi.fn();
    const t = tarefaFalsa({ data_limite: "2026-12-08", cliente_nome: "Rastro Sul", idcentral: "123", publica: false });
    const { container } = render(<TarefaCard tarefa={t} hoje={HOJE} mostrarCliente mostrarResponsavel />);
    const card = container.querySelector(".tarefa-card")!;
    expect(card.classList.contains("tarefa-st-atrasada")).toBe(true);
    expect(screen.getByText("Atrasada há 2 dias")).toHaveClass("tarefa-pill");
    expect(screen.getByText("Ana Souza")).toBeTruthy();
    expect(screen.getByText("Prazo 08/12/2026")).toBeTruthy();
    expect(screen.getByText("Privada")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Rastro Sul" }));
    expect(window.irParaFicha).toHaveBeenCalledWith("123");
    delete window.irParaFicha;
  });

  it("sem as flags não mostra cliente nem responsável; pública não diz Privada", () => {
    render(<TarefaCard tarefa={tarefaFalsa({ cliente_nome: "Rastro Sul" })} hoje={HOJE} />);
    expect(screen.queryByText("Rastro Sul")).toBeNull();
    expect(screen.queryByText("Ana Souza")).toBeNull();
    expect(screen.queryByText("Privada")).toBeNull();
  });

  it("contador de comentários só aparece quando há comentário", () => {
    const { rerender } = render(<TarefaCard tarefa={tarefaFalsa({ comentarios_qtd: 0 })} hoje={HOJE} />);
    expect(screen.queryByLabelText(/coment/)).toBeNull();
    rerender(<TarefaCard tarefa={tarefaFalsa({ comentarios_qtd: 3 })} hoje={HOJE} />);
    expect(screen.getByLabelText("3 comentários")).toHaveTextContent("3");
    rerender(<TarefaCard tarefa={tarefaFalsa({ comentarios_qtd: 1 })} hoje={HOJE} />);
    expect(screen.getByLabelText("1 comentário")).toBeTruthy();
  });

  it("checkbox chama onAlternar sem abrir a tarefa; clique no card abre", () => {
    const onAlternar = vi.fn();
    const onAbrir = vi.fn();
    render(<TarefaCard tarefa={tarefaFalsa()} hoje={HOJE} mostrarCheckbox onAlternar={onAlternar} onAbrir={onAbrir} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Concluir tarefa: Ligar para o cliente" }));
    expect(onAlternar).toHaveBeenCalledOnce();
    expect(onAbrir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ligar para o cliente" }));
    expect(onAbrir).toHaveBeenCalledOnce();
  });

  it("compacto esconde a descrição; arrastável põe o id no dataTransfer", () => {
    const { container, rerender } = render(<TarefaCard tarefa={tarefaFalsa({ descricao: "detalhe" })} hoje={HOJE} />);
    expect(screen.getByText("detalhe")).toBeTruthy();
    rerender(<TarefaCard tarefa={tarefaFalsa({ id: 7, descricao: "detalhe" })} hoje={HOJE} compacto arrastavel />);
    expect(screen.queryByText("detalhe")).toBeNull();
    const card = container.querySelector(".tarefa-card")!;
    expect(card.getAttribute("draggable")).toBe("true");
    const setData = vi.fn();
    fireEvent.dragStart(card, { dataTransfer: { setData } });
    expect(setData).toHaveBeenCalledWith("text/plain", "7");
  });
});

describe("TarefaLista", () => {
  it("estados carregando, erro e vazio", () => {
    const { rerender } = render(<TarefaLista estado={{ tipo: "carregando" }} />);
    expect(screen.getByText("Carregando...")).toBeTruthy();
    rerender(<TarefaLista estado={{ tipo: "erro", texto: "Falhou." }} />);
    expect(screen.getByRole("alert").textContent).toBe("Falhou.");
    rerender(<TarefaLista estado={{ tipo: "ok", tarefas: [] }} vazio="Nenhuma tarefa pendente." />);
    expect(screen.getByText("Nenhuma tarefa pendente.")).toBeTruthy();
  });

  it("agrupa por urgência", () => {
    render(
      <TarefaLista hoje={HOJE} agrupar estado={{
        tipo: "ok",
        tarefas: [
          tarefaFalsa({ id: 1, titulo: "A", data_limite: "2026-12-01" }),
          tarefaFalsa({ id: 2, titulo: "B", data_limite: HOJE }),
          tarefaFalsa({ id: 3, titulo: "C", data_limite: "2026-12-12" }),
        ],
      }} />,
    );
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Atrasadas 1", "Hoje 1", "Próximos 7 dias 1"]);
    expect(within(screen.getByRole("region", { name: "Hoje" })).getByText("B")).toBeTruthy();
  });
});
