"""Conversor de planilha: KML (static/js/conversores/kml.js).

Saiu do app.py (docs/MAPA_FASE1.md, seção 3).
"""
import os
import pickle
import zipfile

from flask import Blueprint, Response, jsonify, request

import conversorkml
import uploads_sql
from rotas.comum import _usuario_id_sessao

bp = Blueprint("conversores_kml", __name__)


# --- CONVERSOR KML -> SSX (Áreas/Rotas) ---
# Motor de conversão em conversorkml.py (portado do projeto standalone "Conversor
# de Áreas e Rotas"), aqui só a camada web em cima das mesmas funções puras.
# A conversão fica em uploads_temporarios (tipo "kml", 1h, mesmo usuário) e
# não na memória do processo. Lida com `ler`, não `consumir`: o download pode
# ser repetido (várias partes, KML e CSV). Some na limpeza de 1h. Pickle:
# bytes gerados e lidos só pelo próprio servidor.
TIPO_UPLOAD_KML = "kml"
CONVERSOR_TAMANHO_PARTE = 1000  # abaixo do limite de importação do SSX, pra manter os arquivos leves

# Avisos automáticos que aparecem em praticamente todo registro quando se força a
# conversão Rota -> Área (cada anel é fechado automaticamente). Sem compactar,
# um KML com milhares de Placemarks devolveria milhares de linhas "problemáticas"
# pro navegador renderizar (mesmo travamento que a tela de migração já evita).
CONVERSOR_AVISOS_COMPACTAVEIS = (
    "GeoIntegrationCode truncado",
    "polígono fechado automaticamente",
    "Coordenadas excedem",
)


