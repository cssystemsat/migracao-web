import { useLayoutEffect, useRef, useState } from "react";
import { Botao } from "../../../componentes/Botao";
import { Modal } from "../../../componentes/Modal";
import { Segmentado } from "../../../componentes/Segmentado";
import {
  abrirTemplate, ASSINATURA_TEMPLATE, CANAL_ROTULO, montarMensagem, valoresIniciais, VARIAVEIS, variaveisDesconhecidas,
  type Canal, type Contexto, type CorpoTemplate,
} from "./mensagens";
import { salvarTemplate, textoErro } from "./meusTemplates";

// Criar ou editar um template pessoal. `inicial` null = do zero (e-mail já com
// a assinatura); com `id` = editar; sem `id` = cópia, só vira template ao salvar.

export type FormularioTemplate = { id?: number; inicial: CorpoTemplate | null };

const LIMITES = { nome: 100, assunto: 200, corpo: 5000 };
const DO_ZERO: CorpoTemplate = { nome: "", canal: "email", assunto: "", corpo: ASSINATURA_TEMPLATE };

function validar(t: CorpoTemplate) {
  if (!t.nome.trim()) return "Informe o nome do template.";
  if (t.canal === "email" && !t.assunto.trim()) return "Informe o assunto do e-mail.";
  if (!t.corpo.trim()) return "Escreva a mensagem.";
  // "Inserir variável" não passa pelo maxLength do campo.
  if (t.canal === "email" && t.assunto.length > LIMITES.assunto) return `O assunto pode ter até ${LIMITES.assunto} caracteres.`;
  if (t.corpo.length > LIMITES.corpo) return `A mensagem pode ter até ${LIMITES.corpo} caracteres.`;
  return "";
}

export function ModalMeuTemplate({ formulario, contexto, aoFechar, aoSalvar }: {
  formulario: FormularioTemplate; contexto: Contexto; aoFechar: () => void; aoSalvar: () => void;
}) {
  const [inicial] = useState<CorpoTemplate>(() => formulario.inicial ?? DO_ZERO);
  const [dados, setDados] = useState(inicial);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const mudar = (m: Partial<CorpoTemplate>) => setDados((d) => ({ ...d, ...m }));
  const ehEmail = dados.canal === "email";

  const campoAssunto = useRef<HTMLInputElement>(null);
  const campoCorpo = useRef<HTMLTextAreaElement>(null);
  const ultimo = useRef<"assunto" | "corpo">("corpo");
  const cursor = useRef<number | null>(null);

  // Cursor antes da assinatura no e-mail do zero; no fim do texto nos outros.
  useLayoutEffect(() => {
    const pos = formulario.inicial ? inicial.corpo.length : 0;
    campoCorpo.current?.setSelectionRange(pos, pos);
  }, [formulario, inicial]);

  const campoAtual = () => (ehEmail && ultimo.current === "assunto" ? "assunto" as const : "corpo" as const);
  function inserir(variavel: string) {
    const campo = campoAtual();
    const el = campo === "assunto" ? campoAssunto.current : campoCorpo.current;
    if (!el) return;
    const texto = dados[campo];
    const de = el.selectionStart ?? texto.length;
    cursor.current = de + variavel.length;
    mudar({ [campo]: texto.slice(0, de) + variavel + texto.slice(el.selectionEnd ?? de) });
  }
  useLayoutEffect(() => {
    if (cursor.current === null) return;
    const el = campoAtual() === "assunto" ? campoAssunto.current : campoCorpo.current;
    el?.focus();
    el?.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  });

  // A assinatura é de e-mail: do zero, some no WhatsApp se ninguém escreveu nada.
  function mudarCanal(canal: Canal) {
    const [de, para] = canal === "email" ? ["", ASSINATURA_TEMPLATE] : [ASSINATURA_TEMPLATE, ""];
    mudar({ canal, ...(!formulario.inicial && dados.corpo === de ? { corpo: para } : {}) });
  }

  const alterado = JSON.stringify(dados) !== JSON.stringify(inicial);
  function fechar() {
    if (salvando) return;
    if (alterado && !window.confirm("Descartar as alterações deste template?")) return;
    aoFechar();
  }

  async function salvar() {
    const problema = validar(dados);
    setErro(problema);
    if (problema) return;
    setSalvando(true);
    try {
      await salvarTemplate({ ...dados, assunto: ehEmail ? dados.assunto : "" }, formulario.id);
    } catch (e) {
      setErro(textoErro(e));
      setSalvando(false);
      return;
    }
    aoSalvar();
  }

  const desconhecidas = variaveisDesconhecidas(ehEmail ? `${dados.assunto}\n${dados.corpo}` : dados.corpo);
  const previa = abrirTemplate(dados, contexto);

  return (
    <Modal titulo={formulario.id ? "Editar template" : "Criar template"} subtitulo="Só você vê e usa este template." aoFechar={fechar} rodape={(
      <>
        {erro ? <p className="tarefa-form-erro modal-acao-esquerda" role="alert">{erro}</p> : null}
        <Botao onClick={fechar}>Cancelar</Botao>
        <Botao papel="primary" carregando={salvando} onClick={() => void salvar()}>Salvar</Botao>
      </>
    )}>
      <div className="form-migracao">
        <label className="campo-migracao">
          <span>Nome</span>
          <input type="text" data-autofoco maxLength={LIMITES.nome} value={dados.nome} onChange={(e) => mudar({ nome: e.target.value })} />
        </label>
        <div className="campo-migracao">
          <span>Canal</span>
          <Segmentado rotulo="Canal" valor={dados.canal} aoMudar={mudarCanal}
            opcoes={(["email", "whatsapp"] as const).map((valor) => ({ valor, rotulo: CANAL_ROTULO[valor] }))} />
        </div>
        {ehEmail ? (
          <label className="campo-migracao">
            <span>Assunto</span>
            <input ref={campoAssunto} type="text" maxLength={LIMITES.assunto} value={dados.assunto}
              onFocus={() => { ultimo.current = "assunto"; }} onChange={(e) => mudar({ assunto: e.target.value })} />
          </label>
        ) : null}
        <label className="campo-migracao">
          <span>Mensagem</span>
          <textarea ref={campoCorpo} rows={10} maxLength={LIMITES.corpo} value={dados.corpo}
            onFocus={() => { ultimo.current = "corpo"; }} onChange={(e) => mudar({ corpo: e.target.value })} />
        </label>
        <div className="campo-migracao" role="group" aria-label="Inserir variável">
          <span>Inserir variável</span>
          <div className="meu-template-variaveis">
            {VARIAVEIS.map((v) => (
              <Botao key={v.nome} tamanho="sm" title={`{${v.nome}}`} onClick={() => inserir(`{${v.nome}}`)}>{v.rotulo}</Botao>
            ))}
          </div>
          {desconhecidas.length ? (
            <p className="modal-subtitulo" role="status">
              {desconhecidas.length === 1
                ? `Variável não reconhecida: ${desconhecidas[0]}. Ela vai aparecer assim no texto.`
                : `Variáveis não reconhecidas: ${desconhecidas.join(", ")}. Elas vão aparecer assim no texto.`}
            </p>
          ) : null}
        </div>
        <section className="campo-migracao" aria-label="Prévia">
          <span>{["Prévia", contexto.empresa].filter(Boolean).join(" · ")}</span>
          <div className="meu-template-previa">
            {previa.canal === "email" && previa.assunto ? <strong>{previa.assunto}</strong> : null}
            <div>{montarMensagem(previa, contexto, valoresIniciais(contexto)).trim()}</div>
          </div>
        </section>
      </div>
    </Modal>
  );
}
