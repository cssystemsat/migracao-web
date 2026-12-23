import { beforeEach, describe, expect, it, vi } from "vitest";
import { abrirModalCadastroCliente, fecharModalCadastroCliente } from "../cadastro-cliente/ModalCadastroCliente";
import { abrirModalConfigMigracao, fecharModalConfigMigracao } from "./ModalConfigMigracao";
import { abrirModalCredencialFicha, fecharModalCredencialFicha } from "./ModalCredencialFicha";
import {
  abrirConfigFicha, abrirModalMigracaoControle, abrirModalNovoCliente, lateralConfigFicha, mostrarConfigFichaAba,
  municipiosDoEstado, salvarImplantadoCliente,
} from "./abrirConfig";
import { registrarRecarga } from "../../recargas";

vi.mock("../cadastro-cliente/ModalCadastroCliente", () => ({ abrirModalCadastroCliente: vi.fn(), fecharModalCadastroCliente: vi.fn() }));
vi.mock("./ModalConfigMigracao", () => ({ abrirModalConfigMigracao: vi.fn(), fecharModalConfigMigracao: vi.fn() }));
vi.mock("./ModalCredencialFicha", () => ({ abrirModalCredencialFicha: vi.fn(), fecharModalCredencialFicha: vi.fn() }));

const cliente = { id: 7, idcentral: "123", cliente: "Transportes X", estagio: "ongoing", tem_implantacao: true };
const migracao = { id: 3, etapa: "analise" };

function resposta(corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status: 200 });
}

beforeEach(() => {
  vi.mocked(abrirModalCadastroCliente).mockClear();
  vi.mocked(abrirModalConfigMigracao).mockClear();
  vi.mocked(abrirModalCredencialFicha).mockClear();
});

describe("engrenagem da Ficha", () => {
  it("abre o cadastro com a barra lateral e troca de painel fechando o atual", () => {
    abrirConfigFicha(cliente, migracao);
    const props = vi.mocked(abrirModalCadastroCliente).mock.calls[0][0];
    expect(props.lateral).toEqual({ temImplantacao: true, temMigracao: true });
    expect(props.estagio).toBe("ongoing");
    expect(props.implantadoTravado).toBe(true);
    props.acoes.trocarAba("migracao");
    expect(fecharModalCadastroCliente).toHaveBeenCalled();
    expect(fecharModalConfigMigracao).toHaveBeenCalled();
    expect(fecharModalCredencialFicha).toHaveBeenCalled();
    const mig = vi.mocked(abrirModalConfigMigracao).mock.calls[0][0];
    expect(mig.baseUrl).toBe("/api/clientes/7/migracoes/3");
    expect(mig.titulo).toBe("Transportes X — Configurações de Migração");
    mostrarConfigFichaAba("credenciais");
    expect(vi.mocked(abrirModalCredencialFicha).mock.calls[0][0]).toMatchObject({ idcentral: "123", lateral: { temMigracao: true } });
    // Fechar limpa o contexto: o próximo modal abre sem a barra.
    mig.acoes.fechado();
    expect(lateralConfigFicha()).toBeNull();
  });

  it("cliente sem Implantação abre direto em Migração (ou Credenciais)", () => {
    abrirConfigFicha({ ...cliente, tem_implantacao: false }, migracao);
    expect(abrirModalCadastroCliente).not.toHaveBeenCalled();
    expect(vi.mocked(abrirModalConfigMigracao).mock.calls[0][0].lateral).toEqual({ temImplantacao: false, temMigracao: true });
    abrirConfigFicha({ ...cliente, tem_implantacao: false }, null);
    expect(abrirModalCredencialFicha).toHaveBeenCalled();
  });
});

describe("fora da Ficha", () => {
  it("novo cliente abre sem barra, na fase da lista", () => {
    abrirModalNovoCliente("onboarding");
    const props = vi.mocked(abrirModalCadastroCliente).mock.calls[0][0];
    expect(props).toMatchObject({ cliente: null, estagio: "onboarding", lateral: null, implantadoTravado: false });
  });

  it("engrenagem do Controle de Migração recarrega a lista depois de salvar", async () => {
    const recarregar = vi.fn();
    const tirar = registrarRecarga("controle-migracao", recarregar);
    abrirModalMigracaoControle({ nome: "Acme", cliente_id: 4, migracao_id: 9 });
    const props = vi.mocked(abrirModalConfigMigracao).mock.calls[0][0];
    expect(props).toMatchObject({ titulo: "Acme", baseUrl: "/api/clientes/4/migracoes/9", lateral: null });
    await props.acoes.salvo();
    expect(recarregar).toHaveBeenCalled();
    tirar();
  });

  it("salvar 'implantado' atualiza o cliente e recarrega o Controle quando a Ficha não é dele", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(resposta({ ok: true, implantado: true, implantado_em: "2026-12-23", implantado_por: "Duda" }));
    const recarregar = vi.fn();
    const tirar = registrarRecarga("controle-marcos", recarregar);
    const c = { id: 99 };
    await salvarImplantadoCliente(c, true);
    expect(c).toMatchObject({ implantado: true, implantado_por: "Duda" });
    expect(recarregar).toHaveBeenCalled();
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/api/clientes/99/implantado");
    tirar();
  });

  it("cidades da UF vêm com cache; falha vira erro", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(resposta({ ok: true, municipios: ["Rio de Janeiro"] }));
    expect(await municipiosDoEstado("RJ")).toEqual([{ value: "Rio de Janeiro", label: "Rio de Janeiro" }]);
    await municipiosDoEstado("RJ");
    expect(f).toHaveBeenCalledTimes(1);
    f.mockResolvedValue(resposta({ ok: false, error: "IBGE fora" }));
    await expect(municipiosDoEstado("SP")).rejects.toThrow("IBGE fora");
  });
});
