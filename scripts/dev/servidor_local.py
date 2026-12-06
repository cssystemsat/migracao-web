"""Servidor LOCAL isolado da produção: SQLite próprio + Firestore falso.

Uso (na raiz do projeto):
    .venv/Scripts/python.exe -m scripts.dev.servidor_local            # sobe (cria o banco na 1ª vez)
    .venv/Scripts/python.exe -m scripts.dev.servidor_local --recriar  # apaga e recria com os exemplos

- Banco: %LOCALAPPDATA%\\migracao-web-teste\\local.db (fora do projeto e do
  OneDrive). Migrado até o head com o Alembic a cada subida.
- O DATABASE_URL do .env é IGNORADO: a URL é forçada pro SQLite
  acima antes de qualquer import, e o script confere antes de subir.
- Firestore: fake (scripts/dev/firestore_fake.py), gravado ao lado do banco.
- Integrações externas (SSX Desk, Wootric) ficam DESLIGADAS (chaves vazias);
  a chave de criptografia é local, gerada na 1ª vez.
- http://127.0.0.1:5052 — login admin / admin123 (os outros exemplos: senha 123456).

O app com o banco de produção (porta 5000) é outro caminho, só de propósito:
python -m scripts.dev.em_producao scripts.dev.run_local — ver CONTRIBUTING.md,
seção 8.
"""
import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
PASTA = Path(os.environ["LOCALAPPDATA"]) / "migracao-web-teste"
BANCO = PASTA / "local.db"
FIRESTORE_JSON = PASTA / "firestore_local.json"
CHAVE_CRIPTO = PASTA / "chave_cripto_local.txt"
PORTA = 5052

PASTA.mkdir(parents=True, exist_ok=True)
if "--recriar" in sys.argv:
    for arquivo in (BANCO, FIRESTORE_JSON):
        if arquivo.exists():
            arquivo.unlink()

# --- Isolamento: tudo isto ANTES de importar db_sql/app (que leem o .env, mas
# load_dotenv não sobrescreve variável que já existe, mesmo vazia). ---
os.environ["DATABASE_URL"] = f"sqlite:///{BANCO.as_posix()}"
for chave in ("SSXDESK_API_KEY", "WOOTRIC_CLIENT_ID", "WOOTRIC_CLIENT_SECRET"):
    os.environ[chave] = ""
os.environ["MIGRACAO_SECRET_KEY"] = "dev-local-nao-usar-em-producao"
if not CHAVE_CRIPTO.exists():
    from cryptography.fernet import Fernet
    CHAVE_CRIPTO.write_text(Fernet.generate_key().decode(), encoding="utf-8")
os.environ["CREDENCIAIS_ENCRYPTION_KEY"] = CHAVE_CRIPTO.read_text(encoding="utf-8").strip()
os.chdir(RAIZ)
sys.path.insert(0, str(RAIZ))

from scripts.dev.firestore_fake import instalar  # noqa: E402

instalar(str(FIRESTORE_JSON))

import db_sql  # noqa: E402

if not db_sql.DATABASE_URL.startswith("sqlite:///") or "local.db" not in db_sql.DATABASE_URL:
    raise SystemExit(f"Abortado: DATABASE_URL não é o SQLite local ({db_sql.DATABASE_URL!r}).")

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402

# Migrações antigas usam ALTER COLUMN (SQLite não tem): banco novo nasce do
# models.py já no head; banco existente sobe as migrações novas.
_alembic = Config(str(RAIZ / "alembic.ini"))
if not BANCO.exists() or BANCO.stat().st_size == 0:
    from models import Base  # noqa: E402
    Base.metadata.create_all(db_sql.engine)
    command.stamp(_alembic, "head")
else:
    command.upgrade(_alembic, "head")

import app  # noqa: E402
import usuarios_sql  # noqa: E402
from models import Cliente, LogAuditoria, LogAuditoriaMudanca, Usuario  # noqa: E402

assert app.db.__class__.__name__ == "FakeClient", "app.py não pegou o Firestore fake."


