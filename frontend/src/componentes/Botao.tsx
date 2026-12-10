import type { ButtonHTMLAttributes, Ref } from "react";

// Botão do sistema unificado (static/css/base.css, "Sistema Unificado de
// Botões"; catálogo em docs/DOCUMENTACAO_TECNICA.md): um papel + tamanho.
type Papel = "primary" | "secondary" | "danger" | "danger-outline" | "ghost";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  papel?: Papel;
  tamanho?: "sm" | "lg";
  carregando?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export function Botao({ papel = "secondary", tamanho, carregando, className, type = "button", ...resto }: Props) {
  const classes = [`btn-${papel}`, tamanho && `btn-${tamanho}`, carregando && "carregando", className]
    .filter(Boolean)
    .join(" ");
  return <button type={type} className={classes} disabled={carregando || resto.disabled} {...resto} />;
}
