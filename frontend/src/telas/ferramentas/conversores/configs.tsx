import type { ComponentType, ReactNode } from "react";
import {
  AjustesAreas, AjustesClientes, AjustesColaboradores, AjustesRastreadores, AjustesSimcards, AjustesUo, AjustesVeiculos,
  type AcoesAjuste,
} from "./Ajustes";

// O que muda de um conversor para outro. Rotas: /api/conversor-<tipo>/...
// (padrão em "Padrão dos Conversores" na DOCUMENTACAO_TECNICA). Textos iguais
// aos da versão antiga (templates/telas/ferramentas/conversor-<tipo>.html).

export type TipoConversor = "clientes" | "veiculos" | "rastreadores" | "simcards" | "colaboradores" | "uo" | "areas";

// Botão "Templates" / "Categorias/Grupos": lista os valores usados na
// planilha que precisam já existir na SSX; "Verificar cadastro na SSX" marca
// o que falta.
export type ListaReferencia = { titulo: string; campos: string[]; separarVirgula?: boolean; chave: string };
export type ConfigReferencias = {
  botao: string;
  dicaBotao: string;
  titulo: string;
  legendaInicial: string;
  rota: string;
  erro: string;
  listas: ListaReferencia[];
};

export type ConfigConversor = {
  tipo: TipoConversor;
  nome: string; // "Conversor de SIM Cards"
  rotuloArquivo: string;
  dicaMapeamento: ReactNode;
  tipoImportacao: string; // /api/import/params/<tipo>
  textoLogin: string;
  dicaVerificar: string;
  erroVerificar: string;
  resultadoVerificar: (total: number, verificados: number) => string;
  dicaImportar: string;
  // null: sem arquivo de importação (Unidade Organizacional só tem API).
  baixar: { titulo: string; texto: (n: number) => string } | null;
  referencias?: ConfigReferencias;
  Ajustes: ComponentType<{ acoes: AcoesAjuste }>;
};

const DICA_MANUAL = (
  <>Vem pré-preenchido na ordem oficial do manual da SSX (1ª coluna da planilha → 1º campo, e assim por diante), independente do nome da coluna — ajuste o que precisar. Campos com <strong>*</strong> são obrigatórios. Deixe em branco o que não existir na sua planilha — dá pra preencher na tabela depois.</>
);

const LEGENDA_INICIAL = 'Valores usados na planilha — clique em "Verificar cadastro na SSX" pra ver o que já está cadastrado.';

// Masculino: "3 clientes não passaram ... rejeitados ... só os válidos".
const textoBaixarErro = (um: string, varios: string) => (n: number) =>
  `${n} ${n === 1 ? `${um} não passou` : `${varios} não passaram`} na validação e podem ser rejeitados pelo SSX na importação. Baixe só os válidos, ou inclua os com erro pra corrigir depois.`;

const resultadoSsx = (com: string, sem: string) => (total: number, verificados: number) =>
  total ? `${total} de ${verificados} registro(s) ${com}` : `${sem.replace("{n}", String(verificados))}`;

const NENHUM_PROBLEMA = "Nenhum problema encontrado entre os {n} registro(s) verificados (duplicata e referências na SSX).";

