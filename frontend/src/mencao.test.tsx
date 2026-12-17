import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { filtrarMencionaveis, idsMencionados, limparCacheMencao, limparMencoes, MenuMencao, termoMencao } from "./mencao";

const USUARIOS = [{ id: "u1", nome: "Ana Souza" }, { id: "u2", nome: "Bruno Lima" }, { id: "u3", nome: "Bruna Reis" }];

function Campo({ aoEnviar }: { aoEnviar: (ids: string[]) => void }) {
  const campo = useRef<HTMLTextAreaElement>(null);
  return (
    <form onSubmit={(e) => { e.preventDefault(); aoEnviar(idsMencionados(campo.current!)); }}>
      <div className="mention-campo">
        <textarea ref={campo} aria-label="Texto" />
        <MenuMencao campo={campo} carregarUsuarios={async () => USUARIOS} />
      </div>
    </form>
  );
}

afterEach(() => limparCacheMencao());

describe("regras da @menção", () => {
  it("termo só quando há @ antes do cursor, sem espaço", () => {
    expect(termoMencao("oi @Bru", 7)).toBe("bru");
    expect(termoMencao("oi @", 4)).toBe("");
    expect(termoMencao("oi @Bru lima", 12)).toBeNull();
    expect(termoMencao("sem arroba", 10)).toBeNull();
    expect(termoMencao("oi @Bru", 3)).toBeNull();
  });

  it("filtra por parte do nome, sem diferenciar maiúsculas, até 8", () => {
    expect(filtrarMencionaveis(USUARIOS, "brun").map((u) => u.id)).toEqual(["u2", "u3"]);
    const muitos = Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, nome: `Pessoa ${i}` }));
    expect(filtrarMencionaveis(muitos, "")).toHaveLength(8);
  });
});

describe("MenuMencao", () => {
  it("escolhe pelo teclado, guarda o id e só envia quem o texto ainda menciona", async () => {
    const aoEnviar = vi.fn();
    render(<Campo aoEnviar={aoEnviar} />);
    const campo = screen.getByRole("textbox", { name: "Texto" }) as HTMLTextAreaElement;

    fireEvent.input(campo, { target: { value: "oi @brun" } });
    expect(await screen.findByRole("button", { name: "Bruno Lima" })).toHaveClass("mention-opcao-ativa");
    fireEvent.keyDown(campo, { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: "Bruna Reis" })).toHaveClass("mention-opcao-ativa");
    // Enter escolhe e não envia o formulário.
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(campo.value).toBe("oi @Bruna Reis ");
    expect(aoEnviar).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Bruna Reis" })).toBeNull();

    fireEvent.submit(campo.closest("form")!);
    expect(aoEnviar).toHaveBeenLastCalledWith(["u3"]);

    // Apagou o @nome: não notifica ninguém.
    act(() => { campo.value = "oi"; });
    fireEvent.submit(campo.closest("form")!);
    expect(aoEnviar).toHaveBeenLastCalledWith([]);

    act(() => { campo.value = "oi @Bruna Reis "; limparMencoes(campo); });
    fireEvent.submit(campo.closest("form")!);
    expect(aoEnviar).toHaveBeenLastCalledWith([]);
  });

  it("sem ninguém que combine e sem dica, não abre", async () => {
    render(<Campo aoEnviar={vi.fn()} />);
    const campo = screen.getByRole("textbox", { name: "Texto" });
    fireEvent.input(campo, { target: { value: "@zzz" } });
    await act(async () => {});
    expect(screen.queryByRole("button")).toBeNull();
  });
});
