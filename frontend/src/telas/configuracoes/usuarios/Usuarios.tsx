import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../../api";
import { Botao, IconeMais } from "../../../componentes/Botao";
import { Tabela, type Coluna } from "../../../componentes/Tabela";
import type { OrdemTabela } from "../../../componentes/tabela/ordenacao";
import { limparCacheMencao } from "../../../mencao";
import { usePresenca } from "../../../presenca";
import { dataHoraBr, json, mensagem } from "../dados";
import type { PerfilAcesso } from "../templates/ModalPerfilAcesso";
import { ClientesPendentes } from "./ClientesPendentes";
import { ModalUsuario } from "./ModalUsuario";
import { ModalUsuariosLote } from "./ModalUsuariosLote";
import {
  chipsAtribuicoes, nomeExibicao, ROTULO_VINCULO, rotuloUltimoAcesso, TIPO_ACESSO, totalClientes,
  type RespostaPendentes, type Usuario,
} from "./regras";
import { abrirTransferirCarteira } from "./TransferirCarteira";

// Configurações → Usuários (só admin): usuários da ferramenta (login próprio
// do app). GET/POST/PUT/DELETE /api/app-usuarios, PUT .../ativo e POST
// .../lote. Online/último acesso pela presença (presenca.ts).

type Resposta = { ok: boolean; error?: string; codigo?: string } & RespostaPendentes;

function rotuloAcesso(u: Usuario, perfis: PerfilAcesso[]) {
  if (u.perfil === "adm") return "Acesso total";
  // != null: {} (personalizado sem nenhuma aba) também é personalizado.
  if (u.permissoes_personalizadas != null) return "Personalizado";
  if (u.perfil_acesso_id != null) return perfis.find((t) => t.id === u.perfil_acesso_id)?.nome || "Template";
  return "Padrão";
}

const ICONE_LAPIS = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
);
const ICONE_X = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
);

