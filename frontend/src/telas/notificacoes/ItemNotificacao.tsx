import { formatarQuando, type Notificacao } from "./dados";

// Mesmo item no sininho e na página Notificações.
export function ItemNotificacao({ notificacao: n, aoAbrir }: { notificacao: Notificacao; aoAbrir: (n: Notificacao) => void }) {
  return (
    <button type="button" className={`notif-item${n.lida ? "" : " notif-item-nao-lida"}`} onClick={() => aoAbrir(n)}>
      <span className="notif-item-dot" />
      <span className="notif-item-corpo">
        <span className="notif-item-texto">{n.texto}</span>
        <span className="notif-item-quando">{formatarQuando(n.criado_em)}</span>
      </span>
    </button>
  );
}
