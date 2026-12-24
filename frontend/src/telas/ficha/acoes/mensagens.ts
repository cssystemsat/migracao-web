import { nomeCurtoEtapa, regrasMarcos, type Marco } from "../../implantacao/marcos";
import { linkWhatsapp, type ClienteFicha } from "../dadosFicha";
import { concluidosNoRascunho, rascunhoInicial } from "../onboarding/marcosFicha";

// Mensagens padrão da aba Ações da Ficha: textos, campos e funções puras.
// Mensagem nova = um item a mais em MENSAGENS; a lista da aba e o modal se
// montam a partir daqui. O sistema só monta o texto: quem envia é a pessoa.

export type Canal = "email" | "whatsapp";
export const CANAL_ROTULO: Record<Canal, string> = { email: "E-mail", whatsapp: "WhatsApp" };
export const CANAL_BOTAO: Record<Canal, string> = { email: "Gerar e-mail", whatsapp: "Gerar mensagem" };

export const TOPICOS = ["Implantação", "Migração", "Onboarding"] as const;
export type Topico = (typeof TOPICOS)[number];

// Link da pesquisa de CSAT. Quando existir, preenche o campo sozinho.
export const LINK_CSAT = "";

// --- Campos do modal e dados do cliente ------------------------------------

export type Valores = { email: string; linkCsat: string; marco: string; avancos: string };
export type Campo = {
  id: keyof Valores;
  tipo: "email" | "url" | "marco" | "linhas";
  rotulo: string;
  placeholder?: string;
};

// O que vem do cadastro do cliente e do usuário logado.
export type Contexto = { contato: string; empresa: string; usuario: string; email: string; whatsapp: string | null; marco: string };

const primeiroNome = (nome?: string | null) => (nome || "").trim().split(/\s+/)[0];

// Último marco concluído (mesma regra da aba Onboarding, que cobre cliente
// antigo só com a etapa); sem nenhum, o primeiro.
function ultimoMarcoConcluido(cliente: ClienteFicha | null) {
  return (cliente && concluidosNoRascunho(rascunhoInicial(cliente)).at(-1)) || regrasMarcos().marcos[0];
}

export function contextoDoCliente(cliente: ClienteFicha | null, usuario: string): Contexto {
  return {
    contato: primeiroNome(cliente?.decisor_nome),
    empresa: (cliente?.cliente || "").trim(),
    usuario: usuario.trim(),
    email: (cliente?.email || "").trim(),
    whatsapp: linkWhatsapp(cliente?.decisor_whatsapp),
    marco: ultimoMarcoConcluido(cliente),
  };
}

export const valoresIniciais = (ctx: Contexto): Valores => ({ email: ctx.email, linkCsat: LINK_CSAT, marco: ctx.marco, avancos: "" });

// --- Marcadores do que ainda falta preencher -------------------------------

export const MARCADORES = {
  email: "[E-MAIL DO CLIENTE]",
  linkCsat: "[LINK DA PESQUISA]",
  contato: "[NOME DO CONTATO]",
  empresa: "[NOME DA EMPRESA]",
  usuario: "[SEU NOME]",
} as const;

// Troca os marcadores dos campos já preenchidos, sem tocar no resto do texto.
export function trocarMarcadores(texto: string, valores: Valores) {
  return (["email", "linkCsat"] as const).reduce((t, id) => {
    const valor = valores[id].trim();
    return valor ? t.replaceAll(MARCADORES[id], () => valor) : t;
  }, texto);
}

// Só os marcadores que o código gera: colchetes digitados pela pessoa não contam.
export const marcadoresPendentes = (texto: string) =>
  Object.values(MARCADORES).filter((m) => texto.includes(m)).map((m) => m.slice(1, -1));

// --- Textos ----------------------------------------------------------------

type Dados = { contato: string; empresa: string; usuario: string; marco: string; avancos: string };

