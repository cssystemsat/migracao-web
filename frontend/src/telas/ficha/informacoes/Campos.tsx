import { CampoCalendario } from "../../../componentes/CampoCalendario";
import { useEffect, useState, type ReactNode } from "react";
import { Combobox } from "../../../componentes/Combobox";
import { formatarCep, formatarCnpj, mudarCampos, type ValoresCadastro } from "./cadastro";

// Campos da ficha cadastral: rótulo + valor (leitura) ou rótulo + controle
// (edição). Mesmas classes de antes (.ficha-cad-*, static/css/ficha.css).

export type Opcao = { value: string; label: string };
export type CampoFicha = {
  chave: string;
  rotulo: string;
  tipo: "texto" | "data" | "moeda" | "tel" | "email" | "textarea" | "select" | "usuario" | "leitura";
  opcoes?: Opcao[];
  semVazio?: boolean;
  // Campo "usuario": filtro da lista (/api/app-usuarios/opcoes?<query>).
  query?: string;
  exibir?: (valor: string) => string | null | undefined;
  // Texto = continua só leitura em edição, com o motivo como dica.
  travado?: string | null;
  ajuda?: string;
  full?: boolean;
  placeholder?: string;
  mascara?: "cnpj" | "cep";
};

export type BuscarUsuarios = (query: string) => Promise<{ nome: string }[]>;

const MASCARAS = { cnpj: formatarCnpj, cep: formatarCep };

export function Secao({ titulo, selo, acao, children }: { titulo: string; selo?: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="ficha-cad-secao">
      <div className="ficha-cad-secao-cabecalho">
        <h4>{titulo}</h4>
        {selo && <span className="ficha-cad-selo">{selo}</span>}
        {acao}
      </div>
      <div className="ficha-cad-grid">{children}</div>
    </section>
  );
}

