import { useEffect, useRef, useState } from "react";
import { lerRespostaJson } from "../../../api";
import { AbasNavegador } from "../../../componentes/Abas";
import { dataMigracao, diasNaEtapa, ETAPA_ROTULO } from "../../migracao/dados";
import { ModalFinalizarMigracao } from "./ModalFinalizarMigracao";
import { abrirTelaVeiculos } from "../../migracao/veiculos/TelaVeiculos";

// Aba Migração da Ficha (antes construirFichaMigracao e companhia no
// ficha-abas.js). Sub-abas Ativa | Histórico (2026-11-26): só uma migração
// ativa por cliente; ao finalizar (formulário) ou cancelar (motivo) ela vira
// um card no Histórico com os números congelados no encerramento
// (snapshot_encerramento, gravado pelo backend) e não muda mais.
// O ficha.js monta os props pela ponte window.montarMigracaoFicha: guarda a
// sub-aba aberta (volta para "Ativa" ao trocar de cliente), inicia a
// migração (mesma ação do cabeçalho), recarrega a Ficha depois de
// finalizar/cancelar e abre o modal de informações. A tela de veículos é
// React (telas/migracao/veiculos/) e abre direto daqui.

export type SnapshotEncerramento = {
  plataforma_origem?: string | null;
  link_planilha?: string | null;
  veiculos_validos?: number | null;
  comunicando?: number | null;
  nao_comunicando?: number | null;
  sem_rastreador?: number | null;
  percentual_migracao?: number | string | null;
};
export type MigracaoFicha = {
  id: number;
  status: string;
  etapa?: string | null;
  plataforma_origem?: string | null;
  percentual_migracao?: number | string | null;
  data_inicio?: string | null;
  data_fim?: string | null;
  link_planilha?: string | null;
  link_acesso_origem?: string | null;
  login_acesso_origem?: string | null;
  senha_acesso_origem?: string | null;
  resultado?: string | null;
  motivo?: string | null;
  resumo?: string | null;
  pendencias?: string | null;
  encerrado_por?: string | null;
  snapshot_encerramento?: SnapshotEncerramento | null;
};
export type ClienteMigracao = { id: number; idcentral: string; cliente: string };
export type SubAbaMigracao = "ativa" | "historico";
export type PropsMigracao = {
  implantacao: ClienteMigracao | null;
  migracoes: MigracaoFicha[];
  subAba: SubAbaMigracao;
  acoes: {
    subAbaMudou: (aba: SubAbaMigracao) => void;
    iniciarMigracao: () => Promise<void> | void;
    recarregar: (subAba: SubAbaMigracao) => Promise<void> | void;
    abrirInformacoes: (migracao: MigracaoFicha) => void;
  };
};

export type LinhaResumoModelo = Partial<Record<"modelo" | "percentual" | "aguardando" | "enviar" | "enviado" | "comunicou" | "total", string | number | null>>;
const COLUNAS_RESUMO: [keyof LinhaResumoModelo, string][] = [
  ["modelo", "Modelo"], ["percentual", "%"], ["aguardando", "Aguardando"], ["enviar", "Enviar"],
  ["enviado", "Enviado"], ["comunicou", "Comunicou"], ["total", "Total"],
];

export const RESULTADO_ROTULO: Record<string, string> = {
  concluida: "Concluída",
  concluida_pendencias: "Concluída com pendências",
};

const textoDias = (n: number) => `${n} dia${n === 1 ? "" : "s"}`;
const mensagemErro = (e: unknown) => String(e instanceof Error ? e.message : e);

// Encerradas, da mais recente para a mais antiga (fim, ou início se não houver).
export function separarMigracoes(lista: readonly MigracaoFicha[]) {
  const ativa = lista.find((m) => m.status === "em_andamento") || null;
  const chave = (m: MigracaoFicha) => String(m.data_fim || m.data_inicio || "");
  const encerradas = lista.filter((m) => m.status !== "em_andamento").sort((a, b) => chave(b).localeCompare(chave(a)));
  return { ativa, encerradas };
}

// Dias corridos entre duas datas (início → fim), sem hora.
function diasEntreDatas(inicio: string, fim: string) {
  const ini = diasNaEtapa(inicio, new Date());
  const f = diasNaEtapa(fim, new Date());
  return ini === null || f === null ? null : ini - f;
}

