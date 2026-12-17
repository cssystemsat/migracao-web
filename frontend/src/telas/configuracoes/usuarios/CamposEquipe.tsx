import { areaComFases, areasUsuario, areaTemCarteira, cargosUsuario, fasesEquipe } from "./regras";

// Peças únicas dos formulários de usuário (modal e cadastro em massa).

// Select com as opções + vazio. Valor fora da lista (área/cargo antigo)
// aparece como "(antiga)" — sem isso, salvar apagava o valor.
export function SelectLista({ valor, aoMudar, opcoes, vazio, ...resto }: {
  valor: string; aoMudar: (v: string) => void; opcoes: string[]; vazio: string; title?: string; "aria-label"?: string; id?: string;
}) {
  return (
    <select value={valor} onChange={(e) => aoMudar(e.target.value)} {...resto}>
      <option value="">{vazio}</option>
      {opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
      {valor && !opcoes.includes(valor) ? <option value={valor}>{valor} (antiga)</option> : null}
    </select>
  );
}

export const SelectArea = (p: { valor: string; aoMudar: (v: string) => void; title?: string; "aria-label"?: string; id?: string }) =>
  <SelectLista {...p} opcoes={areasUsuario()} vazio="Sem área definida" />;
export const SelectCargo = (p: { valor: string; aoMudar: (v: string) => void; title?: string; "aria-label"?: string; id?: string }) =>
  <SelectLista {...p} opcoes={cargosUsuario()} vazio="Sem cargo definido" />;

// Checks de fase (Supervisão, Carteira, lote).
export function GrupoFases({ marcadas, aoMudar, rotulo }: { marcadas: string[]; aoMudar: (f: string[]) => void; rotulo: string }) {
  return (
    <div className="usuario-fases" role="group" aria-label={rotulo}>
      {fasesEquipe().map((f) => (
        <label key={f.valor} className="usuario-pilula">
          <input type="checkbox" checked={marcadas.includes(f.valor)}
            onChange={(e) => aoMudar(e.target.checked ? [...marcadas, f.valor] : marcadas.filter((x) => x !== f.valor))} />
          {" "}{f.rotulo}
        </label>
      ))}
    </div>
  );
}

// Toggle "Tem carteira" + fases (só CS). Escondido em área sem carteira.
export function CampoCarteira({ area, temCarteira, aoMudarTem, fases, aoMudarFases }: {
  area: string; temCarteira: boolean; aoMudarTem: (v: boolean) => void; fases: string[]; aoMudarFases: (f: string[]) => void;
}) {
  if (!areaTemCarteira(area)) return null;
  const cs = area === areaComFases();
  return (
    <>
      <label className="usuario-switch">
        <span className="switch-tema">
          <input type="checkbox" checked={temCarteira} onChange={(e) => aoMudarTem(e.target.checked)} />
          <span className="switch-tema-trilho" />
        </span>
        <span>{cs ? "Tem carteira — aparece como CSM/Implantador nas fases marcadas" : "Tem carteira — aparece como Consultor Comercial"}</span>
      </label>
      {cs && temCarteira ? (
        <div className="usuario-subopcoes">
          <span className="usuario-subopcoes-rotulo">Em quais fases</span>
          <GrupoFases marcadas={fases} aoMudar={aoMudarFases} rotulo="Fases da carteira" />
        </div>
      ) : null}
    </>
  );
}