export function Usuarios() {
  const [usuarios, setUsuarios] = useState<Usuario[] | null>(null);
  const [perfis, setPerfis] = useState<PerfilAcesso[]>([]);
  const [erro, setErro] = useState("");
  const [pendentes, setPendentes] = useState<{ resposta: RespostaPendentes; usuario: Usuario } | null>(null);
  const [ordem, setOrdem] = useState<OrdemTabela>({ campo: "usuario", sentido: "asc" });
  const [modal, setModal] = useState<{ usuario: Usuario | null; chave: number } | null>(null);
  const [lote, setLote] = useState(false);
  const [alterando, setAlterando] = useState<string | null>(null);
  const online = usePresenca();

  const carregar = useCallback(async () => {
    try {
      // Templates só pra coluna "Abas" — falha não bloqueia.
      const [d, p] = await Promise.all([
        api<Resposta & { usuarios?: Usuario[] }>("/api/app-usuarios"),
        api<{ ok: boolean; templates?: PerfilAcesso[] }>("/api/perfis-acesso").catch(() => null),
      ]);
      if (p?.ok) setPerfis(p.templates || []);
      if (!d.ok) { setErro(d.error || "Falha ao carregar usuários."); setUsuarios((u) => u ?? []); return null; }
      setUsuarios(d.usuarios || []);
      return d.usuarios || [];
    } catch (e) {
      setErro(mensagem(e));
      setUsuarios((u) => u ?? []);
      return null;
    }
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  const alternarAtivo = async (u: Usuario, ativo: boolean) => {
    if (!ativo && !window.confirm(`Desativar ${nomeExibicao(u)}? A pessoa não consegue mais entrar e some das listas de responsável e menções. O histórico é mantido.`)) return;
    setAlterando(u.id);
    try {
      const d = await api<Resposta>(`/api/app-usuarios/${encodeURIComponent(u.id)}/ativo`, json("PUT", { ativo }));
      if (d.codigo === "clientes_pendentes") { setPendentes({ resposta: d, usuario: u }); return; }
      if (!d.ok) throw new Error(d.error || "Falha ao alterar o status.");
      limparCacheMencao();
      setErro("");
      setPendentes(null);
      setUsuarios((lista) => (lista ?? []).map((x) => (x.id === u.id ? { ...x, ativo } : x)));
    } catch (e) {
      setErro(mensagem(e));
    } finally {
      setAlterando(null);
    }
  };

  const excluir = async (u: Usuario) => {
    if (!window.confirm("Excluir este usuário?")) return;
    try {
      const d = await api<Resposta>(`/api/app-usuarios/${u.id}`, { method: "DELETE" });
      if (!d.ok) { setErro(d.error || "Falha ao excluir."); return; }
      setErro("");
      await carregar();
    } catch (e) {
      setErro(mensagem(e));
    }
  };

  const colunas = useMemo<Coluna<Usuario>[]>(() => [
    { id: "nome", rotulo: "Nome e sobrenome", valor: (u) => [u.nome, u.sobrenome].filter(Boolean).join(" ") },
    { id: "nome_responsavel", rotulo: "Nome de exibição", valor: (u) => u.nome_responsavel },
    {
      id: "usuario", rotulo: "Usuário", valor: (u) => u.usuario,
      celula: (u) => (
        <>
          {u.usuario || "(sem nome)"}
          {u.senha_provisoria ? (
            <> <span className="usuario-tag-senha-provisoria" title="Senha definida pelo admin — a pessoa ainda não trocou pela senha pessoal.">senha provisória</span></>
          ) : null}
        </>
      ),
    },
    { id: "perfil", rotulo: "Tipo de acesso", valor: (u) => TIPO_ACESSO[u.perfil] || u.perfil },
    {
      id: "abas", rotulo: "Abas", valor: (u) => rotuloAcesso(u, perfis),
      celula: (u) => {
        const rotulo = rotuloAcesso(u, perfis);
        const base = rotulo === "Personalizado" ? perfis.find((t) => t.id === u.perfil_acesso_id) : undefined;
        return (
          <span className={`tag-resumo usuario-chip usuario-tag-acesso${rotulo === "Personalizado" ? " personalizado" : ""}`}
            title={base ? `Baseado em ${base.nome}` : undefined}>{rotulo}</span>
        );
      },
    },
    { id: "area", rotulo: "Área", valor: (u) => u.area },
    { id: "cargo", rotulo: "Cargo", valor: (u) => u.cargo },
    {
      id: "atribuicoes", rotulo: "Supervisão e carteira", valor: (u) => chipsAtribuicoes(u).join(" "),
      celula: (u) => {
        const chips = chipsAtribuicoes(u);
        return chips.length ? chips.map((t) => <span key={t} className="tag-resumo usuario-chip">{t}</span>) : "-";
      },
    },
    {
      // Contagem só pra quem tem carteira; sem carteira mas com cliente
      // pendurado (dado antigo) aparece com alerta.
      id: "clientes", rotulo: "Clientes", valor: (u) => (u.tem_carteira ? totalClientes(u) : null),
      celula: (u) => {
        const total = totalClientes(u);
        const c = u.clientes || {};
        const detalhe = (["csm", "implantador", "comercial"] as const).filter((k) => c[k]).map((k) => `${ROTULO_VINCULO[k]}: ${c[k]}`).join(" · ");
        if (u.tem_carteira) return <span title={detalhe || undefined}>{total}</span>;
        if (total) return <span title={`Sem carteira, mas ainda responsável por clientes. ${detalhe}`}>⚠ {total}</span>;
        return "-";
      },
    },
    {
      id: "ultimo_acesso", rotulo: "Último acesso", valor: (u) => u.ultimo_acesso, className: "usuario-ultimo-acesso",
      celula: (u) => {
        if (!u.ultimo_acesso) return <span className="nunca">Nunca acessou</span>;
        const estaOnline = online.has(u.id) && u.ativo !== false;
        return <span className={estaOnline ? "online" : undefined} title={dataHoraBr(u.ultimo_acesso)}>{rotuloUltimoAcesso(u.ultimo_acesso)}</span>;
      },
    },
    {
      id: "ativo", rotulo: "Ativo", valor: (u) => (u.ativo === false ? "Inativo" : "Ativo"),
      celula: (u) => (
        <label className="switch-tema" title={u.ativo === false ? "Desativado — clique para reativar" : "Ativo — clique para desativar"}>
          <input type="checkbox" checked={u.ativo !== false} disabled={alterando === u.id} aria-label={`Ativo: ${nomeExibicao(u)}`}
            onChange={(e) => void alternarAtivo(u, e.target.checked)} />
          <span className="switch-tema-trilho" />
        </label>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [perfis, online, alterando]);

  return (
    <div className="config-usuarios">
      {erro ? <p className="placeholder erro" role="alert">Erro: {erro}</p> : null}
      {pendentes ? (
        <ClientesPendentes resposta={pendentes.resposta} aoTransferir={(tipo, clienteIds) => {
          const u = pendentes.usuario;
          abrirTransferirCarteira({
            area: u.area, tipo, origemId: u.id, origemNome: nomeExibicao(u), clienteIds,
            aoConcluir: () => { setPendentes(null); void carregar(); },
          });
        }} />
      ) : null}
      {!usuarios ? <p className="placeholder">Carregando usuários...</p> : (
        <Tabela linhas={usuarios} colunas={colunas} chave={(u) => u.id} ordem={ordem} aoOrdenar={setOrdem}
          desempate={(a, b) => String(a.usuario || "").localeCompare(String(b.usuario || ""), "pt-BR")}
          classeLinha={(u) => (u.ativo === false ? "usuario-inativo" : undefined)}
          vazio="Nenhum usuário cadastrado ainda."
          acao={(u) => (
            <span className="acoes-usuario-icone">
              <button type="button" className="btn-icone" title="Editar usuário" aria-label={`Editar ${nomeExibicao(u)}`}
                onClick={() => setModal({ usuario: u, chave: Date.now() })}>{ICONE_LAPIS}</button>
              <button type="button" className="btn-icone btn-icone-perigo" title="Excluir usuário" aria-label={`Excluir ${nomeExibicao(u)}`}
                onClick={() => void excluir(u)}>{ICONE_X}</button>
            </span>
          )} />
      )}
      <div className="config-usuarios-botoes">
        <Botao papel="primary" onClick={() => setModal({ usuario: null, chave: Date.now() })}><IconeMais />Adicionar usuário</Botao>
        <Botao onClick={() => setLote(true)}>Adicionar vários de uma vez</Botao>
      </div>
      {modal ? (
        <ModalUsuario key={modal.chave} usuario={modal.usuario} aoFechar={() => setModal(null)}
          aoSalvar={() => { setModal(null); setErro(""); void carregar(); }}
          aoRecarregar={async () => {
            const lista = await carregar();
            return lista?.find((x) => x.id === modal.usuario?.id) ?? null;
          }} />
      ) : null}
      {lote ? <ModalUsuariosLote aoFechar={() => setLote(false)} aoCriar={() => void carregar()} /> : null}
    </div>
  );
}
