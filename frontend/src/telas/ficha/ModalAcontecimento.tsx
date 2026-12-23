import { CampoCalendario } from "../../componentes/CampoCalendario";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { lerRespostaJson } from "../../api";
import { abrirAvulso } from "../../ilhas";
import {
  dataLocalIso, EVENTO_TAG_COR, EVENTO_TAG_COR_PADRAO, horaHHMMLocal, horaOrdemEventoChat, IMPLANTACAO_SETOR_COR,
  isoDeDataHoraLocal, SETORES_ACONTECIMENTO, TAGS_ACONTECIMENTO, type Evento, type Nota,
} from "./historicoDados";
import { notaTransformada, registrosMudaram } from "./registros";

// Modal "Novo acontecimento" (Timeline, Detalhado, painel de Anotações,
// cabeçalho da Ficha e a Linha do tempo da Implantação). Mesmo visual do
// template antigo modais/ficha-chat-evento.html (.modal-acontecimento*).
// Setor e Tag são chips (radio) com a cor da Timeline.

export type ClienteAcontecimento = { id: number; cliente?: string };
export type OpcoesAcontecimento = {
  setor?: string;
  data?: string;
  registradoEm?: string;
  responsavel?: string;
  titulo?: string;
  descricao?: string;
  // Nota sendo transformada: POST .../transformar (a nota fica ligada ao acontecimento).
  nota?: Nota | null;
  aoSalvar?: () => void | Promise<void>;
};

const ICONE_ACONTECIMENTO = (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 13v8" /><path d="M12 3v3" />
    <path d="M4 6a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h13a2 2 0 0 0 1.152-.365l3.424-2.317a1 1 0 0 0 0-1.635l-3.424-2.318A2 2 0 0 0 17 6z" />
  </svg>
);

function valoresIniciais(evento: Evento | null, opcoes: OpcoesAcontecimento) {
  if (evento) {
    return {
      titulo: evento.titulo || "",
      setor: SETORES_ACONTECIMENTO.includes(evento.setor) ? evento.setor : SETORES_ACONTECIMENTO[0],
      tag: evento.tag && TAGS_ACONTECIMENTO.includes(evento.tag) ? evento.tag : "",
      data: evento.data || "",
      // A hora que ele mostra hoje (da nota de origem ou do registro).
      hora: horaHHMMLocal(horaOrdemEventoChat(evento, dataLocalIso)),
      responsavel: evento.responsavel || "",
      descricao: evento.descricao || "",
    };
  }
  return {
    titulo: opcoes.titulo || "",
    setor: opcoes.setor && SETORES_ACONTECIMENTO.includes(opcoes.setor) ? opcoes.setor : SETORES_ACONTECIMENTO[0],
    tag: "",
    data: opcoes.data || dataLocalIso(Date.now()),
    // Padrão: hora atual (ou a hora da nota, ao transformar). Pode apagar.
    hora: horaHHMMLocal(opcoes.registradoEm || new Date().toISOString()),
    responsavel: opcoes.responsavel || document.body.dataset.usuarioResponsavel || "",
    descricao: opcoes.descricao || "",
  };
}

