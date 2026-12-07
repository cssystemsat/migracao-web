"""Conversores de planilha: um Blueprint por tipo (static/js/conversores/)."""
from rotas.conversores import areas, clientes, colaboradores, kml, rastreadores, simcards, uo, veiculos

BLUEPRINTS = [kml.bp, clientes.bp, veiculos.bp, rastreadores.bp, simcards.bp, areas.bp, uo.bp, colaboradores.bp]
