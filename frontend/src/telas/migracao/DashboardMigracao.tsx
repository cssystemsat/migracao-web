import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { api, ErroApi } from "../../api";
import { Modal } from "../../componentes/Modal";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import {
  arco, COLUNAS_EXTRA, fatiasPorPlataforma, pct, resumoTempoMedio, tentativaAtiva, TILES, TITULO_GRUPO, todasTentativas,
  type DadosDashboardMigracao, type Fatia, type Situacao, type TentativaMigracao,
} from "./dadosDashboard";
import { ModalForaCrm } from "./ModalForaCrm";
import { abrirFichaNaMigracao } from "./ponte";

// Migração → Dashboard de Migração (React desde 2026-12-21; antes
// static/js/migracao.js, carregarDashboardMigracao). Quantidades por situação,
// tempo médio do ano e o gráfico por plataforma de origem. Cada card (e cada
// fatia) abre a lista das empresas; clicar numa empresa abre a Ficha na aba
// Migração, ou o resumo se a empresa estiver fora do CRM.

type Resposta = DadosDashboardMigracao & { ok: boolean; error?: string };

type Lista = { titulo: string; tipo: keyof typeof COLUNAS_EXTRA; itens: TentativaMigracao[]; vazio: string };

const normalizar = (t?: string | null) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function ModalListaMigracao({ lista, aoFechar, aoAbrir }: {
  lista: Lista; aoFechar: () => void; aoAbrir: (c: TentativaMigracao) => void;
}) {
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const termo = normalizar(busca);
  const linhas = useMemo(() => lista.itens
    .map((c, i) => ({ ...c, __i: i }))
    .filter((c) => !termo || normalizar(`${c.nome || ""} ${c.idcentral || ""}`).includes(termo)), [lista.itens, termo]);
  const colunas = useMemo<Coluna<TentativaMigracao>[]>(() => [
    { id: "idcentral", rotulo: "IdCentral", valor: (c) => c.idcentral, celula: (c) => c.idcentral || "-" },
    { id: "nome", rotulo: "Empresa", valor: (c) => c.nome, celula: (c) => c.nome || "(sem nome)" },
    {
      id: "cs", rotulo: "CSM", valor: (c) => (c.fora_crm ? "Fora do CRM" : c.cs),
      celula: (c) => (c.fora_crm ? <span className="migracao-selo-fora-crm">Fora do CRM</span> : c.cs || "-"),
    },
    ...COLUNAS_EXTRA[lista.tipo].map(([rotulo, valor], i): Coluna<TentativaMigracao> => ({ id: `extra-${i}`, rotulo, valor })),
  ], [lista.tipo]);

  return (
    <Modal titulo={`${lista.titulo} (${lista.itens.length})`} aoFechar={aoFechar} className="mig-dash-modal">
      <input type="search" className="mig-dash-busca" placeholder="Buscar empresa ou IdCentral" aria-label="Buscar empresa"
        value={busca} onChange={(e) => setBusca(e.target.value)} />
      <Tabela<TentativaMigracao & { __i: number }>
        linhas={linhas} colunas={colunas} chave={(c) => String(c.__i)} ordem={ordem} aoOrdenar={setOrdem}
        aoClicarLinha={aoAbrir}
        tituloLinha={(c) => (c.fora_crm ? "Empresa fora do CRM — ver a migração" : "Abrir a Ficha na aba Migração")}
        className="tabela-implantados"
        vazio={termo ? "Nenhuma empresa encontrada." : lista.vazio} />
    </Modal>
  );
}

type Destaque = { i: number; x: number; y: number } | null;

