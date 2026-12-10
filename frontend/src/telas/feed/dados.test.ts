import { describe, expect, it } from "vitest";
import { comSeparadores, corAvatar, iniciais, partesComMencoes, rotuloComentarios, tempoRelativo, type Post } from "./dados";

const usuarios = [
  { id: "u1", nome: "Ana" },
  { id: "u2", nome: "Ana Lima" },
  { id: "u3", nome: "Bruno" },
];

describe("partesComMencoes", () => {
  it("prefere o nome mais longo e liga ao usuário", () => {
    expect(partesComMencoes("Oi @Ana Lima, tudo bem?", usuarios)).toEqual([
      { texto: "Oi " },
      { texto: "@Ana Lima", usuarioId: "u2", nome: "Ana Lima" },
      { texto: ", tudo bem?" },
    ]);
  });

  it("não marca nome parcial nem e-mail", () => {
    expect(partesComMencoes("@Anabela e a@Ana.com", usuarios)).toEqual([{ texto: "@Anabela e a@Ana.com" }]);
  });

  it("ignora maiúsculas e mantém nome desconhecido como texto", () => {
    const partes = partesComMencoes("@bruno e @Carla", usuarios);
    expect(partes[0]).toEqual({ texto: "@bruno", usuarioId: "u3", nome: "bruno" });
    expect(partes[1]).toEqual({ texto: " e @Carla" });
  });

  it("texto vazio não gera partes", () => {
    expect(partesComMencoes("", usuarios)).toEqual([]);
  });
});

describe("avatar", () => {
  it("iniciais do primeiro e do último nome", () => {
    expect(iniciais("ana maria lima")).toBe("AL");
    expect(iniciais("Bruno")).toBe("B");
    expect(iniciais("")).toBe("?");
  });

  it("cor fixa por nome", () => {
    expect(corAvatar("Ana")).toBe(corAvatar("Ana"));
    expect(corAvatar("Ana")).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("tempoRelativo", () => {
  const agora = new Date(2026, 11, 10, 15, 0, 0);
  const antes = (ms: number) => new Date(agora.getTime() - ms).toISOString();

  it("agora, minutos e horas", () => {
    expect(tempoRelativo(antes(30_000), agora)).toBe("agora");
    expect(tempoRelativo(antes(5 * 60_000), agora)).toBe("há 5 min");
    expect(tempoRelativo(antes(3 * 3600_000), agora)).toBe("há 3 h");
  });

  it("hoje cedo, ontem e outro dia", () => {
    expect(tempoRelativo(new Date(2026, 11, 10, 8, 10).toISOString(), agora)).toBe("hoje às 08:10");
    expect(tempoRelativo(new Date(2026, 11, 9, 14, 20).toISOString(), agora)).toBe("ontem às 14:20");
    expect(tempoRelativo(new Date(2026, 10, 12, 9, 0).toISOString(), agora)).toBe("12/11 às 09:00");
    expect(tempoRelativo(new Date(2025, 10, 12, 9, 0).toISOString(), agora)).toBe("12/11/2025 às 09:00");
  });
});

describe("comSeparadores", () => {
  const agora = new Date(2026, 11, 10, 15, 0, 0);
  const post = (id: number, d: Date) => ({ id, criado_em: d.toISOString() }) as Post;

  it("um rótulo antes do primeiro post de cada dia", () => {
    const r = comSeparadores([
      post(3, new Date(2026, 11, 10, 14)),
      post(2, new Date(2026, 11, 10, 9)),
      post(1, new Date(2026, 11, 9, 18)),
    ], agora);
    expect(r.map((x) => x.separador)).toEqual(["Hoje", null, "Ontem"]);
  });
});

it("rotuloComentarios", () => {
  expect(rotuloComentarios(0)).toBe("");
  expect(rotuloComentarios(1)).toBe("1 comentário");
  expect(rotuloComentarios(3)).toBe("3 comentários");
});
