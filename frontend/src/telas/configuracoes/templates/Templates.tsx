import { AreaCard, GradeAreaCards } from "../../../componentes/AreaCard";
import { irParaConfig, type ConfigPode } from "../dados";
import { ObjetivosTemplates } from "./ObjetivosTemplates";
import { PerfisAcesso } from "./PerfisAcesso";

// Configurações → Templates: um card por tipo, cada área com URL própria
// (/configuracoes/templates/objetivos | /perfis-acesso). O roteador já
// validou a área e a permissão de perfis de acesso.
export function Templates({ area, pode }: { area?: string | null; pode: ConfigPode }) {
  if (area === "objetivos") return <ObjetivosTemplates />;
  if (area === "perfis-acesso") return <PerfisAcesso />;
  return (
    <GradeAreaCards>
      <AreaCard className="card-config-templates" icone="flag" titulo="Objetivos de implantação"
        descricao="Modelos de objetivos e suas sub-atividades, copiados para a Ficha do cliente." onClick={() => irParaConfig("templates", "objetivos")} />
      {pode["perfis-acesso"] ? (
        <AreaCard className="card-config-perfis-acesso" icone="shield_person" titulo="Perfis de acesso"
          descricao="Quais abas do menu cada grupo de usuários vê." onClick={() => irParaConfig("templates", "perfis-acesso")} />
      ) : null}
    </GradeAreaCards>
  );
}
