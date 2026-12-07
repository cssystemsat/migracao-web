// --- ABA CHURN DA FICHA (2026-12-07) ---
// Só aparece pra cliente cancelado (implantacao.churn, da /api/ficha) e é a
// aba padrão dele. Mostra o cancelamento e permite editar inline (data de
// saída, motivo, detalhe, motivos por área, boleto) e desfazer. Registrar um
// cancelamento novo continua no modal curto (abrirFormularioChurn, crm.js).
// Salvar usa a MESMA rota do modal: PUT /api/clientes/<id>/churn. A fase
// (churn.tipo) é do servidor: mostrada, nunca enviada.
//
// Rascunho em memória (fichaChurnEdicao), mesmo esquema da ficha cadastral:
// sair da aba com alteração não salva pede confirmação (podeSairDaAbaFicha).

const FICHA_CHURN_AREAS = [
  ["motivo_cliente", "Cliente"],
  ["motivo_csm", "CSM"],
  ["motivo_financeiro", "Financeiro"],
  ["motivo_comercial", "Comercial"],
];

let fichaChurnEdicao = null; // { clienteId, valores, original, salvando, erro, foco }

function fichaChurnValores(churn) {
  const valores = {
    data_saida: churn.data_saida || "",
    motivo_cancelamento: churn.motivo_cancelamento || "",
    motivo_detalhe: churn.motivo_detalhe || "",
    boleto_valor: churn.boleto_valor != null ? String(churn.boleto_valor) : "",
  };
  FICHA_CHURN_AREAS.forEach(([campo]) => { valores[campo] = churn[campo] || ""; });
  return valores;
}

function fichaChurnAlterado() {
  if (!fichaChurnEdicao) return false;
  return JSON.stringify(fichaChurnEdicao.valores) !== JSON.stringify(fichaChurnEdicao.original);
}

function confirmarDescartarFichaChurn() {
  if (!fichaChurnEdicao) return true;
  if (fichaChurnEdicao.salvando) {
    alert("Aguarde o salvamento do cancelamento terminar.");
    return false;
  }
  if (fichaChurnAlterado() && !confirm("Há alterações no cancelamento que ainda não foram salvas. Descartar?")) return false;
  fichaChurnEdicao = null;
  return true;
}

function entrarEdicaoFichaChurn(implantacao, foco) {
  const valores = fichaChurnValores(implantacao.churn);
  fichaChurnEdicao = { clienteId: implantacao.id, valores, original: { ...valores }, salvando: false, erro: "", foco: foco || "" };
  mostrarFichaAba("churn");
}

function cancelarEdicaoFichaChurn() {
  if (!confirmarDescartarFichaChurn()) return;
  mostrarFichaAba("churn");
}

async function salvarEdicaoFichaChurn() {
  const edicao = fichaChurnEdicao;
  if (!edicao || edicao.salvando) return;
  if (!edicao.valores.data_saida) {
    edicao.erro = "Informe a data de saída.";
    mostrarFichaAba("churn");
    return;
  }
  edicao.salvando = true;
  edicao.erro = "";
  mostrarFichaAba("churn");
  try {
    await flagApi(`/api/clientes/${edicao.clienteId}/churn`, "PUT", { ...edicao.valores });
    fichaChurnEdicao = null;
    fichaRecarregarAposChurn("churn");
  } catch (err) {
    // Erro: continua editando, com o rascunho intacto.
    edicao.salvando = false;
    edicao.erro = err.message;
    mostrarFichaAba("churn");
  }
}

// Motivos (lista fixa do servidor) — os mesmos do <select> do modal.
function fichaChurnMotivos() {
  return [...el("churn-motivo-cancelamento").options].map((o) => o.value).filter(Boolean);
}

function fichaChurnDiasAte(iso) {
  const [a, m, d] = String(iso || "").split("-").map(Number);
  if (!a || !m || !d) return null;
  const hoje = new Date();
  const inicioHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((new Date(a, m - 1, d) - inicioHoje) / 86400000);
}

