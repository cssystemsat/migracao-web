import type { ReactNode } from "react";
import type { TipoConversor } from "../conversores/configs";

// Ferramentas → Central de Importação SSX: os cards que abrem os conversores,
// a Área de Importação e Consulta e as Operações em massa. Pelo card, o
// conversor (e os Atalhos) começa limpo; Voltar/Avançar do navegador mantém
// o que estava. React desde 2026-12-21 (antes, HTML + cliques no
// static/js/ferramentas.js).

declare global {
  interface Window {
    irParaTela?: (tela: string, opcoes?: unknown) => void;
    limparConversorPlanilha?: (tipo: TipoConversor) => void;
    limparConversorKml?: () => void;
    limparAtalhos?: () => void;
  }
}

const icone = (...filhos: ReactNode[]) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{filhos}</svg>
);

type Card = {
  id: string;
  classe: string;
  titulo: string;
  desc: string;
  icone: ReactNode;
  sub: string;
  api?: boolean;
  dica?: string;
  limpar?: () => void;
};

const conversor = (tipo: TipoConversor) => () => window.limparConversorPlanilha?.(tipo);

const CADASTROS: Card[] = [
  {
    id: "card-central-clientes", classe: "card-central-clientes", titulo: "Clientes", sub: "conversor-clientes", limpar: conversor("clientes"),
    desc: "Importação e preparação dos dados cadastrais dos clientes.",
    icone: icone(<path key="a" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />, <circle key="b" cx="9" cy="7" r="4" />, <path key="c" d="M22 21v-2a4 4 0 0 0-3-3.87" />, <path key="d" d="M16 3.13a4 4 0 0 1 0 7.75" />),
  },
  {
    id: "card-central-veiculos", classe: "card-central-veiculos", titulo: "Veículos", sub: "conversor-veiculos", limpar: conversor("veiculos"),
    desc: "Importação e preparação dos dados dos veículos.",
    icone: icone(<path key="a" d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />, <circle key="b" cx="7" cy="17" r="2" />, <path key="c" d="M9 17h6" />, <circle key="d" cx="17" cy="17" r="2" />),
  },
  {
    id: "card-central-rastreadores", classe: "card-central-rastreadores", titulo: "Rastreadores", sub: "conversor-rastreadores", limpar: conversor("rastreadores"),
    desc: "Importação e preparação dos dados dos equipamentos de rastreamento.",
    icone: icone(<path key="a" d="M5 13a10 10 0 0 1 14 0" />, <path key="b" d="M8.5 16.5a5 5 0 0 1 7 0" />, <path key="c" d="M2 8.5a15 15 0 0 1 20 0" />, <circle key="d" cx="12" cy="20" r="1" />),
  },
  {
    id: "card-central-simcards", classe: "card-central-simcards", titulo: "SIM Cards", sub: "conversor-simcards", limpar: conversor("simcards"),
    desc: "Importação e preparação dos dados dos chips utilizados nos rastreadores.",
    icone: icone(<path key="a" d="M15 3H9a2 2 0 0 0-1.4.6L4.6 6.6A2 2 0 0 0 4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z" />, <path key="b" d="M9 10h6" />, <path key="c" d="M9 14h6" />, <path key="d" d="M9 18h6" />),
  },
  {
    id: "card-central-uo", classe: "card-central-uo", titulo: "Unidades Organizacionais", sub: "conversor-uo", limpar: conversor("uo"), api: true,
    dica: "Só é possível concluir via API — a SSX não tem layout de arquivo pra Unidade Organizacional",
    desc: "Importação e preparação dos dados das Unidades Organizacionais.",
    icone: icone(<path key="a" d="M3 21h18" />, <path key="b" d="M6 21V7l6-4 6 4v14" />, <path key="c" d="M10 21v-6h4v6" />, <path key="d" d="M10 11h.01" />, <path key="e" d="M14 11h.01" />),
  },
  {
    id: "card-central-colaboradores", classe: "card-central-colaboradores", titulo: "Colaboradores", sub: "conversor-colaboradores", limpar: conversor("colaboradores"),
    desc: "Importação e preparação dos dados dos colaboradores.",
    icone: icone(<path key="a" d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />, <circle key="b" cx="9" cy="7" r="4" />, <path key="c" d="M23 21v-2a4 4 0 0 0-3-3.87" />, <path key="d" d="M16 3.13a4 4 0 0 1 0 7.75" />),
  },
];

