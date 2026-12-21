import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  adicionarObjetivos, estadoObjetivos, novoId, objetivoDeTemplate, obterTemplatesObjetivo, previsaoConclusao,
  type TemplateObjetivo,
} from "./objetivos";

// Modal "Adicionar Novo Objetivo" (aba Implantação da Ficha): um ou mais
// templates, ou um objetivo do zero. Mesmo visual do template antigo
// modais/objetivo-adicionar.html (.objetivo-adicionar-*).

type Carga = { estado: "carregando" } | { estado: "erro"; mensagem: string } | { estado: "ok"; templates: TemplateObjetivo[] };

export function ModalAdicionarObjetivo({ aoFechar }: { aoFechar: () => void }) {
  const [aba, setAba] = useState<"template" | "zero">("template");
  const [carga, setCarga] = useState<Carga>({ estado: "carregando" });
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [titulo, setTitulo] = useState("");
  const [prazo, setPrazo] = useState("");
  const fechar = useRef<HTMLButtonElement>(null);
  const prazoRef = useRef<HTMLInputElement>(null);
  const fecharRef = useRef(aoFechar);
  fecharRef.current = aoFechar;

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    fechar.current?.focus();
    let vivo = true;
    obterTemplatesObjetivo()
      .then((templates) => { if (vivo) setCarga({ estado: "ok", templates }); })
      .catch((e) => { if (vivo) setCarga({ estado: "erro", mensagem: String(e instanceof Error ? e.message : e) }); });
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === "Escape") fecharRef.current(); };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      vivo = false;
      document.removeEventListener("keydown", aoTeclar);
      if (anterior?.isConnected) anterior.focus();
      else document.querySelector<HTMLElement>(".ficha-objetivos-abrir-adicionar")?.focus();
    };
  }, []);

  const alternar = (id: string, marcado: boolean) => setSelecionados((atual) => {
    const novo = new Set(atual);
    if (marcado) novo.add(id);
    else novo.delete(id);
    return novo;
  });

  const aplicarTemplates = () => {
    if (carga.estado !== "ok") return;
    const escolhidos = carga.templates.filter((t) => selecionados.has(String(t.id)));
    if (!escolhidos.length) return;
    const ordem = estadoObjetivos().rascunho.length;
    adicionarObjetivos(escolhidos.map((t, i) => objetivoDeTemplate(t, ordem + i)));
    aoFechar();
  };

  const criarDoZero = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    const nome = titulo.trim();
    if (!nome) return;
    const prazoDias = prazo.trim() ? Number(prazo) : null;
    if (prazoDias !== null && (!Number.isInteger(prazoDias) || prazoDias < 1 || prazoDias > 3650)) {
      prazoRef.current?.setCustomValidity("Informe um prazo entre 1 e 3650 dias.");
      e.currentTarget.reportValidity();
      return;
    }
    adicionarObjetivos([{
      id: novoId(),
      nome,
      ordem: estadoObjetivos().rascunho.length,
      feito: false,
      concluido_em: "",
      prazo_dias: prazoDias,
      origem_template_id: null,
      itens: [],
    }]);
    aoFechar();
  };

  const qtd = selecionados.size;
  const previsao = previsaoConclusao(prazo);
  const estadoTexto = carga.estado === "carregando"
    ? "Carregando templates..."
    : carga.estado === "erro"
      ? `Não foi possível carregar templates: ${carga.mensagem}`
      : carga.templates.length ? "" : "Nenhum template disponível. Você pode criar um objetivo personalizado na outra opção.";

  return createPortal(
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="modal objetivo-adicionar-modal" role="dialog" aria-modal="true" aria-labelledby="objetivo-adicionar-titulo">
        <div className="modal-header objetivo-adicionar-header">
          <div>
            <h3 id="objetivo-adicionar-titulo"><span className="objetivo-adicionar-dot" aria-hidden="true" />Adicionar Novo Objetivo</h3>
            <p className="placeholder">Selecione um roteiro pré-configurado ou defina um objetivo sob medida.</p>
          </div>
          <button ref={fechar} type="button" className="btn-secondary" onClick={aoFechar}>Fechar</button>
        </div>
        <div className="modal-body">
          <div className="objetivo-adicionar-tabs" role="tablist">
            <button type="button" id="objetivo-adicionar-tab-template" role="tab" aria-selected={aba === "template"}
              aria-controls="objetivo-adicionar-painel-template"
              className={`objetivo-adicionar-tab${aba === "template" ? " ativo" : ""}`} onClick={() => setAba("template")}>
              <span className="material-symbols-outlined" aria-hidden="true">bookmark</span>
              Usar Template
            </button>
            <button type="button" id="objetivo-adicionar-tab-zero" role="tab" aria-selected={aba === "zero"}
              aria-controls="objetivo-adicionar-painel-zero"
              className={`objetivo-adicionar-tab${aba === "zero" ? " ativo" : ""}`} onClick={() => setAba("zero")}>
              <span className="material-symbols-outlined" aria-hidden="true">edit</span>
              Criar do Zero
            </button>
          </div>

          {aba === "template" ? (
            <div id="objetivo-adicionar-painel-template" className="objetivo-adicionar-painel" role="tabpanel" aria-labelledby="objetivo-adicionar-tab-template">
              <h4 className="objetivo-adicionar-secao-titulo">Selecionar modelo(s) pronto(s)</h4>
              <div className="objetivo-adicionar-grid">
                {carga.estado === "ok" && carga.templates.map((t) => {
                  const id = String(t.id);
                  const marcado = selecionados.has(id);
                  const itens = t.itens || [];
                  return (
                    <label key={id} className={`objetivo-adicionar-template${marcado ? " selecionado" : ""}`}>
                      <input type="checkbox" value={id} checked={marcado} onChange={(e) => alternar(id, e.target.checked)} />
                      <span className="objetivo-adicionar-template-conteudo">
                        <span className="objetivo-adicionar-template-topo">
                          <strong>{t.nome}</strong>
                          {!!t.prazo_dias && <span className="objetivo-adicionar-template-prazo">{t.prazo_dias} dias</span>}
                        </span>
                        <span className="objetivo-adicionar-template-resumo">
                          {itens.length ? `${itens.length} sub-atividade${itens.length === 1 ? "" : "s"}` : "Sem sub-atividades"}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {estadoTexto && <p className="placeholder objetivo-adicionar-templates-estado" role="status">{estadoTexto}</p>}
              <div className="objetivo-adicionar-rodape">
                <button type="button" className="btn-primary" disabled={qtd === 0} onClick={aplicarTemplates}>
                  <span className="material-symbols-outlined" aria-hidden="true">add</span>
                  <span className="objetivo-adicionar-aplicar-texto">
                    {qtd > 1 ? `Aplicar ${qtd} templates selecionados` : "Aplicar template selecionado"}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <form id="objetivo-adicionar-painel-zero" className="objetivo-adicionar-painel form-migracao" role="tabpanel"
              aria-labelledby="objetivo-adicionar-tab-zero" onSubmit={criarDoZero}>
              <label className="campo-migracao">
                <span>Título do objetivo</span>
                <input type="text" maxLength={300} required placeholder="Ex: Validar instalação dos primeiros 10 veículos..."
                  value={titulo} onChange={(e) => setTitulo(e.target.value)} />
              </label>
              <label className="campo-migracao">
                <span>Prazo estimado (dias)</span>
                <input ref={prazoRef} type="number" min={1} max={3650} placeholder="Ex: 15" value={prazo}
                  onChange={(e) => { e.target.setCustomValidity(""); setPrazo(e.target.value); }} />
              </label>
              {previsao && <p className="placeholder">{previsao}</p>}
              <div className="objetivo-adicionar-rodape">
                <button type="submit" className="btn-primary">
                  <span className="material-symbols-outlined" aria-hidden="true">add</span>
                  Adicionar objetivo
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
