import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AbaFinanceiro, boletosDoCliente, mesAtualBoletos, textoValorContrato } from "./AbaFinanceiro";

afterEach(() => { document.body.innerHTML = ""; });

describe("aba Financeiro da Ficha", () => {
  it("mês atual conta meses corridos no fuso local (entrada no dia 1º não volta um mês)", () => {
    const hoje = new Date(2026, 11, 22);
    expect(mesAtualBoletos("2026-12-01", hoje)).toBe(1);
    expect(mesAtualBoletos("2026-03-01", hoje)).toBe(10);
    expect(mesAtualBoletos("2025-12-31", hoje)).toBe(13);
    expect(mesAtualBoletos("", hoje)).toBeNull();
    expect(mesAtualBoletos(null, hoje)).toBeNull();
  });

  it("boletos: colunas da aba Onboarding, senão as da ongoing; '-' vira travessão", () => {
    const b = boletosDoCliente({ "43 - 1": "Pago", "2": "Atrasado", "45 - 3": "-" });
    expect(b.slice(0, 4)).toEqual(["Pago", "Atrasado", "—", "—"]);
    expect(b).toHaveLength(12);
  });

  it("valor de contrato zerado ou vazio não aparece", () => {
    expect(textoValorContrato(0)).toBeNull();
    expect(textoValorContrato("")).toBeNull();
    expect(textoValorContrato(1500)).toMatch(/R\$\s?1\.500,00/);
  });

  it("desenha os indicadores e marca o mês atual", () => {
    const hoje = new Date();
    const entrada = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-01`;
    render(<AbaFinanceiro implantacao={{
      valor_contrato: 900, data_entrada: entrada,
      dados_planilha: { "6 - Ultimo boleto": "10/12", "57 - consumo": "-", "43 - 1": "Pago" },
    }} />);
    expect(screen.getByText("10/12")).toBeTruthy();
    expect(screen.getByText("Consumo").nextElementSibling!.textContent).toBe("—");
    const atual = document.querySelector(".fin-boleto.atual")!;
    expect(atual.textContent).toContain("1º mês");
    expect(atual.textContent).toContain("Pago");
    expect(atual.textContent).toContain("atual");
  });

  it("sem cadastro mostra tudo vazio", () => {
    render(<AbaFinanceiro implantacao={null} />);
    expect(screen.getByText("Valor de contrato").nextElementSibling!.textContent).toBe("—");
    expect(document.querySelector(".fin-boleto.atual")).toBeNull();
  });
});
