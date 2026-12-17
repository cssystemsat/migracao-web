// Foto de perfil ou o boneco padrão (mesmo SVG do topbar).
export function AvatarConta({ foto, tamanho }: { foto: string; tamanho: number }) {
  if (foto) return <img src={foto} alt="Foto de perfil" />;
  return (
    <svg viewBox="0 0 24 24" width={tamanho} height={tamanho} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.5-7 8-7s8 3 8 7" />
    </svg>
  );
}
