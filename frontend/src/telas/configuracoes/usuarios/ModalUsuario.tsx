import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { api } from "../../../api";
import { Botao } from "../../../componentes/Botao";
import { Modal } from "../../../componentes/Modal";
import { limparCacheMencao } from "../../../mencao";
import { ArvoreAbas } from "../ArvoreAbas";
import { json, mensagem } from "../dados";
import { abasDePermissoes, abasPadrao, permissoesDeAbas, todasAsAbas, type Permissoes } from "../permissoes";
import type { PerfilAcesso } from "../templates/ModalPerfilAcesso";
import { CampoCarteira, GrupoFases, SelectArea, SelectCargo } from "./CamposEquipe";
import { ClientesPendentes } from "./ClientesPendentes";
import {
  areaSemFases, areaTemCarteira, atribuicoes, nomeExibicao, podeSupervisionar, TIPO_ACESSO_DESCRICAO, totalClientes,
  type RespostaPendentes, type Usuario, type Vinculo,
} from "./regras";
import { FormTransferir, type OpcoesTransferir } from "./TransferirCarteira";

// Modal de criar/editar usuário (2026-12-01; reorganizado 2026-12-05). Barra
// lateral: "Dados do usuário", "Perfil de acesso" (também ao criar) e
// "Transferir carteira" (só ao editar quem tem carteira ou clientes). Dados
// e Perfil de acesso são o MESMO <form>: um submit salva os dois.
//
// Abas permitidas (2026-12-09): template LIGADO — mudar o template muda pra
// todo mundo que segue ele. `personalizadas`: null = segue o template (ou o
// padrão, sem template); objeto = personalizado ({} = nenhuma aba além das
// sempre liberadas). NUNCA tratar null e {} como iguais. Mexer em qualquer
// caixa vira personalizado; "Voltar a seguir o template" volta a null.
// Regra de resolução: permissoes.abas_efetivas (backend).

type PainelModal = "dados" | "acesso" | "transferir";
type Resposta = { ok: boolean; error?: string; painel?: string; codigo?: string } & RespostaPendentes;

