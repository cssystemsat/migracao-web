import { describe, expect, it } from "vitest";
import type { FlagFicha } from "./historicoDados";
import {
  abaInicial, abasDoCliente, caminhoFicha, clienteCancelado, contatosInformacoes, contatosVisaoGeral, csDaFase,
  dadosCabecalho, dadosCadastraisVisaoGeral, diasAtrasoImplantacao, flagTextoResumo, flagVisaoGeral, formatarMoeda,
  implantacaoAtrasada, indicadoresVisaoGeral, itensIndicadoresPlanilha, leituraCadastro, linkWhatsapp,
  marcosVisaoGeral, marcosVisiveisNaVisaoGeral, migracaoAtiva, migracaoVisaoGeral, nomeCompletoMarco,
  normalizarFase, resumoImplantacao, rotuloAbaProjetos, statusImplantacaoCard, textoObjetivosImplantacao,
  valoresCadastro, type ClienteFicha,
} from "./dadosFicha";

const HOJE = new Date(2026, 11, 23); // 23/12/2026

// Entrou há 10 dias, no Marco 2 (prazo 21): em dia, faltam 11.
const cliente = (extra: Partial<ClienteFicha> = {}): ClienteFicha => ({
  id: 7, cliente: "Transportes X", idcentral: "123", data_entrada: "2026-12-13", etapa: "marco-2",
  marcos_concluidos: ["marco-1"], estagio: "onboarding", tem_implantacao: true, implantado: false,
  implantador: "Ana", csm: "Bia", vendedor: "Caio", ...extra,
});

const flag = (extra: Partial<FlagFicha> = {}): FlagFicha => ({
  id: 1, nivel: "red", flag: "Red Flag", status: "tratativa", aberta: true, problema: "Sem uso",
  dias_em_flag: 12, dias_no_status: 3, data_aproximada: false, responsavel_nome: "Duda",
  aberta_em: "2026-11-15T12:00:00", ...extra,
});

describe("fase e cancelamento", () => {
  it("normaliza fase antiga ou vazia para Onboarding", () => {
    expect(normalizarFase("ongoing")).toBe("ongoing");
    expect(normalizarFase("implantacao")).toBe("onboarding");
    expect(normalizarFase(null)).toBe("onboarding");
  });
  it("cancelado pelo churn da Ficha ou pelo em_churn das listas", () => {
    expect(clienteCancelado(cliente({ churn: { data_saida: "2026-12-01" } }))).toBe(true);
    expect(clienteCancelado(cliente({ em_churn: true }))).toBe(true);
    expect(clienteCancelado(cliente())).toBe(false);
    expect(clienteCancelado(null)).toBe(false);
  });
});

