import { useState } from "react";
import { EstadoVazio } from "../../../componentes/EstadoVazio";
import { CardProjeto } from "../../projetos-crm/CardProjeto";
import { Segmentado } from "../../../componentes/Segmentado";
import { DetalheProjeto } from "./DetalheProjeto";
import { podeOperar, type ProjetoFicha, type VisaoProjetos } from "./projetosFicha";
import { IconeMais } from "../../../componentes/Botao";

// Aba Projetos da Ficha (antes construirFichaProjetos e companhia no
// ficha-abas.js): seletor [Ativos | Histórico (N)] (troca de visualização,
// não sub-aba — regra de 2026-12-04), cartões e o detalhe de um projeto.
// A Ficha guarda a visão e o projeto aberto (tela/estadoFicha.ts,
// `projetos`: o "Novo projeto" e o CRM → Projetos abrem um projeto
// por eles, e a URL ?projeto=<id> acompanha). Depois de cada escrita
// `acoes.recarregar` relê os projetos e redesenha a aba.

export type ClienteProjetos = { id: number; idcentral: string; cliente: string };
export type NavegacaoProjetos = { visao: VisaoProjetos; abertoId: number | null };
export type PropsProjetos = {
  implantacao: ClienteProjetos | null;
  projetos: ProjetoFicha[];
  visao: VisaoProjetos;
  abertoId: number | null;
  acoes: {
    navegou: (estado: NavegacaoProjetos) => void;
    recarregar: () => Promise<void> | void;
    novoProjeto: () => void;
  };
};

export function AbaProjetos({ implantacao, projetos, visao: visaoInicial, abertoId: abertoInicial, acoes }: PropsProjetos) {
  const [nav, setNav] = useState<NavegacaoProjetos>({ visao: visaoInicial, abertoId: abertoInicial });
  if (!implantacao) {
    return <div className="proj-ficha"><p className="placeholder">Esse cliente não tem cadastro — não há projetos pra mostrar.</p></div>;
  }
  const navegar = (novo: NavegacaoProjetos) => { setNav(novo); acoes.navegou(novo); };
  const aberto = nav.abertoId ? projetos.find((p) => p.id === nav.abertoId) : null;
  if (aberto) {
    return (
      <div className="proj-ficha">
        <DetalheProjeto key={aberto.id} clienteId={implantacao.id} projeto={aberto} navegar={navegar} avisar={acoes.navegou}
          recarregar={acoes.recarregar} />
      </div>
    );
  }

  const ativos = projetos.filter((p) => p.ativo);
  const encerrados = projetos.filter((p) => !p.ativo);
  const historico = nav.visao === "historico";
  const visiveis = historico ? encerrados : ativos;
  return (
    <div className="proj-ficha">
      <div className="proj-ficha-topo">
        <Segmentado rotulo="Projetos ativos ou histórico" comoAbas valor={nav.visao}
          aoMudar={(v) => { if (v !== nav.visao) navegar({ visao: v, abertoId: null }); }}
          opcoes={[{ valor: "ativos", rotulo: "Ativos" }, { valor: "historico", rotulo: `Histórico${encerrados.length ? ` (${encerrados.length})` : ""}` }]} />
        {podeOperar() && <button type="button" className="btn-primary" onClick={acoes.novoProjeto}><IconeMais />Novo projeto</button>}
      </div>
      {visiveis.length ? (
        <div className="proj-grade">
          {visiveis.map((p) => (
            <CardProjeto key={p.id} projeto={p} aoAbrir={(x) => { navegar({ ...nav, abertoId: x.id }); window.scrollTo({ top: 0 }); }} />
          ))}
        </div>
      ) : (
        <div className="ficha-painel">
          <EstadoVazio
            titulo={historico ? "Nenhum projeto encerrado" : "Nenhum projeto ativo"}
            texto={historico
              ? "Projetos concluídos ou cancelados aparecem aqui."
              : (encerrados.length ? `Os projetos encerrados (${encerrados.length}) estão em Histórico.` : "Esse cliente ainda não tem projetos.")} />
        </div>
      )}
    </div>
  );
}
