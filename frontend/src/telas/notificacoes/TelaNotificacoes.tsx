import { useCallback, useEffect, useRef, useState } from "react";
import { EstadoVazio } from "../../componentes/EstadoVazio";
import { CampoFiltro, Chip } from "../../componentes/Filtros";
import { agruparPorDia, buscarNotificacoes, LIMITE_PAGINA, marcarTodasLidas, type FiltroNotificacoes, type Notificacao } from "./dados";
import { abrirNotificacao, atualizarSininho, definirTotalNaoLidas } from "./estado";
import { ItemNotificacao } from "./ItemNotificacao";

// Página Notificações (/notificacoes): lista completa agrupada por dia, filtro
// Todas/Não lidas e "Carregar mais" por cursor.
//
// Trocar de filtro não espera o servidor: cada filtro guarda o que já
// carregou e mostra na hora ("Não lidas" sem cache sai da lista de "Todas");
// a busca roda por trás e só substitui a lista se ainda for a mais recente
// (seq) — resposta atrasada não sobrescreve o filtro atual. O cache e o filtro
// ficam no módulo: voltar à tela mostra a lista na hora e recarrega por trás.

type Lista = { itens: Notificacao[]; temMais: boolean };
type Cache = Record<FiltroNotificacoes, Lista | null>;

let filtroGuardado: FiltroNotificacoes = "todas";
let cacheGuardado: Cache = { todas: null, nao_lidas: null };

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

function listaVisivel(cache: Cache, filtro: FiltroNotificacoes): Lista | null {
  if (cache[filtro]) return cache[filtro];
  // "Não lidas" ainda sem resposta: as não lidas que já estão em "Todas".
  // "Carregar mais" fica escondido até o servidor responder.
  if (filtro === "nao_lidas" && cache.todas) return { itens: cache.todas.itens, temMais: false };
  return null;
}

const marcar = (cache: Cache, lida: (n: Notificacao) => boolean): Cache => {
  const trocar = (l: Lista | null) => l && { ...l, itens: l.itens.map((n) => (lida(n) && !n.lida ? { ...n, lida: true } : n)) };
  return { todas: trocar(cache.todas), nao_lidas: trocar(cache.nao_lidas) };
};

export function TelaNotificacoes() {
  const [filtro, setFiltroEstado] = useState<FiltroNotificacoes>(filtroGuardado);
  const [cache, setCacheEstado] = useState<Cache>(cacheGuardado);
  const [erro, setErro] = useState("");
  const [carregandoMais, setCarregandoMais] = useState(false);
  const seq = useRef(0);
  const cacheRef = useRef(cache);

  const setCache = useCallback((mudar: (c: Cache) => Cache) => {
    cacheRef.current = mudar(cacheRef.current);
    cacheGuardado = cacheRef.current;
    setCacheEstado(cacheRef.current);
  }, []);

  const carregar = useCallback(async (alvo: FiltroNotificacoes, continuar = false) => {
    const minha = ++seq.current;
    setErro("");
    const anterior = cacheRef.current[alvo];
    const ultimo = continuar && anterior ? anterior.itens[anterior.itens.length - 1] : undefined;
    setCarregandoMais(continuar);
    try {
      const data = await buscarNotificacoes({ limite: LIMITE_PAGINA, filtro: alvo, antesDeId: ultimo?.id });
      if (minha !== seq.current) return; // chegou outra busca depois desta
      if (!data.ok) throw new Error(data.error || "Falha ao carregar notificações.");
      const novos = data.notificacoes || [];
      setCache((c) => ({ ...c, [alvo]: { itens: ultimo && anterior ? anterior.itens.concat(novos) : novos, temMais: !!data.tem_mais } }));
      definirTotalNaoLidas(data.total_nao_lidas || 0);
    } catch (e) {
      if (minha === seq.current) setErro(mensagem(e));
    } finally {
      if (minha === seq.current) setCarregandoMais(false);
    }
  }, [setCache]);

  useEffect(() => { void carregar(filtro); }, [carregar, filtro]);

  const trocarFiltro = (novo: FiltroNotificacoes) => {
    if (novo === filtro) return;
    filtroGuardado = novo;
    setFiltroEstado(novo);
  };

  const abrir = (n: Notificacao) => {
    setCache((c) => marcar(c, (x) => x.id === n.id));
    void abrirNotificacao(n);
  };

  // Marca na tela antes da resposta, igual à troca de filtro.
  const lerTodas = async () => {
    setCache((c) => marcar(c, () => true));
    definirTotalNaoLidas(0);
    try { await marcarTodasLidas(); } catch { /* recarrega igual e mostra o estado real */ }
    void atualizarSininho();
    void carregar(filtro);
  };

  const lista = listaVisivel(cache, filtro);
  const itens = lista ? (filtro === "nao_lidas" ? lista.itens.filter((n) => !n.lida) : lista.itens) : [];

  return (
    <div className="notif-pagina">
      <div className="notif-pagina-topo">
        <CampoFiltro rotulo="Mostrar" comoLabel={false}>
          <div className="notif-pagina-filtros filtro-chips" role="group" aria-label="Filtrar notificações">
            <Chip ativo={filtro === "todas"} onClick={() => trocarFiltro("todas")}>Todas</Chip>
            <Chip ativo={filtro === "nao_lidas"} onClick={() => trocarFiltro("nao_lidas")}>Não lidas</Chip>
          </div>
        </CampoFiltro>
        <button type="button" className="btn-secondary" onClick={() => void lerTodas()}>Marcar todas como lidas</button>
      </div>
      {erro ? <p className="feed-erro">{erro}</p> : null}
      <div className="notif-pagina-lista">
        {!lista ? <p className="placeholder">Carregando notificações...</p> : null}
        {lista && !itens.length ? (
          <EstadoVazio
            titulo={filtro === "nao_lidas" ? "Nenhuma notificação não lida" : "Nenhuma notificação ainda"}
            texto={filtro === "nao_lidas" ? "Você está em dia." : undefined}
          />
        ) : null}
        {agruparPorDia(itens).map((g) => (
          <div key={g.rotulo} className="notif-pagina-grupo">
            <div className="notif-pagina-grupo-titulo">{g.rotulo}</div>
            {g.itens.map((n) => <ItemNotificacao key={n.id} notificacao={n} aoAbrir={abrir} />)}
          </div>
        ))}
      </div>
      {lista?.temMais ? (
        <button type="button" className="btn-secondary notif-pagina-mais" disabled={carregandoMais} onClick={() => void carregar(filtro, true)}>
          Carregar mais
        </button>
      ) : null}
    </div>
  );
}

// Só para testes.
export function reiniciarNotificacoesParaTeste() {
  filtroGuardado = "todas";
  cacheGuardado = { todas: null, nao_lidas: null };
}
