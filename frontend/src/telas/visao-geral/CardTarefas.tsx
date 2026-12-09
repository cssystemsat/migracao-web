import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { Card, EstadoCard, LinkCard } from "../../componentes/Card";
import { NoVanilla } from "../../componentes/NoVanilla";
import type { AcoesVisaoGeral, Tarefa } from "./tipos";

// Card "Tarefas" da Visão Geral. Busca as tarefas do cliente; a lista em si é
// a compartilhada em JS (construirListaTarefas, via acoes.listaTarefas), a
// mesma de Minha Conta e Equipe, para não ter dois quadros de tarefas.
const LIMITE_INICIAL = 4;

type Estado = { tipo: "carregando" } | { tipo: "erro"; texto: string } | { tipo: "ok"; tarefas: Tarefa[] };

export function CardTarefas({ clienteId, acoes }: { clienteId: number; acoes: AcoesVisaoGeral }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [todasPendentes, setTodasPendentes] = useState(false);
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    let vivo = true;
    api<{ ok: boolean; tarefas?: Tarefa[]; error?: string }>(`/api/tarefas?cliente_id=${encodeURIComponent(clienteId)}`)
      .then((r) => {
        if (!vivo) return;
        setEstado(r.ok ? { tipo: "ok", tarefas: r.tarefas ?? [] } : { tipo: "erro", texto: `Erro: ${r.error || "falha ao carregar tarefas"}` });
      })
      .catch(() => { if (vivo) setEstado({ tipo: "erro", texto: "Não foi possível carregar as tarefas agora." }); });
    return () => { vivo = false; };
  }, [clienteId, versao]);

  const tarefas = estado.tipo === "ok" ? estado.tarefas : [];
  const pendentes = tarefas.filter((t) => !t.concluida);
  const concluidas = tarefas.filter((t) => t.concluida);
  const visiveis = todasPendentes ? pendentes : pendentes.slice(0, LIMITE_INICIAL);
  const restantes = todasPendentes ? 0 : Math.max(0, pendentes.length - LIMITE_INICIAL);

  // Modal de concluídas aberto acompanha a recarga (igual ao JS antigo).
  useEffect(() => {
    if (estado.tipo === "ok") acoes.tarefasRecarregadas(concluidas, recarregar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  const lista = useMemo(
    () => (visiveis.length ? acoes.listaTarefas(visiveis, recarregar) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [estado, todasPendentes],
  );

  const rodape = restantes || concluidas.length ? (
    <>
      {restantes ? <LinkCard aoClicar={() => setTodasPendentes(true)}>Ver mais {restantes} pendente{restantes === 1 ? "" : "s"}</LinkCard> : null}
      {concluidas.length ? <LinkCard aoClicar={() => acoes.abrirTarefasConcluidas(concluidas, recarregar)}>Ver tarefas concluídas ({concluidas.length})</LinkCard> : null}
    </>
  ) : undefined;

  return (
    <Card titulo="Tarefas" contador={estado.tipo === "ok" ? pendentes.length : null} className="vg-tarefas"
      acoes={<Botao papel="primary" tamanho="sm" onClick={() => acoes.novaTarefa(recarregar)}>+ Nova tarefa</Botao>}
      rodape={rodape}>
      {estado.tipo === "carregando" ? <EstadoCard tipo="carregando" /> : null}
      {estado.tipo === "erro" ? <EstadoCard tipo="erro" texto={estado.texto} /> : null}
      {estado.tipo === "ok" && !tarefas.length ? <EstadoCard tipo="vazio" texto="Nenhuma tarefa." /> : null}
      {estado.tipo === "ok" && tarefas.length && !pendentes.length ? <EstadoCard tipo="vazio" texto="Nenhuma tarefa pendente." /> : null}
      <NoVanilla no={lista} className="vg-tarefas-lista" />
    </Card>
  );
}
