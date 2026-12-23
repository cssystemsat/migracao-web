// E-mail de boas-vindas (aba Ações da Ficha; antes em static/js/ficha-abas.js).
// Texto padrão da Systemsat com os dados de acesso do cliente preenchidos.
// Enquanto o e-mail do cliente não é informado, aparece o marcador EMAIL DO
// CLIENTE pra não sair em branco por engano.

export const MARCADOR_EMAIL = "EMAIL DO CLIENTE";

export function montarEmailBoasVindas(emailCliente: string, nomeUsuario: string) {
  const email = emailCliente || MARCADOR_EMAIL;
  const assinante = nomeUsuario || "NOME DO USUARIO";

  const paragrafos = [
    "Sejam bem-vindos à Systemsat.",
    "Em nome de toda a nossa equipe, queremos expressar a satisfação em tê-los como parceiros. Estamos animados para embarcar nessa jornada conjunta e confiantes de que essa parceria será um passo importante para alcançarmos excelentes resultados.",
    [
      "Informações de acesso ao SSX:",
      "Acesse a plataforma:",
      `LOGIN: ${email}`,
      "SENHA: admin",
    ].join("\n"),
    [
      "Material de apoio ao uso:",
      "Pensando em proporcionar uma experiência fluida desde o início, disponibilizamos a nossa universidade online — um ambiente completo de aprendizado, desenvolvido para apoiar cada etapa da sua operação dentro da plataforma SSX.",
      "Lá, vocês terão acesso a trilhas de treinamento estruturadas, conteúdos práticos, vídeos explicativos e boas práticas de mercado, tudo organizado para acelerar a adoção da plataforma e potencializar os resultados da operação.",
    ].join("\n\n"),
    [
      "Informações de acesso à universidade:",
      "Link: https://universidadesystemsat.com.br/login",
      `E-mail: ${email}`,
      "Senha provisória: 123456",
    ].join("\n"),
    "Recomendamos que a equipe explore os conteúdos desde o início — isso fará toda a diferença na autonomia e performance ao longo da jornada.",
    "Conte conosco ao longo desse caminho. Estamos à disposição para apoiar no que for necessário para o sucesso da operação.",
    [
      "Atenciosamente,",
      assinante,
      "Sucesso do Cliente",
    ].join("\n"),
  ];
  return {
    assunto: "Sejam bem-vindos à Systemsat!",
    corpo: paragrafos.join("\n\n"),
  };
}

// Troca só as linhas "LOGIN:" e "E-mail:" (com âncora de linha), em vez de
// gerar o texto de novo: o resto do que a pessoa já editou não se perde.
export function trocarEmailNoCorpo(corpo: string, emailDigitado: string) {
  const novo = emailDigitado.trim() || MARCADOR_EMAIL;
  return corpo.replace(/^LOGIN: .*$/m, `LOGIN: ${novo}`).replace(/^E-mail: .*$/m, `E-mail: ${novo}`);
}
