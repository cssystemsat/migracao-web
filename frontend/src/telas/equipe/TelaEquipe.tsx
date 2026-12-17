import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../api";
import { BarraFiltros, CampoFiltro } from "../../componentes/Filtros";
import { usePresenca } from "../../presenca";
import { PainelTarefas } from "../../tarefas/PainelTarefas";
import { iniciais } from "../feed/dados";
import {
  agruparPorSetor, filtrarEquipe, formatarAniversario, linkTelefone, linkWhatsapp, rotuloCargoArea, subtituloCliente,
  type MembroEquipe, type RespostaPerfil,
} from "./dados";

// Tela Equipe: sem usuarioId, a grade por setor; com, a página da pessoa.
// O roteador (static/js/navegacao.js) monta de novo a cada abertura.

declare global {
  interface Window {
    irParaTela?: (tela: string, opcoes?: unknown) => void;
    irParaFicha?: (idcentral: string) => void;
    irParaPerfilEquipe?: (usuarioId: string) => void;
  }
}

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

// A topbar é do JS antigo; na página da pessoa o título vira o nome dela.
function definirTitulo(titulo: string) {
  const alvo = document.getElementById("topbar-titulo");
  if (alvo) alvo.textContent = titulo;
}

export function TelaEquipe({ usuarioId }: { usuarioId?: string }) {
  return usuarioId ? <PerfilEquipe usuarioId={usuarioId} /> : <ListaEquipe />;
}

// Foto quando tem; senão, as iniciais.
function AvatarEquipe({ membro, grande = false, presenca = false }: { membro: MembroEquipe; grande?: boolean; presenca?: boolean }) {
  const online = usePresenca();
  const classes = ["equipe-avatar", grande && "equipe-avatar-grande", presenca && online.has(membro.id) && "esta-online"];
  return (
    <div className={classes.filter(Boolean).join(" ")} data-presenca-id={presenca ? membro.id : undefined}>
      {membro.tem_foto
        ? <img src={`/api/equipe/${encodeURIComponent(membro.id)}/foto`} alt={membro.nome || ""} loading="lazy" />
        : iniciais(membro.nome)}
    </div>
  );
}

// A busca continua igual ao voltar para a grade.
let buscaGuardada = "";

