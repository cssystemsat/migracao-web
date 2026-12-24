"""CNPJ, e-mail e endereços do cliente (2026-12-08): limpeza e validação, sem
dependência de Flask/banco. Usado por rotas/clientes.editar_cliente.

Regras:
- Tudo é opcional ("" = não informado).
- CNPJ e CEP guardados só com dígitos (a tela formata). CNPJ precisa ter 14
  dígitos e dígitos verificadores válidos; CEP, 8 dígitos.
- E-mail: um endereço só, no formato nome@dominio.
- Estado da correspondência: sigla de UF válida ou "".
"""
import re

CAMPOS_TEXTO = (
    "endereco_logradouro", "endereco_numero", "endereco_complemento", "endereco_bairro",
    "corresp_logradouro", "corresp_numero", "corresp_complemento", "corresp_bairro", "corresp_cidade",
)
CAMPOS_CEP = ("endereco_cep", "corresp_cep")
CAMPOS = ("cnpj", "email", *CAMPOS_CEP, *CAMPOS_TEXTO, "corresp_estado")

ROTULOS = {
    "cnpj": "CNPJ",
    "email": "E-mail do cliente",
    "endereco_cep": "CEP",
    "endereco_logradouro": "Logradouro",
    "endereco_numero": "Número",
    "endereco_complemento": "Complemento",
    "endereco_bairro": "Bairro",
    "corresp_cep": "CEP (correspondência)",
    "corresp_logradouro": "Logradouro (correspondência)",
    "corresp_numero": "Número (correspondência)",
    "corresp_complemento": "Complemento (correspondência)",
    "corresp_bairro": "Bairro (correspondência)",
    "corresp_cidade": "Cidade (correspondência)",
    "corresp_estado": "Estado (correspondência)",
}


class DocumentoEnderecoErro(ValueError):
    pass


def so_digitos(valor):
    return "".join(c for c in str(valor or "") if c.isdigit())


def cnpj_valido(digitos):
    if len(digitos) != 14 or len(set(digitos)) == 1:
        return False

    def dv(base, pesos):
        resto = sum(int(d) * p for d, p in zip(base, pesos)) % 11
        return "0" if resto < 2 else str(11 - resto)

    pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    d1 = dv(digitos[:12], pesos1)
    d2 = dv(digitos[:12] + d1, [6] + pesos1)
    return digitos[12:] == d1 + d2


def normalizar(data, atual, siglas_uf):
    """Campos de `CAMPOS` limpos e validados. Campo ausente do payload mantém
    o valor de `atual` (mesma regra dos outros campos opcionais da ficha:
    formulário que não manda o campo não apaga). Levanta
    DocumentoEnderecoErro com a mensagem pra tela."""
    saida = {}
    for campo in CAMPOS:
        if campo not in data:
            saida[campo] = (atual or {}).get(campo) or ""
            continue
        bruto = data.get(campo)
        if campo == "cnpj":
            valor = so_digitos(bruto)
            if valor and not cnpj_valido(valor):
                raise DocumentoEnderecoErro("CNPJ inválido (confira os 14 dígitos).")
        elif campo == "email":
            valor = str(bruto or "").strip()
            if valor and not re.fullmatch(r"[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+", valor):
                raise DocumentoEnderecoErro("E-mail do cliente inválido (use um endereço só, ex.: nome@empresa.com).")
        elif campo in CAMPOS_CEP:
            valor = so_digitos(bruto)
            if valor and len(valor) != 8:
                raise DocumentoEnderecoErro("CEP inválido (use 8 dígitos).")
        elif campo == "corresp_estado":
            valor = str(bruto or "").strip().upper()
            if valor and valor not in siglas_uf:
                raise DocumentoEnderecoErro("Estado da correspondência inválido.")
        else:
            valor = " ".join(str(bruto or "").split())
        saida[campo] = valor
    return saida
