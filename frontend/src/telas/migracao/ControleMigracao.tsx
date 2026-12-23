import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ErroApi } from "../../api";
import { BarraFiltros, CampoFiltro, SelectFiltro } from "../../componentes/Filtros";
import { IconeEngrenagem } from "../../componentes/IconeEngrenagem";
import { Segmentado } from "../../componentes/Segmentado";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { buscarNomesResponsaveis, opcoesDistintas, podeOperar } from "../../responsaveis";
import {
  ESTADO_INICIAL, ETAPA_PARALISADA, ETAPAS_KANBAN, etapaDe, filtrarMigracoes, responsaveisDasMigracoes,
  rotuloEtapa, SEM_RESPONSAVEL, urlAcao, type EstadoControle, type MigracaoControle, type Visao,
} from "./dados";
import { BarraNumerosMigracao, QuadroMigracao } from "./KanbanMigracao";
import { abrirTelaVeiculos } from "./veiculos/TelaVeiculos";
import { ModalAdicionarMigracao, ModalParalisar } from "./ModaisControle";
import { ModalForaCrm } from "./ModalForaCrm";
import { abrirFichaNaMigracao } from "./ponte";
import { abrirModalMigracaoControle } from "../config-ficha/abrirConfig";

// Migração → Controle de Migração (React desde 2026-12-21; antes
// static/js/migracao.js, mostrarTabelaMigracao no painel de Saída). Kanban das
// etapas (arrastar muda a etapa) ou Lista. Seguem no JS antigo, chamados pelo
// window: a engrenagem (modal de configuração com modelos de rastreador), a
// tela de veículos e a Ficha.

type Resposta = { ok: boolean; error?: string; clientes?: MigracaoControle[] };

// Filtros, visão e ordem ficam guardados enquanto a página está aberta.
let estadoGuardado: EstadoControle = { ...ESTADO_INICIAL };
let ordemGuardada: OrdemTabela | null = null;

const mensagemDeErro = (e: unknown) => (e instanceof ErroApi || e instanceof Error ? e.message : String(e));
const traco = (v: unknown) => (v === null || v === undefined || v === "" ? "-" : String(v));

const COLUNAS: Coluna<MigracaoControle>[] = [
  { id: "nome", rotulo: "Nome", valor: (c) => c.nome, celula: (c) => traco(c.nome) },
  { id: "responsavel", rotulo: "Responsável", valor: (c) => c.responsavel_operacional, celula: (c) => traco(c.responsavel_operacional) },
  { id: "cs", rotulo: "CSM", valor: (c) => c.cs, celula: (c) => traco(c.cs) },
  { id: "etapa", rotulo: "Etapa", valor: (c) => (ETAPAS_KANBAN as readonly string[]).indexOf(etapaDe(c)), celula: rotuloEtapa },
  { id: "plataforma", rotulo: "Plataforma de origem", valor: (c) => c.plataforma_origem, celula: (c) => traco(c.plataforma_origem) },
  { id: "qtd_clientes", rotulo: "Quantidade de Clientes", valor: (c) => Number(c.qtd_clientes) || 0, celula: (c) => traco(c.qtd_clientes), num: true },
  { id: "qtd_placas", rotulo: "Quantidade de Placas", valor: (c) => Number(c.qtd_placas) || 0, celula: (c) => traco(c.qtd_placas), num: true },
  { id: "percentual", rotulo: "Porcentagem da migração", valor: (c) => Number(c.percentual_migracao) || 0, celula: (c) => `${c.percentual_migracao ?? 0}%`, num: true },
];