export function AbaMigracao({ implantacao, migracoes, subAba, acoes }: PropsMigracao) {
  const [aba, setAba] = useState<SubAbaMigracao>(subAba);
  if (!implantacao) {
    return <div><p className="placeholder">Esse cliente não tem cadastro — não há migração pra mostrar.</p></div>;
  }
  const { ativa, encerradas } = separarMigracoes(migracoes);
  const trocar = (v: SubAbaMigracao) => { setAba(v); acoes.subAbaMudou(v); };
  return (
    <div>
      <AbasNavegador rotulo="Migração" valor={aba} aoMudar={trocar} abas={[
        { valor: "ativa", rotulo: "Ativa", icone: "sync_alt" },
        { valor: "historico", rotulo: `Histórico${encerradas.length ? ` (${encerradas.length})` : ""}`, icone: "history" },
      ]} />
      {aba === "historico"
        ? <HistoricoMigracoes implantacao={implantacao} encerradas={encerradas} />
        : ativa
          ? <MigracaoAtiva key={ativa.id} implantacao={implantacao} migracao={ativa} acoes={acoes} />
          : <SemMigracaoAtiva totalHistorico={encerradas.length} acoes={acoes} />}
    </div>
  );
}

function SemMigracaoAtiva({ totalHistorico, acoes }: { totalHistorico: number; acoes: PropsMigracao["acoes"] }) {
  const [iniciando, setIniciando] = useState(false);
  const iniciar = async () => {
    setIniciando(true);
    try { await acoes.iniciarMigracao(); } finally { setIniciando(false); }
  };
  return (
    <div className="ficha-painel ficha-migracao-vazia">
      <h3>Nenhuma migração ativa no momento</h3>
      <p>{totalHistorico
        ? `As migrações anteriores (${totalHistorico}) estão na aba Histórico.`
        : "Esse cliente ainda não teve nenhuma migração."}</p>
      <button type="button" className="btn-primary ficha-migracao-iniciar" disabled={iniciando} onClick={iniciar}>Iniciar migração</button>
    </div>
  );
}

function InfoItem({ rotulo, valor }: { rotulo: string; valor: string | number | null | undefined }) {
  return (
    <div className="info-item">
      <div className="info-item-label">{rotulo}</div>
      <div className="info-item-valor">{valor === null || valor === undefined || valor === "" ? "-" : String(valor)}</div>
    </div>
  );
}

type RespostaResumo = { ok: boolean; error?: string; resumo_modelos?: LinhaResumoModelo[]; percentual_migracao?: number | string | null };
type RespostaImportar = RespostaResumo & { importados?: number; qtd_clientes?: number; qtd_placas?: number };

