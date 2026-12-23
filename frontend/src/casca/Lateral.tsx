// Lateral do app (rodada 2b; antes templates/partes/sidebar.html +
// navegacao.js). Mesmos ids e classes (static/css/navegacao.css).
// Recolhida ou não fica no localStorage; os grupos sempre começam fechados e
// fecham todos ao abrir/recolher (pedido da usuária). Na Ficha, o grupo da
// lista de origem abre para o item destacado aparecer.
import { useEffect, useState } from "react";
import { configLiberada, telaLiberada } from "../roteador/regras";
import { dadosCasca } from "./estadoCasca";
import { ITENS_CONFIG, LATERAL, GRUPO_DA_TELA, type GrupoLateral, type ItemLateral } from "./itensLateral";
import { irParaTela, telaDestacada, useNavegacao } from "./navegacao";
import { destinoVoltar, TELA_INICIAL, tituloDoDestino, voltarEscondido } from "./telas";
import { limparAtalhos, limparConversorKml, limparConversorPlanilha } from "../acoesApp";
import { dadosApp } from "../dadosApp";

const CHAVE_RECOLHIDA = "sidebar_state";

function lerRecolhida() {
  try { return localStorage.getItem(CHAVE_RECOLHIDA) === "collapsed"; } catch { return false; }
}

function itemVisivel(i: ItemLateral) {
  if (i.soPerfilQueEdita && dadosCasca().usuario.perfil === "visualizacao") return false;
  if (!i.aba) return i.tela !== "ferramentas" || telaLiberada("ferramentas");
  return (dadosApp().abasLiberadas || []).includes(i.aba);
}

function Item({ item, ativo, sub, aoClicar }: { item: ItemLateral; ativo: boolean; sub?: boolean; aoClicar: () => void }) {
  const titulo = item.titulo || item.rotulo;
  return (
    <button type="button" className={`sidebar-item${sub ? " sidebar-subitem" : ""}${ativo ? " ativo" : ""}`} id={item.id}
      title={titulo} aria-current={ativo ? "page" : undefined} data-ferramenta-sub={item.sub} onClick={aoClicar}>
      <span className="material-symbols-outlined sidebar-item-icone">{item.icone}</span>
      <span className="sidebar-item-texto">{item.rotulo}</span>
    </button>
  );
}

// Pelo menu, o conversor (e os Atalhos) começa limpo; Voltar e Avançar do
// navegador mantêm o que estava.
function limparAoAbrir(sub: string) {
  if (sub === "conversor-kml") limparConversorKml();
  else if (sub.startsWith("conversor-")) limparConversorPlanilha(sub.replace("conversor-", "") as never);
  else if (sub === "atalhos") limparAtalhos();
}

function abrirItem(i: ItemLateral) {
  if (i.sub) {
    limparAoAbrir(i.sub);
    irParaTela("ferramentas", { sub: i.sub });
  } else {
    irParaTela(i.tela);
  }
}