// O que o modal precisa para abrir uma mensagem (padrão ou template pessoal).
type Conteudo = {
  id: string;
  titulo: string;
  campos: Campo[];
  // Texto com os marcadores dos campos; montarMensagem troca pelos valores.
  texto: (d: Dados) => string;
};
type PorCanal = { canal: "email"; assunto: string } | { canal: "whatsapp" };
export type MensagemAberta = Conteudo & PorCanal;
export type Mensagem = MensagemAberta & {
  topico: Topico;
  descricao: string;
  // Não dá para "Salvar como meu template" (tem senha ou campos próprios).
  semTemplate?: boolean;
};

const paragrafos = (...partes: string[]) => partes.filter(Boolean).join("\n\n");
const linhas = (...partes: string[]) => partes.join("\n");

const saudacaoEmail = (d: Dados) => (d.contato ? `Olá, ${d.contato}!` : "Olá!");
const saudacaoWhatsapp = (d: Dados) => (d.contato ? `Olá, ${d.contato}! Tudo bem?` : "Olá, tudo bem?");
const assinatura = (d: Dados) => linhas("Atenciosamente,", d.usuario, "Sucesso do Cliente");

export const rotuloMarco = (marco: string) => `${nomeCurtoEtapa(marco)}: ${regrasMarcos().info[marco as Marco].nome}`;

function proximoPasso(marco: string) {
  const { marcos } = regrasMarcos();
  const proximo = marcos[marcos.indexOf(marco as Marco) + 1];
  return proximo
    ? `O próximo passo é o ${rotuloMarco(proximo)}.`
    : "Com isso, vocês concluíram todos os marcos do plano de sucesso.";
}

const CAMPO_DESTINATARIO: Campo = {
  id: "email", tipo: "email", rotulo: "E-mail do cliente (destinatário)", placeholder: "Opcional: preenche o destinatário no Gmail",
};
const CAMPO_LINK_CSAT: Campo = { id: "linkCsat", tipo: "url", rotulo: "Link da pesquisa", placeholder: "https://" };

