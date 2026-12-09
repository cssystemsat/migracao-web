import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Card, EstadoCard, ItemLista, LinkCard, Metrica, SecaoCard } from "./Card";

describe("Card", () => {
  it("monta topo com título, contador, direita e ações; corpo e rodapé", () => {
    const { container } = render(
      <Card titulo="Tarefas" contador={3} direita="meta 70" acoes={<button>Nova</button>}
        rodape={<LinkCard aoClicar={() => {}}>Ver concluídas</LinkCard>}>
        <p>corpo</p>
      </Card>,
    );
    expect(screen.getByRole("region", { name: "Tarefas" })).toBeTruthy();
    expect(container.querySelector(".cartao-contador")?.textContent).toBe("3");
    expect(container.querySelector(".cartao-direita")?.textContent).toBe("meta 70");
    expect(screen.getByRole("button", { name: "Nova" })).toBeTruthy();
    expect(container.querySelector(".cartao-rodape")?.textContent).toBe("Ver concluídas");
  });

  it("sem título nem direita/ações não renderiza o topo; contador 0 aparece", () => {
    const { container, rerender } = render(<Card>x</Card>);
    expect(container.querySelector(".cartao-topo")).toBeNull();
    rerender(<Card titulo="NPS" contador={0}>x</Card>);
    expect(container.querySelector(".cartao-contador")?.textContent).toBe("0");
  });

  it("variante alerta vira classe", () => {
    const { container } = render(<Card titulo="Flag" variante="alerta">x</Card>);
    expect(container.querySelector(".cartao")?.classList.contains("cartao-alerta")).toBe(true);
  });
});

describe("peças do Card", () => {
  it("EstadoCard usa o texto padrão do tipo, ou o texto passado", () => {
    const { rerender } = render(<EstadoCard tipo="carregando" />);
    expect(screen.getByText("Carregando...")).toBeTruthy();
    rerender(<EstadoCard tipo="erro" texto="Falhou o SSX Desk." />);
    expect(screen.getByRole("alert").textContent).toBe("Falhou o SSX Desk.");
  });

  it("SecaoCard, Metrica e ItemLista clicável", () => {
    const clique = vi.fn();
    const { container } = render(
      <SecaoCard titulo="Comunicação" direita="medido em 06/12">
        <Metrica valor={940} rotulo="atualizadas" tom="bom" />
        <ItemLista titulo="Chamado 12" sub="aberto há 3 dias" aoClicar={clique} />
      </SecaoCard>,
    );
    expect(container.querySelector(".cartao-secao-titulo")?.textContent).toBe("Comunicação");
    expect(container.querySelector(".cartao-metrica-bom .cartao-metrica-valor")?.textContent).toBe("940");
    fireEvent.click(screen.getByRole("button", { name: /Chamado 12/ }));
    expect(clique).toHaveBeenCalledOnce();
  });
});
