"""Últimas atualizações (Configurações > Últimas atualizações): lista dos
deploys lida de atualizacoes.json, na raiz do repositório. O arquivo é escrito
à mão a cada deploy (texto para quem usa o sistema), então não há tabela nem
migração. Só admin, como o resto de Configurações."""
import json
from pathlib import Path

from flask import Blueprint, jsonify

from permissoes import pode_area_config

bp = Blueprint("atualizacoes", __name__)

ARQUIVO_ATUALIZACOES = Path(__file__).resolve().parent.parent / "atualizacoes.json"


def ler_atualizacoes(caminho=ARQUIVO_ATUALIZACOES):
    """Entradas válidas, da mais recente para a mais antiga (data desc; no
    mesmo dia, a ordem do arquivo). Entrada sem id/data/título é ignorada."""
    dados = json.loads(Path(caminho).read_text(encoding="utf-8"))
    validas = []
    for posicao, item in enumerate(dados.get("atualizacoes", [])):
        if not all(isinstance(item.get(k), str) and item[k].strip() for k in ("id", "data", "titulo")):
            continue
        itens = [str(t) for t in item.get("itens", []) if str(t).strip()]
        validas.append((item["data"], -posicao, {"id": item["id"], "data": item["data"],
                                                  "titulo": item["titulo"], "itens": itens}))
    validas.sort(key=lambda v: (v[0], v[1]), reverse=True)
    return [v[2] for v in validas]


@bp.route("/api/atualizacoes", methods=["GET"])
def listar_atualizacoes():
    if not pode_area_config("config-atualizacoes"):
        return jsonify(ok=False, error="Apenas administradores."), 403
    try:
        return jsonify(ok=True, atualizacoes=ler_atualizacoes())
    except (OSError, ValueError):
        return jsonify(ok=False, error="Não foi possível ler a lista de atualizações."), 500
