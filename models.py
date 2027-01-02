"""Tabelas do banco relacional (Postgres em produção / SQLite local) que guardam
o log de auditoria e o histórico do cliente — ver plano em
C:\\Users\\eduarda.melo\\.claude\\plans\\wild-hopping-hippo.md.

Roda em paralelo ao Firestore, não substitui: `cliente_id`/`usuario_id`/
`tarefa_id` aqui são referências soltas (string) pros docs que continuam no
Firestore — não são FK de verdade, porque não existe FK entre bancos
diferentes. As FKs de verdade (log_auditoria <-> log_auditoria_mudanca /
historico_cliente) são as que ficam 100% dentro deste banco.
"""
from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, JSON, LargeBinary, Numeric, Text, UniqueConstraint, false, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


def _agora():
    return datetime.now(timezone.utc)


# Permissões por aba (perfis de acesso, 2026-12-09): JSONB no Postgres, JSON no
# SQLite (testes/servidor local). none_as_null: None vira NULL de verdade —
# em usuarios.permissoes_personalizadas, NULL (segue o template) e {}
# (personalizado sem nenhuma aba) são coisas diferentes.
JSON_PERMISSOES = JSON(none_as_null=True).with_variant(JSONB(none_as_null=True), "postgresql")

# Dados de jobs longos (2026-12-09): JSONB no Postgres — o append de logs usa
# o operador || do JSONB (ver jobs_sql.py) — e JSON no SQLite.
JSON_JOBS = JSON(none_as_null=True).with_variant(JSONB(none_as_null=True), "postgresql")


class LogAuditoria(Base):
    """Registro técnico e IMUTÁVEL de uma ação de escrita no sistema — nunca
    existe rota de editar/excluir isso, em nenhum perfil."""

    __tablename__ = "log_auditoria"

    id: Mapped[int] = mapped_column(primary_key=True)
    timestamp: Mapped[datetime] = mapped_column(default=_agora, index=True)

    usuario_id: Mapped[str] = mapped_column(index=True)
    usuario_nome: Mapped[str] = mapped_column(default="")

    acao: Mapped[str] = mapped_column()  # "criar" | "editar" | "excluir" | "concluir" | "reabrir" | ...
    entidade_tipo: Mapped[str] = mapped_column()  # "cliente" | "tarefa" | "usuario" | "credencial" | ...
    entidade_id: Mapped[str] = mapped_column()
    entidade_nome: Mapped[str] = mapped_column(default="")

    origem: Mapped[str] = mapped_column(default="web")
    metadados: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    mudancas: Mapped[list["LogAuditoriaMudanca"]] = relationship(
        back_populates="log", cascade="all, delete-orphan", order_by="LogAuditoriaMudanca.id"
    )

    __table_args__ = (
        Index("ix_log_auditoria_entidade", "entidade_tipo", "entidade_id"),
    )


class LogAuditoriaMudanca(Base):
    """Uma linha por campo alterado numa ação de auditoria — tabela filha
    normalizada (só faz sentido separar assim porque agora estamos em SQL:
    dá pra ter FK de verdade com ON DELETE CASCADE)."""

    __tablename__ = "log_auditoria_mudanca"

    id: Mapped[int] = mapped_column(primary_key=True)
    log_auditoria_id: Mapped[int] = mapped_column(ForeignKey("log_auditoria.id", ondelete="CASCADE"), index=True)

    campo: Mapped[str] = mapped_column()
    rotulo: Mapped[str] = mapped_column(default="")
    valor_de: Mapped[str | None] = mapped_column(Text, nullable=True)
    valor_para: Mapped[str | None] = mapped_column(Text, nullable=True)

    log: Mapped["LogAuditoria"] = relationship(back_populates="mudancas")


class Usuario(Base):
    """Login da própria ferramenta (não confundir com credencial da SSX).

    ATIVA — fonte de verdade de login, substituindo a coleção "app_usuarios"
    do Firestore (mantida intacta lá só como backup, sem prazo de remoção).

    `id` usa o MESMO valor que o documento tinha no Firestore (não um Integer
    auto-incremento) — tarefas.responsavel_id/criado_por, log_auditoria.usuario_id,
    historico_cliente.autor_id e o cookie de sessão guardam essa mesma string
    solta. Usuário novo criado depois da migração ganha um id novo via
    uuid.uuid4().hex, no mesmo formato "opaco" que o Firestore já gerava.

    Foto do perfil fica em tabela própria (`UsuarioFoto`), não aqui — é um
    blob base64 que pode chegar a ~700KB e só é lido em poucos pontos
    (login, tela de Minha Conta, endpoint de avatar); mantê-la fora evita
    carregar esse peso em listagens em massa (lista de usuários, dropdown de
    responsável, mapa de telefones, aniversariantes do dia)."""

    __tablename__ = "usuarios"

    id: Mapped[str] = mapped_column(primary_key=True)
    usuario: Mapped[str] = mapped_column(unique=True)
    usuario_norm: Mapped[str] = mapped_column(unique=True, index=True)
    senha_hash: Mapped[str] = mapped_column()

    perfil: Mapped[str] = mapped_column(default="analista")  # "adm" | "analista" | "visualizacao"
    # area: "Comercial" | "Suporte" | "Treinamento" | "CS" | "Financeiro"
    # (app.AREAS_USUARIO). Junto com a carteira decide as listas de
    # responsável (ver tem_carteira). A subárea saiu em 2026-12-05.
    area: Mapped[str | None] = mapped_column(nullable=True)
    # "Analista" | "Supervisor" | "Gestor" — só informativo; as permissões
    # continuam vindo de `perfil` (ver HISTORICO_DECISOES).
    cargo: Mapped[str | None] = mapped_column(nullable=True)
    # Carteira de clientes (2026-12-05). A ÁREA decide em qual lista de
    # responsável a pessoa entra: CS -> CSM/Implantador, nas fases de
    # UsuarioCarteiraFase (mín. 1); Comercial -> Consultor Comercial, sem
    # fase. Outras áreas nunca têm carteira. Regras em usuarios_sql
    # (validar_atribuicoes). Supervisão fica em UsuarioSupervisaoFase.
    tem_carteira: Mapped[bool] = mapped_column(default=False, server_default="false")

    # Liga esse login a um nome da lista de Responsável dos clientes (CSM) —
    # texto livre porque nem todo CS listado tem conta no app (ver decisão
    # 6.4 do schema_relacional_alvo_v3).
    nome_responsavel: Mapped[str] = mapped_column(default="")

    # Senha definida/restaurada por um admin (2026-12-01): no próximo acesso o
    # app sugere trocar por uma senha pessoal. Vira False quando a própria
    # pessoa troca a senha.
    senha_provisoria: Mapped[bool] = mapped_column(default=False, server_default="false")

    # Campos de "Minha Conta".
    nome: Mapped[str] = mapped_column(default="")
    sobrenome: Mapped[str] = mapped_column(default="")
    aniversario: Mapped[str] = mapped_column(default="")  # "MM-DD"
    telefone_profissional: Mapped[str] = mapped_column(default="")
    email: Mapped[str] = mapped_column(default="")

    # "YYYY-MM-DD" da última vez que o post automático de aniversário (feed)
    # rodou pra este usuário — None/nunca é diferente de string vazia, por
    # isso nullable em vez de default="" como os outros campos de texto.
    aniversario_post_em: Mapped[str | None] = mapped_column(nullable=True, default=None)

    # Controle de usuários ativos (2026-12-02). Conta desativada não loga,
    # cai da sessão em até ~1 min e some dos selects/menções — o histórico
    # (tarefas, posts, auditoria) continua apontando pro id normalmente.
    ativo: Mapped[bool] = mapped_column(default=True, server_default="true")
    # Atualizado a cada requisição (com intervalo mínimo, ver
    # app._registrar_presenca) e pelo heartbeat do navegador — serve tanto
    # pro "Último acesso" (Configurações > Usuários) quanto pro "online agora".
    ultimo_acesso: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Perfil de acesso por aba (2026-12-09, etapa 1 — ver permissoes.py).
    # Ligado a um template: mudar o template muda pra todo mundo que usa.
    # permissoes_personalizadas: None = segue o template; dict = personalizado
    # (para de seguir; {} = nenhuma aba além das sempre liberadas). O template
    # continua guardado como "baseado em" pra poder voltar a segui-lo.
    perfil_acesso_id: Mapped[int | None] = mapped_column(
        ForeignKey("perfis_acesso.id", ondelete="RESTRICT"), nullable=True, index=True)
    permissoes_personalizadas: Mapped[dict | None] = mapped_column(JSON_PERMISSOES, nullable=True)


class PerfilAcesso(Base):
    """Template de abas liberadas (Configurações → Templates → Perfis de
    acesso). `permissoes` no formato de permissoes.py ({"chave": ["ver"]}).
    `area` só organiza/sugere o template ao criar usuário (não amarra nada).
    Excluir com usuário ligado é bloqueado (409 na API + FK RESTRICT)."""

    __tablename__ = "perfis_acesso"

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(unique=True)
    descricao: Mapped[str] = mapped_column(Text, default="", server_default="")
    area: Mapped[str | None] = mapped_column(nullable=True)
    permissoes: Mapped[dict] = mapped_column(JSON_PERMISSOES, default=dict)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, onupdate=_agora)


# Fases da equipe (mesmos códigos de clientes_sql.FASES_VIDA_ORDEM). Fonte
# única: usuarios_sql.FASES_EQUIPE — o CHECK abaixo precisa bater com ela.
_CHECK_FASE_EQUIPE = "fase IN ('implantacao', 'onboarding', 'ongoing')"


class UsuarioCarteiraFase(Base):
    """Fases em que um usuário de CS tem carteira (CSM: fase = estagio do
    cliente; Implantador: fase "implantacao"). Só faz sentido com
    Usuario.tem_carteira e área CS."""

    __tablename__ = "usuario_carteira_fases"
    __table_args__ = (CheckConstraint(_CHECK_FASE_EQUIPE, name="ck_usuario_carteira_fases_fase"),)

    usuario_id: Mapped[str] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True)
    fase: Mapped[str] = mapped_column(primary_key=True)


class UsuarioSupervisaoFase(Base):
    """Fases que um usuário de CS supervisiona. Não concede permissão — só
    alimenta a sugestão de acompanhantes das Flags."""

    __tablename__ = "usuario_supervisao_fases"
    __table_args__ = (CheckConstraint(_CHECK_FASE_EQUIPE, name="ck_usuario_supervisao_fases_fase"),)

    usuario_id: Mapped[str] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True)
    fase: Mapped[str] = mapped_column(primary_key=True, index=True)


