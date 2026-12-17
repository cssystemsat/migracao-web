import { useEffect, useState } from "react";
import { Botao } from "../../componentes/Botao";
import { json, mensagem, pedir } from "./dados";

// Formulário de números de Configurações (Contatos ativos e Health Score):
// carrega {config} da rota, mostra os campos (soltos ou em grupos) e salva
// tudo com PUT na mesma rota; a resposta do servidor substitui os valores.

export type CampoNumerico = { chave: string; rotulo: string; ajuda: string; obrigatorio: boolean; max?: number };
export type GrupoNumerico = { titulo?: string; campos: CampoNumerico[] };
type Valores = Record<string, string>;

const paraTexto = (config: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(config).map(([k, v]) => [k, v === null || v === undefined ? "" : String(v)]));

function Campo({ campo, valor, passo, aoMudar }: { campo: CampoNumerico; valor: string; passo: string; aoMudar: (v: string) => void }) {
  return (
    <label className="config-contatos-campo">
      <span className="config-contatos-rotulo">{campo.rotulo}</span>
      <input type="number" min={0} step={passo} max={campo.max} name={campo.chave} required={campo.obrigatorio}
        value={valor} onChange={(e) => aoMudar(e.target.value)} />
      <small>{campo.ajuda}</small>
    </label>
  );
}

// Grupos com título viram fieldsets dentro de .config-health-form; sem
// título, os campos vão direto na grade .config-contatos-form.
export function FormularioNumerico({ url, grupos, passo = "1" }: { url: string; grupos: GrupoNumerico[]; passo?: string }) {
  const [valores, setValores] = useState<Valores | null>(null);
  const [status, setStatus] = useState("Carregando…");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    pedir<{ config: Record<string, unknown> }>(url)
      .then((d) => { if (vivo) { setValores(paraTexto(d.config)); setStatus(""); } })
      .catch((e) => { if (vivo) setStatus(mensagem(e)); });
    return () => { vivo = false; };
  }, [url]);

  const salvar = async () => {
    if (!valores) return;
    const corpo = Object.fromEntries(grupos.flatMap((g) => g.campos).map((c) => [c.chave, valores[c.chave] ?? ""]));
    setStatus("Salvando…");
    setSalvando(true);
    try {
      const d = await pedir<{ config: Record<string, unknown> }>(url, json("PUT", corpo), "Falha ao salvar.");
      setValores(paraTexto(d.config));
      setStatus("Salvo.");
    } catch (e) {
      setStatus(mensagem(e));
    } finally {
      setSalvando(false);
    }
  };

  const mudar = (chave: string) => (v: string) => setValores((atual) => ({ ...atual, [chave]: v }));
  const campos = (g: GrupoNumerico) => g.campos.map((c) => (
    <Campo key={c.chave} campo={c} valor={valores?.[c.chave] ?? ""} passo={passo} aoMudar={mudar(c.chave)} />
  ));

  return (
    <>
      {valores && grupos.some((g) => g.titulo) ? (
        <div className="config-health-form">
          {grupos.map((g, i) => (
            <fieldset key={i} className="config-health-grupo">
              <legend>{g.titulo}</legend>
              <div className="config-contatos-form">{campos(g)}</div>
            </fieldset>
          ))}
        </div>
      ) : null}
      {valores && !grupos.some((g) => g.titulo) ? <div className="config-contatos-form">{grupos.map(campos)}</div> : null}
      <div className="botoes botoes-linha">
        <Botao papel="primary" onClick={salvar} disabled={!valores || salvando}>Salvar</Botao>
        <span className="placeholder" role="status">{status}</span>
      </div>
    </>
  );
}
