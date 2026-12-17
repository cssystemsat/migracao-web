import { useEffect, useState } from "react";
import { Botao } from "../../../componentes/Botao";

// "Copiar" que vira "Copiado" (ou o erro) por 2 s.
export function BotaoCopiar({ texto }: { texto: string }) {
  const [rotulo, setRotulo] = useState("Copiar");
  useEffect(() => {
    if (rotulo === "Copiar") return;
    const t = setTimeout(() => setRotulo("Copiar"), 2000);
    return () => clearTimeout(t);
  }, [rotulo]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setRotulo("Copiado");
    } catch {
      setRotulo("Não foi possível copiar");
    }
  };
  return <Botao onClick={copiar}>{rotulo}</Botao>;
}
