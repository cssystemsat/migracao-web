import { describe, expect, it } from "vitest";
import {
  clientesEmDesenvolvimento, diasDesde, filtrar, ordenarColuna, pendencias, relatorio, semChaveVirada,
  textoPendencias, tituloCard, type Card, type Dados, type Etapa,
} from "./dados";

const ETAPAS: Etapa[] = [
  { codigo: "formulario", rotulo: "Formulário respondido" },
  { codigo: "em_desenvolvimento", rotulo: "Em desenvolvimento" },
  { codigo: "app_entregue", rotulo: "App entregue" },
];

function card(p: Partial<Card>): Card {
  return {
    id: 1, grupo_id: 1, cliente_id: null, idcentral: null, cliente_cadastro: null, empresa: "ACME", csm: "",
    comercial: "", start_date: "2026-12-01T00:00:00", stage: "formulario", plataforma: null, prioridade: 0,
    motivo_recusa: "", comentario: "", chave_virada: false, chave_virada_em: null, publicado: false,
    publicado_em: null, url_loja: "", recusado_loja: false, entregue_em: null, etapa_desde: null, criado_em: null,
    atualizado_em: null, ...p,
  };
}

function dados(grupo_id: number, p: Partial<Dados> = {}): Dados {
  return {
    grupo_id, nome_app: false, logomarca: false, descricao_curta: false, descricao_longa: false, site_online: false,
    politica_privacidade: false, loja_propria: false, nome_app_loja: "", qual_loja: "", concluidos: 0, total: 6,
    faltando: ["Logomarca"], ...p,
  };
}

describe("app personalizado / dados", () => {
  it("conta dias por data de calendário", () => {
    expect(diasDesde("2026-12-01T23:00:00", new Date(2026, 11, 8, 1))).toBe(7);
    expect(diasDesde(null)).toBeNull();
  });

  it("título mostra a plataforma quando o card já foi dividido", () => {
    expect(tituloCard(card({ empresa: "RTK", plataforma: "ios" }))).toBe("RTK — iOS");
    expect(tituloCard(card({ empresa: "RTK" }))).toBe("RTK");
  });

  it("filtra por busca sem acento e por comercial", () => {
    const cards = [card({ id: 1, empresa: "Rastreie Já", comercial: "Aline" }), card({ id: 2, empresa: "TOPCAR", comercial: "Lucas" })];
    expect(filtrar(cards, { busca: "rastreie ja", comercial: "" }).map((c) => c.id)).toEqual([1]);
    expect(filtrar(cards, { busca: "", comercial: "Lucas" }).map((c) => c.id)).toEqual([2]);
  });

  it("prioridade é por cliente e ordena Em desenvolvimento", () => {
    const cards = [
      card({ id: 1, grupo_id: 10, stage: "em_desenvolvimento", plataforma: "ios", prioridade: 2 }),
      card({ id: 2, grupo_id: 10, stage: "em_desenvolvimento", plataforma: "android", prioridade: 2 }),
      card({ id: 3, grupo_id: 20, stage: "em_desenvolvimento", plataforma: "ios", prioridade: 1 }),
      card({ id: 4, grupo_id: 30, stage: "em_desenvolvimento", plataforma: "ios", prioridade: 0 }),
    ];
    expect(clientesEmDesenvolvimento(cards)).toBe(3);
    expect(ordenarColuna(cards, "em_desenvolvimento").map((c) => c.id)).toEqual([3, 1, 2, 4]);
  });

  it("pendências só de clientes com app ainda não entregue", () => {
    const cards = [
      card({ id: 1, grupo_id: 1, empresa: "Em andamento" }),
      card({ id: 2, grupo_id: 2, empresa: "Entregue", stage: "app_entregue" }),
    ];
    const lista = pendencias(cards, { 1: dados(1), 2: dados(2) }, ETAPAS);
    expect(lista.map((p) => p.empresa)).toEqual(["Em andamento"]);
    expect(textoPendencias(lista)).toContain("- Logomarca");
  });

  it("relatório: 5 últimos publicados pela data registrada e entregues sem chave virada", () => {
    const cards = Array.from({ length: 7 }, (_, i) => card({
      id: i + 1, grupo_id: i + 1, stage: "app_entregue", publicado: true, chave_virada: i > 0,
      publicado_em: i === 6 ? null : `2026-12-0${i + 1}T10:00:00`,
    }));
    const r = relatorio(cards, ETAPAS);
    expect(r.ultimosPublicados.map((c) => c.id)).toEqual([6, 5, 4, 3, 2]);
    expect(r.semVirada.map((c) => c.id)).toEqual([1]);
    expect(semChaveVirada(cards)).toHaveLength(1);
    expect(r.porEtapa.find((l) => l.etapa.codigo === "app_entregue")?.apps).toBe(7);
  });
});