class UsuarioFoto(Base):
    """Extensão 1:1 de Usuario, só pra foto de perfil (ver docstring de
    Usuario). Sem linha = sem foto — mais simples que coluna nullable, e
    ON DELETE CASCADE já limpa isso sozinho ao excluir o usuário."""

    __tablename__ = "usuario_foto"

    usuario_id: Mapped[str] = mapped_column(
        ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True
    )
    foto: Mapped[str] = mapped_column(Text)


class HistoricoCliente(Base):
    """Timeline curada de um cliente — o que aparece na aba Histórico da
    Ficha. `tipo == "manual"` é editável só pelo autor ou um admin; os
    outros tipos (auditoria/tarefa) só mudam via processo automático."""

    __tablename__ = "historico_cliente"

    id: Mapped[int] = mapped_column(primary_key=True)

    cliente_id: Mapped[str] = mapped_column(index=True)
    idcentral: Mapped[str] = mapped_column(default="")
    cliente_nome: Mapped[str] = mapped_column(default="")

    tipo: Mapped[str] = mapped_column()  # "manual" | "auditoria" | "tarefa"
    origem: Mapped[str] = mapped_column(default="")  # rótulo de exibição
    titulo: Mapped[str] = mapped_column()
    descricao: Mapped[str | None] = mapped_column(Text, nullable=True)

    autor_id: Mapped[str] = mapped_column(default="")
    autor_nome: Mapped[str] = mapped_column(default="")

    criado_em: Mapped[datetime] = mapped_column(default=_agora)

    tarefa_id: Mapped[str | None] = mapped_column(nullable=True)
    log_auditoria_id: Mapped[int | None] = mapped_column(
        ForeignKey("log_auditoria.id", ondelete="SET NULL"), nullable=True
    )

    editavel: Mapped[bool] = mapped_column(default=False)

    __table_args__ = (
        Index("ix_historico_cliente_timeline", "cliente_id", "criado_em"),
    )


class Cliente(Base):
    """Cadastro único de cliente (ver docs/HISTORICO_DECISOES.md — unificação
    de implantação/migração). `csm`/`vendedor` do Firestore eram texto livre;
    aqui ganham FK de verdade pra Usuario (nullable, porque nem todo CS/
    vendedor tem login — planilha de CS sincroniza por nome, às vezes sem
    bater com nenhum Usuario) com o nome sempre denormalizado em `*_nome`
    pra exibição/fallback quando a FK não resolve.

    `marcos_*`/`motivo_atraso` ficam como JSON (sem normalizar em tabelas) —
    é checklist aninhado de profundidade variável, sem necessidade hoje de
    query relacional dentro dele (decisão explícita)."""

    __tablename__ = "clientes"

    id: Mapped[int] = mapped_column(primary_key=True)
    idcentral: Mapped[str] = mapped_column(unique=True, index=True)
    cliente: Mapped[str] = mapped_column()
    tem_implantacao: Mapped[bool] = mapped_column(default=True)

    data_entrada: Mapped[str] = mapped_column(default="")
    objetivo: Mapped[str] = mapped_column(Text, default="")
    descricao_implantacao: Mapped[str] = mapped_column(Text, default="")
    valor_contrato: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)

    responsavel_usuario_id: Mapped[str | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True, index=True
    )
    csm_nome: Mapped[str] = mapped_column(default="")
    vendedor_usuario_id: Mapped[str | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True, index=True
    )
    vendedor_nome: Mapped[str] = mapped_column(default="")
    # Implantador: responsável pela trilha de Implantação, em paralelo ao CS
    # de onboarding (responsavel_usuario_id/csm_nome). Ver
    # docs/HISTORICO_DECISOES.md (2026-12-01).
    implantador_usuario_id: Mapped[str | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True, index=True
    )
    implantador_nome: Mapped[str] = mapped_column(default="")

    etapa: Mapped[str] = mapped_column(default="marco-1")
    # Fase de vida: só "onboarding" -> "ongoing" desde 2026-12-01 (a
    # Implantação virou trilha paralela: switch `implantado` + implantador).
    estagio: Mapped[str] = mapped_column(default="onboarding")
    # Fase de vida em que o cliente ENTROU (nunca muda depois da criação) —
    # cliente antigo que entra direto em Onboarding/Ongoing não conta nos
    # dados das fases anteriores (ver clientes_sql.fases_entrada_que_contam).
    fase_entrada: Mapped[str] = mapped_column(default="implantacao", server_default="implantacao")
    momento: Mapped[str] = mapped_column(default="")
    # "Yellow Flag" | "Red Flag" | "Black Flag" | "". Desde 2026-12-05 é
    # DERIVADO da ocorrência aberta (models.Flag) — só flags_sql escreve aqui;
    # formulário, sync da planilha e importação não mexem mais.
    flag: Mapped[str] = mapped_column(default="")
    # LEGADO (página Flags antiga, 2026-12-01) — espelhados por flags_sql
    # enquanto a página antiga existir; saem quando a página nova (ocorrências)
    # entrar. Status vazio = "Nova Flag".
    flag_status: Mapped[str] = mapped_column(default="", server_default="")
    flag_problema: Mapped[str] = mapped_column(Text, default="", server_default="")
    flag_prazo: Mapped[str] = mapped_column(default="", server_default="")
    persona: Mapped[str] = mapped_column(default="")

    decisor_nome: Mapped[str] = mapped_column(default="")
    decisor_whatsapp: Mapped[str] = mapped_column(default="")
    # E-mail do cliente (2026-12-23): preenche os e-mails da aba Ações.
    email: Mapped[str] = mapped_column(default="", server_default="")
    # Localização do CLIENTE (não do decisor) — nome de coluna corrigido em
    # 2026-11-25 (ver docs/HISTORICO_DECISOES.md); antes se chamava
    # decisor_estado/decisor_cidade por erro de nomenclatura.
    estado: Mapped[str] = mapped_column(default="")
    cidade: Mapped[str] = mapped_column(default="")

    # Documento e endereço (2026-12-08), editados na ficha cadastral. Só
    # dígitos em cnpj/cep (a tela formata). Endereço principal = estes campos
    # + estado/cidade acima. Endereço de correspondência é opcional (todos
    # vazios = não tem) e tem cidade/estado próprios. "" = não informado.
    cnpj: Mapped[str] = mapped_column(default="", server_default="")
    endereco_cep: Mapped[str] = mapped_column(default="", server_default="")
    endereco_logradouro: Mapped[str] = mapped_column(default="", server_default="")
    endereco_numero: Mapped[str] = mapped_column(default="", server_default="")
    endereco_complemento: Mapped[str] = mapped_column(default="", server_default="")
    endereco_bairro: Mapped[str] = mapped_column(default="", server_default="")
    corresp_cep: Mapped[str] = mapped_column(default="", server_default="")
    corresp_logradouro: Mapped[str] = mapped_column(default="", server_default="")
    corresp_numero: Mapped[str] = mapped_column(default="", server_default="")
    corresp_complemento: Mapped[str] = mapped_column(default="", server_default="")
    corresp_bairro: Mapped[str] = mapped_column(default="", server_default="")
    corresp_cidade: Mapped[str] = mapped_column(default="", server_default="")
    corresp_estado: Mapped[str] = mapped_column(default="", server_default="")

    implantado: Mapped[bool] = mapped_column(default=False)
    implantado_em: Mapped[str] = mapped_column(default="")
    implantado_por: Mapped[str] = mapped_column(default="")
    concluido_em: Mapped[str] = mapped_column(default="")
    concluido_por: Mapped[str] = mapped_column(default="")

    marcos_concluidos: Mapped[list] = mapped_column(JSON, default=list)
    marcos_concluidos_em: Mapped[dict] = mapped_column(JSON, default=dict)
    marcos_atualizado_em: Mapped[str] = mapped_column(default="")
    marcos_itens_feitos: Mapped[list] = mapped_column(JSON, default=list)
    marcos_itens_extras: Mapped[dict] = mapped_column(JSON, default=dict)
    marcos_itens_datas: Mapped[dict] = mapped_column(JSON, default=dict)
    marcos_concluidos_manual: Mapped[list] = mapped_column(JSON, default=list)
    marcos_prioridades: Mapped[list] = mapped_column(JSON, default=list)
    objetivos_implantacao: Mapped[list] = mapped_column(JSON, default=list)
    motivo_atraso: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    ultima_acao: Mapped[str] = mapped_column(default="")
    ultima_acao_data: Mapped[str] = mapped_column(default="")

    # Código de associação usado por sistemas externos (ex. Suporte) que não
    # têm API pra resolver isso a partir do idcentral — preenchimento manual.
    # Só perfil "adm" grava (trava aplicada em clientes_sql.editar_cliente,
    # não aqui no model).
    codigo_idcentral: Mapped[str | None] = mapped_column(nullable=True)

    # Nome da base do cliente na SSX (ex.: "SSX_WEBTRAC") — chave que liga o
    # cliente às planilhas de log de URs (ur_comunicacao/ur_base, ver
    # urs_sql.py). Gravado sempre em MAIÚSCULAS e sem espaço nas pontas
    # (urs_sql.normalizar_base_ssx), então o UNIQUE já é "sem diferenciar
    # maiúsculas". NULL = não preenchido (vários NULL convivem no UNIQUE).
    base_ssx: Mapped[str | None] = mapped_column(nullable=True, unique=True, index=True)

    # Valor cobrado por UR (2026-12-08), editável na ficha cadastral. Usado
    # pelo fator "Consumo x mínimo" do Health Score (health_sql.py): consumo =
    # total de URs da última medição × este valor. NULL = não informado (o
    # fator fica "sem dados"). NÃO é pré-preenchido com o "Valor médio por
    # Placa" da planilha: aquele é boleto ÷ URs, e o fator ficaria circular.
    valor_unitario_ur: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)

    # Linha crua da planilha de CS (colunas variáveis, texto->texto) — só
    # existe depois da primeira sincronização (ver app.py, Sincronizar
    # Planilha). Usado pro front ler indicadores pontuais (ex. "7 - UR's").
    dados_planilha: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class ObjetivoTemplate(Base):
    """Modelo reutilizável de objetivo de implantação, com sub-atividades
    próprias — gerenciado só por admin em Configurações → Templates de
    Objetivos. Usar um template num cliente (ClienteObjetivo.origem_template_id)
    COPIA os itens (e o prazo_dias, como valor inicial) pra lá; depois disso os
    dois vivem independentes (editar ou excluir o template não afeta cópias já
    criadas — ver docs/HISTORICO_DECISOES.md)."""

    __tablename__ = "objetivo_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column()
    # Prazo padrão (dias) sugerido ao copiar o template pra um cliente — só
    # preenche o valor inicial de ClienteObjetivo.prazo_dias; o cliente pode
    # editar livremente depois, sem voltar pro template (nullable = sem prazo
    # padrão definido).
    prazo_dias: Mapped[int | None] = mapped_column(nullable=True)
    # Template fixo "IMPLANTAÇÃO" (seed da migração) — único com universal=True,
    # copiado automaticamente pra todo cliente novo (objetivos_sql, chamado por
    # clientes_sql.criar_cliente). Não exposto em salvar_template/excluir_template
    # (ver objetivos_sql.py) pra não virar editável/excluível como os demais.
    universal: Mapped[bool] = mapped_column(default=False)
    criado_em: Mapped[datetime] = mapped_column(default=_agora)
    atualizado_em: Mapped[datetime] = mapped_column(default=_agora, onupdate=_agora)

    itens: Mapped[list["ObjetivoTemplateItem"]] = relationship(
        back_populates="template", cascade="all, delete-orphan", order_by="ObjetivoTemplateItem.ordem"
    )


