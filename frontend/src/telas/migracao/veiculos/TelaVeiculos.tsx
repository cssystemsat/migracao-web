import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../../../api";
import { abrirAvulso } from "../../../ilhas";
import { CabecalhoOrdenavel } from "../../../componentes/CabecalhoOrdenavel";
import { tornarColunasRedimensionaveis } from "../../../componentes/tabela/colunasRedimensionaveis";
import {
  CHAVE_LARGURAS, CLASSE_STATUS, classeChip, COLUNAS, comLinha, CONSULTA_INICIAL, ehNova, enviarComando, esperarJob,
  filtrarNovas, linhaEmBranco, parametrosConsulta, POR_PAGINA, resolverComandoModelo, RESUMO_VAZIO, STATUS_VEICULO,
  type CampoTexto, type Consulta, type Linha, type Modelo, type Resumo, type Veiculo,
} from "./dadosVeiculos";

// Tela de veículos de uma migração, em tela cheia (antes o overlay
// "veiculos-migracao" + static/js/migracao.js). Edição estilo planilha:
// cada campo grava ao sair da célula (PUT); Cliente + Veículo formam a
// identidade da linha e gravam juntos (POST .../veiculos/item, que cria ou
// renomeia). Linhas novas ficam só na tela até ganharem Cliente e Veículo.
// Também envia o comando por SMS (uma linha ou as marcadas) e verifica na
// SSX quem já comunicou depois da migração.
//
// `somenteLeitura`: migração encerrada, aberta pelo Histórico da Ficha. Sem
// ações, sem linhas em branco e sem edição (o servidor também recusa).

export type PropsTelaVeiculos = {
  clienteId: number;
  migracaoId: number;
  titulo: string;
  somenteLeitura?: boolean;
};

type RespostaLista = { ok: boolean; error?: string; veiculos: Veiculo[]; total: number; resumo?: Resumo };
type Gravado = Partial<Veiculo>;

type AcoesLinha = {
  alterar: (chave: string, parcial: Partial<Linha>) => void;
  salvarCampos: (chave: string, campos: Partial<Record<CampoTexto | "status", string>>, rotulo: string) => Promise<Gravado | null>;
  salvarIdentidade: (chave: string) => Promise<boolean>;
  excluir: (chave: string) => Promise<void>;
  adicionar: () => void;
  marcar: (chave: string, marcado: boolean) => void;
  statusMudou: () => void;
};

const ROTULO_CAMPO: Record<CampoTexto, string> = {
  cliente: "Cliente", veiculo: "Veículo", equipamento: "Equipamento", id_equipamento: "ID do equipamento", apn: "APN",
  ls_apn: "L/S apn", numero_linha: "Número da linha", comando: "comando", ultima_comunicacao: "Última comunicação",
};

