import { describe, expect, it } from "vitest";
import { bytesDoDataUrl, nomeDoArquivo, tamanhoTexto, tipoDoArquivo, trocarTipoDataUrl } from "./anexos";
import { acaoNivel, caminhoTexto, STATUS_EDITAVEIS, STATUS_ROTULO, tituloEvento } from "./regras";

const ev = (tipo: string, de: string | null = null, para: string | null = null) =>
  ({ id: 1, tipo, de, para, autor_nome: null, data: "2026-12-16T10:00:00+00:00", texto: null });

describe("regras do detalhe da flag", () => {
  it("títulos da linha do tempo", () => {
    expect(tituloEvento(ev("abertura", null, "red"))).toBe("Flag aberta como Red");
    expect(tituloEvento(ev("mudou_status", "nova", "escalonar"))).toBe("Status: Nova Flag → Precisa escalonar");
    expect(tituloEvento(ev("data_corrigida", "2026-12-01 (aproximada)", "2026-11-20")))
      .toBe("Data de abertura corrigida: 01/12/2026 (aproximada) → 20/11/2026");
    expect(tituloEvento(ev("encerramento", null, "virou_churn"))).toBe("Encerrada · Virou churn");
    expect(tituloEvento(ev("responsavel", null, "Ana"))).toBe("Responsável: — → Ana");
    expect(tituloEvento(ev("desconhecido"))).toBe("desconhecido");
  });

  it("status: rótulos antigos e select sem Resolvida", () => {
    expect(STATUS_ROTULO.fora_setor).toBe("Fora do setor");
    expect(STATUS_EDITAVEIS.map((c) => c.chave)).not.toContain("resolvida");
  });

  it("caminho e escalar/rebaixar", () => {
    expect(caminhoTexto("yellow>red>churn")).toBe("Yellow → Red → Churn");
    expect(acaoNivel("yellow", "black")).toBe("Escalar");
    expect(acaoNivel("black", "red")).toBe("Rebaixar");
  });
});

describe("anexos", () => {
  it("tipo pelo navegador ou pela extensão", () => {
    expect(tipoDoArquivo({ name: "a.png", type: "image/png" })).toBe("image/png");
    expect(tipoDoArquivo({ name: "base.CSV", type: "" })).toBe("text/csv");
    expect(tipoDoArquivo({ name: "x.exe", type: "application/x-msdownload" })).toBeUndefined();
  });

  it("tamanho, nome do print e data URL", () => {
    expect(tamanhoTexto(500)).toBe("1 KB");
    expect(tamanhoTexto(2.5 * 1024 * 1024)).toBe("2,5 MB");
    expect(nomeDoArquivo({ name: "" }, new Date("2026-12-16T14:30:05Z"))).toBe("print-2026-12-16-14-30-05.png");
    expect(bytesDoDataUrl("data:text/plain;base64,YWJj")).toBe(3);
    expect(bytesDoDataUrl("data:text/plain;base64,YQ==")).toBe(1);
    expect(trocarTipoDataUrl("data:application/octet-stream;base64,YQ==", "text/csv")).toBe("data:text/csv;base64,YQ==");
  });
});