class ObjetivoTemplateItem(Base):
    __tablename__ = "objetivo_template_itens"

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("objetivo_templates.id", ondelete="CASCADE"), index=True)
    texto: Mapped[str] = mapped_column(Text)
    ordem: Mapped[int] = mapped_column(default=0)

    template: Mapped["ObjetivoTemplate"] = relationship(back_populates="itens")


class ClienteObjetivo(Base):
    """Objetivo de implantação de UM cliente — criado a partir de um
    ObjetivoTemplate (cópia dos itens, ver docstring) ou do zero
    ("personalizado"). Substitui gradualmente Cliente.objetivos_implantacao
    (JSON antigo, mantido congelado pra rollback — ver HISTORICO_DECISOES.md).

    `feito`/`concluido_em` são SEMPRE manuais e independentes das sub-
    atividades (ver docs/HISTORICO_DECISOES.md, decisão do Dashboard de
    Implantação) — os itens continuam existindo só como checklist de apoio na
    Ficha, sem determinar a conclusão do objetivo nem alimentar KPI nenhum.
    `concluido_em` é carimbado com a data de hoje na primeira vez que `feito`
    vira True (ver objetivos_sql.salvar_objetivos), mas pode ser editado
    depois pra qualquer data — é esse valor editado que os indicadores de
    duração/prazo do dashboard devem respeitar, nunca um valor cacheado."""

    __tablename__ = "cliente_objetivos"

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True)
    nome: Mapped[str] = mapped_column()
    ordem: Mapped[int] = mapped_column(default=0)
    feito: Mapped[bool] = mapped_column(default=False)
    concluido_em: Mapped[str] = mapped_column(default="")
    # Prazo em dias a partir de `criado_em` — define a data prevista de
    # conclusão (criado_em + prazo_dias, calculada na hora, nunca guardada).
    # Nullable = sem prazo definido, fica fora dos KPIs de atraso/previsão.
    prazo_dias: Mapped[int | None] = mapped_column(nullable=True)
    # Copiado do ObjetivoTemplate.universal na criação (objetivos_sql.
    # criar_objetivo_universal_para_cliente) — é o objetivo obrigatório
    # "IMPLANTAÇÃO" de todo cliente novo. Não entra na regra de encerramento
    # (todos os objetivos ESPECÍFICOS concluídos) nem é excluível pela tela.
    universal: Mapped[bool] = mapped_column(default=False)

    # Só referência ("criado a partir de") — SET NULL pra nunca travar a
    # exclusão do template nem apagar objetivos já em uso nos clientes.
    origem_template_id: Mapped[int | None] = mapped_column(
        ForeignKey("objetivo_templates.id", ondelete="SET NULL"), nullable=True
    )
    criado_em: Mapped[datetime] = mapped_column(default=_agora)

    itens: Mapped[list["ClienteObjetivoItem"]] = relationship(
        back_populates="objetivo", cascade="all, delete-orphan", order_by="ClienteObjetivoItem.ordem"
    )
    impedimentos: Mapped[list["ClienteObjetivoImpedimento"]] = relationship(
        cascade="all, delete-orphan", order_by="ClienteObjetivoImpedimento.criado_em"
    )

    __table_args__ = (
        Index("ix_cliente_objetivos_cliente", "cliente_id", "ordem"),
    )


class ClienteObjetivoItem(Base):
    __tablename__ = "cliente_objetivo_itens"

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_objetivo_id: Mapped[int] = mapped_column(
        ForeignKey("cliente_objetivos.id", ondelete="CASCADE"), index=True
    )
    texto: Mapped[str] = mapped_column(Text)
    feito: Mapped[bool] = mapped_column(default=False)
    ordem: Mapped[int] = mapped_column(default=0)
    concluido_em: Mapped[str] = mapped_column(default="")

    objetivo: Mapped["ClienteObjetivo"] = relationship(back_populates="itens")


class ClienteObjetivoImpedimento(Base):
    """Impedimento (bloqueio externo) de UM objetivo específico do cliente —
    categoria/responsabilidade/datas pra calcular o prazo ajustado sem perder
    o prazo original nem o atraso real do histórico (ver seção 5 do contexto
    de negócio da Implantação, em `docs/DOCUMENTACAO_FUNCIONAL.md`).

    Nunca é excluído, só editado/resolvido — `status` e `data_resolucao` são
    os únicos campos que uma resolução muda; tudo o resto fica auditável via
    `log_auditoria` (ver app.py)."""

    __tablename__ = "cliente_objetivo_impedimentos"

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_objetivo_id: Mapped[int] = mapped_column(
        ForeignKey("cliente_objetivos.id", ondelete="CASCADE"), index=True
    )

    categoria: Mapped[str] = mapped_column()
    # "cliente" | "systemsat" | "terceiro" — validado em app.py, não aqui
    # (mesmo padrão de outros campos de enum textual do projeto, ex. Cliente.estagio).
    responsabilidade: Mapped[str] = mapped_column()
    descricao: Mapped[str] = mapped_column(Text, default="")
    data_inicio: Mapped[str] = mapped_column(default="")
    data_resolucao: Mapped[str] = mapped_column(default="")
    # "ativo" | "resolvido"
    status: Mapped[str] = mapped_column(default="ativo")
    impacto: Mapped[str] = mapped_column(Text, default="")
    proxima_acao: Mapped[str] = mapped_column(Text, default="")
    # Texto livre (não FK) — mesmo padrão de ClienteEvento.responsavel.
    responsavel: Mapped[str] = mapped_column(default="")

    criado_em: Mapped[datetime] = mapped_column(default=_agora)
    atualizado_em: Mapped[datetime] = mapped_column(default=_agora, onupdate=_agora)

    __table_args__ = (
        Index("ix_cliente_objetivo_impedimentos_objetivo", "cliente_objetivo_id", "status"),
    )


class ClienteDiagnosticoProntidao(Base):
    """Diagnóstico de prontidão (seção 7 do contexto de negócio da
    Implantação): condições iniciais do cliente, pra antecipar problemas nos
    primeiros 30 dias — não é um checklist de tarefas (como o objetivo
    universal), é uma fotografia das condições do cliente num dado momento,
    por isso fica em tabela própria em vez de virar sub-atividade. 1:1 com
    Cliente; `None` em qualquer campo = "não avaliado ainda" (diferente de
    False = "não possui")."""

    __tablename__ = "cliente_diagnostico_prontidao"

    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), primary_key=True)

    possui_equipamentos: Mapped[bool | None] = mapped_column(nullable=True)
    possui_chips: Mapped[bool | None] = mapped_column(nullable=True)
    possui_operacao_definida: Mapped[bool | None] = mapped_column(nullable=True)
    possui_clientes_proprios: Mapped[bool | None] = mapped_column(nullable=True)
    equipe_disponivel_treinamento: Mapped[bool | None] = mapped_column(nullable=True)
    estrutura_para_operar: Mapped[bool | None] = mapped_column(nullable=True)

    observacoes: Mapped[str] = mapped_column(Text, default="")

    atualizado_em: Mapped[datetime] = mapped_column(default=_agora, onupdate=_agora)
    atualizado_por: Mapped[str] = mapped_column(default="")


class ClienteEvento(Base):
    """Timeline por setor (Implantação/Migração/Suporte/Comercial) — distinta
    de HistoricoCliente (que é a timeline curada da Ficha)."""

    __tablename__ = "cliente_eventos"

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True)

    setor: Mapped[str] = mapped_column()
    titulo: Mapped[str] = mapped_column()
    descricao: Mapped[str] = mapped_column(Text, default="")
    data: Mapped[str] = mapped_column(default="")
    # Texto livre de propósito (não é FK pra Usuario) — decisão deliberada mantida.
    responsavel: Mapped[str] = mapped_column(default="")
    tag: Mapped[str] = mapped_column(default="")
    origem_tipo: Mapped[str | None] = mapped_column(nullable=True)
    origem_id: Mapped[str | None] = mapped_column(nullable=True)
    # Última edição (2026-12-01): acontecimento pode ser alterado, mas fica
    # marcado quando e por quem.
    editado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    editado_por: Mapped[str] = mapped_column(default="")
    # Quando foi registrado (2026-12-15): ordena dentro do dia junto das
    # notas. Nulo nos antigos.
    registrado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, default=_agora)

    __table_args__ = (
        Index("ix_cliente_eventos_timeline", "cliente_id", "data"),
        Index("ix_cliente_eventos_origem", "cliente_id", "origem_tipo", "origem_id"),
    )


class ClienteComentario(Base):
    """Comentário livre no Histórico → Detalhado da Ficha. Diferente de
    ClienteEvento (acontecimento), comentário NÃO entra na Timeline, nas abas
    por setor nem na "última ação" do cliente — é só conversa/anotação
    interna. Autor é sempre o usuário logado (nunca texto livre)."""

    __tablename__ = "cliente_comentarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True)
    texto: Mapped[str] = mapped_column(Text)
    autor_id: Mapped[str] = mapped_column(default="")
    autor_nome: Mapped[str] = mapped_column(default="")
    criado_em: Mapped[datetime] = mapped_column(default=_agora)
    # Nota transformada em acontecimento (2026-12-15): continua aqui, ligada
    # ao evento, e some da lista de notas. Excluir o evento solta o vínculo
    # (a nota reaparece); "Voltar a ser nota" também.
    evento_id: Mapped[int | None] = mapped_column(
        ForeignKey("cliente_eventos.id", ondelete="SET NULL", name="fk_cliente_comentarios_evento_id"),
        nullable=True,
    )
    editado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    editado_por: Mapped[str] = mapped_column(default="")

    __table_args__ = (UniqueConstraint("evento_id", name="uq_cliente_comentarios_evento_id"),)


