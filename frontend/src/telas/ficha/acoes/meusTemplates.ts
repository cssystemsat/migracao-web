import { useCallback, useEffect, useState } from "react";
import { api } from "../../../api";
import type { CorpoTemplate, MeuTemplate } from "./mensagens";

// Templates pessoais: busca, gravação e exclusão (/api/mensagem-templates). O
// servidor só devolve e altera os do usuário logado.

const URL_TEMPLATES = "/api/mensagem-templates";
type Resposta = { ok: boolean; error?: string; templates?: MeuTemplate[] };

async function pedir(url: string, init?: RequestInit) {
  const r = await api<Resposta>(url, init);
  if (!r.ok) throw new Error(r.error || "Não foi possível concluir. Tente novamente.");
  return r;
}

export const textoErro = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const salvarTemplate = (dados: CorpoTemplate, id?: number) => pedir(id ? `${URL_TEMPLATES}/${id}` : URL_TEMPLATES, {
  method: id ? "PUT" : "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(dados),
});
export const excluirTemplate = (id: number) => pedir(`${URL_TEMPLATES}/${id}`, { method: "DELETE" });

// lista null = carregando. `ativo` false (perfil de visualização) não busca.
export function useMeusTemplates(ativo: boolean) {
  const [lista, setLista] = useState<MeuTemplate[] | null>(null);
  const [erro, setErro] = useState("");
  const recarregar = useCallback(async () => {
    setErro("");
    try {
      const { templates = [] } = await pedir(URL_TEMPLATES);
      setLista(templates.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" })));
    } catch (e) {
      setErro(textoErro(e));
    }
  }, []);
  useEffect(() => { if (ativo) void recarregar(); }, [ativo, recarregar]);
  return { lista, erro, recarregar };
}
