import { useRef, useState, type FormEvent } from "react";
import { Botao, IconeMais } from "../../../componentes/Botao";
import { Modal } from "../../../componentes/Modal";
import { json, mensagem, pedir } from "../dados";
import { linhasParaItens, nomeDuplicado, type ItemTemplate, type TemplateObjetivo } from "./objetivos";

// Criar/editar template de objetivo. Clique fora não fecha (fácil perder as
// sub-atividades digitadas); fecha pelo X, Cancelar ou Esc.
type Linha = ItemTemplate & { chave: number };

export function ModalObjetivoTemplate({ template, todos, aoFechar, aoSalvar }: {
  template: TemplateObjetivo | null; todos: TemplateObjetivo[]; aoFechar: () => void; aoSalvar: (t: TemplateObjetivo, criado: boolean) => void;
}) {
  const proxima = useRef(0);
  const nova = (item: ItemTemplate): Linha => ({ ...item, chave: proxima.current++ });
  const [nome, setNome] = useState(template?.nome ?? "");
  const [prazo, setPrazo] = useState(template?.prazo_dias ? String(template.prazo_dias) : "");
  const [linhas, setLinhas] = useState<Linha[]>(() => (template?.itens ?? []).map(nova));
  const [varias, setVarias] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const ultimaAdicionada = useRef<number | null>(null);

  const mudarTexto = (chave: number, texto: string) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, texto } : l)));
  const mover = (i: number, delta: number) => setLinhas((ls) => {
    const j = i + delta;
    if (j < 0 || j >= ls.length) return ls;
    const copia = [...ls];
    [copia[i], copia[j]] = [copia[j], copia[i]];
    return copia;
  });

  const salvar = async (ev: FormEvent) => {
    ev.preventDefault();
    setErro("");
    const itens = linhas.map((l) => ({ id: l.id ?? null, texto: l.texto.trim() }));
    if (!nome.trim()) { setErro("Informe o nome do objetivo."); return; }
    if (itens.some((i) => !i.texto)) { setErro("Preencha ou remova as sub-atividades vazias."); return; }
    if (nomeDuplicado(todos, nome, template?.id ?? null)) { setErro("Já existe um template com esse nome."); return; }
    setSalvando(true);
    try {
      const url = template ? `/api/objetivos-templates/${template.id}` : "/api/objetivos-templates";
      const d = await pedir<{ template: TemplateObjetivo }>(url,
        json(template ? "PUT" : "POST", { nome: nome.trim(), itens, prazo_dias: prazo ? parseInt(prazo, 10) : null }), "Falha ao salvar template.");
      aoSalvar(d.template, !template);
    } catch (e) {
      setErro(mensagem(e));
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={template ? "Editar template" : "Criar template"} aoFechar={aoFechar} className="objetivo-template-modal">
      <form id="form-objetivo-template" className="form-credencial objetivos-template-form" onSubmit={salvar} noValidate>
        {erro ? <p id="objetivo-template-form-mensagem" className="placeholder erro" role="alert">{erro}</p> : null}
        <label className="objetivo-template-nome-label">
          <span>Nome do objetivo</span>
          <input type="text" maxLength={300} placeholder="Ex.: Vídeo Telemetria" required value={nome} onChange={(e) => setNome(e.target.value)} data-autofoco />
        </label>
        <label className="objetivo-template-prazo-label">
          <span>Prazo padrão (dias)</span>
          <input type="number" min={1} max={3650} placeholder="Sem prazo padrão" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
        </label>
        <div className="objetivo-editor-itens">
          {linhas.map((l, i) => (
            <div key={l.chave} className="objetivo-editor-linha">
              <input type="text" maxLength={300} required placeholder="Descreva uma sub-atividade" aria-label="Descrição da sub-atividade"
                value={l.texto} onChange={(e) => mudarTexto(l.chave, e.target.value)}
                ref={(el) => { if (el && ultimaAdicionada.current === l.chave) { el.focus(); ultimaAdicionada.current = null; } }} />
              <button type="button" className="btn-secondary" title="Mover para cima" aria-label="Mover sub-atividade para cima" onClick={() => mover(i, -1)}>↑</button>
              <button type="button" className="btn-secondary" title="Mover para baixo" aria-label="Mover sub-atividade para baixo" onClick={() => mover(i, 1)}>↓</button>
              <button type="button" className="btn-remover-item-marco" title="Excluir sub-atividade" aria-label="Excluir sub-atividade"
                onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>×</button>
            </div>
          ))}
        </div>
        <div className="objetivo-editor-acoes">
          <Botao onClick={() => {
            const l = nova({ texto: "" });
            ultimaAdicionada.current = l.chave;
            setLinhas((ls) => [...ls, l]);
          }}><IconeMais />Adicionar sub-atividade</Botao>
          <Botao onClick={() => setVarias("")}><IconeMais />Adicionar várias de uma vez</Botao>
        </div>
        {varias !== null ? (
          <div className="objetivo-editor-varias">
            <label>
              <span>Uma sub-atividade por linha</span>
              <textarea rows={5} autoFocus value={varias} onChange={(e) => setVarias(e.target.value)}
                placeholder={"Ex.:\nInstalar o aplicativo\nConfigurar notificações\nTreinar a equipe"} />
            </label>
            <div className="objetivo-editor-varias-botoes">
              <Botao papel="primary" onClick={() => { setLinhas((ls) => [...ls, ...linhasParaItens(varias).map(nova)]); setVarias(null); }}>Adicionar linhas</Botao>
              <Botao onClick={() => setVarias(null)}>Cancelar</Botao>
            </div>
          </div>
        ) : null}
        <div className="form-credencial-botoes">
          <Botao type="submit" papel="primary" carregando={salvando}>{template ? "Salvar alterações" : "Salvar template"}</Botao>
          <Botao onClick={aoFechar}>Cancelar</Botao>
        </div>
      </form>
    </Modal>
  );
}