class WootricAvaliacao(Base):
    """Avaliação de NPS da Wootric, persistida localmente — evita bater na
    API da Wootric a cada abertura de Ficha (ver wootric_api.py/
    wootric_sql.py). Sincronizada incrementalmente em segundo plano a partir
    de `GET /v1/responses`, que já inclui `end_user.email` — é de lá que
    `idcentral` é extraído (sufixo do e-mail, ex. "... - 997"; ver
    `_idcentral_da_resposta` em wootric_api.py). Esse código bate com
    `Cliente.codigo_idcentral`, não necessariamente com `Cliente.idcentral`
    — por isso `idcentral` aqui é referência solta (string, sem FK), igual
    ao padrão já usado em HistoricoCliente pros campos espelhados do
    Firestore."""

    __tablename__ = "wootric_avaliacoes"

    id: Mapped[int] = mapped_column(primary_key=True)
    wootric_id: Mapped[str] = mapped_column(unique=True, index=True)
    idcentral: Mapped[str] = mapped_column(default="", index=True)

    score: Mapped[int] = mapped_column()
    texto: Mapped[str] = mapped_column(Text, default="")
    email: Mapped[str] = mapped_column(default="")

    criado_em_wootric: Mapped[datetime] = mapped_column(index=True)
    sincronizado_em: Mapped[datetime] = mapped_column(default=_agora)


# Integração com o Radar (sistema do Treinamento), 2026-12-14 — ver
# radar_api.py/radar_sql.py e docs/DOCUMENTACAO_TECNICA.md. JSONB no
# Postgres, JSON no SQLite.
JSON_RADAR = JSON(none_as_null=True).with_variant(JSONB(none_as_null=True), "postgresql")


class RadarEvento(Base):
    """Log de todo evento do Radar que chega (webhook ou recuperação pelo
    GET /eventos). `numero` é o n de "evt_<n>" e é único: é ele que
    deduplica entregas repetidas. status: "processado" | "ignorado" |
    "sem_vinculo" | "erro" (erro é reprocessado no reenvio)."""

    __tablename__ = "radar_eventos"

    id: Mapped[int] = mapped_column(primary_key=True)
    numero: Mapped[int] = mapped_column(unique=True, index=True)
    tipo: Mapped[str] = mapped_column(default="")
    idcentral: Mapped[str] = mapped_column(default="", index=True)
    cliente_id: Mapped[int | None] = mapped_column(ForeignKey("clientes.id", ondelete="SET NULL"), nullable=True, index=True)
    criado_em_radar: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    recebido_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, index=True)
    origem: Mapped[str] = mapped_column(default="webhook")  # "webhook" | "recuperacao"
    payload: Mapped[dict | None] = mapped_column(JSON_RADAR, nullable=True)
    status: Mapped[str] = mapped_column(default="processado")
    erro: Mapped[str | None] = mapped_column(Text, nullable=True)


class RadarCliente(Base):
    """Última situação conhecida de cada cliente do Radar (um IdCentral pode
    ter mais de um). Só é sobrescrita quando o `atualizadoEm` do Radar é mais
    novo que o guardado — eventos chegam fora de ordem. `cliente_id` vazio =
    IdCentral sem cliente nosso ("sem vínculo"; nunca criamos cliente)."""

    __tablename__ = "radar_clientes"

    radar_id: Mapped[str] = mapped_column(primary_key=True)
    cliente_id: Mapped[int | None] = mapped_column(ForeignKey("clientes.id", ondelete="SET NULL"), nullable=True, index=True)
    idcentral: Mapped[str] = mapped_column(default="", index=True)
    nome: Mapped[str] = mapped_column(default="")
    situacao: Mapped[dict | None] = mapped_column(JSON_RADAR, nullable=True)
    dados: Mapped[dict | None] = mapped_column(JSON_RADAR, nullable=True)
    atualizado_em_radar: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    sincronizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)


class RadarOcorrencia(Base):
    """Cópia local das ocorrências do Radar (com as atualizações dentro de
    `dados`). A Ficha lê daqui e nunca chama o Radar ao abrir — mesmo
    princípio da Wootric."""

    __tablename__ = "radar_ocorrencias"

    id: Mapped[str] = mapped_column(primary_key=True)  # id da ocorrência no Radar
    cliente_id: Mapped[int | None] = mapped_column(ForeignKey("clientes.id", ondelete="SET NULL"), nullable=True, index=True)
    idcentral: Mapped[str] = mapped_column(default="", index=True)
    numero: Mapped[str] = mapped_column(default="")
    dados: Mapped[dict | None] = mapped_column(JSON_RADAR, nullable=True)
    atualizada_em_radar: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    sincronizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)


class RadarAtualizacaoEnviada(Base):
    """Atualização de ocorrência registrada aqui e enviada ao Radar. O
    `id_externo` é gerado e gravado ANTES do envio: reenviar com o mesmo
    valor não duplica lá. `enviada_em` vazio + `erro` = pendente ("Tentar
    de novo")."""

    __tablename__ = "radar_atualizacoes_enviadas"

    id: Mapped[int] = mapped_column(primary_key=True)
    id_externo: Mapped[str] = mapped_column(unique=True, index=True)
    ocorrencia_id: Mapped[str] = mapped_column(index=True)
    cliente_id: Mapped[int | None] = mapped_column(ForeignKey("clientes.id", ondelete="SET NULL"), nullable=True, index=True)
    descricao: Mapped[str] = mapped_column(Text)
    autor_id: Mapped[str] = mapped_column(default="")
    autor_nome: Mapped[str] = mapped_column(default="")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    enviada_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    erro: Mapped[str | None] = mapped_column(Text, nullable=True)


class ClienteChurn(Base):
    """Churn (cancelamento) do cliente — 1:1 com Cliente; sem linha = cliente
    ativo. Preparado pra página CRM → Churn ler direto do banco: hoje ela
    junta isto com a aba "CHURNS" da planilha de CS (ver listar_churn em
    app.py, CHURN_LER_PLANILHA), e o objetivo é a planilha sair.

    Só guarda o que é do cancelamento em si; persona, CSM, vendedor, data de
    entrada etc. vêm do próprio Cliente (sem duplicar). Cliente com churn sai
    das listas e contagens de cliente ativo (ver clientes_sql._filtro_ativo),
    mas continua existindo — a Ficha segue acessível. Registrado pela Ficha
    (2026-12-05: "⋯" → "Registrar cancelamento", tag "Cancelado em …");
    `tipo` = fase do cliente no registro, automático. As funções ficam em
    clientes_sql.registrar_churn/remover_churn."""

    __tablename__ = "cliente_churn"

    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), primary_key=True)

    data_saida: Mapped[str] = mapped_column()  # "AAAA-MM-DD", igual às outras datas do Cliente
    tipo: Mapped[str] = mapped_column(default="")
    # Um dos clientes_sql.CHURN_MOTIVOS (2026-12-06; antes era texto livre).
    # "" = cancelamento antigo ainda sem categoria (o texto foi pro detalhe).
    motivo_cancelamento: Mapped[str] = mapped_column(Text, default="")
    motivo_detalhe: Mapped[str] = mapped_column(Text, default="")
    motivo_cliente: Mapped[str] = mapped_column(Text, default="")
    motivo_csm: Mapped[str] = mapped_column(Text, default="")
    motivo_financeiro: Mapped[str] = mapped_column(Text, default="")
    motivo_comercial: Mapped[str] = mapped_column(Text, default="")
    boleto_valor: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)

    registrado_em: Mapped[str] = mapped_column(default="")
    registrado_por: Mapped[str] = mapped_column(default="")


class Flag(Base):
    """Ocorrência de flag do cliente (2026-12-05). Mudar de nível NÃO cria
    ocorrência nova (vira evento `mudou_nivel`). No máximo UMA aberta
    (encerrada_em IS NULL) por cliente — índice único parcial abaixo.
    Toda escrita passa por flags_sql, que mantém Cliente.flag sincronizado.

    status: "nova" | "plano" | "tratativa" | "comercial" | "coordenacao_cs" |
    "futuro_churn" (colunas desde 2026-12-10; antes havia "escalonar" e
    "fora_setor", que ainda aparecem em eventos antigos) |
    "resolvida" (este só em ocorrência encerrada).
    desfecho (só encerrada): "resolvida" | "virou_churn" | "cancelada".
    caminho: níveis percorridos + desfecho, ex. "yellow>red>churn"."""

    __tablename__ = "flags"

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True)
    nivel: Mapped[str] = mapped_column()  # "yellow" | "red" | "black"
    status: Mapped[str] = mapped_column(default="nova", server_default="nova")
    status_desde: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    problema: Mapped[str] = mapped_column(Text)
    plano_acao: Mapped[str] = mapped_column(Text, default="", server_default="")
    prazo: Mapped[str] = mapped_column(default="", server_default="")  # "AAAA-MM-DD", manual
    aberta_por_id: Mapped[str | None] = mapped_column(nullable=True)
    aberta_por_nome: Mapped[str] = mapped_column(default="", server_default="")
    aberta_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, index=True)
    data_aproximada: Mapped[bool] = mapped_column(default=False, server_default="false")
    # CSM do cliente, copiado na abertura.
    responsavel_usuario_id: Mapped[str | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True
    )
    responsavel_nome: Mapped[str] = mapped_column(default="", server_default="")
    encerrada_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    resolucao: Mapped[str] = mapped_column(Text, default="", server_default="")
    desfecho: Mapped[str] = mapped_column(default="", server_default="")
    caminho: Mapped[str] = mapped_column(default="", server_default="")
    # Encerrada retirada do quadro antes dos 7 dias (botão "Retirar do
    # quadro", 2026-12-10). Só some do quadro; a Ficha continua mostrando.
    retirada_quadro_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index(
            "uq_flags_cliente_aberta", "cliente_id", unique=True,
            postgresql_where=text("encerrada_em IS NULL"),
            sqlite_where=text("encerrada_em IS NULL"),
        ),
    )


class FlagEvento(Base):
    """Linha do tempo da ocorrência. tipo: abertura | mudou_nivel |
    mudou_status | nota | data_corrigida | notificacao | encerramento |
    churn_desfeito | anexo | anexo_removido (`para` = nome do arquivo).
    `de`/`para` guardam o valor anterior/novo quando faz
    sentido (nível, status, data)."""

    __tablename__ = "flag_eventos"

    id: Mapped[int] = mapped_column(primary_key=True)
    flag_id: Mapped[int] = mapped_column(ForeignKey("flags.id", ondelete="CASCADE"), index=True)
    tipo: Mapped[str] = mapped_column()
    de: Mapped[str] = mapped_column(default="", server_default="")
    para: Mapped[str] = mapped_column(default="", server_default="")
    autor_id: Mapped[str | None] = mapped_column(nullable=True)
    autor_nome: Mapped[str] = mapped_column(default="", server_default="")
    data: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    texto: Mapped[str] = mapped_column(Text, default="", server_default="")


