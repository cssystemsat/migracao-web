// Quem está logado, lido do <body> (templates/index.html), igual ao
// USUARIO_ID_ATUAL do nucleo.js e ao podeOperarFicha do ficha-historico.js.
export const usuarioAtualId = () => document.body.dataset.usuarioId || "";
export const podeOperar = () => document.body.dataset.usuarioPerfil !== "visualizacao";