export const MENSAGENS: Mensagem[] = [
  {
    id: "boas-vindas-email",
    topico: "Implantação",
    canal: "email",
    titulo: "E-mail de boas-vindas",
    descricao: "Apresentação formal com os dados de acesso.",
    campos: [{
      id: "email", tipo: "email", rotulo: "E-mail do cliente (login na plataforma)",
      placeholder: "Entra no texto e no destinatário",
    }],
    assunto: "Sejam bem-vindos à Systemsat!",
    semTemplate: true,
    texto: (d) => paragrafos(
      "Sejam bem-vindos à Systemsat.",
      "Em nome de toda a nossa equipe, queremos expressar a satisfação em tê-los como parceiros. Estamos animados para embarcar nessa jornada conjunta e confiantes de que essa parceria será um passo importante para alcançarmos excelentes resultados.",
      linhas(
        "Informações de acesso ao SSX:",
        "Acesse a plataforma:",
        `LOGIN: ${MARCADORES.email}`,
        "SENHA: admin",
      ),
      "Material de apoio ao uso:",
      "Pensando em proporcionar uma experiência fluida desde o início, disponibilizamos a nossa universidade online — um ambiente completo de aprendizado, desenvolvido para apoiar cada etapa da sua operação dentro da plataforma SSX.",
      "Lá, vocês terão acesso a trilhas de treinamento estruturadas, conteúdos práticos, vídeos explicativos e boas práticas de mercado, tudo organizado para acelerar a adoção da plataforma e potencializar os resultados da operação.",
      linhas(
        "Informações de acesso à universidade:",
        "Link: https://universidadesystemsat.com.br/login",
        `E-mail: ${MARCADORES.email}`,
        "Senha provisória: 123456",
      ),
      "Recomendamos que a equipe explore os conteúdos desde o início — isso fará toda a diferença na autonomia e performance ao longo da jornada.",
      "Conte conosco ao longo desse caminho. Estamos à disposição para apoiar no que for necessário para o sucesso da operação.",
      assinatura(d),
    ),
  },
  {
    id: "boas-vindas-whatsapp",
    topico: "Implantação",
    canal: "whatsapp",
    titulo: "Mensagem de boas-vindas",
    descricao: "Primeiro contato, para se apresentar e abrir a conversa.",
    campos: [],
    texto: (d) => paragrafos(
      saudacaoWhatsapp(d),
      `Aqui é ${d.usuario}, da Systemsat. Seja muito bem-vindo(a)! 👋`,
      `Vou acompanhar a implantação da ${d.empresa} e serei seu contato por aqui.`,
      "Os dados de acesso à plataforma SSX e à Universidade Systemsat vão por e-mail. Pode me confirmar se chegaram?",
      "Qualquer dúvida nesse começo, é só me chamar.",
    ),
  },
  {
    id: "universidade",
    topico: "Implantação",
    canal: "whatsapp",
    titulo: "Orientações sobre a Universidade",
    descricao: "Como acessar e por onde começar.",
    campos: [],
    texto: (d) => paragrafos(
      saudacaoWhatsapp(d),
      `Passando para falar da *Universidade Systemsat*, nosso ambiente de treinamento online. Lá a equipe da ${d.empresa} encontra trilhas e vídeos sobre o uso da plataforma SSX.`,
      linhas(
        "Para começar:",
        "1. Acesse https://universidadesystemsat.com.br/login",
        "2. Entre com os dados que estão no e-mail de boas-vindas",
        "3. Comece pelas trilhas básicas da plataforma",
      ),
      "Vale compartilhar com quem vai usar o SSX no dia a dia. Se não encontrar o e-mail ou tiver dificuldade para entrar, me avise.",
    ),
  },
  {
    id: "finalizacao-csat",
    topico: "Implantação",
    canal: "email",
    titulo: "Finalização e CSAT",
    descricao: "Encerramento da implantação e pesquisa.",
    campos: [CAMPO_DESTINATARIO, CAMPO_LINK_CSAT],
    assunto: "Implantação concluída: conte como foi",
    texto: (d) => paragrafos(
      saudacaoEmail(d),
      `A implantação da ${d.empresa} foi concluída. Obrigado pela parceria e pela dedicação da equipe durante essa etapa.`,
      linhas(
        "Queremos saber como foi a experiência. A pesquisa é rápida, e a sua resposta nos ajuda a melhorar as próximas implantações:",
        MARCADORES.linkCsat,
      ),
      "O acompanhamento continua: a equipe de Sucesso do Cliente segue com vocês nas próximas etapas de uso da plataforma.",
      assinatura(d),
    ),
  },
  {
    id: "orientacoes-migracao",
    topico: "Migração",
    canal: "email",
    titulo: "Orientações sobre a migração",
    descricao: "Etapas e o que precisamos do cliente.",
    campos: [CAMPO_DESTINATARIO],
    assunto: "Orientações sobre a migração para o SSX",
    texto: (d) => paragrafos(
      saudacaoEmail(d),
      `Vamos iniciar a migração da ${d.empresa} para a plataforma SSX. Veja como o processo funciona:`,
      linhas(
        "1. Análise e coleta de dados: levantamos as informações da plataforma atual.",
        "2. Envio de comandos: os rastreadores são direcionados para o SSX.",
        "3. Conferência: verificamos se os veículos estão comunicando e reenviamos os comandos quando necessário.",
      ),
      linhas(
        "O que precisamos de vocês:",
        "- Acesso à plataforma atual, para coletarmos os dados.",
        "- Uma pessoa de contato para tirar dúvidas durante o processo.",
        "- Aviso sobre veículos parados, em manutenção ou sem uso, porque eles podem demorar mais para comunicar.",
      ),
      "Importante: mantenha a plataforma atual ativa até confirmarmos o fim da migração.",
      "Vamos informar cada avanço por aqui.",
      assinatura(d),
    ),
  },
  {
    id: "conclusao-marco",
    topico: "Onboarding",
    canal: "whatsapp",
    titulo: "Conclusão de marco",
    descricao: "Marco concluído e próximo passo.",
    semTemplate: true,
    campos: [
      { id: "marco", tipo: "marco", rotulo: "Marco concluído" },
      { id: "avancos", tipo: "linhas", rotulo: "Principais avanços", placeholder: "Um avanço por linha (opcional)" },
    ],
    texto: (d) => paragrafos(
      saudacaoWhatsapp(d),
      `Boa notícia: a ${d.empresa} concluiu o *${rotuloMarco(d.marco)}*! 🎉`,
      d.avancos ? linhas("Principais avanços:", d.avancos) : "",
      proximoPasso(d.marco),
      "Conte com a gente!",
    ),
  },
];

