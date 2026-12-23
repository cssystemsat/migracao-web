import { afterEach, describe, expect, it } from "vitest";
import { dadosApp, definirDadosApp, reiniciarDadosApp } from "./dadosApp";

function bloco(texto: string) {
  const el = document.createElement("script");
  el.id = "dados-app";
  el.type = "application/json";
  el.textContent = texto;
  document.body.appendChild(el);
}

afterEach(() => {
  document.getElementById("dados-app")?.remove();
  reiniciarDadosApp();
});

describe("dadosApp", () => {
  it("lê o bloco que o servidor injeta, uma vez só", () => {
    bloco('{"abasLiberadas": ["feed"], "configPode": {"inicio": true}, "casca": {"versao": "1.2.3 \\u003cb\\u003e"}}');
    expect(dadosApp().abasLiberadas).toEqual(["feed"]);
    expect(dadosApp().configPode).toEqual({ inicio: true });
    expect(dadosApp().casca?.versao).toBe("1.2.3 <b>");
    document.getElementById("dados-app")!.textContent = "{}";
    expect(dadosApp().abasLiberadas).toEqual(["feed"]);
  });

  it("sem bloco ou com JSON quebrado: vazio", () => {
    expect(dadosApp()).toEqual({});
    reiniciarDadosApp();
    bloco("{quebrado");
    expect(dadosApp()).toEqual({});
  });

  it("definirDadosApp junta aos dados lidos (testes)", () => {
    bloco('{"abasLiberadas": ["feed"]}');
    definirDadosApp({ configPode: { admin: false } });
    expect(dadosApp()).toEqual({ abasLiberadas: ["feed"], configPode: { admin: false } });
  });
});
