import { dataBr } from "../../clientes-crm/dados";
import { MOMENTOS_CLIENTE, PERSONAS_CLIENTE } from "../../cadastro-cliente/opcoes";
import {
  abrirCorrespondencia, cancelarEdicao, entrarEdicao, mudarCampos, salvarCadastro, temCorrespondencia,
  useCadastro, type ValoresCadastro,
} from "./cadastro";
import {
  Campo, Localizacao, Secao, SelectUsuario, type BuscarUsuarios, type CampoFicha, type CarregarEstados, type CarregarMunicipios,
  type Opcao,
} from "./Campos";
import { CardCredencial, CardDocumentos, Completude, ContatosRapidos, type ContatoRapido, type Documentos } from "./Lateral";
import { IconeMais } from "../../../componentes/Botao";

// Aba Informações da Ficha: ficha cadastral no formato CRM/ERP, em leitura
// por padrão; "Editar" põe a página toda em modo edição (decisão da
// usuária, sem lápis por seção). A TelaFicha monta os props: valores do
// cadastro, textos já calculados em dadosFicha.ts (fase, flag, situação,
// indicadores...), listas do modal de cadastro e as ações (usuários por
// carteira, estados/cidades, "implantado", recarregar a Ficha, credencial).

export type LeituraCadastro = {
  faseVida: string;
  faseEntrada: string;
  flag: string;
  // "Sim · desde 10/12/2026 · Duda" (texto do "Sim" na leitura).
  implantadoSim: string;
  // Fases em que o cliente é sempre implantado (campo travado).
  fasesSempreImplantado: string[];
  migracao: string;
  objetivos: string;
  situacao: { status: string; etapa: string; dias: string; sem_acao: string } | null;
  indicadores: [string, string][] | null;
};
export type PropsInformacoes = {
  clienteId: number;
  idcentral: string;
  estagioAtual: string;
  valores: ValoresCadastro;
  leitura: LeituraCadastro;
  // Persona e Momento são listas fixas (telas/cadastro-cliente/opcoes.ts).
  opcoes: { estagio: Opcao[] };
  queries: { implantador: string; comercial: string };
  contatos: ContatoRapido[];
  iconeWhatsapp: string;
  documentos: Documentos;
  credencial: { configurada: boolean; login?: string | null };
  acoes: {
    csDaFase: (estagio: string) => { rotulo: string; query: string };
    buscarUsuarios: BuscarUsuarios;
    carregarEstados: CarregarEstados;
    carregarMunicipios: CarregarMunicipios;
    aposSalvar: (idcentral: string, implantado: boolean | null) => Promise<void> | void;
    abrirCredencial: () => void;
    documentosMudaram: (docs: Documentos) => void;
  };
};

const perfil = () => document.body.dataset.usuarioPerfil || "adm";
const moeda = (v: string) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const camposEndereco = (prefixo: string): CampoFicha[] => [
  { chave: `${prefixo}_cep`, rotulo: "CEP", tipo: "texto", mascara: "cep", placeholder: "00000-000" },
  { chave: `${prefixo}_logradouro`, rotulo: "Logradouro", tipo: "texto", placeholder: "Rua, avenida..." },
  { chave: `${prefixo}_numero`, rotulo: "Número", tipo: "texto" },
  { chave: `${prefixo}_complemento`, rotulo: "Complemento", tipo: "texto" },
  { chave: `${prefixo}_bairro`, rotulo: "Bairro", tipo: "texto" },
];

