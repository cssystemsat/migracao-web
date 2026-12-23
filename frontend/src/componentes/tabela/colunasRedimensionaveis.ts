// Deixa todas as colunas de uma tabela redimensionáveis arrastando a borda do
// cabeçalho. A largura de cada uma fica salva no navegador (localStorage) por
// `chave`. Antes `tornarColunasRedimensionaveis` do static/js/migracao.js
// (mesma lógica e mesmas chaves, para manter as larguras que cada pessoa já
// ajustou). Usada pela tela de veículos da migração, pelo Conversor e pelos
// Atalhos de exclusão.
//
// Idempotente: pode rodar de novo a cada renderização (paginação, filtro,
// linha nova) sem duplicar alça nem listener; a alça lê as linhas atuais na
// hora do arrasto.
//
// `larguraFixa` ({índice: px}, opcional): colunas que nunca mudam de largura
// (sem alça), como as colunas congeladas "Linha"/"Prob." do Conversor, cujo
// `left` no CSS é fixo.
//
// table-layout: fixed só respeita as larguras se toda coluna tiver uma
// largura explícita e estável; por isso cada largura mora em `larguraAtual`
// e nunca é relida do DOM depois de aplicada (ler offsetWidth de volta
// virava um ciclo de realimentação que deixava as colunas à deriva).

function escalaUi() {
  return parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
}

export function tornarColunasRedimensionaveis(table: HTMLTableElement, chave: string, larguraFixa: Record<number, number> = {}) {
  const ths = Array.from(table.querySelectorAll<HTMLTableCellElement>("thead tr:first-child th"));
  let larguras: Record<number, number> = {};
  try {
    larguras = JSON.parse(localStorage.getItem(chave) || "{}");
  } catch {
    larguras = {};
  }

  table.style.tableLayout = "fixed";
  // Prioriza a largura que o th já trouxe no estilo; offsetWidth (que pode
  // vir inflado numa tabela de largura automática) só em último caso.
  const larguraDoEstilo = (th: HTMLElement) => {
    const n = parseFloat(th.style.width);
    return Number.isFinite(n) ? n : null;
  };
  const larguraAtual: Record<number, number> = {};
  ths.forEach((th, i) => {
    larguraAtual[i] = larguraFixa[i] !== undefined
      ? larguraFixa[i]
      : (larguras[i] || larguraDoEstilo(th) || th.offsetWidth || 140);
  });

  const aplicarLargura = (i: number, px: number) => {
    larguraAtual[i] = px;
    if (ths[i]) ths[i].style.width = `${px}px`;
    table.querySelectorAll<HTMLTableRowElement>("tbody tr").forEach((tr) => {
      const td = tr.children[i] as HTMLElement | undefined;
      if (td) td.style.width = `${px}px`;
    });
  };
  const atualizarLarguraTotal = () => {
    table.style.width = `${ths.reduce((soma, _, i) => soma + larguraAtual[i], 0)}px`;
  };

  ths.forEach((th, i) => {
    aplicarLargura(i, larguraAtual[i]);
    if (larguraFixa[i] !== undefined) return;
    if (th.querySelector(".col-resize-handle")) return;
    th.classList.add("th-redimensionavel");
    const alca = document.createElement("span");
    alca.className = "col-resize-handle";
    alca.title = "Arraste para redimensionar";
    th.appendChild(alca);
    // O "click" que o navegador dispara depois do mouseup é outro evento:
    // barra os dois para o arrasto não ordenar a coluna sem querer.
    alca.addEventListener("click", (e) => e.stopPropagation());
    alca.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const inicioX = e.clientX;
      const inicioLargura = larguraAtual[i];
      const aoMover = (ev: MouseEvent) => {
        aplicarLargura(i, Math.max(40, inicioLargura + (ev.clientX - inicioX) / escalaUi()));
        atualizarLarguraTotal();
      };
      const aoSoltar = () => {
        document.removeEventListener("mousemove", aoMover);
        document.removeEventListener("mouseup", aoSoltar);
        larguras[i] = larguraAtual[i];
        localStorage.setItem(chave, JSON.stringify(larguras));
      };
      document.addEventListener("mousemove", aoMover);
      document.addEventListener("mouseup", aoSoltar);
    });
  });
  atualizarLarguraTotal();
}