@bp.route("/api/conversor/converter", methods=["POST"])
def conversor_converter():
    if "arquivo" not in request.files:
        return jsonify(ok=False, error="Nenhum arquivo enviado."), 400
    arquivo = request.files["arquivo"]

    tipo = request.form.get("tipo", "areas")
    categoria = request.form.get("categoria", "").strip() or None
    grupo = request.form.get("grupo", "").strip() or None
    tolerancia_texto = request.form.get("tolerancia", "").strip()
    tolerancia = None
    if tolerancia_texto:
        try:
            tolerancia = int(tolerancia_texto)
        except ValueError:
            return jsonify(ok=False, error=f"Tolerância deve ser um número inteiro: '{tolerancia_texto}'"), 400

    cor_texto = request.form.get("cor", "").strip()
    cor = None
    if cor_texto:
        try:
            cor = int(cor_texto)
        except ValueError:
            return jsonify(ok=False, error=f"Cor inválida: '{cor_texto}'"), 400
        if cor not in range(1, 14):
            return jsonify(ok=False, error="Cor deve ser um código de 1 a 13 (ver tabela do manual)."), 400

    try:
        kml_text = conversorkml.extrair_texto_kml(arquivo.read())
    except UnicodeDecodeError:
        return jsonify(ok=False, error="Arquivo KML não está em UTF-8."), 400
    except zipfile.BadZipFile:
        return jsonify(ok=False, error="Arquivo KMZ corrompido ou inválido."), 400
    except ValueError as e:
        return jsonify(ok=False, error=str(e)), 400

    config = conversorkml.Config(
        categoria=categoria,
        grupo=grupo,
        tolerancia=tolerancia,
        cor=cor,
        forcar_poligono=(tipo == "areas"),
    )

    try:
        registros = conversorkml.processar(kml_text, config)
    except ValueError as e:
        return jsonify(ok=False, error=str(e)), 400

    nome_base = os.path.splitext(arquivo.filename or "conversao")[0]
    conv_id = uploads_sql.guardar(
        TIPO_UPLOAD_KML, _usuario_id_sessao(),
        conteudo=pickle.dumps({"registros": registros, "nome_base": nome_base, "sufixo": tipo}),
    )

    n_erro = sum(1 for r in registros if r["erros"])
    n_ok = len(registros) - n_erro
    n_partes = -(-n_ok // CONVERSOR_TAMANHO_PARTE) if n_ok > CONVERSOR_TAMANHO_PARTE else 1

    avisos_compactados = {"geo_truncado": 0, "anel_fechado": 0, "coordenadas_longas": 0}
    problematicos = []
    for r in registros:
        if not r["erros"] and not r["avisos"]:
            continue
        so_compactaveis = not r["erros"] and all(
            any(chave in av for chave in CONVERSOR_AVISOS_COMPACTAVEIS) for av in r["avisos"]
        )
        if so_compactaveis:
            for av in r["avisos"]:
                if "GeoIntegrationCode truncado" in av:
                    avisos_compactados["geo_truncado"] += 1
                elif "polígono fechado automaticamente" in av:
                    avisos_compactados["anel_fechado"] += 1
                elif "Coordenadas excedem" in av:
                    avisos_compactados["coordenadas_longas"] += 1
            continue
        problematicos.append({
            "indice": r["indice"],
            "nome": r["nome"],
            "tipo_original": r["tipo_original"],
            "convertido": r["convertido"],
            "codigo": r["dados"].get("GeoIntegrationCode", ""),
            "erros": r["erros"],
            "avisos": r["avisos"],
        })

    # Teto de linhas detalhadas na tela: com KMLs de milhares de Placemarks e um
    # aviso genérico (ex.: descrição longa) presente em quase todo registro, a
    # lista completa ainda poderia estourar e travar o navegador ao renderizar.
    LIMITE_PROBLEMATICOS = 500
    problematicos_ocultos = max(0, len(problematicos) - LIMITE_PROBLEMATICOS)
    problematicos = problematicos[:LIMITE_PROBLEMATICOS]

    return jsonify(
        ok=True,
        conv_id=conv_id,
        total=len(registros),
        n_ok=n_ok,
        n_erro=n_erro,
        n_partes=n_partes,
        tamanho_parte=CONVERSOR_TAMANHO_PARTE,
        max_linhas_importacao=conversorkml.MAX_LINHAS_IMPORTACAO,
        avisos_compactados=avisos_compactados,
        problematicos=problematicos,
        problematicos_ocultos=problematicos_ocultos,
    )


@bp.route("/api/conversor/download/<conv_id>/<formato>/<int:parte>")
def conversor_download(conv_id, formato, parte):
    upload = uploads_sql.ler(conv_id, TIPO_UPLOAD_KML, _usuario_id_sessao())
    dados = pickle.loads(upload["conteudo"]) if upload else None
    if not dados:
        return jsonify(ok=False, error="Conversão não encontrada. Converta novamente."), 404
    if formato not in ("kml", "csv"):
        return jsonify(ok=False, error="Formato inválido."), 400

    validos = [r for r in dados["registros"] if not r["erros"]]
    inicio = (parte - 1) * CONVERSOR_TAMANHO_PARTE
    fatia = validos[inicio:inicio + CONVERSOR_TAMANHO_PARTE]
    if not fatia:
        return jsonify(ok=False, error="Parte não encontrada."), 404

    sufixo = dados["sufixo"]
    n_partes = -(-len(validos) // CONVERSOR_TAMANHO_PARTE) if len(validos) > CONVERSOR_TAMANHO_PARTE else 1
    sufixo_parte = f"_parte{parte}" if n_partes > 1 else ""

    if formato == "kml":
        conteudo = conversorkml.gerar_kml(fatia).encode("utf-8")
        mimetype = "application/vnd.google-earth.kml+xml"
        nome_arquivo = f"{dados['nome_base']}_SSX_{sufixo}{sufixo_parte}.kml"
    else:
        conteudo = conversorkml.gerar_csv(fatia).encode("ascii", errors="ignore")
        mimetype = "text/csv"
        nome_arquivo = f"{dados['nome_base']}_SSX_{sufixo}{sufixo_parte}.csv"

    return Response(
        conteudo,
        mimetype=mimetype,
        headers={"Content-Disposition": f'attachment; filename="{nome_arquivo}"'},
    )
