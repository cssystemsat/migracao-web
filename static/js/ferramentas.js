// --- FERRAMENTAS AUXILIARES ---
// Só a navegação: cards da tela de Ferramentas e itens de Ferramentas da
// sidebar. As sub-telas são React (frontend/src/telas/ferramentas/, montadas
// pelo roteador em ILHAS_REACT_POR_SUB no navegacao.js): Central de
// Importação, Área de Importação e Consulta (login SSX, importação,
// deletar/associar em massa, consultas), Operações em massa (Atalhos),
// conversores, Quebra-String, Envio de Comandos, Sincronizar Planilha e o
// Validador de Planilha (modal). Viagens e Abastecimento ainda são só o aviso
// "Em construção" do template.

// Pelo menu, o conversor (e os Atalhos) começa limpo; Voltar/Avançar do
// navegador mantém o que estava.
const PREPARAR_FERRAMENTA_PARA_ABRIR = {
  "conversor-kml": () => window.limparConversorKml?.(),
  "conversor-clientes": () => window.limparConversorPlanilha?.("clientes"),
  "conversor-veiculos": () => window.limparConversorPlanilha?.("veiculos"),
  "conversor-rastreadores": () => window.limparConversorPlanilha?.("rastreadores"),
  "conversor-simcards": () => window.limparConversorPlanilha?.("simcards"),
  "conversor-areas": () => window.limparConversorPlanilha?.("areas"),
  "conversor-uo": () => window.limparConversorPlanilha?.("uo"),
  "conversor-colaboradores": () => window.limparConversorPlanilha?.("colaboradores"),
  atalhos: () => window.limparAtalhos?.(),
};

Object.entries(NAV_BOTOES_FERRAMENTAS).forEach(([sub, botao]) => {
  if (!botao) return;
  botao.addEventListener("click", () => {
    if (sub === "overview") {
      irParaTela("ferramentas");
      return;
    }
    if (PREPARAR_FERRAMENTA_PARA_ABRIR[sub]) PREPARAR_FERRAMENTA_PARA_ABRIR[sub]();
    irParaTela("ferramentas", { sub });
  });
});

// Cards da tela de Ferramentas. Perfil "visualizacao" não tem os de Comandos
// e Sincronizar Planilha no HTML.
el("card-ferramentas-comandos")?.addEventListener("click", () => irParaTela("ferramentas", { sub: "comandos" }));
el("card-ferramentas-sync-planilha")?.addEventListener("click", () => irParaTela("ferramentas", { sub: "sync-planilha" }));
el("card-ferramentas-quebra-string")?.addEventListener("click", () => irParaTela("ferramentas", { sub: "quebra-string" }));
el("card-ferramentas-central-importacao")?.addEventListener("click", () => irParaTela("ferramentas", { sub: "central-importacao" }));
el("card-ferramentas-validador")?.addEventListener("click", () => window.abrirValidadorPlanilha?.());
