// Dados que o servidor injeta na página (templates/index.html), num bloco só:
// <script id="dados-app" type="application/json">. Rodada 3b; antes eram oito
// globais soltas (window.CASCA, window.CONFIG_PODE, window.ABAS_LIBERADAS...).
// Lido uma vez, na primeira consulta. Os atributos data-* do <body> continuam
// (o CSS usa body[data-usuario-perfil]).
import type { DadosCasca } from "./casca/estadoCasca";
import type { ConfigPode } from "./telas/configuracoes/dados";
import type { Catalogo } from "./telas/configuracoes/permissoes";
import type { RegrasEquipe } from "./telas/configuracoes/usuarios/regras";
import type { AbasDoCliente } from "./telas/ficha/dadosFicha";
import type { ItemMarco } from "./telas/ficha/onboarding/marcosFicha";
import type { RegrasMarcos } from "./telas/implantacao/marcos";

export type DadosApp = {
  casca?: Partial<DadosCasca>;
  // Perfis de acesso (permissoes.py): catálogo e abas liberadas pro usuário.
  permissoesCatalogo?: Catalogo;
  abasLiberadas?: string[];
  configPode?: ConfigPode;
  equipeRegras?: RegrasEquipe;
  implantacaoMarcosRegras?: RegrasMarcos;
  checklistMarcosPadrao?: Record<string, ItemMarco[]>;
  // Abas do cliente da URL, quando a página abre direto numa Ficha.
  fichaAbasIniciais?: (AbasDoCliente & { idcentral?: string | number }) | null;
};

let dados: DadosApp | null = null;

function lerBloco(): DadosApp {
  const el = document.getElementById("dados-app");
  if (!el?.textContent) return {};
  try {
    return JSON.parse(el.textContent) as DadosApp;
  } catch {
    return {};
  }
}

export function dadosApp(): DadosApp {
  if (!dados) dados = lerBloco();
  return dados;
}

// Testes: junta valores aos dados (sem bloco na página) e zera entre testes.
export function definirDadosApp(parcial: DadosApp) {
  dados = { ...dadosApp(), ...parcial };
}

export function reiniciarDadosApp() {
  dados = null;
}
