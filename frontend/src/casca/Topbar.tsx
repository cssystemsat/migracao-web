// Barra do topo (rodada 2b; antes templates/partes/topbar.html +
// navegacao.js/usuarios.js). Mesmos ids e classes (static/css/navegacao.css).
// O título é o da tela aberta; Ficha e Equipe trocam pelo nome do cliente ou
// da pessoa (definirTituloTela). Na Ficha aparece o breadcrumb "Clientes",
// que volta para a lista de onde ela foi aberta.
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { BuscaGlobal } from "./BuscaGlobal";
import { dadosCasca, tituloPedido, useEstadoCasca } from "./estadoCasca";
import { FICHA_ORIGEM_PADRAO, irParaTela, useNavegacao } from "./navegacao";
import { aplicarTema, useTemaEscuro } from "./tema";
import { TELA_INICIAL, tituloDaRota } from "./telas";
import { dadosApp } from "../dadosApp";

const Sininho = lazy(() => import("../telas/notificacoes/Sininho").then((m) => ({ default: m.Sininho })));

// Versão curta do tipo de acesso (espaço apertado ao lado do avatar); a
// página Minha conta mostra o nome completo.
const CARGO_CURTO: Record<string, string> = { adm: "Admin", analista: "Analista", visualizacao: "Visualização" };

function MenuUsuario() {
  const casca = dadosCasca();
  const { nome, foto } = useEstadoCasca();
  const escuro = useTemaEscuro();
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const nomeUsuario = nome ?? casca.usuario.nome;
  const fotoUrl = foto ?? (casca.usuario.temFoto ? casca.usuario.foto : "");
  const configInicio = !!(dadosApp().configPode as Record<string, boolean> | undefined)?.inicio;

  useEffect(() => {
    if (!aberto) return;
    function fora(e: MouseEvent) {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener("click", fora);
    return () => document.removeEventListener("click", fora);
  }, [aberto]);

  const ir = (tela: string) => { setAberto(false); irParaTela(tela); };

  return (
    <div className="app-usuario-menu" ref={raiz}>
      <button type="button" id="btn-app-menu" className="topbar-usuario-btn" title="Perfil e configurações" onClick={() => setAberto((a) => !a)}>
        <span className="topbar-avatar">
          <img id="topbar-avatar-img" src={fotoUrl || undefined} alt="" className={`topbar-avatar-img${fotoUrl ? "" : " hidden"}`} />
          <svg id="topbar-avatar-placeholder" className={`topbar-avatar-placeholder${fotoUrl ? " hidden" : ""}`} viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.5-7 8-7s8 3 8 7" /></svg>
        </span>
        <span className="topbar-usuario-texto">
          <span className="topbar-usuario-nome">{nomeUsuario}</span>
          <span className="topbar-usuario-cargo" id="topbar-usuario-cargo">{CARGO_CURTO[casca.usuario.perfil] || "Analista"}</span>
        </span>
      </button>
      <div id="app-menu-dropdown" className={`app-menu-dropdown${aberto ? "" : " hidden"}`}>
        <div className="app-menu-usuario">
          <span className="app-usuario-nome">{nomeUsuario}</span>
          {casca.usuario.perfil === "adm" && <span className="app-usuario-badge">Admin</span>}
        </div>
        <button type="button" id="btn-minha-conta" className="app-menu-item" onClick={() => ir("minha-conta")}>Minha conta</button>
        <label className="app-menu-item app-menu-tema">
          <span>Tema escuro</span>
          <span className="switch-tema">
            <input type="checkbox" id="chk-tema-escuro" checked={escuro} onChange={(e) => aplicarTema(e.target.checked)} />
            <span className="switch-tema-trilho" />
          </span>
        </label>
        {configInicio && <button type="button" id="btn-configuracoes" className="app-menu-item" onClick={() => ir("configuracoes")}>Configurações</button>}
        <a href={casca.sair} className="app-menu-item app-menu-sair">Sair da ferramenta</a>
      </div>
    </div>
  );
}

export function Topbar() {
  const { pathname } = useLocation();
  const nav = useNavegacao();
  useEstadoCasca();
  const escuro = useTemaEscuro();
  const naFicha = nav.rota.tela === "ficha";
  const titulo = tituloPedido(pathname) || tituloDaRota(nav.rota);

  useEffect(() => {
    void import("../telas/notificacoes/estado").then(({ iniciarSininho }) => iniciarSininho());
  }, []);

  return (
    <header className="topbar">
      <div className="topbar-esquerda">
        <button type="button" className="topbar-marca" id="topbar-central-crc" title="Ir para o Dashboard" aria-label="Central CRC — ir para o Dashboard"
          onClick={() => irParaTela(TELA_INICIAL)}>
          <span className="topbar-marca-icone"><span className="material-symbols-outlined">hub</span></span>
          <span className="topbar-marca-nome">Central CRC</span>
        </button>
        <span className="topbar-divisor topbar-divisor-sm" />
        <nav className="topbar-breadcrumb" aria-label="Local atual">
          <a href="#" id="topbar-breadcrumb-raiz" className={`topbar-breadcrumb-raiz${naFicha ? "" : " hidden"}`}
            onClick={(e) => { e.preventDefault(); irParaTela(nav.origem || FICHA_ORIGEM_PADRAO, { busca: nav.origemBusca }); }}>Clientes</a>
          <span className={`topbar-breadcrumb-sep${naFicha ? "" : " hidden"}`} id="topbar-breadcrumb-sep">/</span>
          <span className="topbar-breadcrumb-atual" id="topbar-titulo">{titulo}</span>
        </nav>
      </div>
      <div className="topbar-direita">
        <BuscaGlobal />
        <button type="button" className="topbar-icone-btn" id="topbar-tema-toggle" title={escuro ? "Alternar pro tema claro" : "Alternar pro tema escuro"}
          aria-label="Alternar tema escuro" onClick={() => aplicarTema(!escuro)}>
          <span className="material-symbols-outlined" id="topbar-tema-icone">{escuro ? "light_mode" : "dark_mode"}</span>
        </button>
        <div id="notif-menu-raiz"><Suspense fallback={null}><Sininho /></Suspense></div>
        <span className="topbar-divisor" />
        <MenuUsuario />
      </div>
    </header>
  );
}