export function Campo({ campo, valores, editando, buscarUsuarios, aoMudarCampo }: {
  campo: CampoFicha;
  valores: ValoresCadastro;
  editando: boolean;
  buscarUsuarios?: BuscarUsuarios;
  // Padrão: grava no rascunho (mudarCampos).
  aoMudarCampo?: (chave: string, valor: string) => void;
}) {
  const valor = valores[campo.chave] ?? "";
  const editavel = editando && !campo.travado && campo.tipo !== "leitura";
  const classe = `ficha-cad-campo${campo.full ? " ficha-cad-campo-full" : ""}`;
  if (!editavel) {
    const texto = campo.exibir ? campo.exibir(valor) : valor;
    const vazio = texto === null || texto === undefined || texto === "";
    const travado = editando && !!campo.travado;
    return (
      <div className={classe}>
        <label className="ficha-cad-rotulo">{campo.rotulo}</label>
        <div className={["ficha-cad-valor", vazio && "vazio", travado && "travado"].filter(Boolean).join(" ")}>{vazio ? "—" : String(texto)}</div>
        {travado && <small className="ficha-cad-ajuda">{campo.travado}</small>}
      </div>
    );
  }

  const id = `ficha-cad-${campo.chave}`;
  const mudar = (novo: string) => (aoMudarCampo ? aoMudarCampo(campo.chave, novo) : mudarCampos({ [campo.chave]: novo }));
  let controle: ReactNode;
  if (campo.tipo === "usuario") {
    controle = <SelectUsuario id={id} valor={valor} query={campo.query || ""} buscar={buscarUsuarios} aoMudar={mudar} />;
  } else if (campo.tipo === "select") {
    const opcoes = campo.opcoes || [];
    controle = (
      <select id={id} className="ficha-cad-input" value={valor} onChange={(e) => mudar(e.target.value)}>
        {!campo.semVazio && <option value="">Selecione...</option>}
        {opcoes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        {valor && !opcoes.some((o) => o.value === valor) && <option value={valor}>{`${valor} (fora da lista)`}</option>}
      </select>
    );
  } else if (campo.tipo === "textarea") {
    controle = <textarea id={id} className="ficha-cad-input" rows={2} value={valor} onChange={(e) => mudar(e.target.value)} />;
  } else if (campo.tipo === "data") {
    controle = <CampoCalendario id={id} valor={valor} aoMudar={mudar} />;
  } else {
    const tipo = { moeda: "number", tel: "tel", email: "email" }[campo.tipo as string] || "text";
    const mascara = campo.mascara ? MASCARAS[campo.mascara] : null;
    controle = (
      <input id={id} className="ficha-cad-input" type={tipo} value={valor} placeholder={campo.placeholder}
        min={campo.tipo === "moeda" ? 0 : undefined} step={campo.tipo === "moeda" ? "0.01" : undefined}
        inputMode={mascara ? "numeric" : undefined}
        // Máscara (CNPJ/CEP): reformata enquanto digita; o backend guarda só dígitos.
        onChange={(e) => mudar(mascara ? mascara(e.target.value) : e.target.value)} />
    );
  }
  return (
    <div className={classe}>
      <label className="ficha-cad-rotulo" htmlFor={id}>{campo.rotulo}</label>
      {controle}
      {campo.ajuda && <small className="ficha-cad-ajuda">{campo.ajuda}</small>}
    </div>
  );
}

// Lista de usuários elegíveis (por carteira/fase). Até chegar mostra só o
// valor atual; quem não é mais elegível continua na lista com aviso.
// `pendente` (CS depois de trocar a fase): a 1ª opção vira "Deixar pendente
// (sem CSM)" e quem não atende a fase nova sai do campo.
export function SelectUsuario({ id, valor, query, buscar, aoMudar, pendente, className = "ficha-cad-input" }: {
  id: string; valor: string; query: string; buscar?: BuscarUsuarios; aoMudar: (v: string) => void; pendente?: boolean;
  // Classe do <select> ("" = sem classe, como no modal de cadastro).
  className?: string;
}) {
  const [usuarios, setUsuarios] = useState<string[] | null>(null);
  useEffect(() => {
    if (!buscar) return;
    let vivo = true;
    setUsuarios(null);
    buscar(query).then((lista) => {
      if (!vivo) return;
      const nomes = lista.map((u) => u.nome);
      setUsuarios(nomes);
      if (pendente && valor && !nomes.includes(valor)) aoMudar("");
    });
    return () => { vivo = false; };
    // Só recarrega quando a carteira/fase muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, buscar, pendente]);

  if (usuarios === null) {
    return (
      <select id={id} className={className || undefined} value={valor} onChange={(e) => aoMudar(e.target.value)}>
        <option value={valor}>{valor || "Selecione..."}</option>
      </select>
    );
  }
  const foraDaLista = !pendente && valor && !usuarios.includes(valor);
  return (
    <select id={id} className={className || undefined} value={valor} onChange={(e) => aoMudar(e.target.value)}>
      <option value="">{pendente ? "Deixar pendente (sem CSM)" : "Selecione..."}</option>
      {usuarios.map((n) => <option key={n} value={n}>{n}</option>)}
      {foraDaLista && (
        <option value={valor} title="Não está mais na carteira desta fase (ou foi desativado). Continua salvo até alguém trocar.">
          {`⚠ ${valor} (não elegível)`}
        </option>
      )}
    </select>
  );
}

export type CarregarEstados = () => Promise<Opcao[]>;
export type CarregarMunicipios = (uf: string) => Promise<Opcao[]>;

// Estado + Cidade em edição: comboboxes pesquisáveis com estados e
// municípios do IBGE (pelo backend). Sem a lista de cidades (serviço fora
// do ar), a cidade vira texto livre para não travar o cadastro.
export function Localizacao({ valores, chaveEstado, chaveCidade, carregarEstados, carregarMunicipios }: {
  valores: ValoresCadastro; chaveEstado: string; chaveCidade: string;
  carregarEstados: CarregarEstados; carregarMunicipios: CarregarMunicipios;
}) {
  const uf = valores[chaveEstado] || "";
  const cidade = valores[chaveCidade] || "";
  const [estados, setEstados] = useState<Opcao[]>([]);
  const [cidades, setCidades] = useState<{ uf: string; estado: "carregando" | "ok" | "livre"; lista: Opcao[] }>({ uf: "", estado: "ok", lista: [] });

  useEffect(() => {
    let vivo = true;
    carregarEstados().then((l) => { if (vivo) setEstados(l); });
    return () => { vivo = false; };
  }, [carregarEstados]);

  useEffect(() => {
    if (!uf) { setCidades({ uf: "", estado: "ok", lista: [] }); return; }
    let vivo = true;
    setCidades({ uf, estado: "carregando", lista: [] });
    carregarMunicipios(uf)
      .then((lista) => { if (vivo) setCidades({ uf, estado: "ok", lista }); })
      .catch(() => { if (vivo) setCidades({ uf, estado: "livre", lista: [] }); });
    return () => { vivo = false; };
  }, [uf, carregarMunicipios]);

  const opcoes = (l: Opcao[]) => l.map((o) => ({ valor: o.value, rotulo: o.label }));
  const placeholderCidade = !uf ? "Escolha o estado primeiro"
    : cidades.estado === "carregando" ? "Carregando cidades..." : "Digite a cidade...";
  return (
    <>
      <div className="ficha-cad-campo">
        <span className="ficha-cad-rotulo">Estado</span>
        <Combobox className="ficha-cad-combo" opcoes={opcoes(estados)} valor={uf} placeholder="Digite o estado..."
          aoMudar={(v) => {
            // Trocar (ou apagar) o estado limpa a cidade.
            if (v !== uf) mudarCampos({ [chaveEstado]: v, [chaveCidade]: "" });
          }} />
      </div>
      <div className="ficha-cad-campo">
        <span className="ficha-cad-rotulo">Cidade</span>
        {cidades.estado === "livre" ? (
          <div className="combobox-pesquisavel ficha-cad-combo">
            <input type="text" value={cidade} placeholder="Digite a cidade (busca indisponível agora)"
              onChange={(e) => mudarCampos({ [chaveCidade]: e.target.value.trim() ? e.target.value : "" })} />
          </div>
        ) : (
          <Combobox key={uf} className="ficha-cad-combo" opcoes={opcoes(cidades.lista)} valor={cidade}
            placeholder={placeholderCidade} desabilitado={!uf || cidades.estado === "carregando"}
            // Texto fora da lista não vale como cidade (só com a busca fora do ar).
            aoMudar={(v) => mudarCampos({ [chaveCidade]: v })} />
        )}
      </div>
    </>
  );
}