export function ControleMigracao() {
  const [migracoes, setMigracoes] = useState<MigracaoControle[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [estado, setEstado] = useState<EstadoControle>(estadoGuardado);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(ordemGuardada);
  const [nomesCs, setNomesCs] = useState<string[]>([]);
  const [paralisar, setParalisar] = useState<MigracaoControle | null>(null);
  const [foraCrm, setForaCrm] = useState<MigracaoControle | null>(null);
  const [adicionando, setAdicionando] = useState(false);
  const hoje = useMemo(() => new Date(), [migracoes]);
  const operar = podeOperar();

  useEffect(() => { estadoGuardado = estado; }, [estado]);
  useEffect(() => { ordemGuardada = ordem; }, [ordem]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  useEffect(() => {
    window.recarregarControleMigracao = recarregar;
    return () => { if (window.recarregarControleMigracao === recarregar) delete window.recarregarControleMigracao; };
  }, [recarregar]);

  useEffect(() => {
    let vivo = true;
    api<Resposta>("/api/migracao/clientes")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar.");
        setMigracoes(r.clientes || []);
        setErro("");
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e)))
      .finally(() => vivo && setCarregando(false));
    buscarNomesResponsaveis("cs").then((n) => vivo && setNomesCs(n));
    return () => { vivo = false; };
  }, [tentativa]);

  const mudar = (parcial: Partial<EstadoControle>) => setEstado((e) => ({ ...e, ...parcial }));
  const nomesResp = useMemo(() => responsaveisDasMigracoes(migracoes), [migracoes]);
  // Responsável escolhido que não opera mais nenhuma migração volta para "Todos" (como antes).
  const responsavel = estado.responsavel && estado.responsavel !== SEM_RESPONSAVEL && migracoes.length
    && !nomesResp.includes(estado.responsavel) ? "" : estado.responsavel;
  const filtradas = useMemo(() => filtrarMigracoes(migracoes, { ...estado, responsavel }), [migracoes, estado, responsavel]);
  const ativos = useMemo(() => new Set(migracoes.map((m) => m.cliente_id).filter((id): id is number => id != null)), [migracoes]);

  const abrir = (c: MigracaoControle) => {
    if (c.fora_crm) setForaCrm(c);
    else if (c.idcentral) abrirFichaNaMigracao(c.idcentral);
    // Cliente sem IdCentral não tem Ficha: abre direto a tela de veículos.
    else if (c.cliente_id) abrirTelaVeiculos({ clienteId: c.cliente_id, migracaoId: Number(c.migracao_id), titulo: c.nome || "" });
  };

  const enviarEtapa = async (c: MigracaoControle, etapa: string, motivo: string) => {
    try {
      const r = await api<{ ok: boolean; error?: string }>(urlAcao(c, "etapa"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ etapa, motivo }),
      });
      if (!r.ok) throw new Error(r.error || "Falha ao mover a migração.");
      recarregar();
      return true;
    } catch (e) {
      window.alert(mensagemDeErro(e));
      return false;
    }
  };

  // Arrastou o card: "Paralisada" pede o motivo antes; o resto grava direto.
  const mover = (c: MigracaoControle, etapa: string) => {
    if (etapa === ETAPA_PARALISADA) setParalisar(c);
    else void enviarEtapa(c, etapa, "");
  };

  // "Excluir" aqui = CANCELAR a migração ativa (vai para o Histórico da Ficha
  // como "Cancelada"). Nunca apaga o cliente.
  const cancelar = async (c: MigracaoControle) => {
    const aviso = c.fora_crm
      ? `Cancelar a migração de "${c.nome}"? Ela vai pro histórico como cancelada.`
      : `Cancelar a migração de "${c.nome}"? O cadastro do cliente continua existindo — a migração vai pro histórico como cancelada.`;
    if (!window.confirm(aviso)) return;
    const motivo = window.prompt("Motivo do cancelamento (opcional):", "") || "";
    try {
      const r = await api<{ ok: boolean; error?: string }>(urlAcao(c, "cancelar"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo }),
      });
      if (!r.ok) throw new Error(r.error || "Falha ao cancelar.");
      recarregar();
    } catch (e) {
      window.alert(`Erro: ${mensagemDeErro(e)}`);
    }
  };

  const ordenar = (nova: OrdemTabela) => setOrdem((atual) =>
    (atual && atual.campo === nova.campo && atual.sentido === "desc" ? null : nova));

  let corpo;
  if (carregando && !migracoes.length) corpo = <p className="placeholder">Carregando clientes em migração...</p>;
  else if (erro && !migracoes.length) corpo = <p className="placeholder erro">Erro: {erro}</p>;
  else if (estado.visao === "kanban") {
    corpo = (
      <div className="kmarcos-wrap">
        <BarraNumerosMigracao migracoes={filtradas} />
        <QuadroMigracao migracoes={filtradas} hoje={hoje} aoAbrir={abrir} aoMover={operar ? mover : undefined} />
      </div>
    );
  } else {
    corpo = (
      <Tabela
        linhas={filtradas}
        colunas={COLUNAS}
        chave={(c) => String(c.migracao_id ?? c.id)}
        ordem={ordem}
        aoOrdenar={ordenar}
        aoClicarLinha={abrir}
        tituloLinha={(c) => (c.fora_crm ? "Empresa fora do CRM — ver a migração" : "Abrir a Ficha do cliente na aba Migração")}
        className="tabela-migracao"
        vazio={migracoes.length ? "Nenhuma migração encontrada com esses filtros."
          : "Nenhuma migração ativa. Clique em \"+ Adicionar migração\" pra começar."}
        acao={operar ? (c) => (
          <span className="acoes-credencial">
            {/* Configuração completa (veículos, modelos...) só existe para cliente do CRM. */}
            {!c.fora_crm && (
              <button type="button" className="btn-engrenagem btn-engrenagem-icone" title="Configurar CS, plataforma, percentual..."
                aria-label={`Configurar a migração de ${c.nome || "cliente"}`} onClick={() => abrirModalMigracaoControle(c)}>
                <IconeEngrenagem />
              </button>
            )}
            <button type="button" className="btn-engrenagem btn-excluir" title="Cancelar a migração"
              aria-label={`Cancelar a migração de ${c.nome || "cliente"}`} onClick={() => cancelar(c)}>
              <span aria-hidden="true">🗑</span>
            </button>
          </span>
        ) : undefined}
      />
    );
  }

  const opcoesResp = [
    ...nomesResp,
    { valor: SEM_RESPONSAVEL, rotulo: "Sem responsável" },
  ];
  const opcoesCs = opcoesDistintas([...migracoes.map((c) => c.cs), estado.cs], nomesCs);

  return (
    <div className="saida-view">
      <BarraFiltros className="migracao-toolbar saida-view-toolbar">
        <CampoFiltro rotulo="Filtrar" className="filtro-busca">
          <input type="search" placeholder="Nome ou IdCentral…" value={estado.busca}
            onChange={(e) => mudar({ busca: e.target.value })} />
        </CampoFiltro>
        <CampoFiltro rotulo="Responsável">
          <SelectFiltro valor={responsavel} aoMudar={(v) => mudar({ responsavel: v })} placeholder="Todos" opcoes={opcoesResp} />
        </CampoFiltro>
        <CampoFiltro rotulo="CSM">
          <SelectFiltro valor={estado.cs} aoMudar={(v) => mudar({ cs: v })} placeholder="Todos" opcoes={opcoesCs} />
        </CampoFiltro>
        <CampoFiltro rotulo="Visualização" comoLabel={false}>
          <Segmentado<Visao> rotulo="Visualização" valor={estado.visao} aoMudar={(v) => mudar({ visao: v })}
            opcoes={[{ valor: "kanban", rotulo: "Kanban" }, { valor: "lista", rotulo: "Lista" }]} />
        </CampoFiltro>
        {operar && (
          <div className="filtros-acoes">
            <button type="button" className="btn-primary" onClick={() => setAdicionando(true)}>+ Adicionar migração</button>
          </div>
        )}
      </BarraFiltros>
      {erro && migracoes.length > 0 && <p className="placeholder erro">Erro: {erro}</p>}
      <div className="saida-view-corpo">{corpo}</div>

      {paralisar && (
        <ModalParalisar c={paralisar} aoFechar={() => setParalisar(null)}
          aoConfirmar={(motivo) => enviarEtapa(paralisar, ETAPA_PARALISADA, motivo)} />
      )}
      {foraCrm && <ModalForaCrm c={foraCrm} ativa aoFechar={() => setForaCrm(null)} aoMudar={recarregar} />}
      {adicionando && <ModalAdicionarMigracao ativos={ativos} aoFechar={() => setAdicionando(false)} aoCriar={recarregar} />}
    </div>
  );
}
