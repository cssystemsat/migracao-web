import { useEffect, useState } from "react";
import { mensagem, pedir } from "../dados";
import { BotaoCopiar } from "./BotaoCopiar";

// Integrações → API → Documentação. Estado e campos vêm de
// GET /api/admin/api-externa (só os NOMES dos sistemas com chave, nunca as chaves).
type InfoApi = { ligada: boolean; sistemas: string[]; base: string; campos: { campo: string; tipo: string; descricao: string }[] };

export const exemploCurl = (base: string, origem = window.location.origin) =>
  `curl -H "Authorization: Bearer <SUA_CHAVE>" \\\n  "${origem}${base}/clientes?fase=ongoing"`;

export function ApiDocumentacao() {
  const [info, setInfo] = useState<InfoApi | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let vivo = true;
    pedir<InfoApi>("/api/admin/api-externa")
      .then((d) => { if (vivo) setInfo(d); })
      .catch((e) => { if (vivo) setErro(`Não foi possível carregar: ${mensagem(e)}`); });
    return () => { vivo = false; };
  }, []);

  const base = info?.base || "/api/externa/v1";
  const curl = exemploCurl(base);
  return (
    <>
      <div className="ficha-painel api-externa-doc">
        <h3>API para outros sistemas</h3>
        <p className="placeholder">Somente leitura: outros sistemas internos consultam o cadastro de clientes com uma chave de acesso. As chaves são criadas e revogadas na aba Chaves.</p>
        <div className={`api-externa-status${info ? (info.ligada ? " ligada" : " desligada") : ""}`} role="status">
          {erro || (!info ? "Carregando…" : (
            <>
              <strong>{info.ligada ? "API ligada" : "API desligada"}</strong>
              <span>{info.ligada
                ? ` — sistemas com acesso: ${info.sistemas.join(", ")}.`
                : " — nenhuma chave ativa (nem na aba Chaves, nem na variável do Render). Toda chamada responde 503."}</span>
            </>
          ))}
        </div>
      </div>

      <div className="ficha-painel api-externa-doc">
        <h3>Endereços</h3>
        <p className="placeholder">Endereço base: <code>{base}</code> (precedido do domínio do sistema). Só o método GET; outros métodos respondem 405.</p>
        <table className="tabela-saida api-externa-tabela">
          <thead><tr><th>Rota</th><th>O que devolve</th></tr></thead>
          <tbody>
            <tr><td><code>GET /api/externa/v1/clientes</code></td><td>Clientes ativos (sem churn), por nome. Resposta: <code>{'{"ok": true, "total": N, "clientes": [...]}'}</code>.</td></tr>
            <tr><td><code>GET /api/externa/v1/clientes?fase=ongoing</code></td><td>Filtra pela fase atual: <code>implantacao</code> | <code>onboarding</code> | <code>ongoing</code>. Outro valor dá 400.</td></tr>
            <tr><td><code>GET /api/externa/v1/clientes?incluir_churn=1</code></td><td>Inclui os clientes cancelados (<code>em_churn: true</code>). Pode ser combinado com <code>fase</code>.</td></tr>
            <tr><td><code>GET /api/externa/v1/clientes/&lt;idcentral&gt;</code></td><td>Um cliente pelo ID Central. Resposta: <code>{'{"ok": true, "cliente": {...}}'}</code>. Encontra também cliente cancelado, mesmo sem <code>incluir_churn</code> (vem com <code>em_churn: true</code>).</td></tr>
          </tbody>
        </table>
      </div>

      <div className="ficha-painel api-externa-doc">
        <h3>Autenticação</h3>
        <p className="placeholder">Mande a chave em um destes cabeçalhos:</p>
        <pre className="api-externa-codigo">{"Authorization: Bearer <chave>\n  X-API-Key: <chave>"}</pre>
        <p className="api-externa-aviso"><strong>A chamada deve partir do servidor do outro sistema, nunca do navegador.</strong> Chamada feita pelo navegador (JavaScript na página) deixa a chave visível para qualquer pessoa que abra as ferramentas de desenvolvedor.</p>
      </div>

      <div className="ficha-painel api-externa-doc">
        <h3>Exemplo</h3>
        <div className="api-externa-exemplo">
          <pre className="api-externa-codigo">{curl}</pre>
          <BotaoCopiar texto={curl} />
        </div>
      </div>

      <div className="ficha-painel api-externa-doc">
        <h3>Campos devolvidos</h3>
        <p className="placeholder">Cada cliente vem com estes campos. A lista é lida do próprio código da API, então está sempre atualizada.</p>
        <table className="tabela-saida api-externa-tabela">
          <thead><tr><th>Campo</th><th>Tipo</th><th>Descrição</th></tr></thead>
          <tbody>
            {(info?.campos ?? []).map((c) => (
              <tr key={c.campo}><td><code>{c.campo}</code></td><td>{c.tipo}</td><td>{c.descricao}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="placeholder">Ficam fora de propósito: valores financeiros, contato do decisor, dados crus da planilha de CS e marcos.</p>
      </div>

      <div className="ficha-painel api-externa-doc">
        <h3>Erros</h3>
        <table className="tabela-saida api-externa-tabela">
          <thead><tr><th>Código</th><th>Significado</th></tr></thead>
          <tbody>
            <tr><td><code>400</code></td><td>Filtro inválido (ex.: <code>fase</code> diferente de implantacao, onboarding ou ongoing).</td></tr>
            <tr><td><code>401</code></td><td>Chave ausente ou inválida.</td></tr>
            <tr><td><code>404</code></td><td>Nenhum cliente com esse ID Central (ou rota inexistente).</td></tr>
            <tr><td><code>405</code></td><td>Método diferente de GET — a API é só de leitura.</td></tr>
            <tr><td><code>503</code></td><td>API desligada: nenhuma chave ativa (nem na aba Chaves, nem na variável do Render).</td></tr>
          </tbody>
        </table>
        <p className="placeholder">Em todo erro a resposta é <code>{'{"ok": false, "error": "mensagem"}'}</code>.</p>
      </div>

      <div className="ficha-painel api-externa-doc">
        <h3>Dar ou cortar acesso</h3>
        <ol className="api-externa-passos">
          <li>Na aba <strong>Chaves</strong>, clique em "Criar chave" e informe o nome do sistema (uma chave ativa por sistema; o nome aparece no log de cada chamada). A chave aparece uma única vez: copie na hora.</li>
          <li>Mande a chave ao responsável pelo outro sistema por um canal privado — nunca em grupo, e-mail aberto ou planilha.</li>
          <li>Para cortar o acesso, clique em "Revogar" na chave. Vale na hora, sem reiniciar o servidor. Sem nenhuma chave ativa, a API fica desligada (503).</li>
          <li>Transição: chaves antigas da variável <code>API_EXTERNA_CHAVES</code> do Render (<code>nome:chave,nome2:chave2</code>) continuam valendo até serem tiradas de lá. Para trocar uma delas, crie a chave nova na aba Chaves, passe ao sistema e só então tire o par da variável.</li>
        </ol>
      </div>

      <div className="ficha-painel api-externa-doc">
        <h3>Pedir um campo novo</h3>
        <p className="placeholder">Peça à administração do sistema informando o campo, para que o outro sistema precisa dele e quem vai consumi-lo. Campo novo é só acrescentado, sem quebrar quem já usa; renomear ou remover um campo exige uma versão nova (<code>/v2</code>).</p>
      </div>
    </>
  );
}
