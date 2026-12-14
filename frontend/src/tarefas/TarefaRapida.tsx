import { useId, useState, type KeyboardEvent } from "react";
import { Botao } from "../componentes/Botao";
import { abrirModalTarefa, depoisDeMudar } from "./acoes";
import { criarTarefa } from "./api";
import { mostrarAviso } from "./aviso";
import { CampoPrazo } from "./CampoPrazo";
import { hojeSP } from "./status";
import type { Urgencia } from "./urgencia";
import { usuarioAtualId } from "./usuario";

// Adicionar tarefa rápida (2026-12-14): título + prazo, com cliente e
// responsável (quem está logado) já definidos. Mesma rota e mesmas regras do
// modal (POST /api/tarefas, privada por padrão, entra na Ficha e no
// Histórico do cliente). Enter salva, Esc cancela; "mais opções" leva o que
// já foi digitado para o TarefaFormModal. Usado no card "Meus clientes" do
// Meu painel e no "+ Tarefa" do cabeçalho da Ficha.

export type PropsTarefaRapida = {
  clienteId: number;
  clienteNome: string;
  aoCancelar: () => void;
  // Depois de salvar (já com o "tarefas:mudou" disparado).
  aoSalvar?: () => void;
  hoje?: string;
};

export function TarefaRapida({ clienteId, clienteNome, aoCancelar, aoSalvar, hoje = hojeSP() }: PropsTarefaRapida) {
  const id = useId();
  const [titulo, setTitulo] = useState("");
  const [prazo, setPrazo] = useState(hoje);
  const [urgente, setUrgente] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    if (salvando) return;
    if (!titulo.trim()) { setErro("Informe o título."); return; }
    if (!prazo) { setErro("Informe o prazo."); return; }
    setSalvando(true);
    try {
      await criarTarefa({
        titulo: titulo.trim(), descricao: "", data_limite: prazo, responsavel_id: usuarioAtualId(),
        cliente_id: clienteId, publica: false, urgencia: urgente ? "urgente" : "normal",
      });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      setSalvando(false);
      return;
    }
    mostrarAviso(`Tarefa criada para ${clienteNome}.`);
    depoisDeMudar(aoSalvar);
  };

  const maisOpcoes = () => {
    abrirModalTarefa({ clienteId, clienteNome, rascunho: { titulo, data_limite: prazo, urgencia: (urgente ? "urgente" : "normal") as Urgencia }, aoSalvar });
    aoCancelar();
  };

  const aoTeclar = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    aoCancelar();
  };

  return (
    <form className="tarefa-rapida" noValidate aria-label={`Nova tarefa para ${clienteNome}`} onKeyDown={aoTeclar}
      onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
      <input type="text" className="tarefa-rapida-titulo" placeholder="O que precisa ser feito?" maxLength={200}
        aria-label="Título" autoFocus value={titulo} aria-invalid={erro && !titulo.trim() ? true : undefined}
        onChange={(e) => { setTitulo(e.target.value); setErro(""); }} />
      <div className="tarefa-rapida-prazo">
        <CampoPrazo id={`${id}-prazo`} valor={prazo} hoje={hoje} aoMudar={(v) => { setPrazo(v); setErro(""); }} />
        <button type="button" className={`campo-prazo-atalho tarefa-rapida-urgente${urgente ? " ativo" : ""}`} aria-pressed={urgente}
          title="Marcar como urgente" onClick={() => setUrgente((v) => !v)}>
          <span aria-hidden="true">!</span> Urgente
        </button>
      </div>
      {erro && <p className="tarefa-form-erro" role="alert">{erro}</p>}
      <div className="tarefa-rapida-rodape">
        <button type="button" className="tarefa-rapida-mais" onClick={maisOpcoes}>mais opções</button>
        <span className="tarefa-rapida-botoes">
          <Botao tamanho="sm" onClick={aoCancelar}>Cancelar</Botao>
          <Botao papel="primary" tamanho="sm" type="submit" carregando={salvando}>Salvar</Botao>
        </span>
      </div>
    </form>
  );
}
