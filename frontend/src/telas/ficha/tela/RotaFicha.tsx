// Rota da Ficha (/cliente/<IdCentral>/<aba>), rodada 2a. Liga a URL ao store:
// - ao entrar, e a cada navegação vinda de fora da Ficha (lista, busca,
//   irParaTela), carrega o cliente de novo, como fazia o roteador antigo;
// - troca de aba feita pela própria Ficha (entrada `interna`) e Voltar/Avançar
//   entre abas do mesmo cliente só mostram a aba, sem recarregar;
// - sair do cliente com alteração não salva pede confirmação (useBlocker).
import { useEffect, useRef } from "react";
import { useBlocker, useLocation, useNavigationType, useParams } from "react-router";
import { ABA_PADRAO, ABA_POR_SEGMENTO } from "../dadosFicha";
import { carregarFicha, estadoFicha, mostrarAba, podeSair, rotaFichaDaUrl } from "./estadoFicha";
import { TelaFicha } from "./TelaFicha";

export function RotaFicha() {
  const { idcentral = "", segmento } = useParams();
  const location = useLocation();
  const tipo = useNavigationType();
  const primeira = useRef(true);
  const sub = segmento ? (ABA_POR_SEGMENTO[segmento] || "geral") : ABA_PADRAO;

  useEffect(() => {
    const interna = (location.state as { interna?: boolean } | null)?.interna === true;
    const atual = estadoFicha();
    if (primeira.current || atual.idcentral !== idcentral || (tipo !== "POP" && !interna)) {
      primeira.current = false;
      void carregarFicha(idcentral, sub);
      return;
    }
    if (sub !== ABA_PADRAO && atual.dados && atual.aba !== sub) mostrarAba(sub, { semHistorico: true });
  }, [location.key]);

  // Só ao trocar de cliente ou sair da Ficha; entre abas quem confere é o clique.
  const bloqueio = useBlocker(({ currentLocation, nextLocation }) =>
    rotaFichaDaUrl(currentLocation.pathname)?.idcentral !== rotaFichaDaUrl(nextLocation.pathname)?.idcentral
    && !podeSair({ doCliente: true }));
  useEffect(() => {
    if (bloqueio.state === "blocked") bloqueio.reset();
  }, [bloqueio]);

  return (
    <section id="tela-ficha-cliente" className="panel">
      <TelaFicha />
    </section>
  );
}