class FlagAnexo(Base):
    """Arquivo ou imagem anexado à flag (seção "Anexos" do detalhe,
    2026-12-15). Mesmo padrão de blob em Postgres que ClienteDocumento /
    FeedPostImagem: `conteudo` é a data URL base64 inteira, em tabela própria,
    pra que listar/abrir a flag nunca carregue o arquivo — só
    GET /api/flags/anexos/<id>/arquivo lê `conteudo`. Some junto com a flag
    (ON DELETE CASCADE). Limites (tamanho, quantidade, tipos) em flags_sql."""

    __tablename__ = "flag_anexos"

    id: Mapped[int] = mapped_column(primary_key=True)
    flag_id: Mapped[int] = mapped_column(ForeignKey("flags.id", ondelete="CASCADE"), index=True)
    nome_arquivo: Mapped[str] = mapped_column(default="")
    tipo_mime: Mapped[str] = mapped_column(default="")
    tamanho: Mapped[int] = mapped_column(default=0)  # bytes do arquivo original
    conteudo: Mapped[str] = mapped_column(Text)
    enviado_por_id: Mapped[str | None] = mapped_column(nullable=True)
    enviado_por_nome: Mapped[str] = mapped_column(default="", server_default="")
    enviado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)


class FlagAcompanhante(Base):
    """Usuários que acompanham a ocorrência (normalmente supervisores) —
    pré-selecionados no Notificar e base do filtro "flags que eu acompanho"."""

    __tablename__ = "flag_acompanhantes"

    flag_id: Mapped[int] = mapped_column(ForeignKey("flags.id", ondelete="CASCADE"), primary_key=True)
    usuario_id: Mapped[str] = mapped_column(
        ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class ClienteProjeto(Base):
    """Projeto de apoio a um cliente (integração/API com terceiro, entrega de
    desenvolvimento, configuração...) — N por cliente, vários ativos ao mesmo
    tempo, separado da jornada (Implantação/Onboarding/Ongoing).

    Status ativos: planejado, em_andamento, paralisado; encerrados:
    concluido, cancelado (só leitura até "Reabrir"). Nada é apagado no uso
    normal — cancela; excluir só adm. Progresso = etapas concluídas / total,
    calculado na hora (nunca gravado). `atualizado_em` é carimbado em
    qualquer mudança do projeto ou das etapas (base do "sem movimentação")."""

    __tablename__ = "cliente_projetos"

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True)

    titulo: Mapped[str] = mapped_column()
    status: Mapped[str] = mapped_column(default="planejado")
    qtd_placas: Mapped[int | None] = mapped_column(nullable=True)
    hardware: Mapped[str] = mapped_column(default="")
    prazo: Mapped[str] = mapped_column(default="")  # "AAAA-MM-DD"; vazio = sem prazo
    o_que_falta: Mapped[str] = mapped_column(Text, default="")
    motivo_parado: Mapped[str] = mapped_column(Text, default="")
    anotacoes: Mapped[str] = mapped_column(Text, default="")
    data_inicio: Mapped[str] = mapped_column(default="")  # "AAAA-MM-DD"
    data_fim: Mapped[str] = mapped_column(default="")  # carimbada ao encerrar

    criado_por_nome: Mapped[str] = mapped_column(default="")
    criado_em: Mapped[str] = mapped_column(default="")  # ISO
    atualizado_em: Mapped[str] = mapped_column(default="")  # ISO
    atualizado_por_nome: Mapped[str] = mapped_column(default="")

    etapas: Mapped[list["ClienteProjetoEtapa"]] = relationship(
        back_populates="projeto", cascade="all, delete-orphan", passive_deletes=True,
        order_by="(ClienteProjetoEtapa.ordem, ClienteProjetoEtapa.id)",
    )


class ClienteProjetoEtapa(Base):
    """Etapa de acompanhamento de um ClienteProjeto. Estado: pendente,
    em_andamento, concluido; `concluida_em` carimbada ao concluir."""

    __tablename__ = "cliente_projeto_etapas"

    id: Mapped[int] = mapped_column(primary_key=True)
    projeto_id: Mapped[int] = mapped_column(ForeignKey("cliente_projetos.id", ondelete="CASCADE"), index=True)

    nome: Mapped[str] = mapped_column()
    estado: Mapped[str] = mapped_column(default="pendente")
    data: Mapped[str] = mapped_column(default="")  # "AAAA-MM-DD"
    observacao: Mapped[str] = mapped_column(Text, default="")
    ordem: Mapped[int] = mapped_column(default=0)
    concluida_em: Mapped[str] = mapped_column(default="")  # ISO

    projeto: Mapped["ClienteProjeto"] = relationship(back_populates="etapas")


class ClienteDocumento(Base):
    """Documento anexado ao cadastro do cliente (ficha de entrada assinada,
    contrato) — mesmo padrão de blob em Postgres que UsuarioFoto (`conteudo`
    é a data URL base64 inteira), mas com `tipo` fixo em vez de 1:1, porque
    um cliente tem até 2 documentos (ver TIPOS_DOCUMENTO_CLIENTE em app.py).
    Sem linha pra um tipo = documento não enviado ainda."""

    __tablename__ = "cliente_documentos"

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True)

    tipo: Mapped[str] = mapped_column()  # "ficha_entrada" | "contrato"
    nome_arquivo: Mapped[str] = mapped_column(default="")
    conteudo: Mapped[str] = mapped_column(Text)
    tamanho: Mapped[int] = mapped_column(default=0)

    enviado_em: Mapped[str] = mapped_column(default="")
    enviado_por: Mapped[str] = mapped_column(default="")

    __table_args__ = (
        UniqueConstraint("cliente_id", "tipo", name="uq_cliente_documento_tipo"),
    )


class Migracao(Base):
    """Uma tentativa de migração do cliente pra outra plataforma. Regra "só
    uma em_andamento por cliente" é aplicada em Python (migracoes_sql.py),
    não em constraint de banco."""

    __tablename__ = "migracoes"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Nulo = empresa FORA DO CRM (histórico importado em 2026-12-15): a
    # migração fica só no controle de Migração, com o nome em nome_empresa.
    cliente_id: Mapped[int | None] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True, nullable=True)
    nome_empresa: Mapped[str] = mapped_column(default="", server_default="")
    # Quem OPERA a migração (nome do usuário; geralmente João ou Duda) —
    # diferente do CSM do cliente (2026-12-15).
    responsavel_operacional: Mapped[str] = mapped_column(default="", server_default="")

    plataforma_origem: Mapped[str] = mapped_column(default="")
    link_planilha: Mapped[str] = mapped_column(default="")
    link_acesso_origem: Mapped[str] = mapped_column(default="")
    login_acesso_origem: Mapped[str] = mapped_column(default="")
    # Cifrada (criptografia.py) — no Firestore era texto puro.
    senha_acesso_origem_cifrada: Mapped[str | None] = mapped_column(Text, nullable=True)

    qtd_clientes: Mapped[int] = mapped_column(default=0)
    qtd_placas: Mapped[int] = mapped_column(default=0)
    percentual_migracao: Mapped[float] = mapped_column(default=0.0)
    percentual_atualizado_em: Mapped[float | None] = mapped_column(nullable=True)

    etapa: Mapped[str] = mapped_column(default="analise")
    # Quando entrou na etapa atual (UTC) — "tempo na etapa" do card do Kanban
    # (2026-12-14). Nulo nas migrações de antes: o card usa a data de início.
    etapa_desde: Mapped[datetime | None] = mapped_column(nullable=True)
    # Por que está paralisada (obrigatório ao mover pra "paralisada"; limpo ao
    # sair dela — o histórico fica na Timeline do cliente).
    motivo_paralisacao: Mapped[str] = mapped_column(Text, default="", server_default="")
    status: Mapped[str] = mapped_column(default="em_andamento")
    data_inicio: Mapped[str] = mapped_column(default="")
    data_fim: Mapped[str] = mapped_column(default="")
    motivo: Mapped[str] = mapped_column(default="")

    # Encerramento (finalizada/cancelada) — vai pro Histórico da aba Migração
    # da Ficha. resultado: "concluida" | "concluida_pendencias" (vazio se
    # cancelada). snapshot_encerramento: números congelados no encerramento,
    # pra o histórico não mudar depois (ver migracoes_sql.snapshot_encerramento).
    resultado: Mapped[str] = mapped_column(default="", server_default="")
    resumo: Mapped[str] = mapped_column(Text, default="", server_default="")
    pendencias: Mapped[str] = mapped_column(Text, default="", server_default="")
    encerrado_por: Mapped[str] = mapped_column(default="", server_default="")
    snapshot_encerramento: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    __table_args__ = (
        Index("ix_migracoes_cliente_status", "cliente_id", "status"),
    )


class MigracaoSsxSyncJob(Base):
    """Prévia de sincronização SSX persistida até o usuário aplicá-la.

    DESATIVADO (2026-11-26): a sincronização de veículos com a SSX foi
    removida — veículos da migração entram só pela planilha (ver
    docs/HISTORICO_DECISOES.md). Model/tabela mantidos só pra não exigir
    migração de schema destrutiva; nada mais grava aqui."""

    __tablename__ = "migracao_ssx_sync_jobs"

    job_id: Mapped[str] = mapped_column(primary_key=True)
    migracao_id: Mapped[int] = mapped_column(
        ForeignKey("migracoes.id", ondelete="CASCADE"), index=True
    )
    status: Mapped[str] = mapped_column(default="rodando", index=True)
    diff: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    erro: Mapped[str | None] = mapped_column(Text, nullable=True)
    resultado: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, index=True)