function fichaChurnMesesDeCasa(entradaIso, saidaIso) {
  const ent = String(entradaIso || "").split("-").map(Number);
  const sai = String(saidaIso || "").split("-").map(Number);
  if (ent.length < 3 || sai.length < 3 || !ent[0] || !sai[0]) return null;
  let meses = (sai[0] - ent[0]) * 12 + (sai[1] - ent[1]);
  if (sai[2] < ent[2]) meses -= 1;
  return Math.max(meses, 0);
}

// Flag encerrada como "virou churn" (a mais recente), se houver.
function fichaChurnFlagOrigem(implantacao) {
  return ((implantacao && implantacao.flags) || []).find((f) => f.desfecho === "virou_churn") || null;
}

function fichaChurnNo(tag, classe, texto) {
  const no = document.createElement(tag);
  if (classe) no.className = classe;
  if (texto != null) no.textContent = texto;
  return no;
}

// Campo de edição ligado ao rascunho (nunca lê do input na hora de salvar).
function fichaChurnCampo(campo, tipo, extra = {}) {
  const valores = fichaChurnEdicao.valores;
  let input;
  if (tipo === "select") {
    input = document.createElement("select");
    input.appendChild(new Option("Sem categoria", ""));
    const motivos = fichaChurnMotivos();
    if (valores[campo] && !motivos.includes(valores[campo])) motivos.unshift(valores[campo]);
    motivos.forEach((m) => input.appendChild(new Option(m, m)));
  } else if (tipo === "textarea") {
    input = document.createElement("textarea");
    input.rows = extra.rows || 3;
    input.maxLength = 4000;
  } else {
    input = document.createElement("input");
    input.type = tipo;
    if (tipo === "number") { input.min = "0"; input.step = "0.01"; input.placeholder = "0,00"; }
  }
  input.value = valores[campo];
  input.disabled = fichaChurnEdicao.salvando;
  input.dataset.campo = campo;
  if (extra.rotulo) input.setAttribute("aria-label", extra.rotulo);
  input.addEventListener(tipo === "select" || tipo === "date" ? "change" : "input", () => { valores[campo] = input.value; });
  return input;
}

function construirFichaChurnPendencias(churn) {
  const faltando = [];
  if (churn.boleto_valor == null) faltando.push("valor do boleto");
  if (!churn.motivo_cancelamento) faltando.push("motivo");
  if (!faltando.length) return null;
  const aviso = fichaChurnNo("div", "ficha-churn-pendencias");
  aviso.setAttribute("role", "status");
  aviso.appendChild(fichaChurnNo("span", "material-symbols-outlined", "warning")).setAttribute("aria-hidden", "true");
  aviso.appendChild(fichaChurnNo("span", "", `Falta: ${faltando.join(", ")}`));
  return aviso;
}

function construirFichaChurnResumo(implantacao, churn, editando) {
  const faixa = fichaChurnNo("section", "ficha-churn-resumo");
  const item = (rotulo, conteudo, sub) => {
    const bloco = fichaChurnNo("div", "ficha-churn-resumo-item");
    bloco.appendChild(fichaChurnNo("span", "ficha-churn-rotulo", rotulo));
    if (conteudo instanceof Node) bloco.appendChild(conteudo);
    else bloco.appendChild(fichaChurnNo("strong", "ficha-churn-resumo-valor", conteudo || "—"));
    if (sub) bloco.appendChild(fichaChurnNo("span", "ficha-churn-resumo-sub", sub));
    faixa.appendChild(bloco);
  };

  const saida = editando ? fichaChurnEdicao.valores.data_saida : churn.data_saida;
  if (editando) {
    item("Data de saída", fichaChurnCampo("data_saida", "date", { rotulo: "Data de saída" }));
  } else {
    const dias = fichaChurnDiasAte(saida);
    const data = formatarDataBRSimples(saida) || saida;
    if (dias != null && dias > 0) item("Data de saída", `Sai em ${data}`, `faltam ${dias} dia${dias === 1 ? "" : "s"}`);
    else item("Data de saída", data);
  }
  item("Fase no cancelamento", churn.tipo || "—", editando ? "automática" : "");
  const meses = fichaChurnMesesDeCasa(implantacao.data_entrada, saida);
  item("Tempo de casa", meses == null ? "—" : `${meses} ${meses === 1 ? "mês" : "meses"}`);
  item("CSM", implantacao.csm || "—");
  item("Comercial", implantacao.vendedor || "—");
  if (editando) item("Valor do boleto (R$)", fichaChurnCampo("boleto_valor", "number", { rotulo: "Valor do boleto" }));
  else item("Valor do boleto", churn.boleto_valor != null ? formatarMoedaBRL(churn.boleto_valor) : "—");
  return faixa;
}