export function ModalUsuario({ usuario, aoFechar, aoSalvar, aoRecarregar }: {
  usuario: Usuario | null; // null = criando
  aoFechar: () => void;
  aoSalvar: () => void;
  aoRecarregar: () => Promise<Usuario | null>; // depois de transferir: lista de novo, devolve o usuário atualizado
}) {
  const [u, setU] = useState(usuario);
  const editando = !!usuario;
  const [painel, setPainel] = useState<PainelModal>("dados");
  const [transferir, setTransferir] = useState<OpcoesTransferir & { chave: number } | null>(null);

  const [nome, setNome] = useState(usuario?.nome || "");
  const [sobrenome, setSobrenome] = useState(usuario?.sobrenome || "");
  const [exibicao, setExibicao] = useState(usuario?.nome_responsavel || "");
  const [login, setLogin] = useState(usuario?.usuario || "");
  const [senha, setSenha] = useState("");
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const [area, setArea] = useState(usuario?.area || "");
  const [cargo, setCargo] = useState(usuario?.cargo || "");
  const [ativo, setAtivo] = useState(usuario?.ativo !== false);
  const [temCarteira, setTemCarteira] = useState(!!usuario?.tem_carteira);
  const [fases, setFases] = useState<string[]>(usuario?.carteira_fases || []);
  const [supervisiona, setSupervisiona] = useState<string[]>(usuario?.supervisiona || []);
  const [perfil, setPerfil] = useState(usuario?.perfil || "analista");
  const areaAtual = useRef(area);
  areaAtual.current = area;

  const [perfis, setPerfis] = useState<PerfilAcesso[] | null>(null);
  const [templateId, setTemplateId] = useState<number | null>(usuario?.perfil_acesso_id ?? null);
  const [personalizadas, setPersonalizadas] = useState<Permissoes | null>(usuario?.permissoes_personalizadas ?? null);
  const [aviso, setAviso] = useState("");
  const [sugestao, setSugestao] = useState("");
  const [escolhidoAMao, setEscolhidoAMao] = useState(false);

  const [pendentes, setPendentes] = useState<RespostaPendentes | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  // Ao CRIAR: sugere o template da área escolhida — só sugere; para depois
  // que alguém escolheu à mão ou personalizou.
  const sugerir = useCallback((areaEscolhida: string, lista: PerfilAcesso[] | null) => {
    if (editando || escolhidoAMao || personalizadas !== null) return;
    const sugerido = areaEscolhida ? (lista || []).find((t) => t.area === areaEscolhida) : undefined;
    setTemplateId(sugerido ? sugerido.id : null);
    setSugestao(sugerido ? `Sugerido pela área ${areaEscolhida}.` : "");
  }, [editando, escolhidoAMao, personalizadas]);

  const carregarPerfis = useCallback(async () => {
    try {
      const d = await api<{ ok: boolean; templates?: PerfilAcesso[] }>("/api/perfis-acesso");
      if (d.ok) setPerfis(d.templates || []);
      return d.ok ? d.templates || [] : null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void carregarPerfis().then((lista) => { if (lista) sugerir(areaAtual.current, lista); });
    // "Gerenciar templates" abre em outra aba; ao voltar, recarrega a lista.
    const aoFocar = () => { void carregarPerfis(); };
    window.addEventListener("focus", aoFocar);
    return () => window.removeEventListener("focus", aoFocar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const template = perfis?.find((t) => t.id === templateId) ?? null;
  const adm = perfil === "adm";
  const personalizado = personalizadas !== null;
  const abasMarcadas = adm ? todasAsAbas()
    : personalizado ? abasDePermissoes(personalizadas)
      : templateId != null ? (template ? abasDePermissoes(template.permissoes) : new Set<string>())
        : abasPadrao();

  const mudarAbas = (chaves: Set<string>) => {
    if (!personalizado) {
      setAviso(template
        ? `Este usuário vai deixar de seguir o template ${template.nome}.`
        : "Este usuário vai deixar de ver o padrão (todas as abas, menos Configurações) e passa a ver só as abas marcadas.");
    }
    setPersonalizadas(permissoesDeAbas(chaves));
  };

  const mudarArea = (v: string) => {
    setArea(v);
    setTemCarteira(areaTemCarteira(v)); // CS/Comercial ligam a carteira; as outras desligam
    sugerir(v, perfis);
  };

  const mostraTransferir = editando && !!u && areaTemCarteira(u.area) && (!!u.tem_carteira || totalClientes(u) > 0);

  const abrirTransferir = (extra: Partial<OpcoesTransferir> = {}) => {
    if (!u) return;
    setPendentes(null);
    setTransferir({
      chave: Date.now(), area: u.area, tipo: u.area === areaSemFases() ? "comercial" : "csm",
      origemId: u.id, origemNome: nomeExibicao(u),
      aoConcluir: () => { void aoRecarregar().then((novo) => { if (novo) setU(novo); }); },
      ...extra,
    });
    setPainel("transferir");
  };

  const irPara = (p: PainelModal) => {
    if (p === "transferir") abrirTransferir();
    else setPainel(p);
  };

  // Campo obrigatório vazio no painel escondido: o navegador não mostra o
  // balão e o submit "não faz nada" — abre o painel do campo antes.
  const antesDeEnviar = (e: MouseEvent<HTMLButtonElement>) => {
    const invalido = e.currentTarget.form?.querySelector<HTMLElement>(":invalid");
    const p = invalido?.closest<HTMLElement>("[data-painel]")?.dataset.painel as PainelModal | undefined;
    if (p) setPainel(p);
  };

  const salvar = async (ev: FormEvent) => {
    ev.preventDefault();
    setErro("");
    if (!login.trim() || (!editando && !senha)) return;
    const a = atribuicoes({ area, cargo, temCarteira, fases, supervisiona });
    if ("erro" in a) { setPainel("dados"); setErro(a.erro); return; }
    setPendentes(null);
    setSalvando(true);
    try {
      const d = await api<Resposta>(editando ? `/api/app-usuarios/${usuario!.id}` : "/api/app-usuarios", json(editando ? "PUT" : "POST", {
        usuario: login.trim(), senha, perfil, area, cargo, nome_responsavel: exibicao, nome, sobrenome,
        // Os dois sempre juntos. null ≠ {} — ver o comentário do topo.
        perfil_acesso_id: templateId, permissoes_personalizadas: personalizadas,
        ...a.payload,
      }));
      if (d.codigo === "clientes_pendentes") { setPendentes(d); return; }
      if (!d.ok) {
        setPainel(d.painel === "acesso" ? "acesso" : "dados");
        setErro(d.error || "Falha ao salvar usuário.");
        return;
      }
      // Ativo/inativo tem rota própria (mesmas travas do switch da tabela).
      if (editando && ativo !== (usuario!.ativo !== false)) {
        const r = await api<Resposta>(`/api/app-usuarios/${encodeURIComponent(usuario!.id)}/ativo`, json("PUT", { ativo }));
        if (r.codigo === "clientes_pendentes") { await aoRecarregar(); setPendentes(r); return; }
        if (!r.ok) { await aoRecarregar(); setErro(r.error || "Dados salvos, mas falhou ao alterar o status."); return; }
        limparCacheMencao();
      }
      aoSalvar();
    } catch (e) {
      setErro(mensagem(e));
    } finally {
      setSalvando(false);
    }
  };

  const navItem = (p: PainelModal, rotulo: string) => (
    <button type="button" className={`usuario-modal-nav-item${painel === p ? " ativo" : ""}`} aria-pressed={painel === p} onClick={() => irPara(p)}>{rotulo}</button>
  );

  return (
    <Modal titulo={editando ? "Editar usuário" : "Adicionar usuário"} aoFechar={aoFechar} className="modal-usuario modal-usuario-largo" classeCorpo="usuario-modal-body">
      <div className="usuario-modal-corpo">
        <nav className="usuario-modal-nav" aria-label="Seções do usuário">
          {navItem("dados", "Dados do usuário")}
          {navItem("acesso", "Perfil de acesso")}
          {mostraTransferir ? navItem("transferir", "Transferir carteira") : null}
        </nav>
        <div className="usuario-modal-conteudo">
          <form className={`form-usuario${painel === "transferir" ? " hidden" : ""}`} onSubmit={salvar}>
            <div className={`usuario-painel${painel === "dados" ? "" : " hidden"}`} data-painel="dados">
              <section className="usuario-secao">
                <h4 className="usuario-secao-titulo">Identificação</h4>
                <div className="usuario-grade">
                  <label className="usuario-campo"><span>Nome</span><input type="text" value={nome} onChange={(e) => setNome(e.target.value)} data-autofoco /></label>
                  <label className="usuario-campo"><span>Sobrenome</span><input type="text" value={sobrenome} onChange={(e) => setSobrenome(e.target.value)} /></label>
                  <label className="usuario-campo"><span>Nome de exibição</span>
                    <input type="text" value={exibicao} onChange={(e) => setExibicao(e.target.value)}
                      title="Como a pessoa aparece nos clientes — tem que ser IGUAL ao nome no cliente/planilha pra vincular. Se vazio, usa o login." />
                  </label>
                  <label className="usuario-campo"><span>Login</span><input type="text" value={login} onChange={(e) => setLogin(e.target.value)} required /></label>
                  <label className="usuario-campo usuario-campo-largo"><span>Senha</span>
                    <span className="usuario-senha-linha">
                      <input type={senhaVisivel ? "text" : "password"} value={senha} required={!editando}
                        placeholder={editando ? "Senha (deixe em branco pra manter)" : "Senha"}
                        onChange={(e) => { setSenha(e.target.value); setSenhaVisivel(false); }} />
                      <Botao title="Preenche 123456 — provisória, a pessoa troca no primeiro acesso"
                        onClick={() => { setSenha("123456"); setSenhaVisivel(true); }}>Senha padrão</Botao>
                    </span>
                  </label>
                  <label className="usuario-campo"><span>Área</span><SelectArea valor={area} aoMudar={mudarArea} title="Define em qual lista de responsável a pessoa entra" /></label>
                  <label className="usuario-campo"><span>Cargo</span><SelectCargo valor={cargo} aoMudar={setCargo} /></label>
                  {editando ? (
                    <label className="usuario-check usuario-campo-largo"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Usuário ativo</label>
                  ) : null}
                </div>
              </section>

              {podeSupervisionar(area, cargo) ? (
                <section className="usuario-secao">
                  <h4 className="usuario-secao-titulo">Supervisão</h4>
                  <p className="usuario-secao-ajuda">Sugerido como acompanhante nas flags dos clientes dessas fases. Não dá permissão.</p>
                  <GrupoFases marcadas={supervisiona} aoMudar={setSupervisiona} rotulo="Fases supervisionadas" />
                </section>
              ) : null}

              {areaTemCarteira(area) ? (
                <section className="usuario-secao">
                  <h4 className="usuario-secao-titulo">Carteira de clientes</h4>
                  <CampoCarteira area={area} temCarteira={temCarteira} aoMudarTem={setTemCarteira} fases={fases} aoMudarFases={setFases} />
                </section>
              ) : null}
            </div>

            <div className={`usuario-painel${painel === "acesso" ? "" : " hidden"}`} data-painel="acesso">
              <section className="usuario-secao">
                <h4 className="usuario-secao-titulo">Perfil de ações</h4>
                <p className="usuario-secao-ajuda">O que a pessoa pode fazer dentro das abas.</p>
                <select value={perfil} onChange={(e) => setPerfil(e.target.value)} aria-label="Perfil de ações" title="Define o que esse login pode fazer no app">
                  {TIPO_ACESSO_DESCRICAO.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </section>

              <section className="usuario-secao">
                <h4 className="usuario-secao-titulo">Abas permitidas</h4>
                <div className="usuario-acesso-template">
                  <label className="usuario-campo"><span>Template</span>
                    <select value={templateId == null ? "" : String(templateId)} onChange={(e) => {
                      // Escolher um template = passar a seguir ele (sai do personalizado).
                      setTemplateId(e.target.value ? Number(e.target.value) : null);
                      setPersonalizadas(null);
                      setAviso("");
                      setEscolhidoAMao(true);
                      setSugestao("");
                    }}>
                      <option value="">Nenhum (todas as abas, menos Configurações)</option>
                      {(perfis || []).map((t) => <option key={t.id} value={String(t.id)}>{t.area ? `${t.nome} · ${t.area}` : t.nome}</option>)}
                      {templateId != null && !(perfis || []).some((t) => t.id === templateId)
                        ? <option value={String(templateId)}>Template #{templateId}</option> : null}
                    </select>
                  </label>
                  <a href="/configuracoes/templates/perfis-acesso" className="usuario-acesso-link" target="_blank" rel="noopener"
                    title="Abre em outra aba; ao voltar, a lista de templates é atualizada">Gerenciar templates</a>
                </div>
                {sugestao ? <p className="usuario-secao-ajuda">{sugestao}</p> : null}
                {personalizado ? (
                  <div className="usuario-acesso-personalizado">
                    <span>{template ? `Personalizado (baseado em ${template.nome})` : "Personalizado"}</span>
                    <Botao onClick={() => { setPersonalizadas(null); setAviso(""); }}>
                      {templateId != null ? "Voltar a seguir o template" : "Voltar ao padrão"}
                    </Botao>
                  </div>
                ) : null}
                {aviso && !adm ? <p className="usuario-acesso-aviso" role="status">{aviso}</p> : null}
                {adm ? <p className="usuario-secao-ajuda">Administrador vê todas as abas, inclusive Configurações → Usuários e Perfis de acesso (que só o administrador acessa).</p> : null}
                <ArvoreAbas marcadas={abasMarcadas} aoMudar={mudarAbas} desabilitada={adm} />
              </section>
            </div>

            {pendentes ? (
              <ClientesPendentes resposta={pendentes}
                aoTransferir={u ? (tipo: Vinculo, clienteIds: number[]) => abrirTransferir({ tipo, clienteIds }) : undefined} />
            ) : null}
            {erro ? <p className="placeholder erro" role="alert">{erro}</p> : null}
            <div className="usuario-modal-rodape">
              <Botao papel="primary" type="submit" carregando={salvando} onClick={antesDeEnviar}>{editando ? "Salvar edição" : "Adicionar"}</Botao>
            </div>
          </form>
          {painel === "transferir" && transferir ? <FormTransferir key={transferir.chave} {...transferir} /> : null}
        </div>
      </div>
    </Modal>
  );
}