export function AbaInformacoes(p: PropsInformacoes) {
  const cad = useCadastro();
  const editando = cad.clienteId === p.clienteId;
  const valores = editando ? cad.valores : p.valores;
  const salvando = editando && cad.salvando;
  const ehAdmin = perfil() === "adm";
  const travadoAdmin = ehAdmin ? null : "Só administradores alteram este campo.";
  const sempreImplantado = p.leitura.fasesSempreImplantado.includes(p.estagioAtual);
  const cs = p.acoes.csDaFase(valores.estagio || p.estagioAtual);
  // CS depois de trocar a fase na edição: lista da fase nova, com "pendente".
  const faseTrocada = editando && valores.estagio !== cad.original.estagio;
  const comum = { valores, editando, buscarUsuarios: p.acoes.buscarUsuarios };
  const mostrarCorresp = editando ? cad.correspAberto : temCorrespondencia(valores);

  const identificacao: CampoFicha[] = [
    { chave: "cliente", rotulo: "Cliente", tipo: "texto", full: true, placeholder: "Nome da central" },
    { chave: "idcentral", rotulo: "IdCentral", tipo: "texto", travado: travadoAdmin },
    { chave: "codigo_idcentral", rotulo: "Código IdCentral", tipo: "texto", travado: travadoAdmin },
    { chave: "base_ssx", rotulo: "Base SSX", tipo: "texto", travado: travadoAdmin, placeholder: "Ex.: SSX_WEBTRAC" },
    { chave: "cnpj", rotulo: "CNPJ", tipo: "texto", mascara: "cnpj", placeholder: "00.000.000/0000-00" },
    { chave: "data_entrada", rotulo: "Data de entrada", tipo: "data", exibir: (v) => dataBr(v) || v },
    { chave: "estagio", rotulo: "Fase de vida", tipo: "select", semVazio: true, opcoes: p.opcoes.estagio, exibir: () => p.leitura.faseVida },
    { chave: "fase_entrada", rotulo: "Fase de entrada", tipo: "leitura", exibir: () => p.leitura.faseEntrada },
    { chave: "persona", rotulo: "Persona", tipo: "select", opcoes: PERSONAS_CLIENTE },
  ];
  const contrato: CampoFicha[] = [
    { chave: "valor_contrato", rotulo: "Valor de contrato", tipo: "moeda", exibir: (v) => (Number(v) ? moeda(v) : "") },
    // Usado pelo Health Score (consumo = URs × valor unitário). Vazio = "sem dados".
    { chave: "valor_unitario_ur", rotulo: "Valor unitário por UR", tipo: "moeda", exibir: (v) => (v === "" ? "" : moeda(v)) },
    { chave: "momento", rotulo: "Momento do Cliente", tipo: "select", opcoes: MOMENTOS_CLIENTE },
    // Flag só leitura: abrir/mudar/encerrar é pelo cabeçalho ou pela página Flags.
    { chave: "flag", rotulo: "Flag", tipo: "leitura", exibir: () => p.leitura.flag },
    {
      chave: "implantado", rotulo: "Cliente implantado?", tipo: "select",
      opcoes: [{ value: "nao", label: "Não" }, { value: "sim", label: "Sim" }],
      exibir: (v) => (v === "sim" || sempreImplantado ? p.leitura.implantadoSim : "Não"),
      travado: sempreImplantado ? "Automático: cliente em Onboarding/Ongoing já é implantado." : null,
    },
    // Migração não é campo do cadastro: nasce no Controle ou na aba Migração.
    { chave: "migracao", rotulo: "Migração", tipo: "leitura", exibir: () => p.leitura.migracao },
    { chave: "objetivos_implantacao", rotulo: "Objetivos de implantação", tipo: "leitura", full: true, exibir: () => p.leitura.objetivos },
  ];
  const localizacao = (chaveEstado: string, chaveCidade: string) => (editando ? (
    <Localizacao valores={valores} chaveEstado={chaveEstado} chaveCidade={chaveCidade}
      carregarEstados={p.acoes.carregarEstados} carregarMunicipios={p.acoes.carregarMunicipios} />
  ) : (
    <>
      <Campo campo={{ chave: chaveEstado, rotulo: "Estado", tipo: "texto" }} {...comum} />
      <Campo campo={{ chave: chaveCidade, rotulo: "Cidade", tipo: "texto" }} {...comum} />
    </>
  ));

  return (
    <div className={`ficha-cad${editando ? " editando" : ""}`}>
      <div className="ficha-cad-barra">
        <div className="ficha-cad-barra-titulo">
          <h3>Ficha cadastral</h3>
          {editando && <span>Modo edição — as alterações só valem depois de salvar.</span>}
        </div>
        <div className="ficha-cad-barra-acoes">
          {editando ? (
            <>
              <button type="button" className="btn-secondary" disabled={salvando} onClick={cancelarEdicao}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={salvando}
                onClick={() => salvarCadastro(p.leitura.fasesSempreImplantado, p.acoes.aposSalvar)}>
                {salvando ? "Salvando..." : "Salvar alterações"}
              </button>
            </>
          ) : (
            <button type="button" className="btn-secondary ficha-cad-btn-editar" onClick={() => entrarEdicao(p.clienteId, p.valores)}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
              <span>Editar</span>
            </button>
          )}
        </div>
      </div>

      <div className="ficha-cad-layout">
        <div className="ficha-painel ficha-cad-principal">
          <Secao titulo="Identificação">
            {identificacao.map((c) => <Campo key={c.chave} campo={c} {...comum} />)}
          </Secao>

          <Secao titulo="Relacionamento">
            <Campo campo={{ chave: "implantador", rotulo: "Implantador", tipo: "usuario", query: p.queries.implantador }} {...comum} />
            {editando ? (
              <div className="ficha-cad-campo">
                <label className="ficha-cad-rotulo" htmlFor="ficha-cad-csm">{cs.rotulo}</label>
                <SelectUsuario id="ficha-cad-csm" valor={valores.csm || ""} query={cs.query} buscar={p.acoes.buscarUsuarios}
                  pendente={faseTrocada} aoMudar={(v) => mudarCampos({ csm: v })} />
              </div>
            ) : (
              <Campo campo={{ chave: "csm", rotulo: cs.rotulo, tipo: "texto" }} {...comum} />
            )}
            <Campo campo={{ chave: "vendedor", rotulo: "Consultor Comercial", tipo: "usuario", query: p.queries.comercial }} {...comum} />
            <Campo campo={{ chave: "decisor_nome", rotulo: "Nome do Decisor", tipo: "texto" }} {...comum} />
            <Campo campo={{ chave: "decisor_whatsapp", rotulo: "WhatsApp do Decisor", tipo: "tel", placeholder: "(00) 00000-0000" }} {...comum} />
            <Campo campo={{ chave: "email", rotulo: "E-mail do cliente", tipo: "email", placeholder: "nome@empresa.com" }} {...comum} />
          </Secao>

          <Secao titulo="Contrato & momento">
            {contrato.map((c) => <Campo key={c.chave} campo={c} {...comum} />)}
          </Secao>

          {/* Endereço principal + correspondência opcional (cidade/estado
              próprios). Sem correspondência, na leitura a seção some; na
              edição vira o botão "+ Adicionar endereço de correspondência". */}
          <Secao titulo="Endereço">
            {camposEndereco("endereco").map((c) => <Campo key={c.chave} campo={c} {...comum} />)}
            {localizacao("estado", "cidade")}
          </Secao>
          {mostrarCorresp ? (
            <Secao titulo="Endereço de correspondência" acao={editando ? (
              <button type="button" className="btn-link-inline ficha-cad-corresp-acao" onClick={() => abrirCorrespondencia(false)}>
                Remover endereço de correspondência
              </button>
            ) : undefined}>
              {camposEndereco("corresp").map((c) => <Campo key={c.chave} campo={c} {...comum} />)}
              {localizacao("corresp_estado", "corresp_cidade")}
            </Secao>
          ) : editando ? (
            <button type="button" className="btn-secondary ficha-cad-corresp-adicionar" onClick={() => abrirCorrespondencia(true)}>
              <IconeMais />Adicionar endereço de correspondência
            </button>
          ) : null}

          {/* Situação: tudo calculado, só para quem usa marcos. */}
          {p.leitura.situacao && (
            <Secao titulo="Situação da implantação" selo="Calculado">
              {([["status", "Status"], ["etapa", "Etapa atual"], ["dias", "Dias desde a entrada"], ["sem_acao", "Dias sem atividade"]] as const).map(([chave, rotulo]) => (
                <Campo key={chave} campo={{ chave, rotulo, tipo: "leitura" }} valores={p.leitura.situacao!} editando={false} />
              ))}
            </Secao>
          )}

          {p.leitura.indicadores && (
            <div className="ficha-cad-secao ficha-cad-indicadores">
              <div className="ficha-cad-secao-cabecalho">
                <h4>Indicadores</h4>
                <span className="ficha-cad-selo">Fonte: planilha de CS</span>
              </div>
              <div className="info-grid">
                {p.leitura.indicadores.map(([rotulo, valor]) => (
                  <div key={rotulo} className="info-item">
                    <div className="info-item-label">{rotulo}</div>
                    <div className="info-item-valor">{valor}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="ficha-cad-lateral">
          <ContatosRapidos contatos={p.contatos} iconeWhatsapp={p.iconeWhatsapp} />
          <Completude valores={valores} />
          <CardDocumentos clienteId={p.clienteId} documentos={p.documentos} podeEnviar={perfil() !== "visualizacao"}
            aoMudar={p.acoes.documentosMudaram} />
          <CardCredencial configurada={p.credencial.configurada} login={p.credencial.login} ehAdmin={ehAdmin} aoEditar={p.acoes.abrirCredencial} />
        </div>
      </div>
    </div>
  );
}
