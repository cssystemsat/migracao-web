import { useEffect, useRef, useState, type RefObject } from "react";
import { api } from "./api";

// @menção (Feed e comentários de tarefa) — antes no static/js/equipe.js,
// React desde 2026-12-17. Ao digitar "@" num campo, <MenuMencao> mostra os
// usuários (/api/app-usuarios/opcoes, o mesmo dos selects de responsável).
// Escolher insere "@Nome Completo " no texto e guarda o id num mapa do próprio
// campo; no envio, idsMencionados re-varre o texto final e só devolve quem o
// texto ainda menciona (editar/apagar o @nome não deixa notificação fantasma).
//
// O campo continua não controlado (textarea/input com ref): o menu escreve
// direto nele. Os eventos de teclado são ouvidos no próprio elemento, antes
// do onKeyDown do React — o Enter/Tab que escolhe uma opção não envia o
// formulário, e o Esc fecha só o menu (o Modal ignora tecla já tratada).

export type UsuarioMencao = { id: string; nome: string };
export type CampoMencao = HTMLTextAreaElement | HTMLInputElement;
export type OpcoesMencao = { carregarUsuarios?: () => Promise<UsuarioMencao[]>; dica?: string };

declare global {
  interface Window {
    // Ponte para o JS antigo (usuarios.js): limpa a lista depois de criar ou
    // editar um usuário.
    limparCacheMencao?: () => void;
  }
}

const LIMITE_OPCOES = 8;

let cacheUsuarios: Promise<UsuarioMencao[]> | null = null;

export function carregarUsuariosMencao(): Promise<UsuarioMencao[]> {
  if (!cacheUsuarios) {
    cacheUsuarios = api<{ ok: boolean; usuarios?: UsuarioMencao[] }>("/api/app-usuarios/opcoes")
      .then((d) => (d.ok ? d.usuarios || [] : []))
      .catch(() => {
        cacheUsuarios = null; // tenta de novo na próxima
        return [];
      });
  }
  return cacheUsuarios;
}

export function limparCacheMencao() {
  cacheUsuarios = null;
}
window.limparCacheMencao = limparCacheMencao;

// "@Nome Completo " -> id, por campo.
const mapas = new WeakMap<CampoMencao, Map<string, string>>();

export function idsMencionados(campo: CampoMencao): string[] {
  const mapa = mapas.get(campo);
  if (!mapa) return [];
  const texto = campo.value || "";
  const ids: string[] = [];
  mapa.forEach((id, chave) => { if (texto.includes(chave)) ids.push(id); });
  return [...new Set(ids)];
}

// Depois de enviar, quando o campo é reaproveitado sem recriar.
export function limparMencoes(campo: CampoMencao) {
  mapas.get(campo)?.clear();
}

// Termo depois do "@" que está antes do cursor, ou null se não há menção em
// andamento ("@" seguido de até 40 caracteres sem espaço).
export function termoMencao(texto: string, cursor: number): string | null {
  const m = texto.slice(0, cursor).match(/@([^\s@]{0,40})$/);
  return m ? m[1].toLowerCase() : null;
}

export function filtrarMencionaveis(usuarios: UsuarioMencao[], termo: string) {
  return usuarios.filter((u) => u.nome.toLowerCase().includes(termo)).slice(0, LIMITE_OPCOES);
}

type Aberto = { opcoes: UsuarioMencao[]; ativo: number; topo: number };

// Vai dentro do wrapper .mention-campo, ao lado do campo.
export function MenuMencao({ campo, carregarUsuarios, dica }: { campo: RefObject<CampoMencao | null> } & OpcoesMencao) {
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const atual = useRef<Aberto | null>(null);
  atual.current = aberto;
  // Opções podem chegar novas a cada render (ex.: função criada no render).
  const config = useRef({ carregarUsuarios, dica });
  config.current = { carregarUsuarios, dica };

  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    if (!mapas.has(el)) mapas.set(el, new Map());
    let seq = 0;
    let timerBlur: ReturnType<typeof setTimeout> | undefined;
    const fechar = () => { seq++; setAberto(null); };

    const atualizar = async () => {
      const termo = termoMencao(el.value, el.selectionStart ?? el.value.length);
      if (termo === null) return fechar();
      const minha = ++seq;
      const usuarios = await (config.current.carregarUsuarios || carregarUsuariosMencao)();
      if (minha !== seq) return; // digitou de novo enquanto carregava
      const opcoes = filtrarMencionaveis(usuarios, termo);
      if (!opcoes.length && !config.current.dica) return fechar();
      setAberto({ opcoes, ativo: opcoes.length ? 0 : -1, topo: el.offsetTop + el.offsetHeight });
    };

    const aoTeclar = (e: Event) => {
      const ev = e as KeyboardEvent;
      const a = atual.current;
      if (!a || !a.opcoes.length) return;
      const n = a.opcoes.length;
      if (ev.key === "ArrowDown") { ev.preventDefault(); setAberto({ ...a, ativo: (a.ativo + 1) % n }); }
      else if (ev.key === "ArrowUp") { ev.preventDefault(); setAberto({ ...a, ativo: (a.ativo - 1 + n) % n }); }
      else if (ev.key === "Enter" || ev.key === "Tab") { ev.preventDefault(); escolher(el, a.opcoes[a.ativo]); fechar(); }
      else if (ev.key === "Escape") { ev.preventDefault(); fechar(); }
    };
    const aoSair = () => { timerBlur = setTimeout(fechar, 120); };

    el.addEventListener("input", atualizar);
    el.addEventListener("keydown", aoTeclar);
    el.addEventListener("blur", aoSair);
    return () => {
      seq++;
      clearTimeout(timerBlur);
      el.removeEventListener("input", atualizar);
      el.removeEventListener("keydown", aoTeclar);
      el.removeEventListener("blur", aoSair);
    };
  }, [campo]);

  if (!aberto) return null;
  return (
    <div className="mention-dropdown" style={{ top: `${aberto.topo}px` }}>
      {aberto.opcoes.map((u, i) => (
        <button key={u.id} type="button" className={`mention-opcao${i === aberto.ativo ? " mention-opcao-ativa" : ""}`}
          onMouseDown={(e) => {
            e.preventDefault();
            if (campo.current) escolher(campo.current, u);
            setAberto(null);
          }}>
          {u.nome}
        </button>
      ))}
      {dica ? <p className="mention-dica">{dica}</p> : null}
    </div>
  );
}

function escolher(el: CampoMencao, usuario: UsuarioMencao) {
  const cursor = el.selectionStart ?? el.value.length;
  const inicio = el.value.lastIndexOf("@", cursor - 1);
  if (inicio === -1) return;
  const inserido = `@${usuario.nome} `;
  el.value = el.value.slice(0, inicio) + inserido + el.value.slice(cursor);
  mapas.get(el)?.set(inserido, usuario.id);
  const posicao = inicio + inserido.length;
  el.setSelectionRange(posicao, posicao);
  el.focus();
}
