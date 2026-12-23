import { useState } from "react";
import { Modal } from "../../componentes/Modal";
import { Tabela, type Coluna } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { dataSimples, ROTULO_LISTA_FLAG, rotuloStatusFlag, type CardIndicador, type LinhaLista } from "./indicadores";

type LinhaComIndice = LinhaLista & { __i: number };
const COLUNAS_LISTA: Coluna<LinhaComIndice>[] = [
  { id: "cliente", rotulo: "Cliente", valor: (l) => l.cliente || "", celula: (l) => l.cliente || "-" },
  { id: "idcentral", rotulo: "IdCentral", valor: (l) => l.idcentral || "", celula: (l) => l.idcentral || "-" },
  { id: "aberta_em", rotulo: "Aberta em", valor: (l) => l.aberta_em || "", celula: (l) => dataSimples(l.aberta_em) || "-" },
  { id: "dias", rotulo: "Aberta há", valor: (l) => l.dias ?? null, celula: (l) => (l.dias === null || l.dias === undefined ? "-" : `${l.dias} dia${l.dias === 1 ? "" : "s"}`) },
  { id: "responsavel", rotulo: "Responsável", valor: (l) => l.responsavel || "", celula: (l) => l.responsavel || "-" },
  { id: "status", rotulo: "Status", valor: (l) => rotuloStatusFlag(l.status), celula: (l) => rotuloStatusFlag(l.status) || "-" },
  { id: "problema", rotulo: "Problema", valor: (l) => l.problema || "", celula: (l) => l.problema || "-" },
];

// Lista rápida de um card: os dados já vêm na resposta (card.listas). Clicar
// na linha sai do Modo TV e abre a Ficha.
export function ModalListaKpi({ card, chave, aoFechar, aoAbrirFicha }: {
  card: CardIndicador; chave: string; aoFechar: () => void; aoAbrirFicha: (idcentral: string) => void;
}) {
  const linhas = ((card.listas && card.listas[chave]) || []).map((l, i) => ({ ...l, __i: i }));
  const [ordem, setOrdem] = useState<OrdemTabela | null>(null);
  const titulo = `${ROTULO_LISTA_FLAG[chave] || card.titulo} abertas · ${linhas.length} cliente${linhas.length === 1 ? "" : "s"}`;
  return (
    <Modal titulo={titulo} aoFechar={aoFechar} className="modal-implantados modal-kpi-lista" classeOverlay="overlay-kpi-lista" focarCampo={false}>
      <Tabela<LinhaComIndice> linhas={linhas} colunas={COLUNAS_LISTA} chave={(l) => String(l.__i)} ordem={ordem} aoOrdenar={setOrdem}
        aoClicarLinha={(l) => { if (l.idcentral) { aoFechar(); aoAbrirFicha(l.idcentral); } }}
        tituloLinha="Abrir a ficha do cliente" vazio="Nenhum registro encontrado." />
    </Modal>
  );
}