function ListaEquipe() {
  const [membros, setMembros] = useState<MembroEquipe[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBuscaEstado] = useState(buscaGuardada);
  const setBusca = (v: string) => { buscaGuardada = v; setBuscaEstado(v); };

  useEffect(() => {
    definirTitulo("Equipe");
    let vivo = true;
    api<{ ok: boolean; error?: string; usuarios?: MembroEquipe[] }>("/api/equipe")
      .then((data) => {
        if (!data.ok) throw new Error(data.error || "Falha ao carregar a equipe.");
        if (vivo) setMembros(data.usuarios || []);
      })
      .catch((e) => { if (vivo) setErro(mensagem(e)); });
    return () => { vivo = false; };
  }, []);

  const filtrados = membros ? filtrarEquipe(membros, busca) : [];

  return (
    <>
      <BarraFiltros className="equipe-busca">
        <CampoFiltro rotulo="Buscar" className="filtro-busca filtro-busca-larga">
          <input type="search" placeholder="Nome ou setor" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </CampoFiltro>
      </BarraFiltros>
      {erro ? <p className="feed-erro">{erro}</p> : null}
      <div className="equipe-setores">
        {membros && !filtrados.length ? <p className="placeholder">Ninguém encontrado.</p> : null}
        {agruparPorSetor(filtrados).map(({ setor, membros: doSetor }) => (
          <section key={setor} className="equipe-setor">
            <h3 className="equipe-setor-titulo"><span>{setor}</span><small>{doSetor.length}</small></h3>
            <div className="equipe-grid">
              {doSetor.map((u) => (
                <button key={u.id} type="button" className="equipe-card" onClick={() => window.irParaPerfilEquipe?.(u.id)}>
                  <AvatarEquipe membro={u} presenca />
                  <div className="equipe-card-info">
                    <strong>{u.nome || "Usuário"}</strong>
                    <span>{rotuloCargoArea(u)}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function LinhaContato({ icone, rotulo, valor, href, extra }: {
  icone: string; rotulo: string; valor?: string; href?: string; extra?: ReactNode;
}) {
  return (
    <div className="equipe-contato">
      <span className="material-symbols-outlined">{icone}</span>
      <div>
        <small>{rotulo}</small>
        {valor && href ? <a href={href}>{valor}</a>
          : <span className={valor ? undefined : "equipe-contato-vazio"}>{valor || "Não informado"}</span>}
        {extra}
      </div>
    </div>
  );
}

function PerfilEquipe({ usuarioId }: { usuarioId: string }) {
  const [dados, setDados] = useState<RespostaPerfil | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    api<RespostaPerfil>(`/api/equipe/${encodeURIComponent(usuarioId)}`)
      .then((data) => {
        if (!data.ok) throw new Error(data.error || "Funcionário não encontrado.");
        if (!vivo) return;
        setDados(data);
        definirTitulo(data.perfil.nome || "Equipe");
      })
      .catch((e) => { if (vivo) setErro(mensagem(e)); });
    return () => { vivo = false; };
  }, [usuarioId]);

  const voltar = <button type="button" className="equipe-voltar" onClick={() => window.irParaTela?.("equipe")}>← Equipe</button>;
  if (!dados) {
    return (
      <>
        {voltar}
        <div className="equipe-perfil-cabecalho">
          <div className="equipe-perfil-identificacao"><h2>{erro || "Carregando..."}</h2></div>
        </div>
      </>
    );
  }

  const { perfil, clientes, eu_mesmo: euMesmo } = dados;
  const nome = perfil.nome || perfil.usuario || "Usuário";
  return (
    <>
      {voltar}
      <div className="equipe-perfil-cabecalho">
        <AvatarEquipe membro={perfil} grande />
        <div className="equipe-perfil-identificacao">
          <h2>{nome}</h2>
          <p className="equipe-perfil-area">{rotuloCargoArea(perfil)}</p>
        </div>
      </div>
      <div className="equipe-perfil-contatos">
        <LinhaContato icone="cake" rotulo="Aniversário" valor={formatarAniversario(perfil.aniversario)} />
        <LinhaContato icone="call" rotulo="Celular" valor={perfil.telefone}
          href={perfil.telefone ? linkTelefone(perfil.telefone) : undefined}
          extra={perfil.telefone ? (
            <a href={linkWhatsapp(perfil.telefone)} target="_blank" rel="noopener" className="equipe-contato-whatsapp">Abrir no WhatsApp</a>
          ) : null} />
        <LinhaContato icone="mail" rotulo="E-mail" valor={perfil.email} href={perfil.email ? `mailto:${perfil.email}` : undefined} />
      </div>
      <div className="equipe-perfil-corpo">
        <div className="equipe-perfil-bloco">
          <h3>Clientes <span className="minha-conta-tarefas-badge">{clientes.length}</span></h3>
          <div className="equipe-perfil-clientes">
            {!clientes.length ? <p className="placeholder">Nenhum cliente na carteira.</p> : null}
            {clientes.map((c) => (
              <button key={c.id} type="button" className="equipe-cliente" onClick={() => window.irParaFicha?.(c.idcentral)}>
                <strong>{c.cliente || c.idcentral}</strong>
                <span>{subtituloCliente(c)}</span>
              </button>
            ))}
          </div>
        </div>
        {/* Na própria página não há "tarefas entre vocês" — as suas ficam em
            Minha Conta. Mesmo painel da Minha Conta, modo "equipe": pendentes
            que você passou / que recebeu; o histórico fica na Central. */}
        {euMesmo ? null : <div><PainelTarefas modo="equipe" usuarioId={perfil.id} nome={nome} /></div>}
      </div>
    </>
  );
}
