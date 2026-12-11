const rotaInicial = resolverCaminho(window.location.pathname);
irParaTela(rotaInicial.tela, {
  semHistorico: true,
  idcentral: rotaInicial.idcentral,
  usuarioId: rotaInicial.usuarioId,
  sub: rotaInicial.sub,
  sub2: rotaInicial.sub2,
  sub3: rotaInicial.sub3,
});
// irParaTela pode ter trocado a tela (Configurações sem ser adm, aba não
// liberada pelo perfil de acesso): aí a URL vira a da tela inicial.
const telaInicialBarrada = telaNavAtual !== rotaInicial.tela;
const estadoInicialHistorico = history.state && typeof history.state === "object" ? history.state : {};
history.replaceState({
  ...estadoInicialHistorico,
  tela: telaNavAtual,
  idcentral: rotaInicial.idcentral,
  usuarioId: rotaInicial.usuarioId,
  sub: telaInicialBarrada ? undefined : rotaInicial.sub,
  sub2: telaInicialBarrada ? undefined : rotaInicial.sub2,
  sub3: telaInicialBarrada ? undefined : rotaInicial.sub3,
  origem: rotaInicial.tela === "ficha" ? fichaOrigem : undefined,
  indiceHistoricoApp: Number.isInteger(estadoInicialHistorico.indiceHistoricoApp)
    ? estadoInicialHistorico.indiceHistoricoApp
    : 0,
  // A query string fica (filtros da Churn, ?projeto= da Ficha): só cai se a
  // tela foi barrada e a URL virou a da tela inicial.
}, "", telaInicialBarrada ? (CAMINHO_POR_TELA[telaNavAtual] || "/") : window.location.pathname + window.location.search);
atualizarSidebarVoltar();

atualizarStatus();