function MigracaoAtiva({ implantacao, migracao, acoes }: {
  implantacao: ClienteMigracao; migracao: MigracaoFicha; acoes: PropsMigracao["acoes"];
}) {
  const base = `/api/clientes/${implantacao.id}/migracoes/${migracao.id}`;
  const [percentual, setPercentual] = useState(migracao.percentual_migracao || 0);
  const [resumo, setResumo] = useState<LinhaResumoModelo[]>([]);
  const [importando, setImportando] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  // Depois de um "Importar" a resposta do resumo inicial já está velha.
  const importou = useRef(false);
  const dias = migracao.data_inicio ? diasNaEtapa(migracao.data_inicio, new Date()) : null;

  // Resumo por modelo e progresso calculados pelo backend em cima dos
  // veículos da migração. Só um "a mais": falha não atrapalha a aba.
  useEffect(() => {
    if (!migracao.link_planilha) return;
    let vivo = true;
    fetch(`${base}/resumo-planilha`, { credentials: "same-origin" })
      .then((r) => lerRespostaJson<RespostaResumo>(r))
      .then((data) => {
        if (!vivo || !data.ok || importou.current) return;
        setResumo(data.resumo_modelos || []);
        if (data.percentual_migracao !== null && data.percentual_migracao !== undefined) setPercentual(data.percentual_migracao);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [base, migracao.link_planilha]);

  const abrirPlanilha = () => {
    if (!migracao.link_planilha) {
      alert('Nenhuma planilha vinculada ainda. Crie ou informe o link em "Informações da migração".');
      return;
    }
    window.open(migracao.link_planilha, "_blank", "noopener");
  };

  const importar = async () => {
    setImportando(true);
    importou.current = true;
    try {
      const data = await lerRespostaJson<RespostaImportar>(await fetch(`${base}/importar-planilha`, { method: "POST", credentials: "same-origin" }));
      if (!data.ok) { alert(`Erro ao importar: ${data.error || "falha desconhecida"}`); return; }
      alert(`Importação concluída: ${data.importados} veículo(s) (${data.qtd_clientes} cliente(s), ${data.qtd_placas} placa(s)).`);
      setResumo(data.resumo_modelos || []);
      if (data.percentual_migracao !== undefined && data.percentual_migracao !== null) setPercentual(data.percentual_migracao);
    } catch (e) {
      alert(`Erro ao importar: ${mensagemErro(e)}`);
    } finally {
      setImportando(false);
    }
  };

  const cancelar = async () => {
    if (!confirm(`Cancelar a migração de "${implantacao.cliente}"? Os veículos continuam registrados e a migração vai pro Histórico como cancelada.`)) return;
    const motivo = prompt("Motivo do cancelamento (opcional):", "") || "";
    try {
      const data = await lerRespostaJson<{ ok: boolean; error?: string }>(await fetch(`${base}/cancelar`, {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo }),
      }));
      if (!data.ok) { alert(`Erro ao cancelar: ${data.error || "falha desconhecida"}`); return; }
      await acoes.recarregar("historico");
    } catch (e) {
      alert(`Erro ao cancelar: ${mensagemErro(e)}`);
    }
  };

  return (
    <div>
      <div className="ficha-secao">
        <div className="info-grid">
          <InfoItem rotulo="Etapa" valor={ETAPA_ROTULO[migracao.etapa || ""] || migracao.etapa} />
          <InfoItem rotulo="Plataforma de origem" valor={migracao.plataforma_origem} />
          <InfoItem rotulo="Progresso da migração" valor={`${percentual}%`} />
          <InfoItem rotulo="Dias em migração" valor={dias === null ? "-" : textoDias(dias)} />
          <InfoItem rotulo="Início" valor={migracao.data_inicio ? dataMigracao(migracao.data_inicio) : null} />
        </div>
        <div className="ficha-acoes">
          <button type="button" className="btn-secondary" onClick={() => abrirTelaVeiculos({ clienteId: implantacao.id, migracaoId: migracao.id, titulo: implantacao.cliente })}>Ver veículos</button>
          <button type="button" className="btn-secondary" onClick={() => acoes.abrirInformacoes(migracao)}>Informações da migração</button>
          <button type="button" className="btn-secondary" onClick={abrirPlanilha}>Planilha de Migração</button>
          {migracao.link_planilha && (
            <button type="button" className="btn-secondary" disabled={importando} onClick={importar}
              title={'Lê a aba "Migração" da planilha e atualiza os veículos desta migração (cliente+veículo repetido só atualiza, não duplica).'}>
              {importando ? "Importando..." : "Importar da planilha"}
            </button>
          )}
          <span className="ficha-acoes-separador" />
          <button type="button" className="btn-primary ficha-migracao-finalizar" onClick={() => setFinalizando(true)}>Finalizar migração</button>
          <button type="button" className="btn-secondary" onClick={cancelar}>Cancelar migração</button>
        </div>
        <div className="resumo-modelos-planilha">{resumo.length > 0 && <ResumoModelos linhas={resumo} />}</div>
      </div>
      <AcessoOrigem migracao={migracao} />
      {finalizando && (
        <ModalFinalizarMigracao cliente={implantacao.cliente} url={`${base}/finalizar`}
          aoFechar={() => setFinalizando(false)}
          aoFinalizar={async () => { setFinalizando(false); await acoes.recarregar("historico"); }} />
      )}
    </div>
  );
}

// Tabela já calculada na aba "Infos gerais" da planilha, só exibida aqui.
function ResumoModelos({ linhas }: { linhas: LinhaResumoModelo[] }) {
  return (
    <>
      <h4 className="form-credencial-titulo">Resumo por modelo (da planilha)</h4>
      <table className="tabela-credenciais">
        <thead><tr>{COLUNAS_RESUMO.map(([c, r]) => <th key={c}>{r}</th>)}</tr></thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i}>{COLUNAS_RESUMO.map(([c]) => <td key={c}>{l[c] || ""}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

// Acesso rápido à plataforma de origem (o cliente passa link/login/senha
// de lá para exportarmos os dados).
function AcessoOrigem({ migracao }: { migracao: MigracaoFicha }) {
  const { link_acesso_origem: link, login_acesso_origem: login, senha_acesso_origem: senha } = migracao;
  return (
    <div className="acesso-origem-card">
      <div className="acesso-origem-cabecalho">
        <h3>Acesso à plataforma de origem</h3>
        {link && (
          <button type="button" className="acesso-origem-abrir" onClick={() => window.open(link, "_blank", "noopener")}>Abrir ↗</button>
        )}
      </div>
      {!link && !login && !senha
        ? <p className="placeholder">Nenhum acesso cadastrado ainda.</p>
        : (
          <div className="acesso-origem-corpo">
            <LinhaAcesso rotulo="Login" valor={login} />
            <LinhaAcesso rotulo="Senha" valor={senha} mascarar />
          </div>
        )}
    </div>
  );
}

// Senha nasce mascarada; o 👁 revela antes de copiar.
function LinhaAcesso({ rotulo, valor, mascarar }: { rotulo: string; valor?: string | null; mascarar?: boolean }) {
  const [revelado, setRevelado] = useState(!mascarar);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(false), 1200);
    return () => clearTimeout(t);
  }, [copiado]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(valor || "");
      setCopiado(true);
    } catch (e) {
      alert(`Não foi possível copiar: ${String(e)}`);
    }
  };
  return (
    <div className="acesso-origem-linha">
      <span className="acesso-origem-label">{rotulo}</span>
      <span className="acesso-origem-valor">{valor ? (revelado ? valor : "••••••••") : "-"}</span>
      {mascarar && valor && (
        <button type="button" className="acesso-origem-botao" title="Mostrar/ocultar" onClick={() => setRevelado((r) => !r)}>👁</button>
      )}
      {valor && (
        <button type="button" className="acesso-origem-botao" title="Copiar" onClick={copiar}>{copiado ? "✓" : "📋"}</button>
      )}
    </div>
  );
}