export const CONVERSORES: Record<TipoConversor, ConfigConversor> = {
  clientes: {
    tipo: "clientes",
    nome: "Conversor de Clientes",
    rotuloArquivo: "Carregar planilha de clientes",
    dicaMapeamento: DICA_MANUAL,
    tipoImportacao: "cliente",
    textoLogin: "Necessário pra verificar se algum desses clientes já existe na SSX.",
    dicaVerificar: "Verifica, na SSX, se já existe cliente ativo com o mesmo código de integração, CPF/CNPJ ou login",
    erroVerificar: "Falha ao verificar duplicidade na SSX.",
    resultadoVerificar: resultadoSsx(
      "com possível duplicata na SSX (só clientes ativos são comparados).",
      "Nenhuma duplicata encontrada entre os {n} registro(s) verificados (só clientes ativos são comparados).",
    ),
    dicaImportar: "Importa os clientes direto pela API da SSX, sem precisar baixar e subir o arquivo manualmente",
    baixar: { titulo: "Tem cliente com erro na planilha", texto: textoBaixarErro("cliente", "clientes") },
    referencias: {
      botao: "Templates",
      dicaBotao: "Lista os Templates de cliente e Perfis de acesso usados na planilha, marcando quais já estão cadastrados na SSX e quais faltam",
      titulo: "Templates, UO e Perfis de acesso usados na planilha",
      legendaInicial: LEGENDA_INICIAL,
      rota: "listar-templates-perfis",
      erro: "Falha ao consultar templates/UO/perfis na SSX.",
      listas: [
        { titulo: "Template de Cliente", campos: ["template_cliente"], chave: "templates" },
        { titulo: "Unidade Organizacional", campos: ["unidade_organizacional"], chave: "uos" },
        { titulo: "Perfil de Acesso do Usuário", campos: ["perfil_acesso"], chave: "perfis" },
      ],
    },
    Ajustes: AjustesClientes,
  },
  veiculos: {
    tipo: "veiculos",
    nome: "Conversor de Veículos",
    rotuloArquivo: "Carregar planilha de veículos",
    dicaMapeamento: DICA_MANUAL,
    tipoImportacao: "veiculo",
    textoLogin: "Necessário pra verificar se algum desses veículos já existe na SSX.",
    dicaVerificar: "Verifica, na SSX: se já existe veículo cadastrado com o mesmo código de integração ou placa (duplicata) e se Cliente, Template do rastreador, APN e Responsável já estão cadastrados na SSX (referências)",
    erroVerificar: "Falha ao verificar duplicidade na SSX.",
    resultadoVerificar: resultadoSsx(
      "com possível problema na SSX (duplicata ou referência — cliente, template, APN, responsável — não cadastrada).",
      NENHUM_PROBLEMA,
    ),
    dicaImportar: "Importa os veículos direto pela API da SSX, sem precisar baixar e subir o arquivo manualmente",
    baixar: { titulo: "Tem veículo com erro na planilha", texto: textoBaixarErro("veículo", "veículos") },
    referencias: {
      botao: "Templates",
      dicaBotao: "Lista os Templates de rastreador e APNs usados na planilha, marcando quais já estão cadastrados na SSX e quais faltam",
      titulo: "Templates e APNs usados na planilha",
      legendaInicial: LEGENDA_INICIAL,
      rota: "listar-templates-apns",
      erro: "Falha ao consultar templates/APNs na SSX.",
      listas: [
        { titulo: "Template de Rastreador", campos: ["rastreador1_template", "rastreador2_template"], chave: "templates" },
        { titulo: "APN", campos: ["rastreador1_apn1", "rastreador1_apn2", "rastreador2_apn1", "rastreador2_apn2"], chave: "apns" },
      ],
    },
    Ajustes: AjustesVeiculos,
  },
  rastreadores: {
    tipo: "rastreadores",
    nome: "Conversor de Rastreadores",
    rotuloArquivo: "Carregar planilha de rastreadores",
    dicaMapeamento: (
      <>Vem pré-preenchido na ordem oficial do manual da SSX (1ª coluna da planilha → 1º campo, e assim por diante), independente do nome da coluna — ajuste o que precisar. Campos com <strong>*</strong> são obrigatórios (ou <strong>(condicional)</strong>, conforme outros campos da linha). Deixe em branco o que não existir na sua planilha — dá pra preencher na tabela depois.</>
    ),
    tipoImportacao: "rastreador",
    textoLogin: "Necessário pra verificar se algum desses rastreadores já existe na SSX.",
    dicaVerificar: "Verifica, na SSX: se já existe rastreador cadastrado com o mesmo código de integração ou identificação (duplicata) e se Template, Status, Cliente e os ICCIDs já estão cadastrados na SSX (referências)",
    erroVerificar: "Falha ao verificar duplicidade na SSX.",
    resultadoVerificar: resultadoSsx(
      "com possível problema na SSX (duplicata ou referência — template, status, cliente, ICCID — não cadastrada).",
      NENHUM_PROBLEMA,
    ),
    dicaImportar: "Importa os rastreadores direto pela API da SSX, sem precisar baixar e subir o arquivo manualmente",
    baixar: { titulo: "Tem rastreador com erro na planilha", texto: textoBaixarErro("rastreador", "rastreadores") },
    referencias: {
      botao: "Templates",
      dicaBotao: "Lista os Templates e Status de rastreador usados na planilha, marcando quais já estão cadastrados na SSX e quais faltam",
      titulo: "Templates e Status usados na planilha",
      legendaInicial: LEGENDA_INICIAL,
      rota: "listar-templates-status",
      erro: "Falha ao consultar templates/status na SSX.",
      listas: [
        { titulo: "Template de Rastreador", campos: ["template"], chave: "templates" },
        { titulo: "Status de Rastreador", campos: ["status"], chave: "status" },
      ],
    },
    Ajustes: AjustesRastreadores,
  },
  simcards: {
    tipo: "simcards",
    nome: "Conversor de SIM Cards",
    rotuloArquivo: "Carregar planilha de SIM cards",
    dicaMapeamento: DICA_MANUAL,
    tipoImportacao: "simcard",
    textoLogin: "Necessário pra verificar se algum desses SIM cards já existe na SSX.",
    dicaVerificar: "Verifica, na SSX, se já existe SIM card cadastrado com o mesmo ICCID (duplicata)",
    erroVerificar: "Falha ao verificar duplicidade na SSX.",
    resultadoVerificar: resultadoSsx(
      "com ICCID já cadastrado na SSX.",
      "Nenhum ICCID duplicado encontrado entre os {n} registro(s) verificados.",
    ),
    dicaImportar: "Importa os SIM cards direto pela API da SSX, sem precisar baixar e subir o arquivo manualmente",
    baixar: { titulo: "Tem SIM card com erro na planilha", texto: textoBaixarErro("SIM card", "SIM cards") },
    Ajustes: AjustesSimcards,
  },
  colaboradores: {
    tipo: "colaboradores",
    nome: "Conversor de Colaboradores",
    rotuloArquivo: "Carregar planilha de colaboradores",
    dicaMapeamento: DICA_MANUAL,
    tipoImportacao: "colaborador",
    textoLogin: "Necessário pra verificar se algum desses colaboradores já existe na SSX.",
    dicaVerificar: "Verifica, na SSX, se já existe colaborador com o mesmo código de integração, CPF ou login, e se Unidade organizacional/Perfil de acesso já estão cadastrados",
    erroVerificar: "Falha ao verificar na SSX.",
    resultadoVerificar: resultadoSsx(
      "com possível problema na SSX (duplicata de código/CPF/login, ou Unidade organizacional/Perfil de acesso não cadastrado).",
      NENHUM_PROBLEMA,
    ),
    dicaImportar: "Importa os colaboradores direto pela API da SSX, sem precisar baixar e subir o arquivo manualmente",
    baixar: { titulo: "Tem colaborador com erro na planilha", texto: textoBaixarErro("colaborador", "colaboradores") },
    Ajustes: AjustesColaboradores,
  },
  uo: {
    tipo: "uo",
    nome: "Conversor de Unidades Organizacionais",
    rotuloArquivo: "Carregar planilha de Unidades Organizacionais",
    dicaMapeamento: (
      <>Vem pré-preenchido na ordem dos campos aceitos pela API (1ª coluna da planilha → 1º campo, e assim por diante), independente do nome da coluna — ajuste o que precisar. Campos com <strong>*</strong> são obrigatórios. Deixe em branco o que não existir na sua planilha — dá pra preencher na tabela depois.</>
    ),
    tipoImportacao: "uo",
    textoLogin: "Necessário pra verificar se alguma dessas Unidades Organizacionais já existe na SSX.",
    dicaVerificar: "Verifica, na SSX, se o código já existe (duplicata) e se Unidade pai/Cliente já estão cadastrados",
    erroVerificar: "Falha ao verificar na SSX.",
    resultadoVerificar: resultadoSsx(
      "com algum alerta (código já cadastrado, ou Unidade pai/Cliente não encontrados na SSX).",
      "Nenhum alerta encontrado entre os {n} registro(s) verificados.",
    ),
    dicaImportar: "Importa as Unidades Organizacionais direto pela API da SSX — não existe arquivo de importação pra esse cadastro",
    baixar: null,
    Ajustes: AjustesUo,
  },
  areas: {
    tipo: "areas",
    nome: "Conversor de Áreas",
    rotuloArquivo: "Carregar planilha de áreas",
    dicaMapeamento: DICA_MANUAL,
    tipoImportacao: "area",
    textoLogin: "Necessário pra verificar se a Categoria/Grupo dessas áreas já existem na SSX.",
    dicaVerificar: "Verifica, na SSX, se os códigos de Categoria e Grupo da planilha já estão cadastrados (a própria importação não existe pra conferir duplicidade de área)",
    erroVerificar: "Falha ao verificar referências na SSX.",
    resultadoVerificar: resultadoSsx(
      "com Categoria/Grupo ainda não cadastrado na SSX.",
      "Categoria e Grupo de todos os {n} registro(s) já estão cadastrados na SSX.",
    ),
    dicaImportar: "Importa as áreas direto pela API da SSX, sem precisar baixar e subir o arquivo manualmente",
    baixar: {
      titulo: "Tem área com erro na planilha",
      texto: (n) => `${n} ${n === 1 ? "área não passou" : "áreas não passaram"} na validação e podem ser rejeitadas pelo SSX na importação. Baixe só as válidas, ou inclua as com erro pra corrigir depois.`,
    },
    referencias: {
      botao: "Categorias/Grupos",
      dicaBotao: "Lista as Categorias e Grupos usados na planilha, marcando quais já estão cadastrados na SSX e quais faltam",
      titulo: "Categorias e Grupos usados na planilha",
      legendaInicial: LEGENDA_INICIAL,
      rota: "listar-categorias-grupos",
      erro: "Falha ao consultar categorias/grupos na SSX.",
      listas: [
        { titulo: "Categoria", campos: ["categoria"], separarVirgula: true, chave: "categorias" },
        { titulo: "Grupo", campos: ["grupo"], chave: "grupos" },
      ],
    },
    Ajustes: AjustesAreas,
  },
};
