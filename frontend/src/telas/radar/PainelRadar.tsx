import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import { Botao } from "../../componentes/Botao";
import { Card, EstadoCard, Metrica, Metricas } from "../../componentes/Card";
import { Tabela } from "../../componentes/Tabela";
import type { OrdemTabela } from "../../componentes/tabela/ordenacao";
import { dataHoraBr } from "./dados";

// Configurações → Integrações → Radar (2026-12-14). Só quem tem a área
// Integrações (admin). Mostra a configuração, o último evento, a contagem
// por status das últimas 2 semanas, os IdCentral sem vínculo e o botão de
// buscar eventos perdidos (job em segundo plano, jobs_sql).

type Painel = {
  ok: boolean; error?: string;
  chave_configurada: boolean; segredo_configurado: boolean; url_api: string; url_webhook: string;
  job_rodando: string | null; dias: number;
  ultimo_evento: { numero: number; tipo: string; status: string; recebido_em: string; origem: string } | null;
  contagem: Record<string, number>;
  sem_vinculo: { idcentral: string; nome: string; radar_id: string }[];
};

const STATUS: [string, string][] = [
  ["processado", "Processados"], ["ignorado", "Ignorados"], ["sem_vinculo", "Sem vínculo"], ["erro", "Com erro"],
];

export function PainelRadar() {
  const [painel, setPainel] = useState<Painel | null | "erro">(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [ordemSemVinculo, setOrdemSemVinculo] = useState<OrdemTabela | null>(null);

  const carregar = useCallback(async () => {
    try {
      const p = await api<Painel>("/api/admin/radar");
      if (!p.ok) throw new Error(p.error);
      setPainel(p);
      if (p.job_rodando) setJobId(p.job_rodando);
    } catch {
      setPainel("erro");
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    if (!jobId) return;
    const timer = window.setInterval(async () => {
      try {
        const s = await api<{ ok: boolean; status: string; erro?: string; resumo?: Record<string, number> }>(
          `/api/admin/radar/recuperar/${jobId}`);
        if (s.status === "rodando") return;
        window.clearInterval(timer);
        setJobId(null);
        setMensagem(s.status === "concluido"
          ? `Busca concluída: ${s.resumo?.recebidos ?? 0} evento(s) recebido(s).`
          : `A busca falhou: ${s.erro || "erro desconhecido"}.`);
        carregar();
      } catch {
        /* tenta de novo no próximo intervalo */
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [jobId, carregar]);

  async function buscar() {
    setMensagem("");
    const r = await api<{ ok: boolean; error?: string; job_id?: string }>("/api/admin/radar/recuperar", { method: "POST" });
    if (!r.ok || !r.job_id) { setMensagem(r.error || "Não foi possível iniciar a busca."); return; }
    setJobId(r.job_id);
  }

  async function copiar(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch { /* sem permissão de área de transferência */ }
  }

  if (painel === null) return <Card titulo="Radar"><EstadoCard tipo="carregando" /></Card>;
  if (painel === "erro") return <Card titulo="Radar"><EstadoCard tipo="erro" texto="Não foi possível carregar o painel do Radar." /></Card>;

  return (
    <div className="radar-painel">
      <Card titulo="Radar (Treinamento)">
        <ul className="radar-painel-status">
          <li className={painel.chave_configurada ? "ok" : "falta"}>
            Chave da API (RADAR_API_CHAVE): {painel.chave_configurada ? "configurada" : "não configurada — integração desligada"}
          </li>
          <li className={painel.segredo_configurado ? "ok" : "falta"}>
            Segredo do webhook (RADAR_WEBHOOK_SEGREDO): {painel.segredo_configurado ? "configurado" : "não configurado — o webhook responde 503"}
          </li>
        </ul>
        <div className="radar-painel-url">
          <span>URL do webhook (cadastrar no Radar):</span>
          <code>{painel.url_webhook}</code>
          <Botao tamanho="sm" onClick={() => copiar(painel.url_webhook)}>{copiado ? "Copiado" : "Copiar"}</Botao>
        </div>
        <p className="radar-painel-ultimo">
          {painel.ultimo_evento
            ? `Último evento recebido: evt_${painel.ultimo_evento.numero} (${painel.ultimo_evento.tipo}) em ${dataHoraBr(painel.ultimo_evento.recebido_em)}, via ${painel.ultimo_evento.origem === "webhook" ? "webhook" : "busca de eventos perdidos"}.`
            : "Nenhum evento recebido ainda."}
        </p>
      </Card>

      <Card titulo={`Eventos dos últimos ${painel.dias} dias`}>
        <Metricas colunas={4}>
          {STATUS.map(([chave, rotulo]) => (
            <Metrica key={chave} valor={painel.contagem[chave] ?? 0} rotulo={rotulo}
              tom={chave === "erro" && painel.contagem[chave] ? "ruim" : "neutro"} />
          ))}
        </Metricas>
        <div className="radar-painel-acoes">
          <Botao papel="primary" carregando={!!jobId} disabled={!painel.chave_configurada} onClick={buscar}>
            Buscar eventos perdidos
          </Botao>
          <span className="radar-painel-dica">O Radar guarda os eventos por 30 dias. Repetir não duplica nada.</span>
        </div>
        {mensagem ? <p role="status" className="radar-painel-mensagem">{mensagem}</p> : null}
      </Card>

      <Card titulo="IdCentral sem vínculo" contador={painel.sem_vinculo.length || null}>
        {painel.sem_vinculo.length ? (
          <>
            <p className="radar-painel-dica">
              O Radar mandou esses IdCentral, mas nenhum cliente nosso tem esse Código IdCentral. Nada é criado
              automaticamente: preencha o Código IdCentral no cadastro do cliente certo.
            </p>
            <Tabela linhas={painel.sem_vinculo} chave={(c) => String(c.radar_id)}
              ordem={ordemSemVinculo} aoOrdenar={setOrdemSemVinculo}
              colunas={[
                { id: "idcentral", rotulo: "IdCentral", valor: (c) => c.idcentral },
                { id: "nome", rotulo: "Nome no Radar", valor: (c) => c.nome },
              ]} />
          </>
        ) : <EstadoCard tipo="vazio" texto="Todos os IdCentral recebidos têm cliente." />}
      </Card>
    </div>
  );
}