const AREAS: Card[] = [
  {
    id: "card-central-areas-planilha", classe: "card-central-areas-planilha", titulo: "Áreas - CSV", sub: "conversor-areas", limpar: conversor("areas"),
    desc: "Já tem os dados em Excel/CSV? Mapeie as colunas e prepare a planilha oficial de áreas, rotas e pontos.",
    icone: icone(<path key="a" d="M9 11l3 3L22 4" />, <path key="b" d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />),
  },
  {
    id: "card-central-areas-kml", classe: "card-central-areas-kml", titulo: "Áreas - KML", sub: "conversor-kml", limpar: () => window.limparConversorKml?.(),
    desc: "Desenhou as áreas no Google Earth/My Maps? Converte o arquivo .kml ou .kmz direto pro padrão da SSX.",
    icone: icone(<path key="a" d="M12 21s-7-5.686-7-11a7 7 0 0 1 14 0c0 5.314-7 11-7 11z" />, <circle key="b" cx="12" cy="10" r="2.5" />),
  },
];

const OUTROS: Card[] = [
  {
    id: "card-central-viagens", classe: "card-central-viagens", titulo: "Viagens", sub: "conversor-viagens",
    desc: "Importação e preparação dos dados de viagens.",
    icone: icone(<path key="a" d="M10 17h4V5H2v12h3" />, <path key="b" d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1" />, <circle key="c" cx="7.5" cy="17.5" r="2.5" />, <circle key="d" cx="17.5" cy="17.5" r="2.5" />),
  },
  {
    id: "card-central-abastecimento", classe: "card-central-abastecimento", titulo: "Abastecimento", sub: "conversor-abastecimento",
    desc: "Importação e preparação dos dados de abastecimento.",
    icone: icone(<line key="a" x1="3" y1="22" x2="15" y2="22" />, <line key="b" x1="4" y1="9" x2="14" y2="9" />, <path key="c" d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" />, <path key="d" d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5" />),
  },
  {
    id: "card-central-atalhos", classe: "card-central-atalhos", titulo: "Operações em massa", sub: "atalhos", api: true,
    dica: "Só é possível concluir via API", limpar: () => window.limparAtalhos?.(),
    desc: "Exclusão em massa, Associação e Desassociação de Rastreadores.",
    icone: icone(<path key="a" d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />),
  },
];

const IMPORTACAO: Card = {
  id: "card-ferramentas-importacao", classe: "card-ferr-importacao", titulo: "Área de Importação e Consulta", sub: "importacao-consulta",
  desc: "Autentique-se na SSX, importe dados e consulte clientes, veículos, rastreadores, pessoas e UO's.",
  icone: icone(<polyline key="a" points="21 8 21 21 3 21 3 8" />, <polyline key="b" points="1 3 23 3 21 8 3 8 1 3" />, <line key="c" x1="10" y1="12" x2="14" y2="12" />),
};

function CardArea({ card }: { card: Card }) {
  return (
    <button type="button" className={`area-card ${card.classe}`} id={card.id} title={card.dica}
      onClick={() => {
        card.limpar?.();
        window.irParaTela?.("ferramentas", { sub: card.sub });
      }}>
      <div className="area-card-topo">
        <span className="area-card-icone">{card.icone}</span>
        {card.api ? (
          <div className="area-card-titulo-wrap">
            <h3 className="area-card-titulo">{card.titulo}</h3>
            <span className="area-card-badge-api">via API</span>
          </div>
        ) : <h3 className="area-card-titulo">{card.titulo}</h3>}
      </div>
      <p className="area-card-desc">{card.desc}</p>
      <svg className="area-card-seta" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
      </svg>
    </button>
  );
}

const Grupo = ({ cards, className = "area-cards", id }: { cards: Card[]; className?: string; id?: string }) => (
  <div className={className} id={id}>{cards.map((c) => <CardArea key={c.id} card={c} />)}</div>
);

const Secao = ({ titulo }: { titulo: string }) => (
  <div className="area-cards-separado central-importacao-secao-titulo">
    <h3 className="ferramentas-secao-titulo">{titulo}</h3>
  </div>
);

export function CentralImportacao() {
  return (
    <>
      <div className="conteudo-header"><div /></div>
      <Grupo cards={CADASTROS} id="central-importacao-cards" />
      <Secao titulo="Áreas" />
      <Grupo cards={AREAS} />
      <Secao titulo="Outros" />
      <Grupo cards={OUTROS} />
      <Grupo cards={[IMPORTACAO]} className="area-cards area-cards-separado" />
    </>
  );
}