describe("marcos e atraso", () => {
  it("atrasado só depois do prazo do marco atual", () => {
    expect(implantacaoAtrasada(cliente(), HOJE)).toBe(false);
    const atrasado = cliente({ data_entrada: "2026-11-23" }); // 30 dias, prazo 21
    expect(implantacaoAtrasada(atrasado, HOJE)).toBe(true);
    expect(diasAtrasoImplantacao(atrasado, HOJE)).toBe(9);
    expect(diasAtrasoImplantacao(cliente(), HOJE)).toBe(-11);
  });
  it("cancelado, concluído ou sem marcos nunca está atrasado", () => {
    const base = { data_entrada: "2026-01-01" };
    expect(implantacaoAtrasada(cliente({ ...base, churn: {} }), HOJE)).toBe(false);
    expect(implantacaoAtrasada(cliente({ ...base, etapa: "concluido" }), HOJE)).toBe(false);
    expect(implantacaoAtrasada(cliente({ ...base, tem_implantacao: false, fase_entrada: "ongoing" }), HOJE)).toBe(false);
  });
  it("nome completo do marco, com o rótulo do Kanban de reserva", () => {
    expect(nomeCompletoMarco("marco-1")).toBe("Marco 1 · Setup e Ativação Rápida");
    expect(nomeCompletoMarco("concluido")).toBe("Marcos concluídos");
    expect(nomeCompletoMarco("xyz")).toBe("xyz");
  });
  it("status do card: só o switch implantado dá Concluído", () => {
    expect(statusImplantacaoCard(cliente({ implantado: true, etapa: "marco-2" }), HOJE)).toEqual({ label: "Concluído", cor: "verde" });
    expect(statusImplantacaoCard(cliente({ etapa: "concluido", marcos_concluidos: [] }), HOJE).label).toBe("Iniciar");
    expect(statusImplantacaoCard(cliente({ data_entrada: "2026-11-01" }), HOJE).label).toBe("Atrasado");
    expect(statusImplantacaoCard(cliente(), HOJE).label).toBe("Em andamento");
  });
  it("marcos na Visão Geral só em Implantação e Onboarding", () => {
    expect(marcosVisiveisNaVisaoGeral(cliente())).toBe(true);
    expect(marcosVisiveisNaVisaoGeral(cliente({ implantado: true, estagio: "ongoing" }))).toBe(false);
    expect(marcosVisiveisNaVisaoGeral(cliente({ tem_implantacao: false, fase_entrada: "ongoing" }))).toBe(false);
  });
  it("texto compacto dos marcos", () => {
    const vm = marcosVisaoGeral(cliente(), HOJE);
    expect(vm.etapas).toHaveLength(5);
    expect(vm.idxAtual).toBe(1);
    expect(vm.texto).toBe("Quick Win e Primeiro Valor Percebido · vence em 11 dias");
    expect(marcosVisaoGeral(cliente({ data_entrada: "2026-12-01" }), HOJE).texto).toMatch(/atrasado há 1 dia$/);
    expect(marcosVisaoGeral(cliente({ data_entrada: "2026-12-02" }), HOJE).texto).toMatch(/vence hoje$/);
    expect(marcosVisaoGeral(cliente({ data_entrada: "2026-01-01", churn: {} }), HOJE).texto).toBe("Quick Win e Primeiro Valor Percebido");
    const fim = marcosVisaoGeral(cliente({ etapa: "concluido" }), HOJE);
    expect(fim).toMatchObject({ idxAtual: 5, concluido: true, atrasado: false, texto: "Todos os marcos concluídos" });
  });
});

describe("formatos", () => {
  it("link do WhatsApp com DDI 55", () => {
    expect(linkWhatsapp("(21) 99999-8888")).toBe("https://wa.me/5521999998888");
    expect(linkWhatsapp("5521999998888")).toBe("https://wa.me/5521999998888");
    expect(linkWhatsapp("")).toBeNull();
  });
  it("moeda vazia quando zero", () => {
    expect(formatarMoeda(0)).toBe("");
    expect(formatarMoeda("1500")).toMatch(/1\.500,00/);
  });
});

describe("flags", () => {
  it("resumo da flag aberta", () => {
    expect(flagTextoResumo(cliente({ flags: [flag({ data_aproximada: true })] }))).toBe("Red Flag · ~12d");
    expect(flagTextoResumo(cliente())).toBe("Sem flag");
  });
  it("card da flag aberta e linha do histórico", () => {
    expect(flagVisaoGeral(cliente())).toBeNull();
    expect(flagVisaoGeral(cliente({ flags: [flag(), flag({ id: 2, aberta: false })] }))).toEqual({
      tipo: "aberta", nivel: "red", nivelRotulo: "Red", titulo: "Red Flag · 12d em flag",
      status: "Em tratativa há 3d", problema: "Sem uso", responsavel: "Duda", qtdHistorico: 2,
    });
    expect(flagVisaoGeral(cliente({ flags: [flag({ aberta: false, nivel: "yellow", desfecho: "resolvida" })] }))).toEqual({
      tipo: "historico", texto: "Histórico de flags: 1 ocorrência · última Yellow em nov/2026 (Resolvida)",
    });
  });
});