class MigracaoVeiculo(Base):
    __tablename__ = "migracao_veiculos"

    id: Mapped[int] = mapped_column(primary_key=True)
    migracao_id: Mapped[int] = mapped_column(ForeignKey("migracoes.id", ondelete="CASCADE"), index=True)

    # Nome do titular do veículo (coincidência de nome com Cliente — NÃO é FK).
    cliente: Mapped[str] = mapped_column()
    veiculo: Mapped[str] = mapped_column()  # placa
    equipamento: Mapped[str] = mapped_column(default="")
    id_equipamento: Mapped[str] = mapped_column(default="")
    apn: Mapped[str] = mapped_column(default="")
    ls_apn: Mapped[str] = mapped_column(default="")
    numero_linha: Mapped[str] = mapped_column(default="")
    comando: Mapped[str] = mapped_column(default="")
    ultima_comunicacao: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="Aguardando")

    # Preenchidos a partir do match com a SSX (Vehicle/List, por
    # id_equipamento == IdTracker — ver ssx_veiculos_sync.py) — nulos até a
    # primeira sincronização encontrar o equipamento lá.
    # codigo_integracao_rastreador_ssx é só informativo (TrackerIntegrationCode,
    # opcional na SSX) — nunca usado pra casar linha nenhuma.
    codigo_integracao_veiculo_ssx: Mapped[str | None] = mapped_column(nullable=True)
    codigo_integracao_rastreador_ssx: Mapped[str | None] = mapped_column(nullable=True)
    # ClientTradingName da SSX — nosso "cliente" (nome do titular) é texto
    # livre da planilha; a central tem vários clientes finais (ver plano), e
    # esse campo mostra de qual cliente SSX esse veículo é de fato.
    cliente_ssx: Mapped[str | None] = mapped_column(nullable=True)

    # Marco "já comunicou pela primeira vez depois da migração" (não é
    # status de saúde contínuo — isso é papel do próprio SSX). Uma vez
    # True, nunca volta pra False.
    migracao_confirmada_ssx: Mapped[bool] = mapped_column(default=False)
    migracao_confirmada_em: Mapped[str | None] = mapped_column(nullable=True)

    __table_args__ = (
        # Substitui o hash determinístico (cliente+veiculo) que era o id do
        # doc no Firestore — mesma chave de upsert, agora como constraint.
        UniqueConstraint("migracao_id", "cliente", "veiculo", name="uq_migracao_veiculo"),
    )


class MigracaoModeloComando(Base):
    """Catálogo local por migração (template simples com {porta}) — sistema
    deliberadamente separado do catálogo global (fabricantes/
    modelos_rastreador/catalogo_comandos/parametros_comando), que continua
    no Firestore por enquanto."""

    __tablename__ = "migracao_modelos_comando"

    id: Mapped[int] = mapped_column(primary_key=True)
    migracao_id: Mapped[int] = mapped_column(ForeignKey("migracoes.id", ondelete="CASCADE"), index=True)

    modelo: Mapped[str] = mapped_column()
    porta: Mapped[str] = mapped_column(default="")
    comando_template: Mapped[str] = mapped_column(default="")


class Tarefa(Base):
    __tablename__ = "tarefas"

    id: Mapped[int] = mapped_column(primary_key=True)
    titulo: Mapped[str] = mapped_column()
    descricao: Mapped[str] = mapped_column(Text, default="")
    data_limite: Mapped[str] = mapped_column()

    cliente_id: Mapped[int | None] = mapped_column(
        ForeignKey("clientes.id", ondelete="CASCADE"), nullable=True, index=True
    )
    idcentral: Mapped[str] = mapped_column(default="")
    cliente_nome: Mapped[str] = mapped_column(default="")

    # RESTRICT de propósito: excluir um usuário com tarefa atribuída deve
    # falhar com erro amigável (tratado em app.py), não apagar a tarefa.
    responsavel_id: Mapped[str] = mapped_column(
        ForeignKey("usuarios.id", ondelete="RESTRICT"), index=True
    )
    responsavel_nome: Mapped[str] = mapped_column(default="")

    concluida: Mapped[bool] = mapped_column(default=False, index=True)
    concluida_em: Mapped[str] = mapped_column(default="")

    criado_por: Mapped[str | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True, index=True
    )
    criado_por_nome: Mapped[str] = mapped_column(default="")
    criado_em: Mapped[str] = mapped_column(default="")

    resultado: Mapped[str] = mapped_column(default="")
    resultado_descricao: Mapped[str] = mapped_column(Text, default="")
    finalizada_por_nome: Mapped[str] = mapped_column(default="")

    # Pública = aparece no Quadro de tarefas (Equipe), visível a todo usuário
    # logado. Privada = só responsável/criador/Ficha do cliente. Tarefas
    # antigas ficaram privadas na migração; o formulário cria privadas desde
    # 2026-12-10 (antes nasciam públicas). Ver HISTORICO_DECISOES.
    publica: Mapped[bool] = mapped_column(default=False, index=True)

    # Em andamento = tarefa aberta que alguém já começou (coluna própria no
    # Quadro de tarefas). Só faz sentido com concluida=False: concluir ou
    # reabrir zera o campo.
    em_andamento: Mapped[bool] = mapped_column(default=False)

    # Urgência em 3 níveis (2026-12-14): normal | alta | urgente. Ver
    # tarefas_sql.URGENCIAS e HISTORICO_DECISOES (por que não escala 1–10).
    urgencia: Mapped[str] = mapped_column(default="normal", server_default="normal", index=True)
    # Próxima ação do cliente no Dashboard de Implantação (2027-01-02), com a
    # ligação opcional ao que a tarefa resolve: um impedimento OU um objetivo.
    # Excluir um deles só limpa a ligação; a tarefa continua.
    proxima_acao: Mapped[bool] = mapped_column(default=False, server_default=false())
    impedimento_id: Mapped[int | None] = mapped_column(
        ForeignKey("cliente_objetivo_impedimentos.id", ondelete="SET NULL", name="fk_tarefas_impedimento_id"),
        nullable=True, index=True
    )
    objetivo_id: Mapped[int | None] = mapped_column(
        ForeignKey("cliente_objetivos.id", ondelete="SET NULL", name="fk_tarefas_objetivo_id"),
        nullable=True, index=True
    )


class TarefaComentario(Base):
    """Comentário numa tarefa (2026-12-10). Comenta quem vê a tarefa, mesmo
    encerrada. O autor edita e apaga o próprio; admin apaga qualquer um.
    Exclusão é lógica: `removido_em`/`removido_por_*` preenchidos, a tela
    mostra "Comentário removido" com quem e quando (o texto continua aqui e
    no log de auditoria). Sai junto com a tarefa (CASCADE)."""

    __tablename__ = "tarefa_comentarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    tarefa_id: Mapped[int] = mapped_column(ForeignKey("tarefas.id", ondelete="CASCADE"))
    texto: Mapped[str] = mapped_column(Text)
    autor_id: Mapped[str | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True
    )
    autor_nome: Mapped[str] = mapped_column(default="")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    editado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    removido_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    removido_por_id: Mapped[str | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True
    )
    removido_por_nome: Mapped[str] = mapped_column(default="")

    __table_args__ = (
        # Lista de uma tarefa e contagem agregada (removido_em IS NULL) das
        # listas de tarefas.
        Index("ix_tarefa_comentarios_tarefa", "tarefa_id", "removido_em"),
    )


class Credencial(Base):
    """Login salvo manual (Ferramentas Auxiliares), admin-only — sem ligação
    com cliente (ver CredencialCliente pra essa)."""

    __tablename__ = "credenciais"

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column()
    login: Mapped[str] = mapped_column()
    senha_cifrada: Mapped[str] = mapped_column(Text)


class CredencialCliente(Base):
    """Extensão 1:1 de Cliente (mesmo padrão de UsuarioFoto) — no Firestore o
    doc id era o idcentral; aqui vira FK de verdade pro id do Cliente."""

    __tablename__ = "credenciais_cliente"

    cliente_id: Mapped[int] = mapped_column(
        ForeignKey("clientes.id", ondelete="CASCADE"), primary_key=True
    )
    login: Mapped[str] = mapped_column()
    senha_cifrada: Mapped[str] = mapped_column(Text)


class FeedPost(Base):
    __tablename__ = "feed_posts"

    id: Mapped[int] = mapped_column(primary_key=True)
    texto: Mapped[str] = mapped_column(Text)
    # Sem FK de propósito — pode ser o sentinela fixo "sasha-robo" (post
    # automático de aniversário), que não é um Usuario real.
    autor_id: Mapped[str] = mapped_column(default="", index=True)
    autor_nome: Mapped[str] = mapped_column(default="")

    cliente_id: Mapped[int | None] = mapped_column(
        ForeignKey("clientes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    cliente_nome: Mapped[str] = mapped_column(default="")

    criado_em: Mapped[datetime] = mapped_column(default=_agora, index=True)
    comentarios_total: Mapped[int] = mapped_column(default=0)
    tipo: Mapped[str] = mapped_column(default="")


class FeedPostImagem(Base):
    """Imagens anexadas a uma publicação do Feed (data URL base64, já
    redimensionada no navegador). Tabela própria — mesma regra da foto de
    perfil: listar o feed não carrega o blob, só GET /api/feed/imagem/<id>."""

    __tablename__ = "feed_post_imagens"

    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("feed_posts.id", ondelete="CASCADE"), index=True)
    ordem: Mapped[int] = mapped_column(default=0)
    imagem: Mapped[str] = mapped_column(Text)


class FeedPostCurtida(Base):
    """Junção N:N post<->usuário que curtiu — era um array `curtidas` dentro
    do post no Firestore."""

    __tablename__ = "feed_post_curtidas"

    post_id: Mapped[int] = mapped_column(ForeignKey("feed_posts.id", ondelete="CASCADE"), primary_key=True)
    usuario_id: Mapped[str] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), primary_key=True)
    criado_em: Mapped[datetime] = mapped_column(default=_agora)


class MunicipioIbge(Base):
    """Cache em banco dos municípios por UF, vindos da API de Localidades do
    IBGE (ver municipios_sql.py) — a rota /api/localidades/municipios/<uf>
    lê só daqui, nunca chama o IBGE na hora que alguém abre a tela. A API
    só é batida pelo script sincronizar_municipios_ibge.py, roda manual
    (seed inicial ou quando o IBGE inclui/altera algum município — evento
    raro, não precisa de sincronização automática)."""

    __tablename__ = "municipios_ibge"

    id: Mapped[int] = mapped_column(primary_key=True)
    uf: Mapped[str] = mapped_column(index=True)
    nome: Mapped[str] = mapped_column()

    __table_args__ = (
        UniqueConstraint("uf", "nome", name="uq_municipio_ibge_uf_nome"),
    )


class FeedComentario(Base):
    __tablename__ = "feed_comentarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("feed_posts.id", ondelete="CASCADE"), index=True)
    texto: Mapped[str] = mapped_column(Text)
    # FK de verdade (diferente de FeedPost.autor_id) — comentário é sempre de
    # usuário real logado, nunca da Sasha.
    autor_id: Mapped[str | None] = mapped_column(
        ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True, index=True
    )
    autor_nome: Mapped[str] = mapped_column(default="")
    criado_em: Mapped[datetime] = mapped_column(default=_agora, index=True)


