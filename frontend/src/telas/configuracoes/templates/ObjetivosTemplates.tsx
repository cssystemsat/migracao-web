import { useEffect, useState } from "react";
import { Botao } from "../../../componentes/Botao";
import { mensagem, pedir } from "../dados";
import { ModalObjetivoTemplate } from "./ModalObjetivoTemplate";
import { avisarFicha, textoPrazo, type TemplateObjetivo } from "./objetivos";

// Templates → Objetivos de implantação. Depois de salvar/excluir, a lista
// local é atualizada com o que voltou do servidor (sem buscar tudo de novo).
export function ObjetivosTemplates() {
  const [templates, setTemplates] = useState<TemplateObjetivo[] | null>(null);
  const [msg, setMsg] = useState<{ texto: string; erro: boolean } | null>(null);
  const [modal, setModal] = useState<{ template: TemplateObjetivo | null } | null>(null);

  useEffect(() => {
    let vivo = true;
    pedir<{ templates: TemplateObjetivo[] }>("/api/objetivos-templates", undefined, "Falha ao carregar templates.")
      .then((d) => { if (vivo) setTemplates(d.templates || []); })
      .catch((e) => { if (vivo) { setMsg({ texto: mensagem(e), erro: true }); setTemplates([]); } });
    return () => { vivo = false; };
  }, []);

  const excluir = async (t: TemplateObjetivo) => {
    if (!window.confirm(`Excluir o template "${t.nome}"? Os objetivos já usados nas fichas dos clientes não serão alterados.`)) return;
    try {
      await pedir(`/api/objetivos-templates/${t.id}`, { method: "DELETE" }, "Falha ao excluir template.");
      setTemplates((ts) => (ts ?? []).filter((x) => x.id !== t.id));
      setMsg({ texto: "Template excluído.", erro: false });
      avisarFicha();
    } catch (e) {
      setMsg({ texto: mensagem(e), erro: true });
    }
  };

  const salvo = (t: TemplateObjetivo, criado: boolean) => {
    setTemplates((ts) => (criado ? [...(ts ?? []), t] : (ts ?? []).map((x) => (x.id === t.id ? t : x))));
    setModal(null);
    setMsg({ texto: criado ? "Template criado." : "Template atualizado.", erro: false });
    avisarFicha();
  };

  return (
    <div className="config-templates-sub">
      <div className="objetivos-templates-cabecalho">
        <div>
          <h3>Objetivos de implantação</h3>
          <p className="placeholder">Modelos de objetivos e suas sub-atividades, copiados para a Ficha do cliente.</p>
        </div>
        <Botao papel="primary" onClick={() => { setMsg(null); setModal({ template: null }); }}>Criar template de objetivo</Botao>
      </div>
      {msg ? <p className={`placeholder${msg.erro ? " erro" : ""}`} role="status">{msg.texto}</p> : null}
      <div className="objetivos-templates-lista">
        {!templates ? <p className="placeholder">Carregando templates...</p> : null}
        {templates && !templates.length && !msg?.erro ? <p className="placeholder">Nenhum template cadastrado.</p> : null}
        {(templates ?? []).map((t) => (
          <article key={t.id} className="objetivo-template-card">
            <div className="objetivo-template-card-cabecalho">
              <strong>
                {t.nome}
                {t.universal ? (
                  <span className="objetivo-template-prazo-chip" title="Copiado automaticamente para todo cliente novo de Implantação — não pode ser excluído.">Objetivo universal</span>
                ) : null}
                {t.prazo_dias ? <span className="objetivo-template-prazo-chip">{textoPrazo(t.prazo_dias)}</span> : null}
              </strong>
              <div>
                <Botao onClick={() => setModal({ template: t })}>Editar</Botao>
                {!t.universal ? <Botao onClick={() => excluir(t)}>Excluir</Botao> : null}
              </div>
            </div>
            {t.itens.length ? <ol>{t.itens.map((i, k) => <li key={i.id ?? k}>{i.texto}</li>)}</ol> : <p className="placeholder">Sem sub-atividades.</p>}
          </article>
        ))}
      </div>
      {modal ? <ModalObjetivoTemplate template={modal.template} todos={templates ?? []} aoFechar={() => setModal(null)} aoSalvar={salvo} /> : null}
    </div>
  );
}