describe("indicadores e objetivos", () => {
  const dados_planilha = {
    "9 - % veiculos desatualizados": "12%", "10 - Rasteadores desatualizados": "-", "6 - Ultimo boleto": "R$ 900",
    "13 - Dias do ultimo contato": "1",
  };
  it("ignora células vazias e só põe localização quando pedido", () => {
    const c = cliente({ dados_planilha, cidade: "Rio", estado: "RJ" });
    expect(itensIndicadoresPlanilha(c, false)).toEqual([
      ["% Veículos desatualizados", "12%"], ["Último boleto", "R$ 900"], ["Dias desde último contato (planilha)", "1 dia"],
    ]);
    expect(indicadoresVisaoGeral(c)[0]).toEqual({ rotulo: "Cidade/Estado", valor: "Rio - RJ" });
    expect(itensIndicadoresPlanilha(cliente(), true)).toBeNull();
    expect(itensIndicadoresPlanilha(cliente({ dados_planilha: { "57 - consumo": "-" } }), false)).toBeNull();
  });
  it("objetivos sem o universal", () => {
    const obj = (nome: string, universal = false) => ({ id: nome, nome, feito: false, itens: [], universal });
    expect(textoObjetivosImplantacao(cliente({ objetivos_implantacao_detalhados: [obj("IMPLANTAÇÃO", true), obj(" Rotas "), obj("Frota")] })))
      .toBe("Rotas · Frota");
    expect(textoObjetivosImplantacao(cliente())).toBe("Nenhum objetivo de implantação cadastrado");
  });
});

describe("cabeçalho", () => {
  it("atraso, momento crítico e cancelamento", () => {
    expect(dadosCabecalho(cliente({ data_entrada: "2026-11-23", momento: "Sumido" }), HOJE)).toEqual({
      usaMarcos: true, atrasado: true, diasAtraso: 9, momentoCritico: true, cancelado: false,
    });
    expect(dadosCabecalho(null, HOJE)).toEqual({ usaMarcos: false, atrasado: false, diasAtraso: null, momentoCritico: false, cancelado: false });
  });
});

describe("Visão Geral", () => {
  it("contatos: implantador sem WhatsApp durante a implantação", () => {
    const [resp, , decisor] = contatosVisaoGeral(cliente({ csm_whatsapp: "21 9999", decisor_whatsapp: "21 8888", decisor_nome: "Rui" }));
    expect(resp).toMatchObject({ rotulo: "Implantador", valor: "Ana", whatsappUrl: null });
    expect(decisor).toMatchObject({ valor: "Rui", detalhe: "21 8888", whatsappUrl: "https://wa.me/55218888" });
    const [cs] = contatosVisaoGeral(cliente({ implantado: true, csm_whatsapp: "21 9999" }));
    expect(cs).toMatchObject({ rotulo: "CS de onboarding", valor: "Bia", whatsappUrl: "https://wa.me/55219999" });
  });
  it("migração sem a etapa Paralisada no stepper", () => {
    const vm = migracaoVisaoGeral({ etapa: "conferencia", percentual_migracao: 40 });
    expect(vm?.etapas.map((e) => e.chave)).toEqual(["analise", "aguardando_comandos", "comando_enviado", "conferencia"]);
    expect(vm).toMatchObject({ atual: "conferencia", pct: "40" });
    expect(migracaoVisaoGeral(null)).toBeNull();
  });
  it("dados cadastrais", () => {
    const grupos = dadosCadastraisVisaoGeral(cliente({ valor_contrato: 0 }), { plataforma_origem: "Outra" }, HOJE);
    expect(grupos.map((g) => g.titulo)).toEqual([undefined, "Comercial", "Migração"]);
    expect(grupos[1].itens.find((i) => i.rotulo === "Data de entrada")?.valor).toBe("13/12/2026");
    expect(grupos[1].itens.find((i) => i.rotulo === "Dias desde a entrada")?.valor).toBe("10 dias");
    expect(dadosCadastraisVisaoGeral(cliente({ tem_implantacao: false }), null, HOJE)).toHaveLength(1);
  });
});

