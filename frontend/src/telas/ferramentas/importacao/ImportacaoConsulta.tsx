import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../../../api";
import { Tabela, type Coluna } from "../../../componentes/Tabela";
import type { OrdemTabela } from "../../../componentes/tabela/ordenacao";
import { postarJson } from "../conversores/dados";
import { mensagemDeErro } from "../jobs";
import { carregarCredenciais, ModalCredenciais, type Credencial } from "./Credenciais";
import { ModalImportacao } from "./ModalImportacao";
import { ASSOCIAR_RASTREADORES, DELETAR_VEICULOS, ModalOperacaoMassa } from "./ModaisMassa";
import { aplicarSessaoSsx, useSessaoSsx } from "./sessaoSsx";

// Ferramentas → Central de Importação → Área de Importação e Consulta:
// login avulso na SSX, importação genérica, deletar/associar em massa e as
// consultas, com o resultado na "Saída" logo abaixo (antes, o painel global
// #tela-saida-wrapper do static/js/nucleo.js). React desde 2026-12-21.

const IMPORTACOES: readonly { tipo: string | null; rotulo: string }[] = [
  { tipo: "cliente", rotulo: "Importar Cliente" },
  { tipo: "veiculo", rotulo: "Importar Veículo" },
  { tipo: null, rotulo: "Importar Rastreador" },
  { tipo: "uo", rotulo: "Importar UO" },
  { tipo: "usuario", rotulo: "Importar Usuário" },
  { tipo: null, rotulo: "Importar SimCard" },
  { tipo: "deletar-veiculos", rotulo: "Deletar veículos" },
  { tipo: "associar-rastreadores", rotulo: "Associar rastreadores" },
];

const CONSULTAS: readonly [string, string][] = [
  ["clientes", "Listar Clientes"],
  ["veiculos", "Listar Veículos"],
  ["rastreadores", "Listar Rastreadores"],
  ["pessoas", "Listar Pessoas"],
  ["desatualizados", "Listar Desatualizados"],
  ["uos", "Listar UO's"],
];

type Valor = string | number | boolean | null | undefined;
type Consulta = { tipo: string; headers: string[]; rows: Valor[][] };
type LinhaConsulta = { i: number; valores: Valor[] };
type Saida =
  | { tipo: "texto"; texto: string }
  | { tipo: "erro"; texto: string }
  | { tipo: "tabela"; consulta: Consulta };

const INICIAL: Saida = { tipo: "texto", texto: "Autentique-se e escolha uma consulta ou importação." };
type Aberto = { modal: "importar"; tipo: string } | { modal: "deletar" } | { modal: "associar" } | { modal: "credenciais" } | null;

const perfil = () => document.body.dataset.usuarioPerfil || "";
const exibir = (v: Valor) => (v === null || v === undefined ? "" : String(v));

