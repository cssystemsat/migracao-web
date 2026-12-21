import { useMemo, useState, type ReactNode } from "react";
import { CORES_SSX, valoresDistintos, type Registro, type RespostaTransformar } from "./dados";

// Barra "Ajustar" de cada conversor: transformações em massa que rodam no
// servidor (/api/conversor-<tipo>/transformar) sobre todas as linhas. Mesmos
// botões, textos e mensagens da versão antiga (static/js/conversores/*.js).

export type AcoesAjuste = {
  transformar: (acao: string, params?: Record<string, unknown>, mensagem?: (d: RespostaTransformar) => string) => void;
  erro: (mensagem: string) => void;
  registros: Registro[];
  fileId: string;
};

const n = (d: RespostaTransformar, chave: string) => Number(d[chave] ?? 0);

function Coluna({ children }: { children: ReactNode }) {
  return <div className="convcli-coluna">{children}</div>;
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="convcli-grupo" role="group" aria-label={titulo}>
      <span className="convcli-grupo-titulo">{titulo}</span>
      {children}
    </div>
  );
}

function Linha({ children }: { children: ReactNode }) {
  return <div className="convcli-transformacao">{children}</div>;
}

function Botao({ titulo, onClick, children }: { titulo?: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="btn-secondary" title={titulo} onClick={onClick}>{children}</button>;
}

function CampoTexto({ rotulo, valor, aoMudar, placeholder, curto, maxLength }: {
  rotulo: string; valor: string; aoMudar: (v: string) => void; placeholder?: string; curto?: boolean; maxLength?: number;
}) {
  return (
    <label className="convcli-campo-rotulado">
      <span>{rotulo}</span>
      <input type="text" className={`convcli-input-inline${curto ? " convcli-input-ddd" : ""}`} value={valor}
        placeholder={placeholder} maxLength={maxLength} onChange={(e) => aoMudar(e.target.value)} />
    </label>
  );
}

function CampoDdd({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  return <CampoTexto rotulo="DDD padrão" valor={valor} aoMudar={aoMudar} placeholder="55" curto maxLength={2} />;
}

// "Preencher todas": grava o mesmo valor no campo em todas as linhas.
function PreencherTodas({ acoes, rotulo, campo, rotuloErro, placeholder, curto }: {
  acoes: AcoesAjuste; rotulo: string; campo: string; rotuloErro: string; placeholder?: string; curto?: boolean;
}) {
  const [valor, setValor] = useState("");
  const preencher = () => {
    const v = valor.trim();
    if (!v) return acoes.erro(`Informe ${rotuloErro} a ser preenchido.`);
    acoes.transformar("preencher_campo", { campo, valor: v }, (d) => `${n(d, "preenchidos")} linha(s) preenchida(s) com "${v}".`);
  };
  return (
    <Linha>
      <CampoTexto rotulo={rotulo} valor={valor} aoMudar={setValor} placeholder={placeholder} curto={curto} />
      <Botao onClick={preencher}>Preencher todas</Botao>
    </Linha>
  );
}

function Senhas({ acoes, aparar, mensagem }: { acoes: AcoesAjuste; aparar: boolean; mensagem?: (d: RespostaTransformar) => string }) {
  const [senha, setSenha] = useState("123456");
  const [sobrescrever, setSobrescrever] = useState(false);
  const preencher = () => {
    const v = aparar ? senha.trim() : senha;
    if (!v) return acoes.erro("Informe a senha a ser preenchida.");
    acoes.transformar("preencher_senhas", { senha: v, sobrescrever }, mensagem);
  };
  return (
    <Linha>
      <CampoTexto rotulo="Senha padrão" valor={senha} aoMudar={setSenha} placeholder="Senha" />
      <Botao onClick={preencher}>Preencher senhas</Botao>
      <label className="convcli-checkbox-inline">
        <input type="checkbox" checked={sobrescrever} onChange={(e) => setSobrescrever(e.target.checked)} />
        Sobrescrever já preenchidas
      </label>
    </Linha>
  );
}

// Escala de cores da SSX: escolhe UM código que vale para a planilha inteira.
function PreencherCor({ acoes, campo, rotulo }: { acoes: AcoesAjuste; campo: string; rotulo: string }) {
  const [cor, setCor] = useState<number | null>(null);
  const preencher = () => {
    if (!cor) return acoes.erro("Selecione uma cor na escala antes de preencher.");
    acoes.transformar("preencher_campo", { campo, valor: String(cor) }, (d) => `${n(d, "preenchidos")} linha(s) preenchida(s) com a cor ${cor}.`);
  };
  return (
    <Linha>
      <div className="convcli-campo-rotulado">
        <span>{rotulo}</span>
        <div className="conversor-cor-mini-grupo" role="group" aria-label={rotulo}>
          {CORES_SSX.map(({ codigo, hex }) => (
            <button key={codigo} type="button" className={`conversor-cor-mini${cor === codigo ? " selecionada" : ""}`}
              style={{ background: hex }} title={`Código ${codigo} (${hex})`} aria-pressed={cor === codigo}
              onClick={() => setCor(cor === codigo ? null : codigo)}>{codigo}</button>
          ))}
        </div>
      </div>
      <Botao onClick={preencher}>Preencher todas</Botao>
    </Linha>
  );
}

// "Padrão GT06": a lista de templates usados na planilha inteira aparece
// sozinha; "Aplicar" põe um 0 no início da identificação e do código de
// integração dos templates marcados, "Limpar" tira (sem nenhum marcado, vale
// para todos, depois de confirmar).
function PadraoGt06({ acoes, campoTemplate, vazio, alvo, tituloAplicar, tituloLimpar }: {
  acoes: AcoesAjuste; campoTemplate: string; vazio: string; alvo: string; tituloAplicar: string; tituloLimpar: string;
}) {
  const templates = useMemo(() => valoresDistintos(acoes.registros, [campoTemplate]), [acoes.registros, campoTemplate]);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const selecionados = templates.filter((t) => marcados.has(t));
  const alternar = (t: string, marcar: boolean) => setMarcados((s) => {
    const novo = new Set(s);
    if (marcar) novo.add(t); else novo.delete(t);
    return novo;
  });
  const sufixo = selecionados.length ? ` para o(s) template(s): ${selecionados.join(", ")}.` : " (todos os templates).";
  const aplicar = () => {
    if (!selecionados.length) return acoes.erro("Selecione ao menos um template antes de aplicar o padrão GT06.");
    acoes.transformar("aplicar_gt06", { templates: selecionados }, (d) =>
      `${n(d, "ajustados")} identificação(ões) e ${n(d, "ajustados_codigo_integracao")} código(s) de integração${alvo} ajustado(s) (zero inicial)${sufixo}`);
  };
  const limpar = () => {
    if (!selecionados.length && !confirm("Nenhum template selecionado. Isso vai remover o zero inicial da identificação e do código de integração de TODOS os templates da lista. Confirma?")) return;
    acoes.transformar("limpar_gt06", { templates: selecionados }, (d) =>
      `${n(d, "ajustados")} identificação(ões) e ${n(d, "ajustados_codigo_integracao")} código(s) de integração${alvo} com o zero inicial removido${sufixo}`);
  };
  return (
    <Grupo titulo="Padrão GT06">
      {!templates.length ? <p className="convvei-gt06-vazio placeholder">{vazio}</p> : (
        <>
          <div className="convvei-gt06-lista">
            {templates.map((t) => (
              <label key={t} className="convcli-checkbox-inline">
                <input type="checkbox" checked={marcados.has(t)} onChange={(e) => alternar(t, e.target.checked)} />
                {t}
              </label>
            ))}
          </div>
          <Linha>
            <Botao titulo={tituloAplicar} onClick={aplicar}>Aplicar padrão GT06</Botao>
            <Botao titulo={tituloLimpar} onClick={limpar}>Limpar padrão GT06</Botao>
          </Linha>
        </>
      )}
    </Grupo>
  );
}

function repetir(acoes: AcoesAjuste, origem: string, destino: string, texto: string) {
  acoes.transformar("repetir_campo", { origem, destino }, (d) => `${n(d, "repetidos")} ${texto}`);
}

// --- Clientes ---
export function AjustesClientes({ acoes }: { acoes: AcoesAjuste }) {
  const [ddd, setDdd] = useState("55");
  const [dominio, setDominio] = useState("");
  const [template, setTemplate] = useState("");
  const [perfil, setPerfil] = useState("");
  return (
    <>
      <Coluna>
        <Grupo titulo="Documento e tipo">
          <Linha>
            <Botao onClick={() => acoes.transformar("limpar_documentos")}>Limpar CPF/CNPJ</Botao>
            <Botao onClick={() => acoes.transformar("ajustar_tipo_pessoa", {}, (d) =>
              `${n(d, "pessoas_fisicas")} pessoa(s) física(s), ${n(d, "pessoas_juridicas")} pessoa(s) jurídica(s) identificada(s)`
              + (n(d, "indefinidos") ? ` e ${n(d, "indefinidos")} linha(s) sem CPF/CNPJ reconhecível (correção manual).` : "."))}>
              Ajustar tipo de pessoa
            </Botao>
          </Linha>
        </Grupo>
        <Grupo titulo="Endereço">
          <Linha>
            <Botao titulo="Separa um endereço digitado numa frase só (no campo Logradouro) em rua, número, complemento, bairro, cidade, estado e CEP"
              onClick={() => acoes.transformar("separar_endereco", {}, (d) =>
                `${n(d, "enderecos_separados")} endereço(s) separado(s)`
                + (n(d, "enderecos_ignorados") ? ` e ${n(d, "enderecos_ignorados")} linha(s) sem endereço combinado reconhecível (já estava só a rua, ou vazio).` : "."))}>
              Separar endereço
            </Botao>
          </Linha>
        </Grupo>
        <Grupo titulo="Telefone">
          <Linha>
            <CampoDdd valor={ddd} aoMudar={setDdd} />
            <Botao titulo="Limpa a formatação, completa o DDD quando faltar e classifica fixo x celular"
              onClick={() => acoes.transformar("ajustar_telefones", { ddd_padrao: ddd.trim() || "55" }, (d) =>
                `${n(d, "telefones_ajustados")} telefone(s) ajustado(s)`
                + (n(d, "telefones_nao_reconhecidos") ? ` e ${n(d, "telefones_nao_reconhecidos")} número(s) com quantidade de dígitos não reconhecida (correção manual).` : "."))}>
              Ajustar telefones
            </Botao>
          </Linha>
        </Grupo>
      </Coluna>
      <Coluna>
        <Grupo titulo="Login e senha">
          <Linha>
            <CampoTexto rotulo="Domínio" valor={dominio} aoMudar={setDominio} placeholder="dominio.com.br" />
            <Botao onClick={() => {
              if (!dominio.trim()) return acoes.erro("Informe o domínio pra gerar os logins ausentes.");
              acoes.transformar("gerar_emails", { dominio: dominio.trim() });
            }}>Gerar logins ausentes</Botao>
          </Linha>
          <Senhas acoes={acoes} aparar />
          <Linha>
            <Botao titulo="Copia o Nome do cliente para o campo Nome do usuário em todas as linhas"
              onClick={() => acoes.transformar("repetir_nome_usuario", {}, (d) => `${n(d, "repetidos")} nome(s) repetido(s) em Nome do usuário.`)}>
              Repetir nome em Nome do usuário
            </Botao>
          </Linha>
        </Grupo>
      </Coluna>
      <Coluna>
        <Grupo titulo="Integração">
          <Linha>
            <Botao titulo="Copia o Código de integração para o campo Código integração pessoa em todas as linhas"
              onClick={() => acoes.transformar("repetir_codigo_integracao_pessoa", {}, (d) => `${n(d, "repetidos")} código(s) repetido(s) em Código integração pessoa.`)}>
              Repetir código em Código integração pessoa
            </Botao>
          </Linha>
        </Grupo>
        <Grupo titulo="Preencher para todas as linhas">
          <Linha>
            <CampoTexto rotulo="Template do cliente" valor={template} aoMudar={setTemplate} placeholder="ex.: Padrão" />
            <Botao onClick={() => {
              const v = template.trim();
              if (!v) return acoes.erro("Informe o template do cliente a ser preenchido.");
              acoes.transformar("preencher_template_cliente", { valor: v }, (d) => `${n(d, "preenchidos")} linha(s) preenchida(s) com o template "${v}".`);
            }}>Preencher todas</Botao>
          </Linha>
          <Linha>
            <CampoTexto rotulo="Perfil de acesso" valor={perfil} aoMudar={setPerfil} placeholder="ex.: Administrador" />
            <Botao onClick={() => {
              const v = perfil.trim();
              if (!v) return acoes.erro("Informe o perfil de acesso a ser preenchido.");
              acoes.transformar("preencher_perfil_acesso", { valor: v }, (d) => `${n(d, "preenchidos")} linha(s) preenchida(s) com o perfil "${v}".`);
            }}>Preencher todas</Botao>
          </Linha>
        </Grupo>
      </Coluna>
    </>
  );
}

// --- Veículos ---
const STATUS_MAPA = [
  { campo: "exibir_status_ignicao", rotulo: "Exibir status ignição" },
  { campo: "exibir_status_operacional", rotulo: "Exibir status operacional" },
  { campo: "exibir_status_gps", rotulo: "Exibir status GPS" },
  { campo: "exibir_status_violacao", rotulo: "Exibir status violação" },
];

export function AjustesVeiculos({ acoes }: { acoes: AcoesAjuste }) {
  const [ddd, setDdd] = useState("55");
  const [statusMarcados, setStatusMarcados] = useState<Set<string>>(new Set());
  const preencherStatus = () => {
    // Os 4 campos são sempre preenchidos: marcado -> 1, não marcado -> 0.
    const campos = STATUS_MAPA.filter((s) => statusMarcados.has(s.campo)).map((s) => s.campo);
    acoes.transformar("preencher_status", { campos }, (d) => {
      const porCampo = (d.preenchidos_por_campo || {}) as Record<string, number>;
      return STATUS_MAPA.map((s) => `${s.rotulo} = ${campos.includes(s.campo) ? "1" : "0"} (${porCampo[s.campo] ?? 0} linha(s))`).join("; ") + ".";
    });
  };
  return (
    <>
      <Coluna>
        <Grupo titulo="Placa">
          <Linha>
            <Botao titulo="Remove espaço/hífen e deixa maiúscula"
              onClick={() => acoes.transformar("limpar_campo", { campo: "placa" }, (d) => `${n(d, "ajustados")} placa(s) limpa(s).`)}>Limpar placa</Botao>
          </Linha>
        </Grupo>
        <Grupo titulo="Chips dos rastreadores">
          <Linha>
            <CampoDdd valor={ddd} aoMudar={setDdd} />
            <Botao titulo="Limpa a formatação e completa DDI/DDD quando faltar, nos até 4 chips (2 rastreadores x 2 SIM cards)"
              onClick={() => acoes.transformar("ajustar_chips", { ddd_padrao: ddd.trim() || "55" }, (d) => `${n(d, "linhas_ajustadas")} linha(s) com DDI/DDD de chip ajustado(s).`)}>
              Ajustar DDI/DDD dos chips
            </Botao>
          </Linha>
        </Grupo>
        <PadraoGt06 key={acoes.fileId} acoes={acoes} campoTemplate="rastreador1_template" alvo=" de Rastreador 1"
          vazio="Nenhum template de Rastreador 1 na planilha ainda — mapeie/preencha a coluna pra ver a lista aqui."
          tituloAplicar="Adiciona um 0 no início da identificação E do código de integração (Rastreador 1) dos templates marcados"
          tituloLimpar="Remove só o 1º 0 do início da identificação E do código de integração (Rastreador 1) dos templates marcados — sem nenhum marcado, pede confirmação e aplica a todos" />
      </Coluna>
      <Coluna>
        <Grupo titulo="Copiar campos">
          <Linha>
            <Botao titulo="Copia o Código de integração do veículo para o Código de integração do veículo do cliente em todas as linhas"
              onClick={() => repetir(acoes, "codigo_integracao_veiculo", "veiculo_cliente", "código(s) de veículo repetido(s) em Código de integração do veículo do cliente.")}>
              Cód. de integração do veículo → Cód. de integ. do veículo do cliente
            </Botao>
            <Botao titulo="Copia a Placa para o campo Identificação em todas as linhas"
              onClick={() => repetir(acoes, "placa", "identificacao", "placa(s) repetida(s) em Identificação.")}>Placa → Identificação</Botao>
            <Botao titulo="Copia a Placa para o Código de integração do veículo em todas as linhas"
              onClick={() => repetir(acoes, "placa", "codigo_integracao_veiculo", "placa(s) repetida(s) em Código de integração do veículo.")}>Placa → Cód. de integração</Botao>
            <Botao titulo="Copia a Identificação do Rastreador 1 para o Código de integração dele em todas as linhas"
              onClick={() => repetir(acoes, "rastreador1_identificacao", "rastreador1_codigo_integracao", "identificação(ões) repetida(s) em Código de integração (Rastreador 1).")}>
              Rastreador 1 - Identificação → Rastreador 1 - Cód. de integração
            </Botao>
          </Linha>
        </Grupo>
        <Grupo titulo="Ícone do mapa e status">
          <PreencherTodas acoes={acoes} rotulo="Ícone (1-64)" campo="icone_mapa" rotuloErro="o ícone do mapa" placeholder="ex.: 12" curto />
          <PreencherCor acoes={acoes} campo="cor_icone_mapa" rotulo="Cor (1-13)" />
          <Linha>
            {STATUS_MAPA.map((s) => (
              <label key={s.campo} className="convcli-checkbox-inline">
                <input type="checkbox" checked={statusMarcados.has(s.campo)} onChange={(e) => setStatusMarcados((atual) => {
                  const novo = new Set(atual);
                  if (e.target.checked) novo.add(s.campo); else novo.delete(s.campo);
                  return novo;
                })} />
                {s.rotulo}
              </label>
            ))}
            <Botao titulo="Preenche com 1 só os status marcados acima, em todas as linhas" onClick={preencherStatus}>Preencher todas</Botao>
          </Linha>
        </Grupo>
      </Coluna>
    </>
  );
}

// --- Rastreadores ---
export function AjustesRastreadores({ acoes }: { acoes: AcoesAjuste }) {
  const limparCampo = (campo: string, rotulo: string) =>
    acoes.transformar("limpar_campo", { campo }, (d) => `${n(d, "ajustados")} ${rotulo} limpo(s).`);
  const dica = "Remove espaço/hífen e deixa só os dígitos";
  return (
    <>
      <Coluna>
        <Grupo titulo="Limpar formatação">
          <Linha>
            <Botao titulo={dica} onClick={() => limparCampo("iccid1", "ICCID1")}>Limpar ICCID1</Botao>
            <Botao titulo={dica} onClick={() => limparCampo("iccid2", "ICCID2")}>Limpar ICCID2</Botao>
            <Botao titulo={dica} onClick={() => limparCampo("imei", "IMEI")}>Limpar IMEI</Botao>
          </Linha>
        </Grupo>
        <Grupo titulo="Copiar campos">
          <Linha>
            <Botao titulo="Copia a Identificação para o Código de integração em todas as linhas"
              onClick={() => repetir(acoes, "identificacao", "codigo_integracao", "identificação(ões) repetida(s) em Código de integração.")}>
              Identificação → Código de integração
            </Botao>
          </Linha>
        </Grupo>
        <PadraoGt06 key={acoes.fileId} acoes={acoes} campoTemplate="template" alvo=""
          vazio="Nenhum template na planilha ainda — mapeie/preencha a coluna pra ver a lista aqui."
          tituloAplicar="Adiciona um 0 no início da identificação E do código de integração dos templates marcados"
          tituloLimpar="Remove só o 1º 0 do início da identificação E do código de integração dos templates marcados — sem nenhum marcado, pede confirmação e aplica a todos" />
      </Coluna>
      <Coluna>
        <Grupo titulo="Preencher em massa">
          <PreencherTodas acoes={acoes} rotulo="Template" campo="template" rotuloErro="o template" placeholder="código do template" />
          <PreencherTodas acoes={acoes} rotulo="Status" campo="status" rotuloErro="o status" placeholder="código do status" />
          <PreencherTodas acoes={acoes} rotulo="Código do cliente" campo="codigo_integracao_cliente" rotuloErro="o código do cliente" placeholder="código de integração" />
        </Grupo>
      </Coluna>
    </>
  );
}

// --- SIM cards ---
export function AjustesSimcards({ acoes }: { acoes: AcoesAjuste }) {
  const [ddd, setDdd] = useState("55");
  return (
    <>
      <Coluna>
        <Grupo titulo="ICCID">
          <Linha>
            <Botao titulo="Remove espaço/hífen e deixa só os dígitos"
              onClick={() => acoes.transformar("limpar_campo", { campo: "iccid" }, (d) => `${n(d, "ajustados")} ICCID limpo(s).`)}>Limpar ICCID</Botao>
          </Linha>
        </Grupo>
        <Grupo titulo="Telefone do chip">
          <Linha>
            <CampoDdd valor={ddd} aoMudar={setDdd} />
            <Botao titulo="Limpa a formatação e separa DDI/DDD/Telefone, completando o DDI quando faltar"
              onClick={() => acoes.transformar("ajustar_telefone", { ddd_padrao: ddd.trim() || "55" }, (d) => `${n(d, "linhas_ajustadas")} linha(s) com DDI/DDD do telefone ajustado(s).`)}>
              Ajustar DDI/DDD/Telefone
            </Botao>
          </Linha>
        </Grupo>
      </Coluna>
      <Coluna>
        <Grupo titulo="Preencher em massa">
          <PreencherTodas acoes={acoes} rotulo="Domínio da APN" campo="apn_dominio" rotuloErro="o domínio da APN" placeholder="ex.: claro.com.br" />
          <PreencherTodas acoes={acoes} rotulo="Dia de corte" campo="dia_corte" rotuloErro="o dia de corte" placeholder="ex.: 5" curto />
        </Grupo>
      </Coluna>
    </>
  );
}

// --- Colaboradores ---
export function AjustesColaboradores({ acoes }: { acoes: AcoesAjuste }) {
  const [ddd, setDdd] = useState("55");
  return (
    <>
      <Coluna>
        <Grupo titulo="Documento">
          <Linha><Botao onClick={() => acoes.transformar("limpar_cpf")}>Limpar CPF</Botao></Linha>
        </Grupo>
        <Grupo titulo="Celular">
          <Linha>
            <CampoDdd valor={ddd} aoMudar={setDdd} />
            <Botao titulo="Limpa a formatação e separa DDI/DDD/Celular, completando o DDI quando faltar"
              onClick={() => acoes.transformar("ajustar_telefone", { ddd_padrao: ddd.trim() || "55" }, (d) => `${n(d, "linhas_ajustadas")} linha(s) com DDI/DDD/Celular ajustado(s).`)}>
              Ajustar DDI/DDD/Celular
            </Botao>
          </Linha>
        </Grupo>
      </Coluna>
      <Coluna>
        <Grupo titulo="Login e senha">
          <Senhas acoes={acoes} aparar={false} mensagem={(d) => `${n(d, "total_alterados")} senha(s) preenchida(s).`} />
        </Grupo>
      </Coluna>
      <Coluna>
        <Grupo titulo="Preencher para todas as linhas">
          <PreencherTodas acoes={acoes} rotulo="Cargo" campo="cargo" rotuloErro="o cargo" placeholder="ex.: C001" />
          <PreencherTodas acoes={acoes} rotulo="Perfil de acesso" campo="perfil_acesso" rotuloErro="o perfil de acesso" placeholder="ex.: P001" />
          <PreencherTodas acoes={acoes} rotulo="Unidade organizacional" campo="unidade_organizacional" rotuloErro="a unidade organizacional" placeholder="ex.: UO001" />
        </Grupo>
      </Coluna>
    </>
  );
}

// --- Unidades Organizacionais ---
export function AjustesUo({ acoes }: { acoes: AcoesAjuste }) {
  return (
    <Coluna>
      <Grupo titulo="Preencher em massa">
        <PreencherTodas acoes={acoes} rotulo="Tipo da Unidade Organizacional" campo="tipo" rotuloErro="o tipo da Unidade Organizacional" placeholder="ex.: Filial" />
        <PreencherTodas acoes={acoes} rotulo="Código de integração do cliente" campo="codigo_integracao_cliente" rotuloErro="o código de integração do cliente" placeholder="ex.: CLI001" />
        <PreencherTodas acoes={acoes} rotulo="Código da Unidade Organizacional pai" campo="unidade_pai" rotuloErro="o código da Unidade Organizacional pai" placeholder="ex.: UO001" />
      </Grupo>
    </Coluna>
  );
}

// --- Áreas ---
export function AjustesAreas({ acoes }: { acoes: AcoesAjuste }) {
  const [tolerancia, setTolerancia] = useState("");
  const preencherTolerancia = () => {
    // Vazio limpa a tolerância de todas as linhas.
    const v = tolerancia.trim();
    acoes.transformar("preencher_campo", { campo: "tolerancia", valor: v }, (d) =>
      v ? `${n(d, "preenchidos")} linha(s) preenchida(s) com tolerância "${v}".` : `${n(d, "preenchidos")} linha(s) com a tolerância limpa.`);
  };
  return (
    <>
      <Coluna>
        <Grupo titulo="Coordenadas">
          <Linha>
            <Botao titulo="Reescreve todas as linhas no formato do manual: longitude espaço latitude, pontos separados por vírgula, separador decimal sempre ponto"
              onClick={() => acoes.transformar("padronizar_coordenadas", {}, (d) =>
                n(d, "padronizados") ? `${n(d, "padronizados")} linha(s) com coordenadas padronizadas.` : "Todas as coordenadas já estavam no formato padrão.")}>
              Padronizar formato
            </Botao>
            <Botao titulo="Troca a ordem dos dois números de cada ponto — use quando a planilha de origem vier com latitude antes da longitude"
              onClick={() => acoes.transformar("inverter_lat_long", {}, (d) =>
                n(d, "invertidos") ? `${n(d, "invertidos")} linha(s) com a ordem das coordenadas invertida.` : "Nenhuma linha tinha coordenadas pra inverter.")}>
              Inverter lat/long
            </Botao>
            <Botao titulo="Nas linhas do tipo Área cujo polígono ainda não está fechado, repete o 1º ponto no final"
              onClick={() => acoes.transformar("fechar_anel", {}, (d) => `${n(d, "fechados")} área(s) com o anel fechado.`)}>
              Fechar anel das áreas
            </Botao>
          </Linha>
        </Grupo>
      </Coluna>
      <Coluna>
        <Grupo titulo="Preencher em massa">
          <Linha>
            <CampoTexto rotulo="Tolerância (metros)" valor={tolerancia} aoMudar={setTolerancia} placeholder="vazio = limpar" curto />
            <Botao titulo="Preenche todas as linhas com o valor informado; deixe o campo vazio e clique pra limpar a tolerância de todas as linhas"
              onClick={preencherTolerancia}>Preencher todas</Botao>
          </Linha>
          <PreencherTodas acoes={acoes} rotulo="Categoria" campo="categoria" rotuloErro="a categoria" placeholder="cód. de integração" />
          <PreencherTodas acoes={acoes} rotulo="Grupo" campo="grupo" rotuloErro="o grupo" placeholder="cód. de integração" />
          <PreencherCor acoes={acoes} campo="cor" rotulo="Cor (1-13)" />
        </Grupo>
      </Coluna>
    </>
  );
}