describe("Informações", () => {
  it("valores do formulário formatados", () => {
    const v = valoresCadastro(cliente({ cnpj: "12345678000199", endereco_cep: "20000000", valor_contrato: 0, estagio: "implantacao" } as Partial<ClienteFicha>));
    expect(v.cnpj).toBe("12.345.678/0001-99");
    expect(v.endereco_cep).toBe("20000-000");
    expect(v.corresp_bairro).toBe("");
    expect(v.valor_contrato).toBe("");
    expect(v.implantado).toBe("nao");
    expect(v.estagio).toBe("onboarding");
  });
  it("leitura: fase, implantado, migração e situação", () => {
    const l = leituraCadastro(
      cliente({ implantado: true, implantado_em: "2026-12-10", implantado_por: "Duda", fase_entrada: "implantacao" }),
      [{ status: "finalizada" }, { status: "em_andamento", plataforma_origem: "Outra" }],
      HOJE,
    );
    expect(l.faseVida).toBe("Onboarding");
    expect(l.faseEntrada).toBe("Implantação");
    expect(l.implantadoSim).toBe("Sim · desde 10/12/2026 · Duda");
    expect(l.migracao).toBe("Em andamento · Outra");
    expect(l.situacao).toEqual({ status: "Concluído", etapa: "Marco 2 · Quick Win e Primeiro Valor Percebido", dias: "10 dias", sem_acao: "10 dias" });
    const semMarcos = leituraCadastro(cliente({ tem_implantacao: false, fase_entrada: "ongoing" }), [], HOJE);
    expect(semMarcos.situacao).toBeNull();
    expect(semMarcos.migracao).toBe("Nenhuma ativa");
  });
  it("migração ativa, contatos e CS da fase", () => {
    expect(migracaoAtiva([{ status: "cancelada" }])).toBeNull();
    expect(contatosInformacoes(cliente({ vendedor_whatsapp: "11 1" }))[1]).toEqual({ rotulo: "Comercial", nome: "Caio", whatsapp: "https://wa.me/55111" });
    expect(csDaFase("ongoing")).toEqual({ rotulo: "CS de ongoing", query: "carteira=CS&fase=ongoing" });
    expect(csDaFase("implantacao")).toEqual({ rotulo: "CS de onboarding", query: "carteira=CS&fase=onboarding" });
  });
});

describe("Implantação", () => {
  it("resumo com o número do marco e a data de conclusão", () => {
    expect(resumoImplantacao(cliente(), HOJE)).toEqual({
      status: { label: "Em andamento", cor: "amarelo", desde: "" }, etapa: "Marco 2", linkOnboarding: true, implantador: "Ana",
    });
    expect(resumoImplantacao(cliente({ implantado: true, implantado_em: "2026-12-10", etapa: "concluido" }), HOJE)).toMatchObject({
      status: { label: "Concluído", desde: "10/12/2026" }, etapa: "Marcos concluídos",
    });
  });
});

describe("abas", () => {
  it("abas opcionais conforme o cadastro", () => {
    expect(abasDoCliente(cliente({ projetos_ativos: 2 }), false)).toEqual({
      implantacao: true, marcos: true, ongoing: false, migracao: false, projetos: true, projetos_ativos: 2, churn: false,
    });
    const soOngoing = abasDoCliente(cliente({ tem_implantacao: false, fase_entrada: "ongoing", churn: {} }), true);
    expect(soOngoing).toMatchObject({ implantacao: false, marcos: false, migracao: true, churn: true });
    expect(abasDoCliente(null, true)).toMatchObject({ projetos: false, migracao: false, projetos_ativos: 0 });
  });
  it("aba inicial: padrão escolhe Churn; aba ausente cai na Visão geral", () => {
    const abas = abasDoCliente(cliente({ churn: {} }), false);
    expect(abaInicial("padrao", abas)).toBe("churn");
    expect(abaInicial("padrao", abasDoCliente(cliente(), false))).toBe("geral");
    expect(abaInicial("migracao", abas)).toBe("geral");
    expect(abaInicial("historico", abas)).toBe("historico");
    expect(abaInicial("inexistente", abas)).toBe("geral");
  });
  it("caminho da URL com o segmento canônico", () => {
    expect(caminhoFicha("12 3", "padrao")).toBe("/cliente/12%203");
    expect(caminhoFicha(123, "marcos")).toBe("/cliente/123/onboarding");
    expect(caminhoFicha(123, "geral")).toBe("/cliente/123/visao-geral");
    expect(caminhoFicha(123, "xyz")).toBe("/cliente/123/visao-geral");
  });
  it("rótulo de Projetos com a contagem", () => {
    expect(rotuloAbaProjetos({ projetos_ativos: 3 })).toBe("Projetos (3)");
    expect(rotuloAbaProjetos({ projetos_ativos: 0 })).toBe("Projetos");
  });
});