def _usuario(login, nome, senha="123456", perfil="analista", area=None, cargo=None, ativo=True, **atrib):
    atribuicoes = usuarios_sql.validar_atribuicoes(
        area, atrib.get("tem_carteira", False), atrib.get("carteira_fases", []), atrib.get("supervisiona", []), cargo)
    u = usuarios_sql.criar_usuario(login, senha, perfil, area=area, cargo=cargo, nome_responsavel=nome,
                                   nome=nome.split()[0], atribuicoes=atribuicoes)
    usuarios_sql.atualizar_usuario(u["id"], senha_provisoria=False, ativo=ativo)
    return u["id"], nome


def _criar_exemplos():
    _usuario("admin", "Admin Local", senha="admin123", perfil="adm")
    ana = _usuario("ana", "Ana CS", area="CS", cargo="Analista", tem_carteira=True,
                   carteira_fases=["implantacao", "onboarding"])
    luiz = _usuario("luiz", "Luiz CS", area="CS", cargo="Supervisor", tem_carteira=True,
                    carteira_fases=["ongoing"], supervisiona=["onboarding"])
    rafa = _usuario("rafa", "Rafa CS", area="CS", cargo="Supervisor", tem_carteira=True,
                    carteira_fases=["ongoing"], supervisiona=["ongoing"])
    ivo = _usuario("ivo", "Ivo Implantador", area="CS", cargo="Analista", tem_carteira=True,
                   carteira_fases=["implantacao"])
    caio = _usuario("caio", "Caio Comercial", area="Comercial", tem_carteira=True)
    vera = _usuario("vera", "Vera Comercial", area="Comercial", tem_carteira=True)
    _usuario("sara", "Sara Suporte", area="Suporte")
    _usuario("tiago", "Tiago Treinamento", area="Treinamento")
    # Ex-CS desativado que ainda é CSM de um cliente: testa o "não elegível".
    beto = _usuario("beto", "Beto Ex-CS", area="CS", tem_carteira=True, carteira_fases=["onboarding"], ativo=False)

    def cli(idcentral, nome, estagio, csm, vendedor=None, implantador=None, tem_impl=True, implantado=False):
        return Cliente(
            idcentral=idcentral, cliente=nome, estagio=estagio, tem_implantacao=tem_impl, implantado=implantado,
            responsavel_usuario_id=csm[0], csm_nome=csm[1],
            implantador_usuario_id=implantador[0] if implantador else None,
            implantador_nome=implantador[1] if implantador else "",
            vendedor_usuario_id=vendedor[0] if vendedor else None, vendedor_nome=vendedor[1] if vendedor else "",
        )

    with db_sql.obter_sessao() as s:
        s.add_all([
            cli("3001", "Alfa Transportes (em implantação)", "onboarding", ana, caio, ivo),
            cli("3002", "Beta Logística (onboarding)", "onboarding", ana, vera, ivo, implantado=True),
            cli("3003", "Gama Frotas (ongoing)", "ongoing", luiz, caio, implantado=True),
            cli("3004", "Delta Cargas (ongoing)", "ongoing", rafa, vera, implantado=True),
            cli("3005", "Épsilon (CSM desativado)", "onboarding", beto, caio, tem_impl=False),
            cli("3006", "Zeta (CSM fora da fase)", "ongoing", ana, vera, implantado=True),
        ])
        # Uma troca antiga de CSM na auditoria: "Antigo CS" deve aparecer nos filtros.
        log = LogAuditoria(usuario_id="", usuario_nome="exemplo", acao="editar", entidade_tipo="cliente",
                           entidade_id="3003", entidade_nome="Gama Frotas")
        log.mudancas = [LogAuditoriaMudanca(campo="csm", rotulo="CS", valor_de="Antigo CS", valor_para="Luiz CS")]
        s.add(log)


with db_sql.obter_sessao_leitura() as _s:
    _vazio = _s.query(Usuario.id).first() is None
if _vazio:
    _criar_exemplos()

print("=" * 64)
print("Servidor LOCAL — SQLite próprio, Firestore fake, integrações desligadas")
print(f"Banco: {BANCO} ({'exemplos novos' if _vazio else 'dados mantidos'})")
print("Login: admin / admin123  ·  outros exemplos: <login> / 123456")
print(f"Abra: http://127.0.0.1:{PORTA}")
print("=" * 64)

app.app.run(host="127.0.0.1", port=PORTA, debug=False, threaded=True)
