import { Botao } from "../../../componentes/Botao";
import { ROTULO_VINCULO, rotuloFase, type ClientePendente, type RespostaPendentes, type Vinculo } from "./regras";

// Lista do 409 "clientes_pendentes" (desativar, tirar carteira/fase): os
// clientes que ainda são da pessoa, com "Transferir agora" (só os do
// primeiro vínculo da lista).
export function ClientesPendentes({ resposta, aoTransferir }: {
  resposta: RespostaPendentes; aoTransferir?: (tipo: Vinculo, clienteIds: number[]) => void;
}) {
  const clientes: ClientePendente[] = resposta.clientes || [];
  const tipo = clientes[0]?.vinculo;
  return (
    <div className="usuario-pendentes" role="alert">
      <p>{resposta.error || "Há clientes que precisam ser reatribuídos antes."}</p>
      <ul>
        {clientes.map((c) => (
          <li key={`${c.cliente_id}-${c.vinculo}`}>
            {c.cliente}{c.idcentral ? ` (${c.idcentral})` : ""} — {ROTULO_VINCULO[c.vinculo] || c.vinculo}{c.fase ? ` · ${rotuloFase(c.fase)}` : ""}
          </li>
        ))}
      </ul>
      {aoTransferir && tipo ? (
        <Botao onClick={() => aoTransferir(tipo, clientes.filter((c) => c.vinculo === tipo).map((c) => c.cliente_id))}>Transferir agora</Botao>
      ) : null}
    </div>
  );
}
