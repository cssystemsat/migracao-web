import { useState } from "react";
import { Botao } from "../../../componentes/Botao";
import { api } from "../../../api";
import { irParaConfig, mensagem, numeroBr } from "../dados";

// Integrações → URs: importa a planilha de log de URs. Roda em segundo plano
// no servidor; a tela consulta o andamento a cada 3 s.
type Job = {
  ok: boolean; error?: string; status?: "rodando" | "concluido" | "erro" | "interrompido";
  resumo?: { comunicacao: { gravadas: number }; base: { gravadas: number }; sem_cliente: string[] };
};

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export function Urs({ intervaloMs = 3000 }: { intervaloMs?: number }) {
  const [rodando, setRodando] = useState(false);
  const [resumo, setResumo] = useState<{ texto: string; semCliente?: number } | null>(null);

  const importar = async () => {
    setRodando(true);
    setResumo({ texto: "Importando... (a primeira vez traz o histórico inteiro e pode levar alguns minutos)" });
    try {
      const inicio = await api<{ ok: boolean; error?: string; job_id?: string }>("/api/admin/urs/importar", { method: "POST" });
      if (!inicio.ok) { setResumo({ texto: `Erro: ${inicio.error || "falha desconhecida"}` }); return; }
      let data: Job;
      for (;;) {
        await esperar(intervaloMs);
        try {
          data = await api<Job>(`/api/admin/urs/importar/${inicio.job_id}`);
        } catch {
          continue; // oscilação de rede: tenta de novo na próxima volta
        }
        if (!data.ok || data.status !== "rodando") break;
      }
      // "erro" ou "interrompido" (o servidor reiniciou durante a importação).
      if (!data.ok || data.status !== "concluido" || !data.resumo) {
        setResumo({ texto: `${data.status === "interrompido" ? "Interrompido" : "Erro"}: ${data.error || "falha desconhecida"}` });
        return;
      }
      const { comunicacao, base, sem_cliente: semCliente } = data.resumo;
      setResumo({
        texto: `Importação concluída: ${numeroBr(comunicacao.gravadas)} linha(s) de comunicação e ${numeroBr(base.gravadas)} de tamanho da base gravadas.`,
        semCliente: semCliente.length,
      });
    } catch (e) {
      setResumo({ texto: `Erro: ${mensagem(e)}` });
    } finally {
      setRodando(false);
    }
  };

  return (
    <div className="ficha-painel urs-config">
      <h3>URs (planilha de log de URs)</h3>
      <p className="placeholder">Importa as abas "atualizados" e "D". A primeira importação traz o histórico inteiro; as seguintes, só as datas novas. Rodar de novo não duplica.</p>
      <div className="botoes botoes-linha">
        <Botao papel="primary" onClick={importar} disabled={rodando}>Importar URs</Botao>
      </div>
      {resumo ? (
        <div className="urs-resumo" role="status">
          <p>{resumo.texto}</p>
          {resumo.semCliente ? (
            <p className="urs-resumo-aviso">
              {resumo.semCliente} base(s) SSX sem cliente vinculado.{" "}
              <a href="/configuracoes/integracoes/bases-sem-cliente"
                onClick={(e) => { e.preventDefault(); irParaConfig("integracoes", "bases-sem-cliente"); }}>Ver lista</a>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