export function ImportacaoConsulta({ entrada }: { entrada: number }) {
  const sessao = useSessaoSsx();
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [autenticando, setAutenticando] = useState(false);
  const [credenciais, setCredenciais] = useState<Credencial[]>([]);
  const [saida, setSaida] = useState<Saida>(INICIAL);
  const [aberto, setAberto] = useState<Aberto>(null);
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(100);
  const [exportando, setExportando] = useState(false);
  const saidaRef = useRef<HTMLElement>(null);
  const adm = perfil() === "adm";
  const podeImportar = perfil() !== "visualizacao";

  const recarregarCredenciais = useCallback(async () => {
    try {
      setCredenciais(await carregarCredenciais());
    } catch {
      setCredenciais([]);
    }
  }, []);
  useEffect(() => { recarregarCredenciais(); }, [recarregarCredenciais]);

  // Ao entrar de novo na sub-tela, a Saída começa limpa (como antes).
  useEffect(() => { setSaida(INICIAL); }, [entrada]);

  const mostrar = (s: Saida) => {
    setSaida(s);
    setOrdem(null);
    setPagina(1);
  };

  const autenticar = async (l = login, s = senha) => {
    if (!l.trim() || !s) return;
    setAutenticando(true);
    try {
      const { dados } = await postarJson("/api/login", { login: l.trim(), senha: s });
      if (dados.ok) {
        aplicarSessaoSsx(true, null); // login avulso: nunca vinculado a cliente
        mostrar({ tipo: "texto", texto: "Autenticado com sucesso! Escolha uma consulta ou importação." });
      } else {
        aplicarSessaoSsx(false, null);
        mostrar({ tipo: "erro", texto: dados.error || "Falha ao autenticar." });
      }
    } catch (e) {
      mostrar({ tipo: "erro", texto: mensagemDeErro(e) });
    } finally {
      setAutenticando(false);
    }
  };

  // "Sair" só encerra a sessão avulsa da SSX: /api/logout desloga do app inteiro.
  const sair = async () => {
    await fetch("/api/logout-avulso", { method: "POST" }).catch(() => undefined);
    aplicarSessaoSsx(false, null);
    mostrar({ tipo: "texto", texto: "Sessão encerrada." });
  };

  const consultar = async (tipo: string) => {
    if (!sessao.autenticado) return mostrar({ tipo: "erro", texto: "Autentique-se primeiro." });
    mostrar({ tipo: "texto", texto: "Consultando..." });
    saidaRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    try {
      const data = await api<{ ok: boolean; error?: string; headers: string[]; rows: Valor[][] }>(`/api/list/${tipo}`);
      if (data.ok) mostrar({ tipo: "tabela", consulta: { tipo, headers: data.headers, rows: data.rows } });
      else mostrar({ tipo: "erro", texto: data.error || "Falha na consulta." });
    } catch (e) {
      mostrar({ tipo: "erro", texto: mensagemDeErro(e) });
    }
  };

  const importar = (tipo: string) => {
    if (!sessao.autenticado) return mostrar({ tipo: "erro", texto: "Autentique-se primeiro." });
    if (tipo === "deletar-veiculos") setAberto({ modal: "deletar" });
    else if (tipo === "associar-rastreadores") setAberto({ modal: "associar" });
    else setAberto({ modal: "importar", tipo });
  };

  const exportar = async (consulta: Consulta) => {
    setExportando(true);
    try {
      const r = await fetch("/api/exportar-excel", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(consulta),
      });
      if (!r.ok) throw new Error("Falha ao gerar a planilha.");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `${consulta.tipo}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      window.alert(`Erro ao exportar: ${mensagemDeErro(e)}`);
    } finally {
      setExportando(false);
    }
  };

  const pill = sessao.autenticado && sessao.idcentral
    ? `Vinculado ao cliente ${sessao.idcentral}`
    : sessao.autenticado ? "Autenticado" : "Não autenticado";

  let corpo: ReactNode;
  if (saida.tipo === "tabela") {
    const { headers, rows } = saida.consulta;
    const colunas: Coluna<LinhaConsulta>[] = headers.map((h, n) => ({
      id: `c${n}`, rotulo: h,
      valor: (l) => {
        const v = l.valores[n];
        return typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : exibir(v) || null;
      },
      celula: (l) => exibir(l.valores[n]),
    }));
    corpo = (
      <Tabela linhas={rows.map((valores, i) => ({ i, valores }))} colunas={colunas} chave={(l) => String(l.i)}
        ordem={ordem} aoOrdenar={setOrdem} densa
        paginacao={{ pagina, porPagina, aoMudarPagina: setPagina, aoMudarPorPagina: (n) => { setPorPagina(n); setPagina(1); }, tamanhos: [50, 100, 250, 500] }} />
    );
  } else {
    corpo = <p className="placeholder" style={saida.tipo === "erro" ? { color: "var(--crm-perigo-text)" } : undefined}>
      {saida.tipo === "erro" ? `Erro: ${saida.texto}` : saida.texto}
    </p>;
  }

  return (
    <>
      <div className="conteudo-header"><div /></div>

      <div className="ferramentas-secao">
        <h3 className="ferramentas-secao-titulo titulo-autenticacao">Autenticação</h3>
        <form className="login-form" onSubmit={(e: FormEvent) => { e.preventDefault(); autenticar(); }}>
          <select className="select-credencial" aria-label="Cliente salvo" value="" onChange={(e) => {
            // Só preenche os campos: quem autentica é o botão, nunca a troca da seleção.
            const c = credenciais.find((x) => x.id === e.target.value);
            if (c) { setLogin(c.login); setSenha(c.senha); }
          }}>
            <option value="">Cliente salvo...</option>
            {credenciais.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <input type="text" placeholder="Login" aria-label="Login" autoComplete="username" required value={login} onChange={(e) => setLogin(e.target.value)} />
          <input type="password" placeholder="Senha" aria-label="Senha" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          <button type="submit" disabled={autenticando}>{autenticando ? "Autenticando..." : "Autenticar"}</button>
          {sessao.autenticado && <button type="button" className="btn-secondary" onClick={sair}>Sair</button>}
          {adm && <button type="button" className="btn-secondary" onClick={() => setAberto({ modal: "credenciais" })}>Gerenciar logins</button>}
          <span className={`status-pill ${sessao.autenticado ? "status-on" : "status-off"}`}>{pill}</span>
        </form>
        <p className="placeholder">Use pra mexer com um cliente que ainda não tem Ficha. Clientes com Ficha autenticam direto por lá, com a credencial já cadastrada.</p>
      </div>

      {podeImportar && (
        <div className="ferramentas-secao">
          <h3 className="ferramentas-secao-titulo titulo-import">Área de Importação</h3>
          <div className="botoes botoes-linha" id="botoes-import">
            {IMPORTACOES.map(({ tipo, rotulo }) => (
              <button key={rotulo} type="button" disabled={!tipo} title={tipo ? undefined : "Ainda não implementado"}
                onClick={() => tipo && importar(tipo)}>{rotulo}</button>
            ))}
          </div>
        </div>
      )}

      <div className="ferramentas-secao">
        <h3 className="ferramentas-secao-titulo titulo-consultas">Consultas / Listagens</h3>
        <div className="botoes botoes-linha" id="botoes-consultas">
          {CONSULTAS.map(([tipo, rotulo]) => <button key={tipo} type="button" onClick={() => consultar(tipo)}>{rotulo}</button>)}
        </div>
      </div>

      <section className="panel saida-panel" ref={saidaRef} aria-label="Saída">
        <div className="saida-header">
          <h2>Saída</h2>
          <div className="saida-header-botoes">
            {saida.tipo === "tabela" && (
              <button type="button" className="btn-secondary" disabled={exportando} onClick={() => exportar(saida.consulta)}>Exportar Excel</button>
            )}
            <button type="button" className="btn-secondary" onClick={() => mostrar({ tipo: "texto", texto: "Saída limpa." })}>Limpar</button>
          </div>
        </div>
        <div className="saida-corpo">{corpo}</div>
      </section>

      {aberto?.modal === "importar" && <ModalImportacao tipo={aberto.tipo} aoFechar={() => setAberto(null)} />}
      {aberto?.modal === "deletar" && <ModalOperacaoMassa config={DELETAR_VEICULOS} aoFechar={() => setAberto(null)} />}
      {aberto?.modal === "associar" && <ModalOperacaoMassa config={ASSOCIAR_RASTREADORES} aoFechar={() => setAberto(null)} />}
      {aberto?.modal === "credenciais" && (
        <ModalCredenciais credenciais={credenciais} aoRecarregar={recarregarCredenciais} aoFechar={() => setAberto(null)}
          aoUsar={(c) => {
            setLogin(c.login);
            setSenha(c.senha);
            setAberto(null);
            autenticar(c.login, c.senha);
          }} />
      )}
    </>
  );
}
