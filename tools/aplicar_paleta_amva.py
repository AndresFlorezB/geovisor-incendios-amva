# -*- coding: utf-8 -*-
"""Lleva los colores de la interfaz y de las ilustraciones a la paleta del Manual de marca AMVA (V.4-2026).

Cada color se reubica en la familia institucional más cercana conservando su luminosidad, para no perder el
contraste de lectura: verdes → Pantone 7740 C (#339933) y 368 C (#66CC33); azules → 299 C (#00A7F4);
naranjas → 151 C (#FF9000); amarillos → 803 C (#FDEB00); rosados → 2375 C (#E770D3); grises → escala neutra.
No toca las escalas de color de los índices (están en data/catalog.json) ni las capas del mapa.

Uso: python tools/aplicar_paleta_amva.py archivo1 archivo2 ...
"""
import colorsys
import re
import sys

ANCLAS = {  # equivalencias directas de la interfaz anterior
    "#143b31": "#1e6b2a", "#102e26": "#17541f", "#a4d64e": "#66cc33", "#6ca739": "#339933",
}
PATRON = re.compile(r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")


def hex_rgb(h):
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)), (h[6:8] if len(h) == 8 else "")


def a_hex(rgb):
    return "#" + "".join(f"{max(0, min(255, round(c * 255))):02x}" for c in rgb)


def reubicar(h):
    base = "#" + h.lower()
    if base[:7] in ANCLAS and len(h) in (6, 8):
        return ANCLAS[base[:7]] + (h[6:8].lower() if len(h) == 8 else "")
    (r, g, b), alfa = hex_rgb(h)
    hue, l, s = colorsys.rgb_to_hls(r, g, b)
    deg = hue * 360
    if l > 0.965 or s < 0.20 or max(r, g, b) - min(r, g, b) < 0.05:   # blancos y grises: neutros
        nuevo = (l, l, l) if l <= 0.965 else (r, g, b)
        return a_hex(nuevo) + alfa
    if 70 <= deg <= 172:                                      # verdes
        if l < 0.36:
            th, ts = 125 / 360, 0.56
        elif l < 0.47:
            th, ts = 120 / 360, 0.50
        elif l < 0.70:
            th, ts = 100 / 360, 0.60
        else:
            th, ts = 98 / 360, min(0.62, max(s, 0.35))
        return a_hex(colorsys.hls_to_rgb(th, l, ts)) + alfa
    if 172 < deg <= 240:                                      # azules y turquesas
        return a_hex(colorsys.hls_to_rgb(199 / 360, l, max(0.55, min(1, s)))) + alfa
    if 15 <= deg < 44:                                        # naranjas
        return a_hex(colorsys.hls_to_rgb(34 / 360, l, max(0.6, s))) + alfa
    if 44 <= deg < 70:                                        # amarillos
        return a_hex(colorsys.hls_to_rgb(55 / 360, l, max(0.7, s))) + alfa
    if 280 <= deg <= 340:                                     # rosados
        return a_hex(colorsys.hls_to_rgb(310 / 360, l, max(0.5, s))) + alfa
    return "#" + h


def procesar(ruta):
    texto = open(ruta, encoding="utf-8").read()
    nuevo = PATRON.sub(lambda m: reubicar(m.group(1)), texto)
    if nuevo != texto:
        open(ruta, "w", encoding="utf-8").write(nuevo)
    return len(PATRON.findall(texto))


if __name__ == "__main__":
    for f in sys.argv[1:]:
        print(f, procesar(f))
