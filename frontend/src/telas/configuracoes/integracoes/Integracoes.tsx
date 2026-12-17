import { AbasNavegador } from "../../../componentes/Abas";
import { AreaCard, GradeAreaCards } from "../../../componentes/AreaCard";
import { PainelRadar } from "../../radar/PainelRadar";
import { irParaConfig } from "../dados";
import { ApiChaves } from "./ApiChaves";
import { ApiDocumentacao } from "./ApiDocumentacao";
import { BasesSemCliente } from "./BasesSemCliente";
import { Urs } from "./Urs";

// Configurações → Integrações: cards de escolha + uma área por integração,
// cada uma com URL própria (/configuracoes/integracoes/<área>; a API tem
// abas em /configuracoes/integracoes/api/<aba>). O roteador já validou área
// e aba (CONFIG_INTEGRACOES_SUBABAS / CONFIG_API_ABAS em navegacao.js).

const ABAS_API = [
  { valor: "documentacao", rotulo: "Documentação", icone: "menu_book" },
  { valor: "chaves", rotulo: "Chaves", icone: "key" },
] as const;
type AbaApi = (typeof ABAS_API)[number]["valor"];

export function Integracoes({ area, aba }: { area?: string | null; aba?: string | null }) {
  if (area === "urs") return <div className="config-integracoes-sub"><Urs /></div>;
  if (area === "bases-sem-cliente") return <div className="config-integracoes-sub"><BasesSemCliente /></div>;
  if (area === "radar") return <div className="config-integracoes-sub"><PainelRadar /></div>;
  if (area === "api") {
    const atual: AbaApi = aba === "chaves" ? "chaves" : "documentacao";
    return (
      <div className="config-integracoes-sub">
        <AbasNavegador abas={[...ABAS_API]} valor={atual} rotulo="API" idPainel="config-api-painel"
          aoMudar={(v) => irParaConfig("integracoes", "api", v)} />
        <div id="config-api-painel" role="tabpanel" className="config-api-aba">
          {atual === "chaves" ? <ApiChaves /> : <ApiDocumentacao />}
        </div>
      </div>
    );
  }
  return (
    <GradeAreaCards>
      <AreaCard className="card-config-int-urs" icone="monitoring" titulo="URs" descricao="Importação da planilha de log de URs."
        onClick={() => irParaConfig("integracoes", "urs")} />
      <AreaCard className="card-config-int-bases" icone="link_off" titulo="Bases SSX sem cliente"
        descricao="Bases com medição de URs ainda sem cliente vinculado." onClick={() => irParaConfig("integracoes", "bases-sem-cliente")} />
      <AreaCard className="card-config-int-api" icone="api" titulo="API"
        descricao="Documentação da API de leitura para outros sistemas internos." onClick={() => irParaConfig("integracoes", "api")} />
      <AreaCard className="card-config-int-radar" icone="school" titulo="Radar"
        descricao="Avisos e ocorrências do Treinamento (webhook e chave da API do Radar)." onClick={() => irParaConfig("integracoes", "radar")} />
    </GradeAreaCards>
  );
}
