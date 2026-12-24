import { Fragment, useEffect, useMemo, type ReactNode } from "react";
import { abrirFormularioChurn } from "../../churn/ModalRegistrarChurn";
import { abrirOcorrenciaFlag } from "../../flags/detalhe/ponte";
import {
  abrirConfigFicha, abrirConfigMigracaoCliente, abrirModalFichaCredencial, buscarUsuariosOpcoes, carregarEstadosBrasil,
  municipiosDoEstado, salvarImplantadoCliente,
} from "../../config-ficha/abrirConfig";
import { VisaoGeral } from "../../visao-geral/VisaoGeral";
import type { PropsVisaoGeral } from "../../visao-geral/tipos";
import { Cabecalho, type PropsCabecalho } from "../Cabecalho";
import { Historico, type PropsHistorico } from "../Historico";
import { AbaAcoes } from "../acoes/AbaAcoes";
import { AbaChurn, type PropsChurn } from "../churn/AbaChurn";
import { AbaFinanceiro, type PropsFinanceiro } from "../financeiro/AbaFinanceiro";
import { AbaImplantacao, type PropsImplantacao } from "../implantacao/AbaImplantacao";
import { AbaInformacoes, type PropsInformacoes } from "../informacoes/AbaInformacoes";
import { AbaMigracao, type PropsMigracao } from "../migracao/AbaMigracao";
import { AbaOnboarding, type PropsOnboarding } from "../onboarding/AbaOnboarding";
import { AbaProjetos, type PropsProjetos } from "../projetos/AbaProjetos";
import {
  clienteCancelado, contatosInformacoes, contatosVisaoGeral, csDaFase, dadosCabecalho, dadosCadastraisVisaoGeral,
  flagAberta, flagVisaoGeral, ICONE_WHATSAPP_SVG, ICONES_CONTATO, indicadoresVisaoGeral, leituraCadastro,
  marcosVisaoGeral, marcosVisiveisNaVisaoGeral, migracaoVisaoGeral, OPCOES_ESTAGIO, QUERY_CONSULTOR_COMERCIAL,
  QUERY_IMPLANTADOR, resumoImplantacao, valoresCadastro,
} from "../dadosFicha";
import { BarraAbasFicha } from "./BarraAbasFicha";
import {
  abrirTratativa, carregarFicha, cliqueAba, descricaoSalva, desfazerChurn, estadoFicha, flagsAtualizar, iniciarMigracao,
  irParaAba, mostrarAba, navegouProjetos, novoProjeto, objetivosSalvos, podeSair, recarregarAposChurn, recarregarNaMigracao,
  recarregarProjetos, subAbaMigracaoMudou, trocarPeriodoUrs, useFicha, type DadosFicha, type EstadoFicha,
} from "./estadoFicha";
import { abrirListaFlags } from "./ModalListaFlags";

// Ficha do cliente (React desde 2026-12-23, rodada 1b): cabeçalho, barra de
// abas e a aba aberta. A raiz React é a própria #tela-ficha-cliente.

const painelNotas = () => document.body.dataset.painelNotas === "1";

function propsCabecalho(dados: DadosFicha): PropsCabecalho {
  const impl = dados.implantacao;
  return {
    implantacao: impl as PropsCabecalho["implantacao"],
    migracao: dados.migracao || null,
    ...dadosCabecalho(impl),
    painelNotas: painelNotas(),
    acoes: {
      abrirConfig: () => abrirConfigFicha(impl as never, dados.migracao as never),
      irParaAba,
      iniciarMigracao: () => { if (impl) iniciarMigracao(impl); },
      novoProjeto: () => { if (impl) novoProjeto(impl); },
      // Sem repassar o churn salvo: o 1º parâmetro de recarregarAposChurn é a aba.
      registrarCancelamento: () => { if (impl) abrirFormularioChurn(impl.id, { aoSalvar: () => recarregarAposChurn() }); },
      flagsMudaram: () => { flagsAtualizar(); },
      tarefaSalva: () => mostrarAba(estadoFicha().aba),
    },
  };
}

// Dados em segundo plano só valem para o cliente aberto.
const deste = <T,>(clienteId: number, de: { clienteId: number | null }, valor: T) => (de.clienteId === clienteId ? valor : null);

