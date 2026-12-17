import { useState } from "react";
import { api } from "../../../api";
import { Botao } from "../../../componentes/Botao";
import { Modal } from "../../../componentes/Modal";
import { json, mensagem } from "../dados";
import { CampoCarteira, SelectArea, SelectCargo } from "./CamposEquipe";
import { areaTemCarteira, atribuicoes, TIPO_ACESSO_DESCRICAO } from "./regras";

// Adicionar vários usuários de uma vez (ex.: colar a lista do Comercial).
// Login e senha são gerados pelo backend: essas pessoas só entram depois que
// um admin editar o usuário e definir uma senha.
type RespostaLote = { ok: boolean; error?: string; criados: { nome_responsavel: string; usuario: string }[]; ignorados?: string[] };

const ORDEM_PERFIL = ["visualizacao", "analista", "adm"];

export function ModalUsuariosLote({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: () => void }) {
  const [nomes, setNomes] = useState("");
  const [perfil, setPerfil] = useState("visualizacao");
  const [area, setArea] = useState("Comercial");
  const [cargo, setCargo] = useState("");
  const [temCarteira, setTemCarteira] = useState(() => areaTemCarteira("Comercial"));
  const [fases, setFases] = useState<string[]>([]);
  const [resultado, setResultado] = useState<{ texto: string; erro: boolean } | null>(null);
  const [criando, setCriando] = useState(false);

  const criar = async () => {
    const lista = nomes.split("\n").map((n) => n.trim()).filter(Boolean);
    if (!lista.length) { setResultado({ texto: "Cole pelo menos um nome.", erro: true }); return; }
    const a = atribuicoes({ area, cargo, temCarteira, fases });
    if ("erro" in a) { setResultado({ texto: a.erro, erro: true }); return; }
    setCriando(true);
    try {
      const d = await api<RespostaLote>("/api/app-usuarios/lote", json("POST", { nomes: lista, perfil, area, cargo, ...a.payload }));
      if (!d.ok) { setResultado({ texto: d.error || "Falha ao criar usuários.", erro: true }); return; }
      const criados = d.criados.map((c) => `${c.nome_responsavel} → login "${c.usuario}"`).join("\n");
      const ignorados = (d.ignorados || []).length ? `\n\nNão criados (nome de exibição já existe): ${d.ignorados!.join(", ")}` : "";
      setResultado({ texto: `${d.criados.length} usuário(s) criado(s):\n${criados}${ignorados}`, erro: false });
      setNomes("");
      aoCriar();
    } catch (e) {
      setResultado({ texto: mensagem(e), erro: true });
    } finally {
      setCriando(false);
    }
  };

  return (
    <Modal titulo="Adicionar vários usuários" aoFechar={aoFechar} className="modal-usuario">
      <p className="placeholder">Cole um nome por linha (ex.: a lista do Comercial). Login e senha são gerados automaticamente — essas pessoas não conseguem entrar na ferramenta até um admin editar o usuário e definir uma senha.</p>
      <textarea rows={6} className="usuarios-lote-nomes" value={nomes} onChange={(e) => setNomes(e.target.value)}
        aria-label="Nomes, um por linha" placeholder={"João da Silva\nMaria Souza"} data-autofoco />
      <div className="form-credencial-botoes usuarios-lote-opcoes">
        <select value={perfil} onChange={(e) => setPerfil(e.target.value)} aria-label="Tipo de acesso" title="Perfil de acesso pros usuários criados">
          {ORDEM_PERFIL.map((v) => <option key={v} value={v}>{TIPO_ACESSO_DESCRICAO.find(([k]) => k === v)![1]}</option>)}
        </select>
        <SelectArea valor={area} aoMudar={(v) => { setArea(v); setTemCarteira(areaTemCarteira(v)); }} aria-label="Área" title="Área desses usuários" />
        <SelectCargo valor={cargo} aoMudar={setCargo} aria-label="Cargo" title="Cargo desses usuários" />
        <Botao papel="primary" carregando={criando} onClick={criar}>Criar usuários</Botao>
      </div>
      <div className="usuario-lote-carteira">
        <CampoCarteira area={area} temCarteira={temCarteira} aoMudarTem={setTemCarteira} fases={fases} aoMudarFases={setFases} />
      </div>
      {resultado ? (
        <p className={`placeholder usuarios-lote-resultado${resultado.erro ? " erro" : ""}`} role="status">{resultado.texto}</p>
      ) : null}
    </Modal>
  );
}