export function ModalAcontecimento({ cliente, evento = null, opcoes = {}, aoFechar }: {
  cliente: ClienteAcontecimento; evento?: Evento | null; opcoes?: OpcoesAcontecimento; aoFechar: () => void;
}) {
  const nota = (!evento && opcoes.nota) || null;
  const [v, setV] = useState(() => valoresIniciais(evento, opcoes));
  const [salvando, setSalvando] = useState(false);
  const titulo = useRef<HTMLInputElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  const mudar = (campo: keyof typeof v) => (valor: string) => setV((a) => ({ ...a, [campo]: valor }));

  useEffect(() => { titulo.current?.focus(); }, []);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const payload = {
      setor: v.setor,
      titulo: v.titulo.trim(),
      tag: v.tag,
      descricao: v.descricao.trim(),
      data: v.data,
      // Data + hora no fuso local -> instante (UTC). Sem hora = null.
      registrado_em: isoDeDataHoraLocal(v.data, v.hora),
      responsavel: v.responsavel.trim(),
    };
    if (!payload.titulo) return;
    setSalvando(true);
    const base = `/api/clientes/${cliente.id}/eventos`;
    const url = nota ? `/api/clientes/${cliente.id}/comentarios/${nota.id}/transformar`
      : evento ? `${base}/${evento.id}` : base;
    try {
      const resp = await fetch(url, {
        credentials: "same-origin",
        method: evento && !nota ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await lerRespostaJson<{ ok: boolean; error?: string }>(resp);
      if (!data.ok) {
        if (nota && resp.status === 409) {
          // Já transformada (clique duplo / outra aba): só sincroniza a tela.
          fechar.current();
          await registrosMudaram(cliente.id, { recarregarNotas: true });
          return;
        }
        window.alert(`Erro ao registrar: ${data.error || "falha desconhecida"}`);
        setSalvando(false);
        return;
      }
      fechar.current();
      if (nota) notaTransformada(cliente.id, nota.id);
      if (opcoes.aoSalvar) await opcoes.aoSalvar();
      // Timeline, Detalhado, painel e contador, com qualquer aba aberta.
      await registrosMudaram(cliente.id);
    } catch (err) {
      window.alert(`Erro ao registrar: ${String(err)}`);
      setSalvando(false);
    }
  }

  const chips = (nome: string, valores: [string, string][], atual: string, aoMudar: (valor: string) => void, cor: (valor: string) => string) => (
    <div className="acontecimento-chips">
      {valores.map(([valor, rotulo]) => (
        <label key={valor} className="acontecimento-chip" style={{ "--chip-cor": cor(valor) } as React.CSSProperties}>
          <input type="radio" name={nome} value={valor} checked={atual === valor} onChange={() => aoMudar(valor)} />
          <span>{rotulo}</span>
        </label>
      ))}
    </div>
  );

  return createPortal(
    <div className="overlay" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); aoFechar(); } }}>
      <div className="modal modal-acontecimento" role="dialog" aria-modal="true" aria-labelledby="ficha-chat-evento-modal-titulo">
        <div className="modal-header modal-acontecimento-header">
          <div className="modal-acontecimento-header-texto">
            <span className="modal-acontecimento-icone" aria-hidden="true">{ICONE_ACONTECIMENTO}</span>
            <div>
              <h3 id="ficha-chat-evento-modal-titulo">
                {evento ? "Editar acontecimento" : nota ? "Transformar em acontecimento" : "Novo acontecimento"}
              </h3>
              <p className="modal-subtitulo">Entra na Timeline e no Detalhado do cliente.</p>
            </div>
          </div>
          <button type="button" className="modal-acontecimento-fechar" aria-label="Fechar" onClick={aoFechar}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <form className="modal-acontecimento-form" onSubmit={salvar}>
          <div className="modal-body modal-acontecimento-corpo">
            <label className="acontecimento-campo">
              <span className="acontecimento-rotulo">Título <em>*</em></span>
              <input ref={titulo} type="text" required maxLength={200} placeholder="Ex.: Reunião de alinhamento com o decisor"
                value={v.titulo} onChange={(e) => mudar("titulo")(e.target.value)} />
            </label>
            <fieldset className="acontecimento-campo">
              <legend className="acontecimento-rotulo">Setor <em>*</em></legend>
              {chips("ficha-chat-evento-setor", SETORES_ACONTECIMENTO.map((s) => [s, s]), v.setor, mudar("setor"),
                (s) => IMPLANTACAO_SETOR_COR[s] || "var(--cinza-500)")}
            </fieldset>
            <fieldset className="acontecimento-campo">
              <legend className="acontecimento-rotulo">Tag <span className="acontecimento-opcional">opcional</span></legend>
              {chips("ficha-chat-evento-tag", [["", "Sem tag"], ...TAGS_ACONTECIMENTO.map((t) => [t, t] as [string, string])], v.tag, mudar("tag"),
                (t) => (t && EVENTO_TAG_COR[t]) || EVENTO_TAG_COR_PADRAO)}
            </fieldset>
            <div className="acontecimento-linha">
              <div className="acontecimento-campo">
                <span className="acontecimento-rotulo">Data e hora <span className="acontecimento-opcional">hora opcional</span></span>
                <div className="acontecimento-data-hora">
                  <CampoCalendario rotulo="Data" valor={v.data} aoMudar={mudar("data")} />
                  <input type="time" aria-label="Hora (opcional)" value={v.hora} onChange={(e) => mudar("hora")(e.target.value)} />
                </div>
              </div>
              <label className="acontecimento-campo">
                <span className="acontecimento-rotulo">Responsável</span>
                <input type="text" placeholder="Quem conduziu" value={v.responsavel} onChange={(e) => mudar("responsavel")(e.target.value)} />
              </label>
            </div>
            <label className="acontecimento-campo">
              <span className="acontecimento-rotulo">Descrição <span className="acontecimento-opcional">opcional</span></span>
              <textarea rows={4} placeholder="O que aconteceu, combinados, próximos passos..." value={v.descricao}
                onChange={(e) => mudar("descricao")(e.target.value)} />
            </label>
          </div>
          <div className="modal-acontecimento-rodape">
            <button type="button" className="btn-secondary" onClick={aoFechar}>Cancelar</button>
            <button type="submit" className="btn-primary" disabled={salvando}>
              {evento ? "Salvar alterações" : "Registrar acontecimento"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

// Abre o modal (antes a ponte window.abrirModalFichaChatEvento, com a
// mesma assinatura da função antiga).
export function abrirModalAcontecimento(cliente: ClienteAcontecimento, evento: Evento | null = null, opcoes: OpcoesAcontecimento = {}) {
  abrirAvulso((fechar) => <ModalAcontecimento cliente={cliente} evento={evento} opcoes={opcoes} aoFechar={fechar} />);
}
