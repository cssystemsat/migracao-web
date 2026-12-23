// --- FERRAMENTAS AUXILIARES ---
// Só os itens de Ferramentas da lateral. A tela (cards e sub-telas) é rota do
// React Router desde 2026-12-23 (frontend/src/roteador/TelaFerramentas.tsx):
// Central de
// Importação, Área de Importação e Consulta (login SSX, importação,
// deletar/associar em massa, consultas), Operações em massa (Atalhos),
// conversores, Quebra-String, Envio de Comandos, Sincronizar Planilha e o
// Validador de Planilha (modal). Viagens e Abastecimento ainda são só o aviso
// "Em construção".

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