export function montarMensagem(mensagem: MensagemAberta, ctx: Contexto, valores: Valores) {
  const texto = mensagem.texto({
    contato: ctx.contato,
    empresa: ctx.empresa || MARCADORES.empresa,
    usuario: ctx.usuario || MARCADORES.usuario,
    marco: valores.marco,
    avancos: valores.avancos.split("\n").map((l) => l.trim()).filter(Boolean).join("\n"),
  });
  return trocarMarcadores(texto, valores);
}

// --- Templates pessoais ("Meus templates") ---------------------------------

export const VARIAVEIS = [
  { nome: "contato", rotulo: "Nome do contato" },
  { nome: "empresa", rotulo: "Empresa" },
  { nome: "usuario", rotulo: "Meu nome" },
] as const;
type Variavel = (typeof VARIAVEIS)[number]["nome"];
const VARIAVEL = /\{([^{}\n]+)\}/g;
const conhecida = (nome: string): nome is Variavel => VARIAVEIS.some((v) => v.nome === nome);

export const variaveisDesconhecidas = (texto: string) =>
  [...new Set([...texto.matchAll(VARIAVEL)].filter(([, nome]) => !conhecida(nome)).map(([inteira]) => inteira))];

// Numa passada só: valor com chaves não é trocado de novo. Sem contato vira
// marcador, porque no texto livre não dá para ajustar a saudação.
const trocarVariaveis = (texto: string, d: Pick<Dados, Variavel>) =>
  texto.replace(VARIAVEL, (inteira, nome: string) => (conhecida(nome) ? d[nome] || MARCADORES[nome] : inteira));

export type CorpoTemplate = { nome: string; canal: Canal; assunto: string; corpo: string };
export type MeuTemplate = CorpoTemplate & { id: number };

// Template pessoal no formato que o ModalMensagem abre.
export function abrirTemplate(t: CorpoTemplate & { id?: number }, ctx: Contexto): MensagemAberta {
  const link = t.corpo.includes(MARCADORES.linkCsat) ? [CAMPO_LINK_CSAT] : [];
  const base = { id: `template-${t.id ?? "novo"}`, titulo: t.nome, texto: (d: Dados) => trocarVariaveis(t.corpo, d) };
  return t.canal === "email"
    ? { ...base, canal: "email", assunto: trocarVariaveis(t.assunto, ctx), campos: [CAMPO_DESTINATARIO, ...link] }
    : { ...base, canal: "whatsapp", campos: link };
}

const COMO_VARIAVEIS: Dados = { contato: "{contato}", empresa: "{empresa}", usuario: "{usuario}", marco: "", avancos: "" };
export const ASSINATURA_TEMPLATE = `\n\n${assinatura(COMO_VARIAVEIS)}`;

// Mensagem padrão -> template pessoal, com as variáveis no lugar dos dados.
export const mensagemComoTemplate = (m: Mensagem): CorpoTemplate => ({
  nome: m.titulo,
  canal: m.canal,
  assunto: m.canal === "email" ? m.assunto : "",
  corpo: m.texto(COMO_VARIAVEIS).replaceAll(MARCADORES.linkCsat, () => LINK_CSAT || MARCADORES.linkCsat),
});

// --- Links de envio --------------------------------------------------------

// O corpo não vai na URL: o e-mail de boas-vindas tem senha, e a URL fica no
// histórico do navegador.
export function urlGmail(destinatario: string, assunto: string) {
  const para = destinatario.trim();
  return `https://mail.google.com/mail/?view=cm&fs=1${para ? `&to=${encodeURIComponent(para)}` : ""}&su=${encodeURIComponent(assunto)}`;
}

export const urlWhatsapp = (link: string, texto: string) => `${link}?text=${encodeURIComponent(texto)}`;