function construirFichaChurnMotivo(churn, editando) {
  const card = fichaChurnNo("section", "ficha-churn-motivo");
  card.appendChild(fichaChurnNo("span", "ficha-churn-rotulo", "Motivo do cancelamento"));
  if (editando) {
    card.appendChild(fichaChurnCampo("motivo_cancelamento", "select", { rotulo: "Motivo do cancelamento" }));
    const detalhe = fichaChurnCampo("motivo_detalhe", "textarea", { rotulo: "Detalhe do motivo", rows: 3 });
    detalhe.placeholder = "O que aconteceu, com as palavras de quem acompanhou";
    card.appendChild(detalhe);
    return card;
  }
  if (churn.motivo_cancelamento) card.appendChild(fichaChurnNo("p", "ficha-churn-motivo-categoria", churn.motivo_cancelamento));
  else card.appendChild(fichaChurnNo("p", "ficha-churn-motivo-categoria ficha-churn-vazio", "Sem categoria"));
  if (churn.motivo_detalhe) card.appendChild(fichaChurnNo("p", "ficha-churn-motivo-detalhe", churn.motivo_detalhe));
  return card;
}

function construirFichaChurnAreas(implantacao, churn, editando, pode) {
  const secao = fichaChurnNo("section", "ficha-churn-areas-secao");
  secao.appendChild(fichaChurnNo("h3", "ficha-churn-titulo-secao", "Visão por área"));
  const grade = fichaChurnNo("div", "ficha-churn-areas");
  FICHA_CHURN_AREAS.forEach(([campo, rotulo]) => {
    const card = fichaChurnNo("div", "ficha-churn-area");
    card.appendChild(fichaChurnNo("span", "ficha-churn-rotulo", rotulo));
    if (editando) {
      card.appendChild(fichaChurnCampo(campo, "textarea", { rotulo: `Motivo ${rotulo}`, rows: 3 }));
    } else if (churn[campo]) {
      card.appendChild(fichaChurnNo("p", "ficha-churn-area-texto", churn[campo]));
    } else {
      const vazio = fichaChurnNo("p", "ficha-churn-area-texto ficha-churn-vazio", "Não preenchido");
      if (pode) {
        const add = fichaChurnNo("button", "btn-link-inline", "Adicionar");
        add.type = "button";
        add.addEventListener("click", () => entrarEdicaoFichaChurn(implantacao, campo));
        vazio.append(" · ", add);
      }
      card.appendChild(vazio);
    }
    grade.appendChild(card);
  });
  secao.appendChild(grade);
  return secao;
}

function construirFichaChurnOrigem(implantacao) {
  const flag = fichaChurnFlagOrigem(implantacao);
  if (!flag) return null;
  const linha = fichaChurnNo("p", "ficha-churn-origem");
  linha.appendChild(fichaChurnNo("span", "material-symbols-outlined", "flag")).setAttribute("aria-hidden", "true");
  const data = formatarDataBRSimples(String(flag.aberta_em || "").slice(0, 10));
  linha.appendChild(fichaChurnNo("span", "", `Veio de uma flag aberta em ${data || "—"}`));
  const ver = fichaChurnNo("button", "btn-link-inline", "ver flag");
  ver.type = "button";
  ver.addEventListener("click", () => abrirOcorrenciaFlag(flag.id, { aoMudar: () => fichaRecarregarAposChurn("churn") }));
  linha.append(" · ", ver);
  return linha;
}

