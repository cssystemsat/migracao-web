import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Botao } from "../../../componentes/Botao";
import { dataHoraBr, json, mensagem, pedir } from "../dados";
import { BotaoCopiar } from "./BotaoCopiar";

// Integrações → API → Chaves: lista, criar e revogar. A chave só existe na
// resposta da criação: fica na tela até "Já copiei" e some ao sair da aba
// (o componente desmonta). Nenhum outro endpoint devolve chave.
export type ChaveApi = {
  id: number; nome: string; prefixo: string; ativa: boolean; origem?: "banco" | "variavel";
  criada_por?: string; criada_em?: string; ultimo_uso_em?: string; revogada_em?: string; revogada_por?: string;
  tambem_na_variavel?: boolean; tambem_no_banco?: boolean;
};

const AVISO_CONFLITO = "Mesmo nome na tela e na variável do Render: as duas chaves funcionam até você tirar este nome de API_EXTERNA_CHAVES.";

export function detalhesChave(c: ChaveApi) {
  const detalhes: string[] = [];
  if (c.origem === "variavel") detalhes.push("da variável do Render (somente leitura)");
  if (!c.ativa && c.revogada_em) detalhes.push(`em ${dataHoraBr(c.revogada_em)}${c.revogada_por ? ` por ${c.revogada_por}` : ""}`);
  if (c.tambem_na_variavel || c.tambem_no_banco) detalhes.push(AVISO_CONFLITO);
  return detalhes;
}

function LinhaChave({ chave: c, aoRevogar }: { chave: ChaveApi; aoRevogar: (c: ChaveApi) => Promise<boolean> }) {
  const [revogando, setRevogando] = useState(false);
  const variavel = c.origem === "variavel";
  return (
    <tr className={c.ativa ? undefined : "api-chave-revogada"}>
      <td>{c.nome}</td>
      <td><code>{c.prefixo}…</code></td>
      <td>{variavel ? "—" : c.criada_por || "—"}</td>
      <td>{variavel ? "—" : dataHoraBr(c.criada_em)}</td>
      <td>{variavel ? "não registrado" : dataHoraBr(c.ultimo_uso_em) || "nunca usada"}</td>
      <td>
        <span className={`api-chave-selo ${c.ativa ? "ativa" : "revogada"}`}>{c.ativa ? "Ativa" : "Revogada"}</span>
        {detalhesChave(c).map((t) => (
          <small key={t} className={`api-chave-detalhe${t === AVISO_CONFLITO ? " api-chave-conflito" : ""}`}>{t}</small>
        ))}
      </td>
      <td>
        {c.ativa && !variavel ? (
          <Botao disabled={revogando} onClick={async () => {
            setRevogando(true);
            if (!(await aoRevogar(c))) setRevogando(false);
          }}>Revogar</Botao>
        ) : null}
      </td>
    </tr>
  );
}

export function ApiChaves() {
  const [chaves, setChaves] = useState<ChaveApi[] | null>(null);
  const [status, setStatus] = useState("Carregando…");
  const [msg, setMsg] = useState<{ texto: string; erro: boolean } | null>(null);
  const [nome, setNome] = useState("");
  const [criando, setCriando] = useState(false);
  const [nova, setNova] = useState<{ nome: string; chave: string } | null>(null);

  const recarregar = useCallback(async () => {
    try {
      const d = await pedir<{ chaves: ChaveApi[] }>("/api/admin/api-externa/chaves");
      setChaves(d.chaves);
      setStatus(d.chaves.length ? "" : "Nenhuma chave criada ainda.");
    } catch (e) {
      setStatus(`Não foi possível carregar: ${mensagem(e)}`);
    }
  }, []);

  useEffect(() => { void recarregar(); }, [recarregar]);

  const criar = async (ev: FormEvent) => {
    ev.preventDefault();
    const n = nome.trim();
    if (!n) { setMsg({ texto: "Informe o nome do sistema.", erro: true }); return; }
    setCriando(true);
    setMsg(null);
    setNova(null);
    try {
      const d = await pedir<{ item: { nome: string }; chave: string }>("/api/admin/api-externa/chaves", json("POST", { nome: n }), "Falha ao criar a chave.");
      setNome("");
      setNova({ nome: d.item.nome, chave: d.chave });
      await recarregar();
    } catch (e) {
      setMsg({ texto: mensagem(e), erro: true });
    } finally {
      setCriando(false);
    }
  };

  const revogar = async (c: ChaveApi) => {
    if (!window.confirm(`Revogar a chave de "${c.nome}" (${c.prefixo}…)?\n\nO sistema perde o acesso na hora. Não dá para desfazer: para voltar, crie uma chave nova.`)) return false;
    try {
      await pedir(`/api/admin/api-externa/chaves/${c.id}/revogar`, { method: "POST" }, "Falha ao revogar.");
      setMsg({ texto: `Chave de "${c.nome}" revogada.`, erro: false });
      await recarregar();
      return true;
    } catch (e) {
      setMsg({ texto: mensagem(e), erro: true });
      return false;
    }
  };

  return (
    <>
      <div className="ficha-painel api-externa-doc">
        <h3>Chaves de acesso</h3>
        <p className="placeholder">Uma chave por sistema. A chave é gerada aqui e aparece uma única vez; depois só se vê o início dela. Revogar corta o acesso na hora.</p>
        <form className="api-chaves-form" autoComplete="off" onSubmit={criar}>
          <label htmlFor="api-chaves-nome">Nome do sistema</label>
          <input type="text" id="api-chaves-nome" maxLength={60} placeholder="ex.: plataforma-treinamento" value={nome} onChange={(e) => setNome(e.target.value)} />
          <Botao type="submit" papel="primary" disabled={criando}>Criar chave</Botao>
        </form>
        {msg ? <p id="api-chaves-mensagem" className={`placeholder${msg.erro ? " erro" : ""}`} role="status">{msg.texto}</p> : null}
        {nova ? (
          <div className="api-chaves-nova" role="alert">
            <p><strong>Chave criada para "{nova.nome}".</strong></p>
            <p className="api-chaves-nova-aviso">Copie agora: esta chave <strong>não será mostrada de novo</strong>. Se perder, revogue e crie outra.</p>
            <div className="api-externa-exemplo">
              <pre className="api-externa-codigo">{nova.chave}</pre>
              <BotaoCopiar texto={nova.chave} />
            </div>
            <div className="botoes botoes-linha">
              <Botao onClick={() => setNova(null)}>Já copiei, fechar</Botao>
            </div>
          </div>
        ) : null}
      </div>

      <div className="ficha-painel api-externa-doc">
        <h3>Chaves</h3>
        <p className="placeholder" role="status">{status}</p>
        <table className="tabela-saida api-externa-tabela">
          <thead><tr><th>Sistema</th><th>Início da chave</th><th>Criada por</th><th>Criada em</th><th>Último uso</th><th>Situação</th><th /></tr></thead>
          <tbody>{(chaves ?? []).map((c) => <LinhaChave key={`${c.origem}-${c.id}-${c.nome}`} chave={c} aoRevogar={revogar} />)}</tbody>
        </table>
        <p className="placeholder">O último uso é atualizado no máximo a cada 5 minutos. Chaves da variável do Render não registram último uso e só saem editando a variável.</p>
      </div>
    </>
  );
}