const LinhaVeiculo = memo(function LinhaVeiculo({ linha, selecionada, modelos, somenteLeitura, contagem, dicaSsx, acoes }: {
  linha: Linha;
  selecionada: boolean;
  modelos: Modelo[];
  somenteLeitura: boolean;
  contagem: string;
  dicaSsx?: string;
  acoes: AcoesLinha;
}) {
  // Último valor gravado de cada campo: sair da célula sem mudar não grava.
  const salvo = useRef<Partial<Linha>>({ ...linha });
  const [enviando, setEnviando] = useState(false);
  const [dicaEnvio, setDicaEnvio] = useState("Enviar comando para essa linha");
  const nova = ehNova(linha);
  const { chave } = linha;

  const lembrar = (g: Gravado | null) => { if (g) Object.assign(salvo.current, g); };

  const sairDoCampo = async (campo: CampoTexto) => {
    if (somenteLeitura || nova || linha[campo] === salvo.current[campo]) return;
    lembrar(await acoes.salvarCampos(chave, { [campo]: linha[campo] }, ROTULO_CAMPO[campo]));
  };

  const sairDaIdentidade = async (campo: "cliente" | "veiculo") => {
    if (somenteLeitura || linha[campo] === salvo.current[campo]) return;
    if (!linha.cliente.trim() || !linha.veiculo.trim()) return;
    if (await acoes.salvarIdentidade(chave)) {
      salvo.current = { ...salvo.current, cliente: linha.cliente.trim(), veiculo: linha.veiculo.trim() };
    }
  };

  const campoTexto = (campo: CampoTexto, placeholder?: string) => (
    <input type="text" className="veiculo-comando-input" data-campo={campo} placeholder={placeholder}
      aria-label={ROTULO_CAMPO[campo]} value={linha[campo]} readOnly={somenteLeitura}
      onChange={(e) => acoes.alterar(chave, { [campo]: e.target.value })}
      onBlur={() => (campo === "cliente" || campo === "veiculo" ? sairDaIdentidade(campo) : sairDoCampo(campo))} />
  );

  // Escolher o modelo preenche o comando (template com a porta) e grava os dois.
  const escolherModelo = async (valor: string) => {
    const modelo = modelos.find((m) => m.modelo === valor);
    const campos: Partial<Record<CampoTexto, string>> = { equipamento: valor };
    if (modelo) campos.comando = resolverComandoModelo(modelo.comando_template, modelo.porta);
    acoes.alterar(chave, campos);
    if (nova || valor === salvo.current.equipamento) return;
    lembrar(await acoes.salvarCampos(chave, campos, "Equipamento"));
  };

  const mudarStatus = async (status: string) => {
    acoes.alterar(chave, { status });
    const g = await acoes.salvarCampos(chave, { status }, "status");
    if (g) acoes.statusMudou();
    else acoes.alterar(chave, { status: String(salvo.current.status || "Aguardando") });
  };

  const enviar = async () => {
    setEnviando(true);
    const r = await enviarComando(linha.numero_linha, linha.comando);
    setEnviando(false);
    if (r.ok) {
      setDicaEnvio(`Última resposta: ${r.resposta}`);
      alert(`Comando enviado para ${linha.numero_linha}.\n\nResposta da SMS Market: ${r.resposta}`);
    } else {
      setDicaEnvio(r.error);
      alert(`Falha ao enviar comando para ${linha.numero_linha || "(sem número)"}.\n\nErro: ${r.error}`);
    }
  };

  const excluir = () => {
    if (!confirm(`Excluir o veículo "${linha.veiculo || "(sem placa)"}"? Essa ação não pode ser desfeita.`)) return;
    acoes.excluir(chave);
  };

  const modeloForaDaLista = linha.equipamento && !modelos.some((m) => m.modelo === linha.equipamento);
  const naoCadastradoSsx = !linha.cliente_ssx && !!linha.id_equipamento;

  return (
    <tr className={CLASSE_STATUS[linha.status] || ""} data-veiculo-id={linha.id}>
      <td>
        <input type="checkbox" className="veiculo-checkbox" aria-label={`Selecionar ${linha.veiculo || "linha"}`}
          checked={selecionada} disabled={somenteLeitura} onChange={(e) => acoes.marcar(chave, e.target.checked)} />
      </td>
      <td>
        <select className="veiculo-status-select" aria-label="Status" value={linha.status} disabled={nova || somenteLeitura}
          title={nova ? "Preencha Cliente e Veículo primeiro" : ""} onChange={(e) => mudarStatus(e.target.value)}>
          {STATUS_VEICULO.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </td>
      <td>
        {/* Marco "já comunicou pela primeira vez depois da migração": só vira
            true e nunca volta (persistido; ver "Verificar comunicação"). */}
        {linha.migracao_confirmada_ssx
          ? <span className="badge-migracao-confirmada" title={linha.migracao_confirmada_em ? `Comunicou em ${linha.migracao_confirmada_em}` : ""}>Confirmada</span>
          : <span className="badge-migracao-nao-confirmada" title={dicaSsx ? `Status na SSX agora: ${dicaSsx}` : undefined}>Ainda não confirmada</span>}
      </td>
      {/* O cliente da SSX pode divergir do "Cliente" (texto livre do titular):
          aparece só como dica, ou um aviso quando o rastreador nem existe lá. */}
      <td title={linha.cliente_ssx && linha.cliente_ssx !== linha.cliente ? `Cliente na SSX: ${linha.cliente_ssx}` : undefined}>
        {campoTexto("cliente")}
        <span className="veiculo-contagem-cliente">{contagem}</span>
        {naoCadastradoSsx && (
          <span className="badge-veiculo-nao-cadastrado" title={`Nenhum rastreador com o código "${linha.id_equipamento}" foi encontrado na SSX.`}>
            não cadastrado na SSX
          </span>
        )}
      </td>
      <td>{campoTexto("veiculo")}</td>
      <td>
        {modelos.length > 0 ? (
          <select className="veiculo-comando-input" data-campo="equipamento" aria-label="Equipamento" value={linha.equipamento}
            disabled={somenteLeitura} onChange={(e) => escolherModelo(e.target.value)}>
            <option value="">Selecione o modelo...</option>
            {modelos.map((m) => <option key={m.modelo} value={m.modelo}>{m.modelo}</option>)}
            {modeloForaDaLista && <option value={linha.equipamento}>{linha.equipamento}</option>}
          </select>
        ) : campoTexto("equipamento", "Equipamento")}
      </td>
      <td>{campoTexto("id_equipamento", "ID do equipamento")}</td>
      <td>{campoTexto("apn", "APN")}</td>
      <td>{campoTexto("ls_apn", "L/S apn")}</td>
      <td>{campoTexto("numero_linha", "Número da linha")}</td>
      <td>
        <textarea className="veiculo-comando-input veiculo-comando-textarea" data-campo="comando" rows={2} aria-label="Comando"
          placeholder="Digite o(s) comando(s)..." value={linha.comando} readOnly={somenteLeitura}
          onChange={(e) => acoes.alterar(chave, { comando: e.target.value })} onBlur={() => sairDoCampo("comando")} />
      </td>
      <td>{campoTexto("ultima_comunicacao", "Última comunicação")}</td>
      <td className="acoes-credencial">
        <button type="button" className="btn-enviar-icone" title={dicaEnvio} aria-label="Enviar comando"
          disabled={enviando || somenteLeitura} onClick={enviar}>{enviando ? "..." : "➤"}</button>
        <button type="button" className="btn-danger-outline btn-icon btn-sm btn-excluir-linha" title="Excluir esse veículo"
          aria-label="Excluir veículo" disabled={somenteLeitura} onClick={excluir}>🗑</button>
        <button type="button" className="btn-add-icon btn-icon btn-sm btn-adicionar-linha" title="Adicionar nova linha"
          aria-label="Adicionar linha" disabled={somenteLeitura} onClick={acoes.adicionar}>+</button>
      </td>
    </tr>
  );
});

export function TelaVeiculos({ clienteId, migracaoId, titulo, somenteLeitura = false, aoFechar }: PropsTelaVeiculos & { aoFechar: () => void }) {
  const base = `/api/clientes/${clienteId}/migracoes/${migracaoId}`;
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [novas, setNovas] = useState<Linha[]>([]);
  const [total, setTotal] = useState(0);
  const [resumo, setResumo] = useState<Resumo>(RESUMO_VAZIO);
  const [consulta, setConsulta] = useState<Consulta>(CONSULTA_INICIAL);
  const [busca, setBusca] = useState("");
  const [colunas, setColunas] = useState<Record<string, string>>(CONSULTA_INICIAL.colunas);
  const [carga, setCarga] = useState<"carregando" | "pronto" | { erro: string }>("carregando");
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [aviso, setAviso] = useState("");
  const [verificando, setVerificando] = useState(false);
  const [enviandoLote, setEnviandoLote] = useState(false);
  const [statusSsx, setStatusSsx] = useState<Record<string, string>>({});
  const tabelaRef = useRef<HTMLDivElement>(null);

  // Estado atual para as ações assíncronas e as linhas (callbacks estáveis).
  const atual = useRef({ linhas, novas, consulta });
  atual.current = { linhas, novas, consulta };
  const pedido = useRef(0);
  const primeiraCarga = useRef(true);

  const carregar = useCallback(async (permitirBranco: boolean) => {
    const n = ++pedido.current;
    try {
      const data = await api<RespostaLista>(`${base}/veiculos?${parametrosConsulta(atual.current.consulta)}`);
      if (n !== pedido.current) return;
      if (!data.ok) {
        setCarga({ erro: data.error || "falha desconhecida" });
        alert(`Erro ao carregar veículos: ${data.error || "falha desconhecida"}`);
        return;
      }
      // Linhas em branco só na abertura de uma migração sem nenhum veículo;
      // depois disso, vazio é vazio (nunca troca o que foi digitado por branco).
      if (data.total === 0 && permitirBranco) {
        setLinhas([]);
        setNovas(Array.from({ length: 10 }, linhaEmBranco));
        setTotal(0);
        setResumo(RESUMO_VAZIO);
      } else {
        setLinhas(data.veiculos.map((v) => comLinha(v)));
        setTotal(data.total);
        setResumo(data.resumo || RESUMO_VAZIO);
      }
      setSelecionados(new Set());
      setCarga("pronto");
    } catch (err) {
      if (n !== pedido.current) return;
      setCarga({ erro: String(err instanceof Error ? err.message : err) });
      alert(`Erro ao carregar veículos: ${String(err)}`);
    }
  }, [base]);

  useEffect(() => {
    api<{ ok: boolean; modelos?: Modelo[] }>(`${base}/modelos`)
      .then((d) => setModelos(d.ok ? d.modelos || [] : []))
      .catch(() => setModelos([]));
  }, [base]);

  useEffect(() => {
    if (modelos === null) return;
    const branco = primeiraCarga.current && !somenteLeitura;
    primeiraCarga.current = false;
    carregar(branco);
  }, [modelos, consulta, carregar, somenteLeitura]);

  // Busca geral e filtros de coluna filtram no servidor: espera parar de digitar.
  useEffect(() => {
    if (busca === atual.current.consulta.busca) return;
    const t = setTimeout(() => setConsulta((c) => ({ ...c, busca, pagina: 0 })), 350);
    return () => clearTimeout(t);
  }, [busca]);
  useEffect(() => {
    if (colunas === atual.current.consulta.colunas) return;
    const t = setTimeout(() => setConsulta((c) => ({ ...c, colunas, pagina: 0 })), 350);
    return () => clearTimeout(t);
  }, [colunas]);

  // Chips e "migrado/total" por cliente: contagem da migração inteira, no servidor.
  const atualizarResumo = useCallback(async () => {
    try {
      const data = await api<RespostaLista>(`${base}/veiculos?pagina=0&tamanho=1`);
      if (data.ok) {
        setResumo(data.resumo || RESUMO_VAZIO);
        setTotal(data.total);
      }
    } catch {
      // Só um detalhe visual: não interrompe a edição.
    }
  }, [base]);

  const acoes = useMemo<AcoesLinha>(() => {
    const trocar = (chave: string, f: (l: Linha) => Linha) => {
      setLinhas((ls) => ls.map((l) => (l.chave === chave ? f(l) : l)));
      setNovas((ls) => ls.map((l) => (l.chave === chave ? f(l) : l)));
    };
    const achar = (chave: string) => [...atual.current.linhas, ...atual.current.novas].find((l) => l.chave === chave);
    return {
      alterar: (chave, parcial) => trocar(chave, (l) => ({ ...l, ...parcial })),

      salvarCampos: async (chave, campos, rotulo) => {
        const linha = achar(chave);
        if (!linha || ehNova(linha)) return null;
        try {
          const data = await api<Veiculo & { ok: boolean; error?: string }>(`${base}/veiculos/${linha.id}`, {
            method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(campos),
          });
          if (!data.ok) {
            alert(`Erro ao salvar ${rotulo}: ${data.error || "falha desconhecida"}`);
            return null;
          }
          const gravado: Gravado = {};
          (Object.keys(campos) as (keyof typeof campos)[]).forEach((c) => { gravado[c] = data[c] ?? campos[c]; });
          if (data.status) gravado.status = data.status;
          trocar(chave, (l) => ({ ...l, ...gravado }));
          if (data.status) atualizarResumo();
          return gravado;
        } catch (err) {
          alert(`Erro ao salvar ${rotulo}: ${String(err)}`);
          return null;
        }
      },

      salvarIdentidade: async (chave) => {
        const linha = achar(chave);
        if (!linha) return false;
        const item: Record<string, string | number> = { id: linha.id };
        (["cliente", "veiculo", "equipamento", "id_equipamento", "apn", "ls_apn", "numero_linha", "ultima_comunicacao"] as CampoTexto[])
          .forEach((c) => { item[c] = linha[c].trim(); });
        item.comando = linha.comando;
        try {
          const data = await api<{ ok: boolean; error?: string; veiculo: Veiculo }>(`${base}/veiculos/item`, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item),
          });
          if (!data.ok) {
            alert(`Erro ao salvar veículo: ${data.error || "falha desconhecida"}`);
            return false;
          }
          const gravada = comLinha(data.veiculo, chave);
          if (atual.current.linhas.some((l) => l.chave === chave)) {
            setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...gravada } : l)));
          } else {
            // Linha nova ganhou id: passa a viver junto da página carregada.
            setNovas((ls) => ls.filter((l) => l.chave !== chave));
            setLinhas((ls) => [...ls, gravada]);
          }
          atualizarResumo();
          return true;
        } catch (err) {
          alert(`Erro ao salvar veículo: ${String(err)}`);
          return false;
        }
      },

      excluir: async (chave) => {
        const linha = achar(chave);
        if (!linha) return;
        const nova = ehNova(linha);
        if (!nova) {
          try {
            const data = await api<{ ok: boolean; error?: string }>(`${base}/veiculos/${linha.id}`, { method: "DELETE" });
            if (!data.ok) { alert(`Erro ao excluir: ${data.error || "falha desconhecida"}`); return; }
          } catch (err) {
            alert(`Erro ao excluir: ${String(err)}`);
            return;
          }
        }
        setSelecionados((s) => { const n = new Set(s); n.delete(chave); return n; });
        if (nova) {
          setNovas((ls) => ls.filter((l) => l.chave !== chave));
        } else {
          setLinhas((ls) => ls.filter((l) => l.chave !== chave));
          setTotal((t) => Math.max(0, t - 1));
          atualizarResumo();
        }
      },

      // Linhas novas aparecem junto da página 1.
      adicionar: () => {
        setNovas((ls) => [...ls, linhaEmBranco()]);
        if (atual.current.consulta.pagina !== 0) setConsulta((c) => ({ ...c, pagina: 0 }));
      },

      marcar: (chave, marcado) => setSelecionados((s) => {
        const n = new Set(s);
        if (marcado) n.add(chave); else n.delete(chave);
        return n;
      }),

      // Com um filtro de status ativo, a linha pode sair da página: busca de novo.
      statusMudou: () => setConsulta((c) => ({ ...c, pagina: 0 })),
    };
  }, [base, atualizarResumo]);

  const novasVisiveis = consulta.pagina === 0 ? filtrarNovas(novas, consulta) : [];
  const visiveis = [...linhas, ...novasVisiveis];
  const todosMarcados = visiveis.length > 0 && visiveis.every((l) => selecionados.has(l.chave));

  // Seleção em massa vale para a página carregada (a lista é paginada no servidor).
  const selecionarTodos = () => {
    if (!visiveis.length) return;
    setSelecionados((s) => {
      const n = new Set(s);
      visiveis.forEach((l) => (todosMarcados ? n.delete(l.chave) : n.add(l.chave)));
      return n;
    });
  };

  const enviarSelecionados = async () => {
    const marcados = linhas.filter((l) => selecionados.has(l.chave));
    if (!marcados.length) { alert("Marque ao menos um veículo pra enviar."); return; }
    setEnviandoLote(true);
    let sucessos = 0;
    let erros = 0;
    const detalhes: string[] = [];
    for (let i = 0; i < marcados.length; i++) {
      const v = marcados[i];
      setAviso(`Enviando ${i + 1} de ${marcados.length}...`);
      const r = await enviarComando(v.numero_linha, v.comando);
      const numero = v.numero_linha || "(sem número)";
      if (r.ok) sucessos++; else erros++;
      if (detalhes.length < 100) detalhes.push(r.ok ? `✔ ${numero}: ${r.resposta}` : `✘ ${numero}: ${r.error}`);
    }
    setAviso(`Concluído! Sucessos: ${sucessos} | Erros: ${erros}`);
    setEnviandoLote(false);
    const omitidos = marcados.length - detalhes.length;
    alert(`Envio em lote concluído.\nSucessos: ${sucessos} | Erros: ${erros}\n\n${detalhes.join("\n")}${omitidos > 0 ? `\n\nMais ${omitidos} detalhes omitidos.` : ""}`);
  };

  // Grava no banco o marco "comunicou depois da migração" de quem já
  // comunicou na SSX; o status do momento vira dica de quem ainda não.
  const verificarComunicacao = async () => {
    setVerificando(true);
    setAviso("Consultando SSX; clientes grandes podem levar alguns minutos...");
    try {
      const inicio = await api<{ ok: boolean; error?: string; job_id: string }>(`${base}/veiculos/verificar-comunicacao`, { method: "POST" });
      if (!inicio.ok) throw new Error(inicio.error || "falha ao iniciar verificação");
      const job = await esperarJob(`${base}/veiculos/verificar-comunicacao/status/${inicio.job_id}`);
      // "erro" ou "interrompido" (o servidor reiniciou durante a verificação).
      if (job.status !== "concluido") throw new Error(job.erro || "falha desconhecida");
      await carregar(true);
      setStatusSsx(job.status_por_veiculo || {});
    } catch (err) {
      alert(`Erro ao verificar comunicação: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setVerificando(false);
      setAviso("");
    }
  };

  const mudarConsulta = (parcial: Partial<Consulta>) => setConsulta((c) => ({ ...c, pagina: 0, ...parcial }));
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const primeiro = total === 0 ? 0 : consulta.pagina * POR_PAGINA + 1;
  const ultimo = Math.min((consulta.pagina + 1) * POR_PAGINA, total);
  const semNada = total === 0 && novas.length === 0 && !consulta.busca && !consulta.status && !Object.keys(consulta.colunas).length;
  const porCliente = resumo.por_cliente || {};

  // Larguras das colunas por arrasto (mesma chave de antes); roda a cada
  // renderização para alcançar as linhas novas.
  useLayoutEffect(() => {
    const tabela = tabelaRef.current?.querySelector<HTMLTableElement>("table");
    if (tabela) tornarColunasRedimensionaveis(tabela, CHAVE_LARGURAS);
  });

  const chips: [string, string, number][] = [
    ["", "Todos", resumo.total || 0],
    ...STATUS_VEICULO.map((s): [string, string, number] => [s, s, resumo.por_status?.[s] || 0]),
  ];

  return (
    <div className="overlay overlay-fullscreen">
      <div className="modal modal-fullscreen" role="dialog" aria-modal="true" aria-labelledby="veiculos-migracao-titulo">
        <div className="modal-header">
          <h3 id="veiculos-migracao-titulo">
            Veículos — {titulo}
            {somenteLeitura && <span className="veiculos-titulo-aviso"> — somente leitura (migração encerrada)</span>}
          </h3>
          <div className="modal-header-acoes">
            <span className="veiculos-migracao-envio-status" aria-live="polite">{aviso}</span>
            {!somenteLeitura && (
              <>
                <button type="button" className="btn-secondary" disabled={verificando} onClick={verificarComunicacao}>Verificar comunicação</button>
                <button type="button" className="btn-secondary" onClick={selecionarTodos}>{todosMarcados ? "Desmarcar todos" : "Selecionar todos"}</button>
                <button type="button" className="btn-primary" disabled={enviandoLote} onClick={enviarSelecionados}>Enviar</button>
              </>
            )}
            <button type="button" className="btn-secondary" onClick={aoFechar}>Fechar</button>
          </div>
        </div>
        <div className="modal-body">
          <div className="veiculos-migracao-filtros filtros">
            <label className="filtro filtro-busca filtro-busca-larga">
              <span className="filtro-rotulo">Buscar</span>
              <input type="search" placeholder="Cliente, veículo ou equipamento..." value={busca} onChange={(e) => setBusca(e.target.value)} />
            </label>
            <div className="filtro">
              <span className="filtro-rotulo">Status</span>
              <div className="veiculos-migracao-chips filtro-chips">
                {chips.map(([valor, rotulo, qtd]) => (
                  <button key={rotulo} type="button" aria-pressed={consulta.status === valor}
                    className={["veiculo-chip-status filtro-chip", valor && classeChip(valor), consulta.status === valor && "ativo"].filter(Boolean).join(" ")}
                    onClick={() => mudarConsulta({ status: consulta.status === valor ? "" : valor })}>
                    {`${rotulo} (${qtd})`}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="veiculos-migracao-corpo" ref={tabelaRef}>
            {carga === "carregando" ? <p className="placeholder">Carregando...</p>
              : typeof carga === "object" && !linhas.length ? (
                <>
                  <p className="placeholder">Não foi possível carregar os veículos: {carga.erro}</p>
                  <button type="button" className="btn-secondary" onClick={() => carregar(!somenteLeitura)}>Tentar novamente</button>
                </>
              ) : semNada ? <p className="placeholder">Nenhum veículo cadastrado para esse cliente ainda.</p> : (
                <>
                  <table className="tabela-saida">
                    <thead>
                      <tr>
                        {COLUNAS.map(({ rotulo, campo }, i) => (campo ? (
                          <CabecalhoOrdenavel key={campo} campo={campo} rotulo={rotulo} ativo={consulta.ordem?.campo === campo}
                            sentido={consulta.ordem?.asc === false ? "desc" : "asc"}
                            aoOrdenar={(c, sentido) => mudarConsulta({ ordem: { campo: c, asc: sentido === "asc" } })} />
                        ) : <th key={i}>{rotulo}</th>))}
                      </tr>
                      <tr className="veiculos-migracao-filtros-coluna">
                        {COLUNAS.map(({ rotulo, campo, filtro }, i) => (
                          <th key={i}>
                            {campo && filtro && (
                              <input type="text" className="veiculo-filtro-coluna-input" placeholder="Filtrar..."
                                aria-label={`Filtrar ${rotulo}`} value={colunas[campo] || ""}
                                onChange={(e) => {
                                  const { [campo]: _antigo, ...resto } = colunas;
                                  setColunas(e.target.value ? { ...resto, [campo]: e.target.value } : resto);
                                }} />
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visiveis.length === 0 ? (
                        <tr><td colSpan={COLUNAS.length} className="placeholder">Nenhum veículo corresponde aos filtros atuais.</td></tr>
                      ) : visiveis.map((l) => {
                        const info = l.cliente ? porCliente[l.cliente] : null;
                        return (
                          <LinhaVeiculo key={l.chave} linha={l} selecionada={selecionados.has(l.chave)} modelos={modelos || []}
                            somenteLeitura={somenteLeitura} contagem={info ? ` (${info.migrado}/${info.total})` : ""}
                            dicaSsx={statusSsx[String(l.id)]} acoes={acoes} />
                        );
                      })}
                    </tbody>
                  </table>
                  <div className="veiculos-migracao-paginacao">
                    <span>{total === 0 ? `${novasVisiveis.length} linha(s) nova(s) ainda não salva(s).` : `${primeiro}–${ultimo} de ${total} veículos`}</span>
                    <button type="button" className="btn-secondary" disabled={consulta.pagina === 0}
                      onClick={() => setConsulta((c) => ({ ...c, pagina: c.pagina - 1 }))}>Anterior</button>
                    <span>{`Página ${consulta.pagina + 1} de ${totalPaginas}`}</span>
                    <button type="button" className="btn-secondary" disabled={consulta.pagina + 1 >= totalPaginas}
                      onClick={() => setConsulta((c) => ({ ...c, pagina: c.pagina + 1 }))}>Próxima</button>
                  </div>
                </>
              )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function abrirTelaVeiculos(props: PropsTelaVeiculos) {
  abrirAvulso((fechar) => <TelaVeiculos {...props} aoFechar={fechar} />);
}