function HistoricoMigracoes({ implantacao, encerradas }: {
  implantacao: ClienteMigracao; encerradas: MigracaoFicha[];
}) {
  if (!encerradas.length) {
    return (
      <div className="ficha-migracao-historico">
        <p className="placeholder">Nenhuma migração encerrada ainda. Quando uma migração for finalizada ou cancelada, ela aparece aqui.</p>
      </div>
    );
  }
  return (
    <div className="ficha-migracao-historico">
      {encerradas.map((m, i) => (
        <CartaoHistorico key={m.id} implantacao={implantacao} migracao={m} numero={encerradas.length - i} />
      ))}
    </div>
  );
}

function CartaoHistorico({ implantacao, migracao: m, numero }: {
  implantacao: ClienteMigracao; migracao: MigracaoFicha; numero: number;
}) {
  const snap = m.snapshot_encerramento || null;
  const cancelada = m.status === "cancelada";
  const plataforma = snap?.plataforma_origem || m.plataforma_origem;
  const chaveSelo = cancelada ? "cancelada" : (m.resultado || "concluida");
  const inicio = m.data_inicio ? dataMigracao(m.data_inicio) : "?";
  const fim = m.data_fim ? dataMigracao(m.data_fim) : "?";
  const dias = m.data_inicio && m.data_fim ? diasEntreDatas(m.data_inicio, m.data_fim) : null;
  const link = snap?.link_planilha || m.link_planilha;
  // Migração encerrada antes do snapshot existir só não mostra os números.
  const numeros: [string, unknown][] = snap ? [
    ["Veículos", snap.veiculos_validos],
    ["Comunicando", snap.comunicando],
    ["Não comunicando", snap.nao_comunicando],
    ["Sem rastreador", snap.sem_rastreador],
    ["Progresso", `${snap.percentual_migracao || 0}%`],
  ] : [];
  const blocos: [string, string | null | undefined][] = cancelada
    ? [["Motivo do cancelamento", m.motivo || "Não informado."]]
    : [["O que aconteceu", m.resumo], ["Pendências / problemas", m.pendencias]];

  return (
    <article className={`ficha-painel ficha-migracao-hist-card${cancelada ? " cancelada" : ""}`}>
      <div className="ficha-migracao-hist-topo">
        <h3>{`Migração ${numero}${plataforma ? ` · ${plataforma}` : ""}`}</h3>
        <span className={`ficha-migracao-hist-selo selo-${chaveSelo}`}>
          {cancelada ? "Cancelada" : (RESULTADO_ROTULO[m.resultado || ""] || "Concluída")}
        </span>
      </div>
      <p className="ficha-migracao-hist-meta">
        {`${inicio} → ${fim}${dias !== null ? ` (${textoDias(dias)})` : ""}`}
        {m.encerrado_por ? ` · ${cancelada ? "cancelada" : "finalizada"} por ${m.encerrado_por}` : ""}
      </p>
      {snap && (
        <div className="ficha-migracao-hist-numeros">
          {numeros.map(([rotulo, valor]) => (
            <div key={rotulo} className="ficha-migracao-hist-numero">
              <strong>{valor === undefined || valor === null ? "—" : String(valor)}</strong>
              <span>{rotulo}</span>
            </div>
          ))}
        </div>
      )}
      {blocos.filter(([, texto]) => texto).map(([rotulo, texto]) => (
        <div key={rotulo} className="ficha-migracao-hist-texto">
          <h4>{rotulo}</h4>
          <p>{texto}</p>
        </div>
      ))}
      <div className="ficha-acoes">
        <button type="button" className="btn-secondary"
          onClick={() => abrirTelaVeiculos({ clienteId: implantacao.id, migracaoId: m.id, titulo: `${implantacao.cliente} (Migração ${numero})`, somenteLeitura: true })}>Ver veículos</button>
        {link && <a className="btn-secondary ficha-migracao-hist-link" href={link} target="_blank" rel="noopener">Planilha usada</a>}
      </div>
    </article>
  );
}
