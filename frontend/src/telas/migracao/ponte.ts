// Abre a Ficha direto na aba Migração (Controle e Dashboard de Migração).
import { irParaFicha } from "../../acoesApp";

export function abrirFichaNaMigracao(idcentral: string) {
  irParaFicha(idcentral, "migracao");
}
