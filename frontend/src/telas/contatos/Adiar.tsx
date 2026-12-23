import { CampoCalendario } from "../../componentes/CampoCalendario";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Botao } from "../../componentes/Botao";
import { adiarCliente, cancelarAdiamento, listarAdiados } from "./api";
import { dataBr, somarDias, type ItemContato } from "./dados";
import { irParaFicha } from "../../acoesApp";

// "Adiar" (soneca) e lista de adiados — painel do Dashboard e página
// Contatos. O adiado sai da fila até a data e volta sozinho; continua nas
// métricas. Regras no backend (contatos_sql.adiar).

const MOTIVO_MAX = 140;

function mensagem(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

// Popover simples ancorado no botão: fecha com clique fora ou Esc.
export function Popover({ aberto, aoFechar, children, rotulo, alinhar = "direita" }: {
  aberto: boolean; aoFechar: () => void; children: ReactNode; rotulo: string; alinhar?: "direita" | "esquerda";
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      const caixa = ref.current;
      if (caixa && !caixa.parentElement?.contains(e.target as Node)) aoFechar();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") aoFechar(); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto, aoFechar]);
  if (!aberto) return null;
  return <div ref={ref} className={`contatos-pop contatos-pop-${alinhar}`} role="dialog" aria-label={rotulo}>{children}</div>;
}

export function BotaoAdiar({ item, hoje, aoAdiar, compacto }: {
  item: ItemContato; hoje: string; aoAdiar: (cliente: ItemContato) => void; compacto?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [ate, setAte] = useState(() => somarDias(hoje, 3));
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const podeOperar = document.body.dataset.usuarioPerfil !== "visualizacao";
  if (!podeOperar) return null;

  const salvar = async () => {
    if (!motivo.trim()) { setErro("Informe o motivo."); return; }
    setSalvando(true);
    setErro("");
    try {
      await adiarCliente(item.cliente_id, ate, motivo.trim());
      setAberto(false);
      aoAdiar(item);
    } catch (e) {
      setErro(mensagem(e));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <span className="contatos-pop-ancora">
      <button type="button" className={compacto ? "btn-ghost btn-icon btn-sm contatos-adiar-icone" : "btn-secondary btn-sm"}
        title="Adiar" aria-label={`Adiar ${item.cliente}`} aria-haspopup="dialog" aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}>
        {compacto ? <span className="material-symbols-outlined" aria-hidden="true">snooze</span> : "Adiar"}
      </button>
      <Popover aberto={aberto} aoFechar={() => setAberto(false)} rotulo={`Adiar ${item.cliente}`}>
        <div className="contato-popover-titulo">Adiar contato</div>
        <div className="contatos-adiar-opcoes" role="group" aria-label="Até quando">
          {[[3, "3 dias"], [7, "1 semana"]].map(([n, rotulo]) => {
            const data = somarDias(hoje, n as number);
            return (
              <button key={data} type="button" className={`btn-secondary btn-sm${ate === data ? " ativo" : ""}`}
                aria-pressed={ate === data} onClick={() => setAte(data)}>{rotulo}</button>
            );
          })}
          <CampoCalendario rotulo="Escolher data" min={somarDias(hoje, 1)} max={somarDias(hoje, 180)}
            valor={ate} aoMudar={setAte} />
        </div>
        <input type="text" className="contato-nota-input" placeholder="Motivo (obrigatório)" maxLength={MOTIVO_MAX}
          aria-label="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvar(); } }} />
        {erro && <p className="contatos-pop-erro" role="alert">{erro}</p>}
        <div className="contato-nota-acoes">
          <Botao papel="ghost" tamanho="sm" onClick={() => setAberto(false)}>Cancelar</Botao>
          <Botao papel="primary" tamanho="sm" carregando={salvando} onClick={salvar}>
            Adiar até {dataBr(ate).slice(0, 5)}
          </Botao>
        </div>
      </Popover>
    </span>
  );
}

// Link "Adiados (N)" que abre a lista (data de retorno, motivo, quem adiou)
// com "Cancelar adiamento".
// filtrarResponsaveis (página Contatos com mais de um responsável marcado):
// busca todos no servidor e filtra aqui, para a lista bater com o N.
export function LinkAdiados({ quantos, responsavel, aoMudar, alinhar = "direita", filtrarResponsaveis }: {
  quantos: number; responsavel: string; aoMudar: () => void; alinhar?: "direita" | "esquerda";
  filtrarResponsaveis?: string[];
}) {
  const chaveFiltro = filtrarResponsaveis?.join("\n") ?? "";
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<ItemContato[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    setItens(null);
    setErro("");
    const marcados = chaveFiltro ? chaveFiltro.split("\n") : null;
    listarAdiados(marcados ? "" : responsavel)
      .then((r) => vivo && setItens(marcados
        ? r.adiados.filter((i) => i.responsaveis.some((x) => marcados.includes(x)))
        : r.adiados))
      .catch((e) => vivo && setErro(mensagem(e)));
    return () => { vivo = false; };
  }, [aberto, responsavel, chaveFiltro]);

  const cancelar = async (i: ItemContato) => {
    try {
      await cancelarAdiamento(i.cliente_id);
      setItens((lista) => (lista || []).filter((x) => x.cliente_id !== i.cliente_id));
      aoMudar();
    } catch (e) {
      setErro(mensagem(e));
    }
  };

  return (
    <span className="contatos-pop-ancora">
      <button type="button" className="contatos-link-adiados" aria-haspopup="dialog" aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}>
        Adiados ({quantos})
      </button>
      <Popover aberto={aberto} aoFechar={() => setAberto(false)} rotulo="Clientes adiados" alinhar={alinhar}>
        <div className="contato-popover-titulo">Adiados</div>
        {erro && <p className="contatos-pop-erro" role="alert">{erro}</p>}
        {!itens && !erro && <p className="contato-popover-texto">Carregando…</p>}
        {itens && !itens.length && <p className="contato-popover-texto">Nenhum cliente adiado.</p>}
        {itens && itens.length > 0 && (
          <ul className="contatos-adiados-lista">
            {itens.map((i) => (
              <li key={i.cliente_id}>
                <div className="contatos-adiados-topo">
                  <button type="button" className="contatos-link" onClick={() => irParaFicha(i.idcentral)}>
                    {i.cliente}
                  </button>
                  <span>volta {dataBr(i.adiamento!.ate)}</span>
                </div>
                <div className="contatos-adiados-motivo">
                  {i.adiamento!.motivo}{i.adiamento!.usuario_nome ? ` · ${i.adiamento!.usuario_nome}` : ""}
                </div>
                <Botao papel="ghost" tamanho="sm" onClick={() => cancelar(i)}>Cancelar adiamento</Botao>
              </li>
            ))}
          </ul>
        )}
      </Popover>
    </span>
  );
}