class Notificacao(Base):
    """Notificação do sininho (sem pop-up — só acumula até o usuário abrir o
    painel). `entidade_tipo`/`entidade_id` são referência solta (mesmo padrão
    de cliente_id/idcentral usado no resto do projeto) pra navegar ao clicar:
    "tarefa" -> Minha Conta/Ficha, "post" -> Feed, "cliente" -> Ficha (NPS).

    Sem UniqueConstraint de propósito — "comentario"/"curtida"/"mencao" podem
    se repetir legitimamente pra mesma entidade (dois comentários diferentes
    no mesmo post geram duas notificações pro autor). Só os tipos gerados por
    job periódico (`tarefa_prazo_*`, `nps`) precisam de dedup, e isso é feito
    no próprio job com um SELECT antes do INSERT (mesmo padrão de
    upsert_respostas em wootric_sql.py), não em constraint de banco."""

    __tablename__ = "notificacoes"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[str] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)

    # "tarefa_criada" | "tarefa_prazo_3d" | "tarefa_prazo_1d" | "tarefa_prazo_hoje" |
    # "tarefa_atrasada" | "tarefa_concluida" | "tarefa_cancelada" |
    # "tarefa_desfecho_trocado" | "nps" |
    # "mencao" | "comentario" | "curtida" |
    # "radar_suspenso" | "radar_suspensao_encerrada" | "radar_risco_churn" |
    # "radar_risco_churn_encerrado" (avisos do Radar/Treinamento, entidade "cliente")
    tipo: Mapped[str] = mapped_column()
    texto: Mapped[str] = mapped_column()

    entidade_tipo: Mapped[str] = mapped_column(default="")  # "tarefa" | "post" | "cliente"
    entidade_id: Mapped[int | None] = mapped_column(nullable=True)

    # Quem gerou a notificação (null nos tipos automáticos: prazo, NPS).
    origem_usuario_id: Mapped[str | None] = mapped_column(nullable=True)
    origem_usuario_nome: Mapped[str] = mapped_column(default="")

    lida: Mapped[bool] = mapped_column(default=False, index=True)
    criado_em: Mapped[datetime] = mapped_column(default=_agora, index=True)