function construirFichaChurnRodape(implantacao, churn, editando, pode) {
  const rodape = fichaChurnNo("footer", "ficha-churn-rodape");
  const quando = formatarDataBRSimples(String(churn.registrado_em || "").slice(0, 10));
  rodape.appendChild(fichaChurnNo("span", "ficha-churn-registrado",
    `Registrado por ${churn.registrado_por || "—"}${quando ? ` em ${quando}` : ""}`));
  if (!pode) return rodape;

  const botoes = fichaChurnNo("div", "ficha-churn-botoes");
  if (editando) {
    const cancelar = fichaChurnNo("button", "btn-secondary", "Cancelar");
    cancelar.type = "button";
    cancelar.disabled = fichaChurnEdicao.salvando;
    cancelar.addEventListener("click", cancelarEdicaoFichaChurn);
    const salvar = fichaChurnNo("button", "btn-primary", fichaChurnEdicao.salvando ? "Salvando…" : "Salvar alterações");
    salvar.type = "button";
    salvar.disabled = fichaChurnEdicao.salvando;
    salvar.classList.toggle("carregando", fichaChurnEdicao.salvando);
    salvar.addEventListener("click", salvarEdicaoFichaChurn);
    botoes.append(cancelar, salvar);
  } else {
    const desfazer = fichaChurnNo("button", "btn-danger-outline", "Desfazer cancelamento");
    desfazer.type = "button";
    desfazer.addEventListener("click", () => desfazerChurn(implantacao.id, implantacao.cliente, () => fichaRecarregarAposChurn("geral")));
    const editar = fichaChurnNo("button", "btn-secondary", "Editar");
    editar.type = "button";
    editar.addEventListener("click", () => entrarEdicaoFichaChurn(implantacao));
    botoes.append(desfazer, editar);
  }
  rodape.appendChild(botoes);
  return rodape;
}

function construirFichaChurn(implantacao) {
  const churn = implantacao && implantacao.churn;
  const wrap = fichaChurnNo("div", "ficha-churn");
  if (!churn) {
    wrap.appendChild(fichaChurnNo("p", "placeholder", "Este cliente não tem cancelamento registrado."));
    return wrap;
  }
  const pode = podeOperarFicha();
  // Rascunho de outro cliente (ou sem permissão) não vale aqui.
  if (fichaChurnEdicao && (fichaChurnEdicao.clienteId !== implantacao.id || !pode)) fichaChurnEdicao = null;
  const editando = !!fichaChurnEdicao;

  const pendencias = editando ? null : construirFichaChurnPendencias(churn);
  if (pendencias) wrap.appendChild(pendencias);
  wrap.appendChild(construirFichaChurnResumo(implantacao, churn, editando));
  wrap.appendChild(construirFichaChurnMotivo(churn, editando));
  wrap.appendChild(construirFichaChurnAreas(implantacao, churn, editando, pode));
  const origem = construirFichaChurnOrigem(implantacao);
  if (origem) wrap.appendChild(origem);
  if (editando && fichaChurnEdicao.erro) {
    const erro = fichaChurnNo("p", "feed-erro", fichaChurnEdicao.erro);
    erro.setAttribute("role", "alert");
    wrap.appendChild(erro);
  }
  wrap.appendChild(construirFichaChurnRodape(implantacao, churn, editando, pode));

  if (editando && fichaChurnEdicao.foco) {
    const campo = fichaChurnEdicao.foco;
    fichaChurnEdicao.foco = "";
    requestAnimationFrame(() => {
      const alvo = wrap.querySelector(`[data-campo="${campo}"]`);
      if (alvo) alvo.focus();
    });
  }
  return wrap;
}
