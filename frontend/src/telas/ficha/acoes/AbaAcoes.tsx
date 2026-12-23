import { abrirEmailBoasVindas } from "./ModalEmailBoasVindas";

// Aba Ações da Ficha em React (antes construirFichaAcoes no ficha.js):
// mensagens automáticas, e-mails etc. do cliente. Cada ação é uma linha
// (título, descrição curta, botão). Por enquanto só o e-mail de boas-vindas.

const ACOES = [
  {
    titulo: "E-mail de boas-vindas",
    descricao: "Texto padrão da Systemsat com os dados de acesso, pronto para copiar e enviar.",
    botao: "Gerar e-mail",
    executar: abrirEmailBoasVindas,
  },
];

export function AbaAcoes() {
  return (
    <div className="ficha-painel ficha-acoes-painel">
      <h3>Ações</h3>
      <p className="ficha-acoes-sub">Mensagens e e-mails para o cliente.</p>
      <div className="ficha-acoes-lista">
        {ACOES.map((acao) => (
          <div key={acao.titulo} className="ficha-acoes-item">
            <div className="ficha-acoes-textos">
              <span className="ficha-acoes-titulo">{acao.titulo}</span>
              <span className="ficha-acoes-descricao">{acao.descricao}</span>
            </div>
            <button type="button" className="btn-secondary" onClick={() => acao.executar()}>{acao.botao}</button>
          </div>
        ))}
      </div>
    </div>
  );
}