function propsVisaoGeral(e: EstadoFicha, dados: DadosFicha): PropsVisaoGeral {
  const impl = dados.implantacao!;
  return {
    clienteId: impl.id,
    clienteNome: impl.cliente || "",
    flag: flagVisaoGeral(impl),
    contatos: contatosVisaoGeral(impl),
    iconeWhatsapp: ICONE_WHATSAPP_SVG,
    iconesContato: ICONES_CONTATO,
    marcos: marcosVisiveisNaVisaoGeral(impl) ? marcosVisaoGeral(impl) : null,
    migracao: migracaoVisaoGeral(dados.migracao),
    chamados: deste(impl.id, e.chamados, e.chamados.valor) as PropsVisaoGeral["chamados"],
    wootric: deste(impl.id, e.wootric, e.wootric.valor),
    health: deste(impl.id, e.health, e.health.valor),
    urs: deste(impl.id, e.urs, e.urs.atual),
    ursCrescimento: deste(impl.id, e.urs, e.urs.crescimento),
    periodoUrs: e.urs.periodo,
    recargaHealth: e.health.recarga,
    dadosCadastrais: dadosCadastraisVisaoGeral(impl, dados.migracao),
    indicadores: indicadoresVisaoGeral(impl),
    acoes: {
      abrirOnboarding: () => { if (podeSair()) mostrarAba("marcos"); },
      abrirTratativa: () => { const a = flagAberta(impl); if (a) abrirTratativa(a); },
      abrirListaFlags: () => abrirListaFlags(impl, abrirTratativa),
      trocarPeriodoUrs: (p) => { trocarPeriodoUrs(p); },
    },
  };
}

function propsHistorico(e: EstadoFicha, dados: DadosFicha): PropsHistorico {
  const impl = dados.implantacao;
  const id = impl?.id ?? -1;
  return {
    implantacao: (impl || null) as PropsHistorico["implantacao"],
    migracoes: (dados.migracoes || []) as PropsHistorico["migracoes"],
    chamados: deste(id, e.chamados, e.chamados.valor),
    chamadosErro: deste(id, e.chamados, e.chamados.erro),
    wootric: deste(id, e.wootric, e.wootric.valor) as PropsHistorico["wootric"],
  };
}

function propsInformacoes(dados: DadosFicha): PropsInformacoes {
  const impl = dados.implantacao!;
  const { idcentral, credencial_configurada, credencial_login } = dados;
  return {
    clienteId: impl.id,
    idcentral,
    estagioAtual: impl.estagio || "",
    valores: valoresCadastro(impl),
    leitura: leituraCadastro(impl, dados.migracoes),
    opcoes: { estagio: OPCOES_ESTAGIO },
    queries: { implantador: QUERY_IMPLANTADOR, comercial: QUERY_CONSULTOR_COMERCIAL },
    contatos: contatosInformacoes(impl),
    iconeWhatsapp: ICONE_WHATSAPP_SVG,
    documentos: dados.documentos || {},
    credencial: { configurada: !!credencial_configurada, login: credencial_login || "" },
    acoes: {
      csDaFase,
      buscarUsuarios: buscarUsuariosOpcoes,
      carregarEstados: carregarEstadosBrasil,
      carregarMunicipios: municipiosDoEstado,
      aposSalvar: async (idcentralSalvo, implantado) => {
        if (implantado !== null) await salvarImplantadoCliente({ id: impl.id }, implantado, false);
        // IdCentral recém-salvo (um admin pode ter trocado nesta edição).
        await carregarFicha(idcentralSalvo, estadoFicha().aba);
      },
      abrirCredencial: () => abrirModalFichaCredencial(idcentral, credencial_login || ""),
      documentosMudaram: (docs) => { dados.documentos = docs as DadosFicha["documentos"]; },
    },
  };
}

function propsImplantacao(dados: DadosFicha): PropsImplantacao {
  const impl = dados.implantacao;
  return {
    implantacao: (impl || null) as PropsImplantacao["implantacao"],
    resumo: impl ? resumoImplantacao(impl) : null,
    acoes: {
      irParaOnboarding: () => { if (podeSair()) mostrarAba("marcos"); },
      descricaoSalva,
      objetivosSalvos,
    },
  };
}

