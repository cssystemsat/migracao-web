import type { ReactNode } from "react";
import { AreaCard, GradeAreaCards } from "../../componentes/AreaCard";
import { Atualizacoes } from "./Atualizacoes";
import { ConfigContatos } from "./ConfigContatos";
import { ConfigHealth } from "./ConfigHealth";
import { irParaConfig, type ConfigPode, type Painel } from "./dados";
import { Integracoes } from "./integracoes/Integracoes";
import { Templates } from "./templates/Templates";
import { Usuarios } from "./usuarios/Usuarios";
import { dadosApp } from "../../dadosApp";

// Tela Configurações. O roteador (navegacao.js) monta de novo a cada
// navegação dentro dela, com o painel, a área (sub2) e a aba (sub3) já
// validados contra as permissões.

const svg = (filhos: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{filhos}</svg>
);
const ICONE_USUARIOS = svg(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>);
const ICONE_TEMPLATES = svg(<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" /></>);
const ICONE_INTEGRACOES = svg(<><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>);

const CARDS: { painel: Painel; titulo: string; descricao: string; icone: string | ReactNode }[] = [
  { painel: "admin", titulo: "Usuários", icone: ICONE_USUARIOS, descricao: "Cadastre e edite os usuários da ferramenta: tipo de acesso, área, subárea e cargo." },
  { painel: "templates", titulo: "Templates", icone: ICONE_TEMPLATES, descricao: "Modelos reutilizáveis: objetivos de implantação e perfis de acesso por aba." },
  { painel: "contatos", titulo: "Contatos ativos", icone: "call", descricao: "Prazo sem contato por fase, metas de cobertura e pesos da urgência." },
  { painel: "health", titulo: "Health Score", icone: "monitor_heart", descricao: "Faixas e descontos de cada fator, cores do score e meta por fase." },
  { painel: "integracoes", titulo: "Integrações", icone: ICONE_INTEGRACOES, descricao: "URs, bases SSX sem cliente e API para outros sistemas." },
  { painel: "atualizacoes", titulo: "Últimas atualizações", icone: "new_releases", descricao: "O que mudou no sistema em cada publicação, da mais recente para a mais antiga." },
];

export type PropsConfiguracoes = { painel: Painel; sub2?: string | null; sub3?: string | null; pode?: ConfigPode };

export function TelaConfiguracoes({ painel, sub2, sub3, pode = dadosApp().configPode || {} }: PropsConfiguracoes) {
  if (painel === "integracoes") return <Integracoes area={sub2} aba={sub3} />;
  if (painel === "templates") return <Templates area={sub2} pode={pode} />;
  if (painel === "contatos") return <ConfigContatos />;
  if (painel === "health") return <ConfigHealth />;
  if (painel === "atualizacoes") return <Atualizacoes />;
  if (painel === "admin") return <Usuarios />;
  if (painel !== "inicio") return null;
  return (
    <GradeAreaCards>
      {CARDS.filter((c) => pode[c.painel]).map((c) => (
        <AreaCard key={c.painel} className={`card-config-${c.painel === "admin" ? "usuarios" : c.painel}`} icone={c.icone}
          titulo={c.titulo} descricao={c.descricao} onClick={() => irParaConfig(c.painel)} />
      ))}
    </GradeAreaCards>
  );
}
