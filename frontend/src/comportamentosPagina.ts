// Comportamentos que valem para a página inteira, ligados uma vez no
// main.tsx (rodada 3; antes no static/js/nucleo.js, apagado):
// - colar data em qualquer <input type="date">;
// - barras de filtro (.filtros): campo com valor fica destacado (.ativo) e
//   aparece o botão "Limpar filtros".
// Funcionam por eventos no document, então valem também para modais em
// portal e para telas que nem existiam quando a página abriu.

// O paste nativo só aceita o texto exatamente no formato do locale; uma data
// copiada de planilha ou sistema (dd/mm/aaaa, dd-mm-aaaa ou aaaa-mm-dd) não
// fazia nada. Devolve "aaaa-mm-dd" ou null se o texto não for data.
export function isoDaDataColada(texto: string): string | null {
  const t = texto.trim();
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dma = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dma) return `${dma[3]}-${dma[2].padStart(2, "0")}-${dma[1].padStart(2, "0")}`;
  return null;
}

// Muda o valor como se a pessoa tivesse digitado: o setter do protótipo faz
// o React perceber a mudança e chamar o onChange.
function definirValor(ctrl: HTMLInputElement | HTMLSelectElement, valor: string) {
  const proto = ctrl instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(ctrl, valor);
}

function disparar(ctrl: Element) {
  ctrl.dispatchEvent(new Event("input", { bubbles: true }));
  ctrl.dispatchEvent(new Event("change", { bubbles: true }));
}

function aoColar(e: ClipboardEvent) {
  const alvo = e.target as Element | null;
  const input = alvo?.closest?.('input[type="date"]') as HTMLInputElement | null;
  if (!input) return;
  const iso = isoDaDataColada(e.clipboardData?.getData("text") || "");
  if (!iso) return;
  e.preventDefault();
  definirValor(input, iso);
  disparar(input);
}

// --- Barras de filtro -------------------------------------------------------

type Controle = HTMLInputElement | HTMLSelectElement;

// Contam como filtro: select/input dentro de .filtro e o checkbox de
// .filtro-check (fora do combobox pesquisável, que tem estado próprio).
// Chips não entram no "Limpar": cada tela controla os seus.
function controles(barra: Element): Controle[] {
  return Array.from(barra.querySelectorAll<Controle>(".filtro > select, .filtro > input, .filtro-check > input[type=checkbox]"));
}

export function controleAtivo(ctrl: Controle) {
  if (ctrl instanceof HTMLInputElement && ctrl.type === "checkbox") return ctrl.checked;
  if (ctrl instanceof HTMLSelectElement) {
    const temVazio = Array.from(ctrl.options).some((o) => o.value === "");
    return temVazio ? ctrl.value !== "" : ctrl.selectedIndex > 0;
  }
  return String(ctrl.value || "").trim() !== "";
}

export function atualizarBarraFiltros(barra: Element | null) {
  if (!barra) return;
  let algumAtivo = false;
  for (const ctrl of controles(barra)) {
    const ativo = controleAtivo(ctrl);
    algumAtivo ||= ativo;
    (ctrl.closest(".filtro-check") || ctrl.closest(".filtro"))?.classList.toggle("ativo", ativo);
  }
  let limpar = barra.querySelector(":scope > .filtros-limpar, :scope > .filtros-acoes > .filtros-limpar");
  if (!limpar && algumAtivo) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "btn-ghost filtros-limpar";
    botao.innerHTML = '<span class="material-symbols-outlined">filter_alt_off</span>Limpar filtros';
    botao.addEventListener("click", () => limparBarraFiltros(barra));
    const acoes = barra.querySelector(":scope > .filtros-acoes");
    if (acoes) acoes.prepend(botao);
    else barra.appendChild(botao);
    limpar = botao;
  }
  limpar?.classList.toggle("hidden", !algumAtivo);
}

// Zera cada filtro com os mesmos eventos de quando a pessoa mexe: cada tela
// refiltra com o handler que já tem.
export function limparBarraFiltros(barra: Element) {
  for (const ctrl of controles(barra)) {
    if (!controleAtivo(ctrl)) continue;
    if (ctrl instanceof HTMLInputElement && ctrl.type === "checkbox") {
      ctrl.click();
      continue;
    }
    if (ctrl instanceof HTMLSelectElement) {
      const vazio = Array.from(ctrl.options).find((o) => o.value === "");
      definirValor(ctrl, vazio ? "" : ctrl.options[0]?.value ?? "");
    } else {
      definirValor(ctrl, "");
    }
    disparar(ctrl);
  }
  atualizarBarraFiltros(barra);
}

const barraDoEvento = (e: Event) => (e.target as Element | null)?.closest?.(".filtros") ?? null;

let iniciado = false;

export function iniciarComportamentosPagina() {
  if (iniciado) return;
  iniciado = true;
  document.addEventListener("paste", aoColar);
  document.addEventListener("input", (e) => atualizarBarraFiltros(barraDoEvento(e)));
  document.addEventListener("change", (e) => atualizarBarraFiltros(barraDoEvento(e)));
  // Valores definidos por código (filtro guardado, select preenchido depois)
  // não disparam evento: revarre as barras visíveis quando a página muda.
  let pendente = false;
  new MutationObserver(() => {
    if (pendente) return;
    pendente = true;
    requestAnimationFrame(() => {
      pendente = false;
      document.querySelectorAll(".filtros").forEach((b) => {
        if ((b as HTMLElement).offsetParent) atualizarBarraFiltros(b);
      });
    });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
}
