import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QUEBRA_STRING_CAMPOS, QUEBRA_STRING_PERFIS, quebrarString } from "./motor";
import { QuebraString, nivelBateria, tomDoValor } from "./QuebraString";

// GT06 0x12 (localização) com CRC-ITU válido; latitude nos bytes 11–14.
const LOC_GT06 = "78781F120B081D112E10CF027AC7EB0C46586E00140001CC00287D001F7100025CE30D0A";
const LOGIN_TELTONIKA = "000F333536333037303432343431303133";

describe("motor do Quebra-String", () => {
  it("detecta GT06 e decodifica a localização com a faixa de bytes", () => {
    const r = quebrarString(LOC_GT06);
    expect(r.perfil).toBe("GT06");
    expect(r.aviso).toBe("");
    expect(r.bytes).toHaveLength(36);
    expect(r.campos.tipoPacote).toMatchObject({ final: "Localização (GPS + LBS)", inicioByte: 3, fimByte: 4 });
    expect(r.campos.data?.final).toBe("29/08/2011");
    expect(r.campos.hora?.final).toBe("14:46:16");
    expect(r.campos.latitude).toMatchObject({ bruto: "027AC7EB", final: "23,111668", inicioByte: 11, fimByte: 15 });
  });

  it("login Teltonika, protocolo forçado e entrada inválida", () => {
    const tel = quebrarString(LOGIN_TELTONIKA);
    expect(tel.perfil).toBe("TELTONIKA");
    expect(tel.campos.idImei?.final).toBe("356307042441013");
    expect(quebrarString(LOC_GT06, "x3tech").perfil).toBe("X3TECH");
    expect(quebrarString("ZZZ").aviso).toMatch(/^Entrada inválida: use hex em número par de dígitos/);
    expect(quebrarString("   ").aviso).toBe("");
  });

  it("todo campo dos perfis existe no esquema", () => {
    const chaves = new Set(QUEBRA_STRING_CAMPOS.map((c) => c.chave));
    for (const lista of Object.values(QUEBRA_STRING_PERFIS)) for (const c of lista) expect(chaves.has(c)).toBe(true);
  });

  it("cor do badge e nível da bateria", () => {
    expect(tomDoValor("ignicao", "Ligada")).toBe("ok");
    expect(tomDoValor("alarme", "SOS")).toBe("perigo");
    expect(tomDoValor("velocidade", "10 km/h")).toBeNull();
    expect(nivelBateria("75%")).toBe(75);
    expect(nivelBateria("Média")).toBe(67);
    expect(nivelBateria("12,5 V")).toBeNull();
  });
});

describe("Quebra-String (tela)", () => {
  const campo = () => screen.getByLabelText("String Bruta (RAW)");
  const quebrar = (texto: string) => {
    fireEvent.change(campo(), { target: { value: texto } });
    fireEvent.click(screen.getByRole("button", { name: "Quebrar string" }));
  };
  const linha = (rotulo: string) => screen.getByText(rotulo).closest("tr")!;

  it("botões desligados sem texto; quebra, mostra o protocolo detectado, a tabela e o mapa", () => {
    render(<QuebraString />);
    expect((screen.getByRole("button", { name: "Quebrar string" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Limpar" }) as HTMLButtonElement).disabled).toBe(true);
    quebrar(LOC_GT06);
    expect(screen.getByText("✨ Auto: Padrão GT06")).toBeTruthy();
    expect(screen.getByText("Tokens Extraídos")).toBeTruthy();
    expect(within(linha("Latitude")).getByText("23,111668")).toBeTruthy();
    expect(linha("Ignição").className).toContain("qs-linha-vazia");
    expect(screen.getByRole("link", { name: "📍 Ver posição no mapa ↗" }).getAttribute("href"))
      .toBe("https://www.google.com/maps?q=23.111668,114.409306");
  });

  it("clicar num byte destaca a linha; clicar na linha de novo limpa; hover acende os bytes", () => {
    const { container } = render(<QuebraString />);
    quebrar(LOC_GT06);
    const byte = (i: number) => container.querySelector(`[data-byte-index="${i}"]`)!;
    fireEvent.click(byte(12));
    expect(linha("Latitude").className).toContain("qs-linha-selecionada");
    expect([11, 12, 13, 14].every((i) => byte(i).classList.contains("sel"))).toBe(true);
    expect(byte(15).classList.contains("sel")).toBe(false);
    fireEvent.click(linha("Latitude"));
    expect(linha("Latitude").className).not.toContain("qs-linha-selecionada");
    expect(byte(12).classList.contains("sel")).toBe(false);

    fireEvent.mouseEnter(within(linha("Data")).getByText("0B081D"));
    expect([4, 5, 6].every((i) => byte(i).classList.contains("hl"))).toBe(true);
    fireEvent.mouseLeave(within(linha("Data")).getByText("0B081D"));
    expect(byte(4).classList.contains("hl")).toBe(false);
  });

  it("trocar o protocolo decodifica de novo; Limpar zera; aviso de entrada inválida", () => {
    render(<QuebraString />);
    quebrar(LOC_GT06);
    fireEvent.change(screen.getByLabelText("Protocolo"), { target: { value: "x3tech" } });
    expect(screen.queryByText(/Auto:/)).toBeNull();
    expect(screen.getByText("Origem da localização")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect((campo() as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByText("Tokens Extraídos")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.change(screen.getByLabelText("Protocolo"), { target: { value: "auto" } });
    fireEvent.change(campo(), { target: { value: "ZZZ" } });
    fireEvent.keyDown(campo(), { key: "Enter", ctrlKey: true });
    expect(screen.getByText(/^Entrada inválida/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("Disponíveis abre a lista de equipamentos", () => {
    render(<QuebraString />);
    fireEvent.click(screen.getByRole("button", { name: "Disponíveis" }));
    const modal = screen.getByRole("dialog", { name: "Equipamentos disponíveis" });
    expect(within(modal).getByText("Teltonika")).toBeTruthy();
    fireEvent.click(within(modal).getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