export function Lateral() {
  const nav = useNavegacao();
  const { rota } = nav;
  const casca = dadosCasca();
  const [recolhida, setRecolhida] = useState(lerRecolhida);
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const destacada = telaDestacada(nav);
  const grupoDestacado = GRUPO_DA_TELA[destacada] || destacada;

  function recolher(valor: boolean) {
    setRecolhida(valor);
    try { localStorage.setItem(CHAVE_RECOLHIDA, valor ? "collapsed" : "expanded"); } catch { /* sem localStorage */ }
  }

  // Abrindo a Ficha, o grupo da lista de origem abre (sem fechar os outros).
  useEffect(() => {
    if (rota.tela === "ficha" && casca.gruposVisiveis[grupoDestacado]) setAbertos((a) => ({ ...a, [grupoDestacado]: true }));
  }, [rota.tela, rota.idcentral, grupoDestacado]);

  function clicarGrupo(g: GrupoLateral) {
    if (recolhida) {
      recolher(false);
      setAbertos({ [g.chave]: true });
      return;
    }
    setAbertos((a) => ({ ...a, [g.chave]: !a[g.chave] }));
  }

  const itemAtivo = (i: ItemLateral) =>
    i.tela === "ferramentas"
      ? rota.tela === "ferramentas" && (i.sub ? rota.sub === i.sub : !rota.sub)
      : i.tela === destacada;

  const destino = destinoVoltar(rota, nav.origem, nav.origemBusca);
  const escondido = voltarEscondido(rota.tela);
  const temAnterior = Number.isInteger(history.state?.idx) && history.state.idx > 0;
  const tituloVoltar = `Voltar para ${temAnterior ? "a página anterior" : tituloDoDestino(destino)}`;
  function voltar() {
    if (temAnterior) {
      history.back();
      return;
    }
    irParaTela(destino?.tela || TELA_INICIAL, { sub: destino?.sub, busca: destino?.busca });
  }

  const pode = (dadosApp().configPode || {}) as Record<string, boolean | undefined>;
  const emConfig = rota.tela === "configuracoes";

  return (
    <nav className={`sidebar${recolhida ? " recolhida" : ""}`} id="sidebar">
      <div className="sidebar-topo-linha">
        <button type="button" className="sidebar-toggle" id="sidebar-toggle" title={recolhida ? "Expandir menu" : "Recolher menu"}
          aria-label={recolhida ? "Expandir menu" : "Recolher menu"} aria-expanded={!recolhida}
          onClick={() => { recolher(!recolhida); setAbertos({}); }}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" /></svg>
        </button>
        <button type="button" className="sidebar-marca" id="sidebar-marca-btn" title="Ir para Meu painel" aria-label="Ir para Meu painel"
          onClick={() => irParaTela(TELA_INICIAL)}>
          <img className="sidebar-marca-imagem sidebar-marca-clara" src={casca.logos.claro} alt="Systemsat" />
          <img className="sidebar-marca-imagem sidebar-marca-escura" src={casca.logos.escuro} alt="Systemsat" />
        </button>
      </div>
      <button type="button" className={`sidebar-voltar${escondido ? " sidebar-voltar-invisivel" : ""}`} id="sidebar-voltar"
        title={tituloVoltar} aria-label={tituloVoltar} aria-hidden={escondido} tabIndex={escondido ? -1 : 0} onClick={voltar}>
        <span className="material-symbols-outlined sidebar-item-icone">arrow_back</span>
        <span className="sidebar-item-texto">Voltar</span>
      </button>

      <div id="sidebar-raiz" role="navigation" aria-label="Navegação geral">
        <div className="sidebar-secao-titulo">Navegação geral</div>
        {LATERAL.map((e) => {
          if ("item" in e) {
            return itemVisivel(e.item) ? <Item key={e.item.id} item={e.item} ativo={itemAtivo(e.item)} aoClicar={() => abrirItem(e.item)} /> : null;
          }
          const g = e.grupo;
          if (!casca.gruposVisiveis[g.chave]) return null;
          const aberto = !!abertos[g.chave];
          return (
            <div className="sidebar-grupo" key={g.chave}>
              <button type="button" className={`sidebar-grupo-toggle${g.chave === grupoDestacado ? " ativo" : ""}`} id={`sidebar-grupo-${g.chave}`}
                data-sidebar-group={g.chave} aria-controls={`sidebar-subnav-${g.chave}`} aria-expanded={aberto}
                title={`Expandir ou recolher ${g.rotulo}`} onClick={() => clicarGrupo(g)}>
                <span className="material-symbols-outlined sidebar-item-icone">{g.icone}</span>
                <span className="sidebar-item-texto">{g.rotulo}</span>
                <span className="material-symbols-outlined sidebar-grupo-seta">expand_more</span>
              </button>
              <div className={`sidebar-subnav${aberto ? "" : " hidden"}`} id={`sidebar-subnav-${g.chave}`} role="group" aria-label={`Páginas de ${g.rotulo}`}>
                {g.itens.filter(itemVisivel).map((i) => (
                  <Item key={i.id} item={i} sub ativo={itemAtivo(i)} aoClicar={() => abrirItem(i)} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div id="sidebar-config" className={emConfig ? undefined : "hidden"} role="navigation" aria-label="Configurações">
        <div className="sidebar-secao-titulo">Configurações</div>
        {ITENS_CONFIG.map((c) => (
          <button key={c.painel} type="button" id={`config-nav-${c.painel}`} title={c.rotulo} aria-label={c.rotulo}
            className={`sidebar-item${pode[c.painel] && configLiberada(c.painel) ? "" : " hidden"}${emConfig && rota.sub === c.painel ? " ativo" : ""}`}
            onClick={() => irParaTela("configuracoes", { sub: c.painel })}>
            <span className="material-symbols-outlined sidebar-item-icone">{c.icone}</span>
            <span className="sidebar-item-texto">{c.rotulo}</span>
          </button>
        ))}
      </div>

      {casca.versao && <div className="sidebar-versao" title="Versão do sistema">v{casca.versao}</div>}
    </nav>
  );
}
