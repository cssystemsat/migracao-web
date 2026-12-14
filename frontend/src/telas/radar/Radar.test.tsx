import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardRadar } from "./CardRadar";
import { cardVisivel, dataBr, tagsDaSituacao } from "./dados";
import { TagsRadar } from "./TagsRadar";
import type { DadosRadar } from "./tipos";

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

const OCORRENCIA = {
  id: "o1", numero: 42, tipo: "Falta em aula", departamento: "Treinamento", descricao: "Não entrou na aula 3",
  responsavel: "Treinador X", dataOcorrencia: "2026-12-10", criadaEm: "2026-12-10T12:00:00Z",
  atualizacoes: [{ descricao: "Remarcada", em: "2026-12-11T13:00:00Z", autor: "Treinador X" }],
};

function dados(extra: Partial<DadosRadar> = {}): DadosRadar & { ok: boolean } {
  return {
    ok: true, configurado: true, tem_codigo: true, pode_registrar: true, limite_descricao: 2000,
    situacoes: [], ocorrencias: [OCORRENCIA], pendentes: [], ...extra,
  };
}

describe("dados do Radar", () => {
  it("tags só enquanto suspenso / risco de churn", () => {
    expect(tagsDaSituacao([{ situacao: { suspenso: false, riscoChurn: false } }])).toEqual([]);
    expect(tagsDaSituacao([{ situacao: { suspenso: true } }, { situacao: { riscoChurn: true } }]).map((t) => t.texto))
      .toEqual(["Suspenso no treinamento", "Risco de churn (Treinamento)"]);
  });

  it("card aparece com ocorrências ou configurado com Código IdCentral", () => {
    expect(cardVisivel(dados({ ocorrencias: [], configurado: false }))).toBe(false);
    expect(cardVisivel(dados({ ocorrencias: [], tem_codigo: false }))).toBe(false);
    expect(cardVisivel(dados({ ocorrencias: [] }))).toBe(true);
    expect(cardVisivel(dados({ configurado: false }))).toBe(true);
  });

  it("data sem horário fica como veio (Brasília)", () => {
    expect(dataBr("2026-12-10")).toBe("10/12/2026");
  });
});

describe("CardRadar", () => {
  it("mostra a mais recente e registra atualização pelo modal", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      if (init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ descricao: "Liguei" });
        return json(dados({ ocorrencias: [{ ...OCORRENCIA, atualizacoes: [...OCORRENCIA.atualizacoes,
          { descricao: "Liguei", em: "2026-12-14T10:00:00Z", autor: "Duda" }] }] }));
      }
      return json(dados());
    });
    render(<CardRadar clienteId={7} />);
    expect(await screen.findByText("Falta em aula")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Ver todas →"));
    expect(screen.getByText("Remarcada")).toBeInTheDocument();
    const campo = screen.getByLabelText("Registrar atualização");
    fireEvent.change(campo, { target: { value: "Liguei" } });
    expect(screen.getByText("6/2000")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Enviar ao Radar"));
    expect(await screen.findByText("Liguei")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/clientes/7/radar/ocorrencias/o1/atualizacoes", expect.anything());
  });

  it("falha no envio mostra erro e o pendente com Tentar de novo", async () => {
    let posts = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      if (init?.method === "POST") {
        posts += 1;
        return json({ ok: false, error: "O Radar não recebeu", pendente: true }, 502);
      }
      return json(dados(posts ? { pendentes: [{ id_externo: "crc-1", ocorrencia_id: "o1", descricao: "Liguei",
        autor_nome: "Duda", criado_em: null, enviada_em: null, erro: "fora do ar" }] } : {}));
    });
    render(<CardRadar clienteId={8} />);
    fireEvent.click(await screen.findByText("Ver todas →"));
    fireEvent.change(screen.getByLabelText("Registrar atualização"), { target: { value: "Liguei" } });
    fireEvent.click(screen.getByText("Enviar ao Radar"));
    expect(await screen.findByRole("alert")).toHaveTextContent("O Radar não recebeu");
    expect(await screen.findByText("Tentar de novo")).toBeInTheDocument();
  });

  it("sem ocorrências e sem integração, não aparece", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(dados({ ocorrencias: [], configurado: false })));
    const { container } = render(<CardRadar clienteId={9} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe("TagsRadar", () => {
  it("mostra a tag enquanto o Radar disser suspenso", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(dados({
      situacoes: [{ radar_id: "r1", nome: "Alfa", idcentral: "4521", responsavel: "", atualizado_em: null,
        situacao: { suspenso: true, riscoChurn: false } }],
    })));
    render(<TagsRadar clienteId={10} />);
    expect(await screen.findByText("Suspenso no treinamento")).toBeInTheDocument();
    expect(screen.queryByText("Risco de churn (Treinamento)")).toBeNull();
  });
});

describe("abrirOcorrenciaRadar (Histórico → Detalhado)", () => {
  it("abre só a ocorrência pedida e avisa quando registra atualização", async () => {
    const outra = { ...OCORRENCIA, id: "o2", numero: 7, tipo: "Dúvida técnica", atualizacoes: [] };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      if (init?.method === "POST") return json(dados({ ocorrencias: [OCORRENCIA, outra] }));
      return json(dados({ ocorrencias: [OCORRENCIA, outra] }));
    });
    const { abrirOcorrenciaRadar } = await import("./ponte");
    const aoMudar = vi.fn();
    abrirOcorrenciaRadar(11, "o2", aoMudar);
    expect(await screen.findByText("Ocorrência do Radar #7")).toBeInTheDocument();
    expect(screen.queryByText("Falta em aula")).toBeNull();
    fireEvent.change(screen.getByLabelText("Registrar atualização"), { target: { value: "Ok" } });
    fireEvent.click(screen.getByText("Enviar ao Radar"));
    await waitFor(() => expect(aoMudar).toHaveBeenCalled());
    fireEvent.click(screen.getByLabelText("Fechar"));
    await waitFor(() => expect(screen.queryByText("Ocorrência do Radar #7")).toBeNull());
  });
});