class UrComunicacao(Base):
    """Uma medição diária de comunicação das URs de uma base SSX (aba
    "atualizados" da planilha de log, ver urs_sql.py). A planilha só traz quem
    variou no dia, então a última linha de cada base vale até chegar outra.

    A chave é (base_ssx, data), NÃO o cliente: linha de base que ainda não
    está ligada a nenhum cliente fica guardada com cliente_id NULL e é ligada
    quando alguém preencher o base_ssx do cliente (urs_sql.ligar_base_ao_cliente)
    — as importações seguintes só leem datas novas, então descartar a linha
    perderia o histórico dessa base."""

    __tablename__ = "ur_comunicacao"
    __table_args__ = (UniqueConstraint("base_ssx", "data", name="uq_ur_comunicacao_base_data"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    base_ssx: Mapped[str] = mapped_column(index=True)
    cliente_id: Mapped[int | None] = mapped_column(
        ForeignKey("clientes.id", ondelete="SET NULL"), nullable=True, index=True)
    data: Mapped[date] = mapped_column()
    atualizadas_3d: Mapped[int] = mapped_column(default=0)
    atualizadas_hoje: Mapped[int] = mapped_column(default=0)
    total: Mapped[int] = mapped_column(default=0)
    desatualizadas: Mapped[int] = mapped_column(default=0)
    # desatualizadas / total * 100, calculado na importação (a coluna
    # "Variação (%)" da planilha vem mal formatada e é ignorada).
    pct_desatualizadas: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    importado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)


class UrBase(Base):
    """Tamanho diário da base de URs (aba "D" da planilha de log, colunas
    A–I). Mesmo racional de chave de UrComunicacao. Diferenças e % são
    calculados na consulta, não importados."""

    __tablename__ = "ur_base"
    __table_args__ = (UniqueConstraint("base_ssx", "data", name="uq_ur_base_base_data"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    base_ssx: Mapped[str] = mapped_column(index=True)
    cliente_id: Mapped[int | None] = mapped_column(
        ForeignKey("clientes.id", ondelete="SET NULL"), nullable=True, index=True)
    data: Mapped[date] = mapped_column()
    qtd_atual: Mapped[int] = mapped_column(default=0)
    qtd_7d: Mapped[int | None] = mapped_column(nullable=True)
    qtd_1d: Mapped[int | None] = mapped_column(nullable=True)
    importado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)


# --- Controle de contatos ativos (2026-12-07) --------------------------------
# Regras em contatos_sql.py. O contato é do CLIENTE (qualquer pessoa que
# registra conta pra todas as carteiras em que ele está); não entra na
# Timeline nem no Histórico da Ficha.

class ContatoAtivo(Base):
    """Um contato registrado com o cliente: no máximo um por PESSOA por
    cliente por dia (dia local America/Sao_Paulo) — desde 2026-12-14; antes
    era um por cliente por dia. Registrar de novo no mesmo dia, pela mesma
    pessoa, atualiza o registro dela. `resultado` = 'falei' | 'sem_resposta':
    só 'falei' conta para último contato, status, urgência e cobertura;
    'sem_resposta' fica só no histórico (tentativa). Importados da planilha
    (usuario_id NULL) são 'falei'/'ligacao'."""

    __tablename__ = "contatos_ativos"
    __table_args__ = (
        UniqueConstraint("cliente_id", "data", "usuario_id", name="uq_contatos_ativos_cliente_data_usuario"),
        Index("ix_contatos_ativos_cliente_data", "cliente_id", text("data DESC")),
        Index("ix_contatos_ativos_data", "data"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"))
    data: Mapped[date] = mapped_column()
    # NULL = importado da planilha antiga (sem autor) ou usuário excluído.
    usuario_id: Mapped[str | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    # Nome de quem registrou, guardado pra exibir mesmo sem login vinculado.
    usuario_nome: Mapped[str] = mapped_column(default="", server_default="")
    nota: Mapped[str] = mapped_column(Text, default="", server_default="")
    origem: Mapped[str] = mapped_column(default="app", server_default="app")  # 'app' | 'importado_planilha'
    canal: Mapped[str] = mapped_column(default="ligacao", server_default="ligacao")  # ligacao | whatsapp | email | reuniao
    resultado: Mapped[str] = mapped_column(default="falei", server_default="falei")  # falei | sem_resposta
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, onupdate=_agora)


class ContatoConfig(Base):
    """Configuração do controle de contatos, chave -> valor numérico (só admin
    edita). Chaves em contatos_sql.CONFIG_PADRAO; valor NULL = vazio (prazo da
    fase vazio usa o prazo padrão). Chave/valor pra caber prazo por porte
    depois sem migração nova."""

    __tablename__ = "contato_config"

    chave: Mapped[str] = mapped_column(primary_key=True)
    valor: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, onupdate=_agora)
    atualizado_por: Mapped[str] = mapped_column(default="", server_default="")


class ContatoAdiamento(Base):
    """"Adiar" (soneca) um cliente da fila de contato até uma data
    (2026-12-08). Ativo = cancelado_em IS NULL e ate > hoje; no dia `ate`
    ele volta sozinho. Só tira da fila de ação — continua contando nas
    métricas. Registrar um contato encerra o adiamento ativo (cancelado_em)."""

    __tablename__ = "contatos_adiamentos"
    __table_args__ = (Index("ix_contatos_adiamentos_cliente_ativo", "cliente_id", "cancelado_em"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"))
    usuario_id: Mapped[str | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    # Nome de quem adiou, para exibir mesmo sem login vinculado.
    usuario_nome: Mapped[str] = mapped_column(default="", server_default="")
    ate: Mapped[date] = mapped_column()
    motivo: Mapped[str] = mapped_column(Text)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    cancelado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ContatoCoberturaSemanal(Base):
    """Foto de uma semana fechada (segunda a domingo) por responsável e grupo
    — base do ranking futuro. Gravada no primeiro acesso depois que a semana
    fecha (o app não tem agendador), ver contatos_sql.fechar_semanas_pendentes."""

    __tablename__ = "contato_cobertura_semanal"
    __table_args__ = (
        UniqueConstraint("semana_inicio", "responsavel", "grupo", name="uq_contato_cobertura_semana_resp_grupo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    semana_inicio: Mapped[date] = mapped_column(index=True)
    responsavel: Mapped[str] = mapped_column()  # nome exibido (csm_nome/implantador_nome)
    grupo: Mapped[str] = mapped_column()  # implantacao | onboarding | ongoing
    total_carteira: Mapped[int] = mapped_column(default=0)
    contatados: Mapped[int] = mapped_column(default=0)
    pct_em_dia_no_fechamento: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)


class AppKanbanCard(Base):
    """Card do kanban de App Personalizado (2026-12-08). Estrutura herdada da
    tabela app_kanban_cards do sistema antigo (substituído por esta tela),
    colunas em snake_case (`order` -> order_index, palavra reservada).

    Card ÚNICO por cliente até "Pronto para desenvolvimento"; ao entrar em
    "Em desenvolvimento" vira DOIS (ios e android), os dois com o mesmo
    platform_group_id (= id do card original). Voltando pra antes de "Em
    desenvolvimento", juntam de novo. Todo card tem platform_group_id: é a
    chave do "cliente no kanban" (checklist, histórico, prioridade).

    Prioridade é por CLIENTE: os dois cards do grupo têm o mesmo número.
    `cliente_id` liga ao cadastro (NULL = ainda não ligado).
    `id` dos cards importados é o da origem; os novos seguem a sequência.
    Datas sem fuso, como vinham da origem."""

    __tablename__ = "app_kanban_cards"
    __table_args__ = (
        Index("ix_app_kanban_cards_stage", "stage"),
        Index("ix_app_kanban_cards_platform_group_id", "platform_group_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int | None] = mapped_column(
        ForeignKey("clientes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    company_name: Mapped[str] = mapped_column()
    csm: Mapped[str | None] = mapped_column(nullable=True)
    comercial: Mapped[str | None] = mapped_column(nullable=True)
    start_date: Mapped[datetime | None] = mapped_column(nullable=True)
    # formulario | pronto_desenvolvimento | em_desenvolvimento | em_revisao
    # | recusado_loja | app_entregue (ver app_personalizado_sql.ETAPAS)
    stage: Mapped[str] = mapped_column()
    order_index: Mapped[int] = mapped_column(default=0, server_default="0")
    priority: Mapped[int] = mapped_column(default=0, server_default="0")
    refusal_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by: Mapped[str | None] = mapped_column(nullable=True)  # 'system' | 'platform-split'
    created_at: Mapped[datetime | None] = mapped_column(nullable=True)
    updated_at: Mapped[datetime | None] = mapped_column(nullable=True)
    delivered_at: Mapped[datetime | None] = mapped_column(nullable=True)
    ios_rejected: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    android_rejected: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    ios_store_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    android_store_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    key_turned: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    key_turned_at: Mapped[datetime | None] = mapped_column(nullable=True)
    platform: Mapped[str | None] = mapped_column(nullable=True)  # 'ios' | 'android' | NULL
    platform_group_id: Mapped[int | None] = mapped_column(nullable=True)
    store_rejected: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    store_published: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    store_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    stage_entered_at: Mapped[datetime | None] = mapped_column(nullable=True)
    # Comentário (texto único) da coluna "Formulário respondido".
    pending_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    store_published_at: Mapped[datetime | None] = mapped_column(nullable=True)


class AppKanbanDados(Base):
    """Checklist "Dados" de um cliente no kanban de apps: um por
    platform_group_id, compartilhado entre os cards ios e android. Os 6
    booleanos contam no "x/6 requisitos"; loja_propria é informativo (não
    conta). O que estiver False entra no "Gerar pendências"."""

    __tablename__ = "app_kanban_dados"

    grupo_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    nome_app: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    logomarca: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    descricao_curta: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    descricao_longa: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    site_online: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    politica_privacidade: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    loja_propria: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    nome_app_loja: Mapped[str] = mapped_column(default="", server_default="")
    qual_loja: Mapped[str] = mapped_column(default="", server_default="")
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, onupdate=_agora)
    atualizado_por: Mapped[str] = mapped_column(default="", server_default="")


class AppKanbanMovimento(Base):
    """Histórico do botão "Info": cada mudança de coluna de um cliente no
    kanban de apps (de_stage NULL = card criado). Ligado ao grupo, não ao
    card, pra sobreviver a divisão/junção ios+android; `plataforma` diz qual
    card mudou (NULL = card único ou os dois juntos). Começa vazio: o sistema
    antigo não exportava movimentações."""

    __tablename__ = "app_kanban_movimentos"
    __table_args__ = (
        Index("ix_app_kanban_movimentos_grupo_criado", "grupo_id", "criado_em"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    grupo_id: Mapped[int] = mapped_column()
    plataforma: Mapped[str | None] = mapped_column(nullable=True)
    de_stage: Mapped[str | None] = mapped_column(nullable=True)
    para_stage: Mapped[str] = mapped_column()
    usuario_id: Mapped[str | None] = mapped_column(ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True)
    usuario_nome: Mapped[str] = mapped_column(default="", server_default="")
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)


# --- Health Score (2026-12-08) -----------------------------------------------
# Regras em health_sql.py. Independente da planilha de CS (que vai ser
# abandonada): só health_sql escreve nestas tabelas.

class ClienteHealthRegistro(Base):
    """Uma pontuação de Health Score (0-100) por cliente por dia e origem.
    origem "sistema" = calculado por health_sql.calcular_health (vale a partir
    de 2026-12-08); "planilha" = coluna "Saude" da planilha de CS, importada
    uma vez só para guardar o histórico anterior. `fatores` = lista de
    {chave, nome, valor, desconto, sem_dados, detalhe} do cálculo (vazia na
    origem planilha)."""

    __tablename__ = "cliente_health_registro"
    __table_args__ = (
        UniqueConstraint("cliente_id", "data", "origem", name="uq_cliente_health_registro_cliente_data_origem"),
        CheckConstraint("origem IN ('sistema', 'planilha')", name="ck_cliente_health_registro_origem"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True)
    data: Mapped[date] = mapped_column()
    score: Mapped[int] = mapped_column()
    origem: Mapped[str] = mapped_column(default="sistema", server_default="sistema")
    # Fase do cliente no momento do cálculo ("implantacao"/"onboarding"/"ongoing").
    fase: Mapped[str] = mapped_column(default="", server_default="")
    fatores: Mapped[list] = mapped_column(JSON, default=list)
    calculado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, onupdate=_agora)


class HealthConfig(Base):
    """Configuração do Health Score, chave -> valor numérico (só admin edita,
    em Configurações > Health Score). Chaves e padrões em
    health_sql.CONFIG_PADRAO; valor NULL = vazio (só as metas por fase
    aceitam). Mesmo formato de ContatoConfig."""

    __tablename__ = "health_config"

    chave: Mapped[str] = mapped_column(primary_key=True)
    valor: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, onupdate=_agora)
    atualizado_por: Mapped[str] = mapped_column(default="", server_default="")


class ClienteChamadosContagem(Base):
    """Última contagem de chamados de suporte ABERTOS do cliente no SSX Desk
    (ssxdesk_api). Atualizada ao abrir a Ficha e por uma rotina diária; se a
    API falhar, a contagem anterior fica. Sem linha = nunca contado (o fator
    "Chamados abertos" do Health Score fica "sem dados")."""

    __tablename__ = "cliente_chamados_contagem"

    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), primary_key=True)
    abertos: Mapped[int] = mapped_column(default=0)
    contado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)


class ClienteFinanceiroMensal(Base):
    """Boleto e valor mínimo do cliente num mês (2026-12-08). Um registro por
    cliente por mês (`mes` = dia 1); quem registra o mesmo mês de novo
    atualiza. Escrita só por financeiro_sql.registrar_financeiro_mensal — hoje
    chamada pelo Sincronizar Planilha (mês corrente), mas independente da
    planilha de CS, que vai ser abandonada. NULL = valor não informado."""

    __tablename__ = "cliente_financeiro_mensal"
    __table_args__ = (UniqueConstraint("cliente_id", "mes", name="uq_cliente_financeiro_mensal_cliente_mes"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[int] = mapped_column(ForeignKey("clientes.id", ondelete="CASCADE"), index=True)
    mes: Mapped[date] = mapped_column()
    boleto: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    minimo: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, onupdate=_agora)



class ApiChave(Base):
    """Chave de acesso da API externa (rotas/api_externa.py), criada em
    Configurações → Integrações → API → Chaves (2026-12-09).

    Nunca guarda a chave: só o SHA-256 (`hash_chave`) e os primeiros
    caracteres (`prefixo`, para reconhecer na lista). A chave em si aparece
    uma única vez, na resposta de criação. Revogar preenche `revogada_em`;
    a linha fica, para o histórico. Só pode haver UMA chave ativa por nome
    (`nome_norm` = nome sem espaços nas pontas e em minúsculas; índice único
    parcial sobre as ativas). `ultimo_uso_em` é gravado no máximo a cada
    5 min por chave (ver api_chaves_sql.registrar_uso)."""

    __tablename__ = "api_chaves"
    __table_args__ = (
        Index("uq_api_chaves_nome_ativa", "nome_norm", unique=True,
              postgresql_where=text("revogada_em IS NULL"), sqlite_where=text("revogada_em IS NULL")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column()
    nome_norm: Mapped[str] = mapped_column(index=True)
    hash_chave: Mapped[str] = mapped_column(unique=True)
    prefixo: Mapped[str] = mapped_column()
    criada_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    criada_por_id: Mapped[str] = mapped_column(default="")
    criada_por_nome: Mapped[str] = mapped_column(default="")
    revogada_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revogada_por_id: Mapped[str] = mapped_column(default="", server_default="")
    revogada_por_nome: Mapped[str] = mapped_column(default="", server_default="")
    ultimo_uso_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Job(Base):
    """Estado de uma operação longa que roda numa thread (importação na SSX,
    SMS em massa, exclusão/associação em massa, verificação de comunicação,
    importação de URs) — 2026-12-09, ver jobs_sql.py. Antes ficava num
    dicionário em memória por processo: sumia num restart/deploy e, com
    mais de um worker do gunicorn, o polling caía no worker errado.

    `logs` é uma lista de {"i": posição, "m": texto, "e": true se erro}:
    ficam todos os erros e só as últimas 500 mensagens comuns (ver
    jobs_sql.LIMITE_LOGS_COMUNS); "i" é a posição absoluta, que o
    `?logs_desde=N` das rotas de status usa. `resultado` guarda os campos
    extras de cada tipo (saldo, status_por_veiculo, resumo...), espalhados
    no topo do JSON de status. Nunca guarda token, senha ou auth: esses vão
    só como argumento da thread."""

    __tablename__ = "jobs"
    __table_args__ = (
        Index("ix_jobs_status_atualizado_em", "status", "atualizado_em"),
    )

    id: Mapped[str] = mapped_column(primary_key=True)  # uuid4().hex
    tipo: Mapped[str] = mapped_column()  # "import" | "comando_massa" | "deletar_veiculos" | ...
    status: Mapped[str] = mapped_column(default="rodando")  # "rodando" | "concluido" | "erro" | "interrompido"
    total: Mapped[int] = mapped_column(default=0)
    atual: Mapped[int] = mapped_column(default=0)
    sucessos: Mapped[int] = mapped_column(default=0)
    erros: Mapped[int] = mapped_column(default=0)
    logs: Mapped[list] = mapped_column(JSON_JOBS, default=list)
    resultado: Mapped[dict | None] = mapped_column(JSON_JOBS, nullable=True)
    erro: Mapped[str | None] = mapped_column(Text, nullable=True)
    usuario_id: Mapped[str | None] = mapped_column(nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, index=True)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    concluido_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class UploadTemporario(Base):
    """Arquivo enviado numa etapa (/upload, /preview) e usado na seguinte
    (/executar, /run, /confirmar) — 2026-12-09, ver uploads_sql.py. Fica no
    banco para sobreviver a restart e funcionar com vários workers. Apagado
    ao ser consumido; o que sobra (inclusive o do validador, que não é
    apagado ao usar) sai na limpeza de 1h. `conteudo` = bytes do arquivo
    original; `dados` = o que já foi extraído dele (códigos, pares, prévia)."""

    __tablename__ = "uploads_temporarios"

    id: Mapped[str] = mapped_column(primary_key=True)  # uuid4().hex
    tipo: Mapped[str] = mapped_column()
    conteudo: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    dados: Mapped[dict | list | None] = mapped_column(JSON_JOBS, nullable=True)
    usuario_id: Mapped[str | None] = mapped_column(nullable=True)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, index=True)


class MensagemTemplate(Base):
    """Template pessoal de e-mail ou WhatsApp ("Meus templates", aba Ações da
    Ficha, 2026-12-23): só quem criou vê, edita e exclui. Regras em
    mensagem_templates_sql.py. O texto guarda as variáveis ({contato},
    {empresa}, {usuario}); quem preenche é a tela."""

    __tablename__ = "mensagem_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[str] = mapped_column(ForeignKey("usuarios.id", ondelete="CASCADE"), index=True)
    nome: Mapped[str] = mapped_column()
    canal: Mapped[str] = mapped_column()  # email | whatsapp
    assunto: Mapped[str] = mapped_column(default="", server_default="")  # vazio no WhatsApp
    corpo: Mapped[str] = mapped_column(Text)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora)
    atualizado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_agora, onupdate=_agora)
