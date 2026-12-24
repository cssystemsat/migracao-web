import { useEffect, useRef, useState } from "react";
import { Botao } from "../../../componentes/Botao";
import { Modal } from "../../../componentes/Modal";
import { regrasMarcos } from "../../implantacao/marcos";
import {
  CANAL_ROTULO, marcadoresPendentes, montarMensagem, rotuloMarco, trocarMarcadores, urlGmail, urlWhatsapp, valoresIniciais,
  type Campo, type Contexto, type MensagemAberta, type Valores,
} from "./mensagens";

// Modal único das mensagens (aba Ações da Ficha), padrão ou template pessoal. O canal vem da
// mensagem e define o assunto e o rodapé. Nada é enviado daqui: a pessoa
// revisa, copia ou abre o Gmail/WhatsApp.

type Confirmacao = { titulo: string; texto: string; botao: string; aoConfirmar: () => void };

function CampoMensagem({ campo, valor, foco, aoMudar }: {
  campo: Campo; valor: string; foco: boolean; aoMudar: (valor: string) => void;
}) {
  const comum = {
    value: valor,
    placeholder: campo.placeholder,
    "data-autofoco": foco || undefined,
    onChange: (e: { target: { value: string } }) => aoMudar(e.target.value),
  };
  return (
    <label className="campo-migracao">
      <span>{campo.rotulo}</span>
      {campo.tipo === "marco" ? (
        <select value={valor} data-autofoco={foco || undefined} onChange={comum.onChange}>
          {regrasMarcos().marcos.map((m) => <option key={m} value={m}>{rotuloMarco(m)}</option>)}
        </select>
      ) : campo.tipo === "linhas" ? <textarea rows={3} {...comum} /> : <input type={campo.tipo === "email" ? "email" : "text"} inputMode={campo.tipo} {...comum} />}
    </label>
  );
}

export function ModalMensagem({ mensagem, contexto, aoFechar }: { mensagem: MensagemAberta; contexto: Contexto; aoFechar: () => void }) {
  const ehEmail = mensagem.canal === "email";
  const assuntoPadrao = mensagem.canal === "email" ? mensagem.assunto : "";
  const [valores, setValores] = useState<Valores>(() => valoresIniciais(contexto));
  const [assunto, setAssunto] = useState(assuntoPadrao);
  // Texto como ficou na última edição à mão; null enquanto ninguém editou.
  // Guardar com os marcadores (e trocar só na hora de mostrar) deixa o campo
  // ser digitado letra a letra sem perder o lugar dele no texto.
  const [editado, setEditado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<"assunto" | "mensagem" | null>(null);
  const [avisoGmail, setAvisoGmail] = useState(false);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const relogio = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(relogio.current), []);

  const texto = editado === null ? montarMensagem(mensagem, contexto, valores) : trocarMarcadores(editado, valores);
  const mexido = editado !== null || assunto !== assuntoPadrao;

  async function copiar(conteudo: string, qual: "assunto" | "mensagem") {
    try {
      await navigator.clipboard.writeText(conteudo);
    } catch (err) {
      alert(`Não foi possível copiar: ${String(err)}`);
      return false;
    }
    setAvisoGmail(false);
    setCopiado(qual);
    window.clearTimeout(relogio.current);
    relogio.current = window.setTimeout(() => setCopiado(null), 1500);
    return true;
  }

  const abrir = (url: string) => { window.open(url, "_blank", "noopener"); };

  // Confirmação no próprio sistema, e não window.confirm: o clique em
  // "Continuar" é recente, então o navegador não bloqueia a nova aba.
  function conferir(conteudo: string, acao: () => void) {
    const faltam = marcadoresPendentes(conteudo);
    if (!faltam.length) { acao(); return; }
    setConfirmacao({
      titulo: "Falta preencher",
      texto: `Ainda falta preencher: ${faltam.join(", ")}. Continuar mesmo assim?`,
      botao: "Continuar",
      aoConfirmar: acao,
    });
  }

  const copiarAssunto = () => conferir(assunto, () => { void copiar(assunto, "assunto"); });
  const copiarMensagem = () => conferir(texto, () => { void copiar(texto, "mensagem"); });
  const abrirGmail = () => conferir(`${assunto}\n${texto}`, async () => {
    if (!(await copiar(texto, "mensagem"))) return;
    setAvisoGmail(true);
    abrir(urlGmail(valores.email, assunto));
  });
  const abrirWhatsapp = (link: string) => conferir(texto, () => abrir(urlWhatsapp(link, texto)));

  const refazer = () => setConfirmacao({
    titulo: "Refazer texto",
    texto: "O que foi editado à mão será perdido. Refazer o texto?",
    botao: "Refazer",
    aoConfirmar: () => { setEditado(null); setAssunto(assuntoPadrao); },
  });

  const botaoCopiarMensagem = (
    <Botao onClick={copiarMensagem}>{copiado === "mensagem" ? "Copiado ✓" : "Copiar mensagem"}</Botao>
  );
  const aviso = avisoGmail ? "Mensagem copiada. Cole no corpo do e-mail."
    : !ehEmail && !contexto.whatsapp ? "Cliente sem WhatsApp do decisor cadastrado." : null;
  const rodape = (
    <>
      {aviso ? <p role="status" className="modal-subtitulo" style={{ flexBasis: "100%", margin: 0 }}>{aviso}</p> : null}
      {mexido ? <Botao papel="ghost" className="modal-acao-esquerda" onClick={refazer}>Refazer texto</Botao> : null}
      {ehEmail ? (
        <>
          <Botao onClick={copiarAssunto}>{copiado === "assunto" ? "Copiado ✓" : "Copiar assunto"}</Botao>
          {botaoCopiarMensagem}
          <Botao papel="primary" onClick={abrirGmail}>Copiar e abrir o Gmail</Botao>
        </>
      ) : (
        <>
          {botaoCopiarMensagem}
          {contexto.whatsapp ? <Botao papel="primary" onClick={() => abrirWhatsapp(contexto.whatsapp!)}>Abrir no WhatsApp</Botao> : null}
        </>
      )}
    </>
  );

  return (
    <Modal titulo={mensagem.titulo} subtitulo={[CANAL_ROTULO[mensagem.canal], contexto.empresa].filter(Boolean).join(" · ")}
      aoFechar={aoFechar} rodape={rodape}>
      <div className="form-migracao">
        {mensagem.campos.map((campo, i) => (
          <CampoMensagem key={campo.id} campo={campo} valor={valores[campo.id]} foco={i === 0}
            aoMudar={(valor) => setValores((v) => ({ ...v, [campo.id]: valor }))} />
        ))}
        {ehEmail ? (
          <label className="campo-migracao">
            <span>Assunto</span>
            <input type="text" value={assunto} onChange={(e) => setAssunto(e.target.value)} />
          </label>
        ) : null}
        <label className="campo-migracao">
          <span>Mensagem</span>
          <textarea rows={14} value={texto} onChange={(e) => setEditado(e.target.value)} />
        </label>
      </div>
      {confirmacao ? (
        <Modal estreito titulo={confirmacao.titulo} aoFechar={() => setConfirmacao(null)} rodape={(
          <>
            <Botao onClick={() => setConfirmacao(null)}>Cancelar</Botao>
            <Botao papel="primary" onClick={() => { setConfirmacao(null); confirmacao.aoConfirmar(); }}>{confirmacao.botao}</Botao>
          </>
        )}>
          {confirmacao.texto}
        </Modal>
      ) : null}
    </Modal>
  );
}
