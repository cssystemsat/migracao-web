// A tela é do React Router (frontend/src/main.tsx, carregado depois deste
// arquivo). A casca já se acerta com a URL aqui, sem esperar o React; o
// roteador chama de novo ao montar (e redireciona URL barrada ou inválida).
aplicarRotaNaCasca(window.location.pathname, history.state?.usr);

atualizarStatus();

