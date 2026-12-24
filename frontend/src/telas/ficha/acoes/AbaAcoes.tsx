import { useState } from "react";
import { Botao, IconeMais } from "../../../componentes/Botao";
import { MenuMais, type ItemMenuMais } from "../../../componentes/MenuMais";
import { podeOperar } from "../../../tarefas/usuario";
import { ICONE_WHATSAPP_SVG, type ClienteFicha } from "../dadosFicha";
import {
  abrirTemplate, CANAL_BOTAO, CANAL_ROTULO, contextoDoCliente, mensagemComoTemplate, MENSAGENS, TOPICOS,
  type Canal, type MensagemAberta, type MeuTemplate,
} from "./mensagens";
import { excluirTemplate, textoErro, useMeusTemplates } from "./meusTemplates";
import { ModalMensagem } from "./ModalMensagem";
import { ModalMeuTemplate, type FormularioTemplate } from "./ModalMeuTemplate";

// Aba Ações da Ficha: mensagens padrão por tópico (lista de mensagens.ts;
// mensagem nova não mexe aqui) e "Meus templates", os pessoais de quem está
// logado. Perfil de visualização só vê as padrão.

function IconeCanal({ canal }: { canal: Canal }) {
  const comum = { className: "ficha-acoes-icone", role: "img", "aria-label": CANAL_ROTULO[canal], title: CANAL_ROTULO[canal] };
  return canal === "email"
    ? <span {...comum}><span className="material-symbols-outlined" aria-hidden="true">mail</span></span>
    : <span {...comum} dangerouslySetInnerHTML={{ __html: ICONE_WHATSAPP_SVG }} />;
}

// O "⋯" vem antes do botão: assim os "Gerar" ficam alinhados à direita mesmo
// nas linhas sem menu.
function Linha({ canal, titulo, descricao, cortar, menu, aoGerar }: {
  canal: Canal; titulo: string; descricao: string; cortar?: boolean; menu?: ItemMenuMais[]; aoGerar: () => void;
}) {
  return (
    <div className="ficha-acoes-item">
      <IconeCanal canal={canal} />
      <div className="ficha-acoes-textos">
        <span className="ficha-acoes-titulo">{titulo}</span>
        <span className={`ficha-acoes-descricao${cortar ? " cortada" : ""}`}>{descricao}</span>
      </div>
      <div className="ficha-acoes-botoes">
        {menu?.length ? <MenuMais rotulo={`Mais opções: ${titulo}`} itens={menu} /> : null}
        <Botao aria-label={`${CANAL_BOTAO[canal]}: ${titulo}`} onClick={aoGerar}>{CANAL_BOTAO[canal]}</Botao>
      </div>
    </div>
  );
}

export function AbaAcoes({ cliente }: { cliente: ClienteFicha | null }) {
  const [aberta, setAberta] = useState<MensagemAberta | null>(null);
  const [formulario, setFormulario] = useState<FormularioTemplate | null>(null);
  const opera = podeOperar();
  const { lista, erro, recarregar } = useMeusTemplates(opera);
  // Quem assina é o Responsável (CS) ligado ao login, que o servidor expõe no
  // body da página.
  const contexto = contextoDoCliente(cliente, document.body.dataset.usuarioResponsavel || "");

  async function excluir(t: MeuTemplate) {
    if (!window.confirm(`Excluir o template "${t.nome}"?`)) return;
    try {
      await excluirTemplate(t.id);
    } catch (e) {
      alert(textoErro(e));
    }
    await recarregar();
  }

  const menuTemplate = (t: MeuTemplate): ItemMenuMais[] => {
    const { id, ...dados } = t;
    return [
      { rotulo: "Editar", aoClicar: () => setFormulario({ id, inicial: dados }) },
      { rotulo: "Duplicar", aoClicar: () => setFormulario({ inicial: { ...dados, nome: `Cópia de ${t.nome}`.slice(0, 100) } }) },
      { rotulo: "Excluir", perigo: true, aoClicar: () => void excluir(t) },
    ];
  };

  return (
    <div className="ficha-painel ficha-acoes-painel">
      <div className="ficha-acoes-topo">
        <div>
          <h3>Ações</h3>
          <p className="ficha-acoes-sub">Mensagens e e-mails para o cliente.</p>
        </div>
        {opera ? (
          <button type="button" className="btn-add-icon" onClick={() => setFormulario({ inicial: null })}><IconeMais />Criar template</button>
        ) : null}
      </div>
      {TOPICOS.map((topico) => (
        <section key={topico} className="ficha-acoes-topico" aria-label={topico}>
          <h4>{topico}</h4>
          <div className="ficha-acoes-lista">
            {MENSAGENS.filter((m) => m.topico === topico).map((m) => (
              <Linha key={m.id} canal={m.canal} titulo={m.titulo} descricao={m.descricao} aoGerar={() => setAberta(m)}
                menu={!opera || m.semTemplate ? undefined
                  : [{ rotulo: "Salvar como meu template", aoClicar: () => setFormulario({ inicial: mensagemComoTemplate(m) }) }]} />
            ))}
          </div>
        </section>
      ))}
      {opera ? (
        <section className="ficha-acoes-topico" aria-label="Meus templates">
          <h4>Meus templates</h4>
          {erro ? (
            <p className="ficha-acoes-descricao ficha-acoes-aviso" role="alert">
              {`Não foi possível carregar seus templates: ${erro} `}
              <button type="button" className="btn-link-inline" onClick={() => void recarregar()}>Tentar de novo</button>
            </p>
          ) : !lista ? <p className="ficha-acoes-descricao ficha-acoes-aviso">Carregando...</p>
            : !lista.length ? <p className="ficha-acoes-descricao ficha-acoes-aviso">Você ainda não criou nenhum template.</p> : (
              <div className="ficha-acoes-lista">
                {lista.map((t) => (
                  <Linha key={t.id} canal={t.canal} titulo={t.nome} descricao={t.corpo.slice(0, 300).replace(/\s+/g, " ")} cortar
                    menu={menuTemplate(t)} aoGerar={() => setAberta(abrirTemplate(t, contexto))} />
                ))}
              </div>
            )}
        </section>
      ) : null}
      {aberta ? <ModalMensagem mensagem={aberta} contexto={contexto} aoFechar={() => setAberta(null)} /> : null}
      {formulario ? (
        <ModalMeuTemplate formulario={formulario} contexto={contexto} aoFechar={() => setFormulario(null)}
          aoSalvar={() => { setFormulario(null); void recarregar(); }} />
      ) : null}
    </div>
  );
}