function GraficoPlataforma({ grupos, aoAbrir }: {
  grupos: DadosDashboardMigracao["grupos"]; aoAbrir: (f: Fatia) => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [destaque, setDestaque] = useState<Destaque>(null);
  const todas = useMemo(() => todasTentativas(grupos), [grupos]);
  const fatias = useMemo(() => fatiasPorPlataforma(todas), [todas]);
  const total = fatias.reduce((s, f) => s + f.itens.length, 0);
  const semPlataforma = todas.length - total;
  let sub = `Todas as tentativas: em andamento, paralisadas, canceladas e finalizadas (${total})`;
  if (semPlataforma) sub += ` · ${semPlataforma} sem plataforma ficam de fora`;

  // Posição da dica relativa ao card: segue o mouse; pela legenda (teclado), fica ao lado do gráfico.
  const destacar = (i: number | null, ev?: MouseEvent) => {
    if (i === null || !card.current) { setDestaque(null); return; }
    const caixa = card.current.getBoundingClientRect();
    const svg = card.current.querySelector("svg")?.getBoundingClientRect();
    const x = ev?.clientX ? ev.clientX - caixa.left + 12 : (svg ? svg.right - caixa.left : 0);
    const y = ev?.clientY ? ev.clientY - caixa.top + 12 : (svg ? svg.top - caixa.top + 40 : 0);
    setDestaque({ i, x: Math.max(0, Math.min(x, caixa.width - 200)), y });
  };

  let angulo = 0;
  const caminhos = fatias.map((f) => {
    const ini = angulo;
    angulo += (f.itens.length / (total || 1)) * Math.PI * 2;
    return arco(100, 100, 92, 58, ini, angulo);
  });
  const f = destaque ? fatias[destaque.i] : null;

  return (
    <div className="mig-graf-card" ref={card}>
      <h3 className="mig-graf-titulo">Migrações por plataforma de origem</h3>
      <p className="mig-graf-sub">{sub}</p>
      <div className={`mig-graf-pizza${destaque ? " destacando" : ""}`}>
        {!total ? <p className="mig-graf-vazio">Nenhuma migração com plataforma de origem preenchida.</p> : (
          <>
            <svg viewBox="0 0 200 200" role="img"
              aria-label={`Migrações por plataforma de origem: ${fatias.map((x) => `${x.nome} ${x.itens.length}`).join(", ")}`}>
              {fatias.map((x, i) => (
                <path key={x.nome} d={caminhos[i]} className={`mig-graf-fatia${destaque?.i === i ? " ativa" : ""}`}
                  fillRule="evenodd" style={{ fill: x.cor }}
                  onMouseMove={(ev) => destacar(i, ev)} onMouseLeave={() => destacar(null)} onClick={() => aoAbrir(x)} />
              ))}
              <text x="100" y="102" textAnchor="middle" className="mig-graf-centro-valor">{total}</text>
              <text x="100" y="120" textAnchor="middle" className="mig-graf-centro-rotulo">{total === 1 ? "migração" : "migrações"}</text>
            </svg>
            <ul className="mig-graf-legenda">
              {fatias.map((x, i) => (
                <li key={x.nome}>
                  <button type="button" title={`Ver as empresas de ${x.nome}`} className={destaque?.i === i ? "ativa" : undefined}
                    onMouseEnter={() => destacar(i)} onMouseLeave={() => destacar(null)}
                    onFocus={() => destacar(i)} onBlur={() => destacar(null)} onClick={() => aoAbrir(x)}>
                    <span className="mig-graf-cor" style={{ background: x.cor }} />
                    <span className="mig-graf-nome">{x.nome}</span>
                    <span className="mig-graf-qtd">{x.itens.length}</span>
                    <span className="mig-graf-pct">{pct(x.itens.length, total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {f && destaque && (
        <div className="mig-graf-dica" style={{ left: destaque.x, top: destaque.y }}>
          <strong>{f.nome}</strong>
          <div>{f.itens.length} {f.itens.length === 1 ? "migração" : "migrações"} · {pct(f.itens.length, total)}</div>
          {f.detalhe && <div>{f.detalhe}</div>}
        </div>
      )}
    </div>
  );
}

export function DashboardMigracao() {
  const [dados, setDados] = useState<DadosDashboardMigracao | null>(null);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [lista, setLista] = useState<Lista | null>(null);
  const [foraCrm, setForaCrm] = useState<{ c: TentativaMigracao; ativa: boolean } | null>(null);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);

  useEffect(() => {
    let vivo = true;
    api<Resposta>("/api/migracao/dashboard")
      .then((r) => {
        if (!vivo) return;
        if (!r.ok) throw new Error(r.error || "Falha ao carregar o Dashboard de Migração.");
        setDados(r);
        setErro("");
      })
      .catch((e) => vivo && setErro(e instanceof ErroApi || e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, [tentativa]);

  const tempo = resumoTempoMedio(dados?.tempo_medio, new Date().getFullYear());
  const abrirGrupo = (grupo: Situacao) => dados && setLista({
    titulo: TITULO_GRUPO[grupo], tipo: grupo, itens: dados.grupos?.[grupo] || [], vazio: "Nenhuma migração nessa situação.",
  });
  const abrirTempo = () => dados && setLista({
    titulo: `Migrações finalizadas em ${tempo.ano}`, tipo: "tempo_medio", itens: dados.grupos?.tempo_medio || [],
    vazio: "Nenhuma migração finalizada no ano com data inicial e final.",
  });
  const abrirPlataforma = (f: Fatia) => setLista({
    titulo: `Plataforma de origem: ${f.nome}`, tipo: "plataforma",
    itens: [...f.itens].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")),
    vazio: "Nenhuma migração nessa situação.",
  });

  // A situação vem da tentativa (gráfico) ou do grupo da lista aberta.
  const abrirEmpresa = (c: TentativaMigracao) => {
    const grupoAberto = lista?.tipo;
    const situacao = c.situacao || (grupoAberto && grupoAberto in TITULO_GRUPO ? grupoAberto as Situacao : undefined);
    if (c.fora_crm) {
      setLista(null);
      setForaCrm({ c, ativa: tentativaAtiva(situacao) });
    } else if (c.idcentral) {
      setLista(null);
      abrirFichaNaMigracao(c.idcentral);
    }
  };

  const tile = (rotulo: string, valor: string | number, sub: string, cor: string, aoClicar: () => void) => (
    <button type="button" className="stat-tile stat-tile-clicavel mig-dash-tile" key={rotulo}
      style={{ "--tile-accent": cor } as CSSProperties} onClick={aoClicar}>
      <span className="stat-tile-label">{rotulo}</span>
      <span className="stat-tile-valor">{valor}</span>
      <span className="stat-tile-sub">{sub}</span>
    </button>
  );

  return (
    <>
      <h2 className="mig-dash-titulo">Quantidade de migrações</h2>
      <div className="dashboard-tiles mig-dash-tiles">
        {TILES.map((t) => tile(t.rotulo, dados ? dados.contagens?.[t.grupo] ?? 0 : "–", t.sub, t.cor, () => abrirGrupo(t.grupo)))}
      </div>
      <h2 className="mig-dash-titulo">Tempo médio de migração</h2>
      <div className="dashboard-tiles mig-dash-tiles mig-dash-tiles-unico">
        {tile(tempo.rotulo, dados ? tempo.valor : "–",
          dados ? tempo.sub : "Data final − data inicial das finalizadas no ano", "var(--crm-info-solid)", abrirTempo)}
      </div>
      {/* Área própria de gráficos (2026-12-15): os próximos entram como mais um .mig-graf-card. */}
      <h2 className="mig-dash-titulo mig-dash-titulo-secao">Gráficos</h2>
      <div className="mig-dash-graficos">
        {dados && <GraficoPlataforma grupos={dados.grupos} aoAbrir={abrirPlataforma} />}
      </div>
      {erro && <p className="mig-dash-erro placeholder">{erro}</p>}

      {lista && <ModalListaMigracao lista={lista} aoFechar={() => setLista(null)} aoAbrir={abrirEmpresa} />}
      {foraCrm && (
        <ModalForaCrm c={foraCrm.c} ativa={foraCrm.ativa} aoFechar={() => setForaCrm(null)} aoMudar={recarregar} />
      )}
    </>
  );
}
