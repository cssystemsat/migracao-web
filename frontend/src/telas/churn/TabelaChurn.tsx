import { Fragment, useState } from "react";
import { Botao } from "../../componentes/Botao";
import { CabecalhoOrdenavel } from "../../componentes/CabecalhoOrdenavel";
import { podeOperar } from "../../tarefas/usuario";
import {
  categoriaMotivo, detalhesDoRegistro, faltaNoRegistro, formatarMoeda, importado, saidaFutura,
  type CampoOrdem, type Ordem, type RegistroChurn,
} from "./dados";

// Tabela "Clientes cancelados" do CRM → Churn. Linha clicável abre a Ficha;
// a seta (›/chevron) expande os detalhes sem sair da tela. Pendências viram
// selos ("Sem motivo"/"Sem boleto"): âmbar nos registros da Ficha, cinza nos
// importados da planilha. "Completar" aparece nas linhas da Ficha com
// pendência, exceto para o perfil Visualização (que vê só a ›).

const COLUNAS: { campo: CampoOrdem; rotulo: string; inicial: "asc" | "desc"; className?: string }[] = [
  { campo: "cliente", rotulo: "Cliente", inicial: "asc" },
  { campo: "saida", rotulo: "Saída", inicial: "desc" },
  { campo: "tempo", rotulo: "Tempo de casa", inicial: "desc", className: "num" },
  { campo: "motivo", rotulo: "Motivo", inicial: "asc" },
  { campo: "csm", rotulo: "CSM", inicial: "asc" },
  { campo: "vendedor", rotulo: "Vendedor", inicial: "asc" },
  { campo: "boleto", rotulo: "Boleto", inicial: "desc", className: "num" },
];

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

function Selo({ texto, historico }: { texto: string; historico: boolean }) {
  return <span className={`selo-churn ${historico ? "selo-churn-historico" : "selo-churn-pendente"}`}>{texto}</span>;
}

export function TabelaChurn({
  registros, motivos, hoje, ordem, aoOrdenar,
}: {
  registros: RegistroChurn[];
  motivos: string[];
  hoje: Date;
  ordem: Ordem;
  aoOrdenar: (o: Ordem) => void;
}) {
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const operar = podeOperar();
  const previstas = registros.filter((r) => saidaFutura(r, hoje)).length;
  const efetivas = registros.length - previstas;

  const alternar = (id: string) =>
    setAbertos((s) => {
      const novo = new Set(s);
      if (novo.has(id)) novo.delete(id); else novo.add(id);
      return novo;
    });

  return (
    <>
      <p className="churn-tabela-contagem" aria-live="polite">
        {plural(efetivas, "cancelamento", "cancelamentos")}
        {previstas > 0 && ` · ${plural(previstas, "prevista", "previstas")}`}
      </p>
      <div className="churn-tabela-wrap">
        <table className="tabela-saida churn-tabela">
          <thead>
            <tr>
              <th className="churn-col-expandir"><span className="sr-only">Detalhes</span></th>
              {COLUNAS.map((c) => (
                <CabecalhoOrdenavel key={c.campo} campo={c.campo} rotulo={c.rotulo} className={c.className}
                  ativo={ordem.campo === c.campo} sentido={ordem.sentido} sentidoInicial={c.inicial}
                  aoOrdenar={(campo, sentido) => aoOrdenar({ campo, sentido })} />
              ))}
              <th className="churn-col-acao"><span className="sr-only">Ação</span></th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r) => {
              const id = String(r.id);
              const aberto = abertos.has(id);
              const historico = importado(r);
              const falta = faltaNoRegistro(r, motivos);
              const categoria = categoriaMotivo(r, motivos);
              const detalhes = detalhesDoRegistro(r);
              const idDetalhe = `churn-detalhe-${id}`;
              const abrirFicha = () => window.irParaFicha?.(r.idcentral);
              return (
                <Fragment key={id}>
                  <tr className={`linha-clicavel${aberto ? " aberta" : ""}`} tabIndex={0}
                    title="Abrir a Ficha do cliente" onClick={abrirFicha}
                    onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) abrirFicha(); }}>
                    <td className="churn-col-expandir">
                      <button type="button" className="churn-expandir" aria-expanded={aberto} aria-controls={idDetalhe}
                        aria-label={`${aberto ? "Recolher" : "Ver"} detalhes de ${r.nome}`}
                        onClick={(e) => { e.stopPropagation(); alternar(id); }}
                        onKeyDown={(e) => e.stopPropagation()}>
                        <span aria-hidden="true">{aberto ? "▾" : "▸"}</span>
                      </button>
                    </td>
                    <td>
                      <div className="churn-cliente-nome">{r.nome}</div>
                      {(r.tipo || r.persona) && (
                        <div className="churn-etiquetas">
                          {r.tipo && <span className="churn-etiqueta">{r.tipo}</span>}
                          {r.persona && <span className="churn-etiqueta">{r.persona}</span>}
                        </div>
                      )}
                    </td>
                    <td className="churn-col-data">
                      {r.data_saida || "—"}
                      {saidaFutura(r, hoje) && <> <span className="selo-churn selo-churn-prevista">Prevista</span></>}
                    </td>
                    <td className="num">{plural(r.meses_casa, "mês", "meses")}</td>
                    <td>
                      {falta.includes("motivo")
                        ? <Selo texto={historico ? "Não informado" : categoria} historico={historico} />
                        : categoria}
                    </td>
                    <td>{r.csm || "—"}</td>
                    <td>{r.vendedor || "—"}</td>
                    <td className="num">
                      {r.boleto_valor != null ? formatarMoeda(r.boleto_valor) : <Selo texto="Sem boleto" historico={historico} />}
                    </td>
                    <td className="churn-col-acao">
                      {!historico && falta.length > 0 && operar ? (
                        <Botao papel="secondary" tamanho="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            window.abrirCaminhoApp?.(`/cliente/${encodeURIComponent(r.idcentral)}/churn`);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}>
                          Completar
                        </Botao>
                      ) : <span className="churn-linha-seta" aria-hidden="true">›</span>}
                    </td>
                  </tr>
                  {aberto && (
                    <tr className="churn-detalhe" id={idDetalhe}>
                      <td />
                      <td colSpan={COLUNAS.length + 1}>
                        <dl className="churn-detalhe-lista">
                          <div><dt>Entrada</dt><dd>{r.data_entrada || "—"}</dd></div>
                          <div><dt>Registrado por</dt><dd>{r.registrado_por || "—"}</dd></div>
                          {detalhes.map((d) => <div key={d.rotulo}><dt>{d.rotulo}</dt><dd>{d.texto}</dd></div>)}
                        </dl>
                        {!detalhes.length && <p className="churn-detalhe-vazio">Sem detalhes registrados.</p>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!registros.length && (
          <p className="placeholder">Nenhum cancelamento encontrado para os filtros atuais.</p>
        )}
      </div>
    </>
  );
}