function conteudoAba(e: EstadoFicha, dados: DadosFicha): ReactNode {
  const impl = dados.implantacao;
  switch (e.aba) {
    case "geral":
      return impl ? <div id="ficha-visao-geral"><VisaoGeral key={impl.id} {...propsVisaoGeral(e, dados)} /></div> : null;
    case "informacoes":
      return impl ? <div id="ficha-informacoes-raiz"><AbaInformacoes key={impl.id} {...propsInformacoes(dados)} /></div> : null;
    case "churn": {
      const props: PropsChurn = {
        implantacao: (impl || null) as PropsChurn["implantacao"],
        acoes: {
          salvo: () => recarregarAposChurn("churn"),
          desfazer: () => { if (impl) desfazerChurn(impl.id, impl.cliente || "", () => recarregarAposChurn("geral")); },
          verFlag: (flagId) => { abrirOcorrenciaFlag(flagId, { aoMudar: () => recarregarAposChurn("churn") }); },
        },
      };
      return <div id="ficha-churn-raiz"><AbaChurn key={impl?.id ?? "sem"} {...props} /></div>;
    }
    case "implantacao":
      return <div id="ficha-implantacao-raiz"><AbaImplantacao key={impl?.id ?? "sem"} {...propsImplantacao(dados)} /></div>;
    case "marcos": {
      const props: PropsOnboarding = {
        implantacao: (impl || null) as PropsOnboarding["implantacao"],
        cancelado: clienteCancelado(impl),
        acoes: { recarregar: () => carregarFicha(dados.idcentral, "marcos") },
      };
      return <div id="ficha-onboarding-raiz"><AbaOnboarding {...props} /></div>;
    }
    case "migracao": {
      const props: PropsMigracao = {
        implantacao: (impl || null) as PropsMigracao["implantacao"],
        migracoes: dados.migracoes || [],
        subAba: e.migracaoSubAba.aba,
        acoes: {
          subAbaMudou: subAbaMigracaoMudou,
          iniciarMigracao: () => (impl ? iniciarMigracao(impl) : undefined),
          recarregar: (subAba) => recarregarNaMigracao(dados.idcentral, subAba),
          abrirInformacoes: (migracao) => { if (impl) abrirConfigMigracaoCliente(impl as never, migracao as never); },
        },
      };
      return <div id="ficha-migracao-raiz"><AbaMigracao key={impl?.id ?? "sem"} {...props} /></div>;
    }
    case "projetos": {
      const props: PropsProjetos = {
        implantacao: (impl || null) as PropsProjetos["implantacao"],
        projetos: dados.projetos || [],
        visao: e.projetos.visao,
        abertoId: e.projetos.abertoId,
        acoes: {
          navegou: navegouProjetos,
          recarregar: () => (impl ? recarregarProjetos(impl.id) : undefined),
          novoProjeto: () => { if (impl) novoProjeto(impl); },
        },
      };
      return <div id="ficha-projetos-raiz"><AbaProjetos key={impl?.id ?? "sem"} {...props} /></div>;
    }
    case "financeiro":
      return <div id="ficha-financeiro-raiz"><AbaFinanceiro implantacao={(impl || null) as PropsFinanceiro["implantacao"]} /></div>;
    case "historico":
      return <div id="ficha-historico-raiz" className="ficha-historico-raiz"><Historico {...propsHistorico(e, dados)} /></div>;
    case "acoes":
      return <div id="ficha-acoes-raiz"><AbaAcoes key={impl?.id ?? "sem"} cliente={impl || null} /></div>;
    default:
      return null;
  }
}

export function TelaFicha() {
  const e = useFicha();
  const { dados, aba } = e;

  // Histórico trava a altura do painel; no Detalhado quem liga a classe é o próprio Histórico.
  useEffect(() => {
    const tela = document.getElementById("tela-ficha-cliente");
    if (!tela) return;
    tela.classList.toggle("ficha-na-aba-historico", aba === "historico");
    if (aba !== "historico") tela.classList.remove("ficha-historico-detalhado-ativo");
  }, [aba]);

  const cabecalho = useMemo(() => {
    if (!dados) return null;
    const chave = dados.implantacao?.id ?? dados.migracao?.idcentral ?? "";
    return <Cabecalho key={String(chave)} {...propsCabecalho(dados)} />;
  }, [dados]);

  // Só a Visão Geral e o Histórico mudam com o que chega em segundo plano; as
  // outras abas recebem props novos só quando são desenhadas (ou os dados mudam).
  const comSegundoPlano = aba === "geral" || aba === "historico";
  const conteudo = useMemo(
    () => (dados ? conteudoAba(e, dados) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aba, e.montagem, dados, comSegundoPlano ? e.chamados : null, comSegundoPlano ? e.wootric : null,
      aba === "geral" ? e.urs : null, aba === "geral" ? e.health : null],
  );

  let corpo: ReactNode;
  if (e.erro) corpo = <p className="placeholder" style={{ color: "var(--crm-perigo-text)" }}>{`Erro: ${e.erro}`}</p>;
  else if (!dados) corpo = <p className="placeholder">Carregando...</p>;
  else corpo = <Fragment key={`${aba}-${e.montagem}`}>{conteudo}</Fragment>;

  return (
    <>
      <div id="ficha-cliente-cabecalho">{cabecalho}</div>
      <BarraAbasFicha abas={e.abas} ativa={aba} aoClicar={cliqueAba} />
      <div id="ficha-cliente-corpo">{corpo}</div>
    </>
  );
}
