# -*- coding: utf-8 -*-
"""Genera data/valoracion.json para el geoportal a partir de la edición revisada de los informes
(Tomo I, Tomo II e Informe integral, en Word). Solo usa resultados ya publicados en esos informes.

Uso: python preparar_valoracion.py TOMO_I.docx TOMO_II.docx INTEGRAL.docx salida.json
"""
import json, re, sys
from docx import Document
from docx.oxml.ns import qn

def txt(el):
    return "".join(t.text or "" for t in el.iter(qn("w:t")))

def tablas(doc):
    return list(doc.element.body.iter(qn("w:tbl")))

def filas(t):
    return [[txt(c).strip() for c in r.iterchildren(qn("w:tc"))] for r in t.iterchildren(qn("w:tr"))]

def tabla(doc, cab0, ncol, minf=140):
    for t in tablas(doc):
        f = filas(t)
        if f and f[0] and f[0][0] == cab0 and len(f[0]) == ncol and len(f) >= minf:
            return f
    raise KeyError(cab0)

def estilo(p):
    ps = p.find(qn("w:pPr") + "/" + qn("w:pStyle"))
    return ps.get(qn("w:val")) if ps is not None else ""

def recorrer_fichas(doc):
    """Por FID: lista de (estilo, texto) y tablas Indicador/Resultado dentro de su ficha."""
    out, fid = {}, None
    for e in doc.element.body.iterchildren():
        if e.tag == qn("w:p"):
            s, t = estilo(e), txt(e).strip()
            if s == "AMVAH2":
                m = re.match(r"FID (\d{3}) ", t)
                fid = m.group(1) if m else None
                if fid: out[fid] = {"parrafos": [], "tablas": []}
                continue
            if s == "AMVAH1":
                fid = None
            if fid and t:
                out[fid]["parrafos"].append((s, t))
        elif e.tag == qn("w:tbl") and fid:
            out[fid]["tablas"].append(filas(e))
    return out

def sin_lead(t, lead="Lectura del caso."):
    return t[len(lead):].strip() if t.startswith(lead) else t

def main(t1, t2, ti, salida):
    D1, D2, DI = Document(t1), Document(t2), Document(ti)
    integ = tabla(DI, "FID", 10)
    ap1 = tabla(D1, "FID", 9)
    ap2 = tabla(D2, "FID", 9)
    f1, f2 = recorrer_fichas(D1), recorrer_fichas(D2)
    H1 = {h: i for i, h in enumerate(ap1[0])}
    H2 = {h: i for i, h in enumerate(ap2[0])}
    A1 = {r[0]: r for r in ap1[1:]}
    A2 = {r[0]: r for r in ap2[1:]}
    registros = {}
    for r in integ[1:]:
        fid, sitio, fecha, area, opt, lopt, rad, lrad = r[:8]
        a1, a2 = A1[fid], A2[fid]
        # verificación óptica de la ficha
        ver = {}
        for t in f1[fid]["tablas"]:
            if t[0] == ["Indicador", "Resultado"]:
                ver = {x[0]: x[1] for x in t[1:]}
        lect1 = next((sin_lead(t) for s, t in f1[fid]["parrafos"] if s == "Fichatexto" and t.startswith("Lectura del caso")), "")
        # interpretación final: párrafos tras el último H3 de valoración
        pars = f1[fid]["parrafos"]
        idx = [i for i, (s, t) in enumerate(pars) if s == "AMVAH3"]
        interp1 = ""
        if idx:
            cuerpo = [t for s, t in pars[idx[-1] + 1:] if s == "AMVAcuerpo" and not t.startswith("Mapas en")]
            interp1 = " ".join(cuerpo[:2])
        lect2 = next((sin_lead(t) for s, t in f2[fid]["parrafos"] if s == "Fichatexto" and t.startswith("Lectura del caso")), "")
        pars2 = f2[fid]["parrafos"]
        idx2 = [i for i, (s, t) in enumerate(pars2) if s == "AMVAH3" and t.startswith("Alcance")]
        interp2 = ""
        if idx2:
            cuerpo = [t for s, t in pars2[idx2[-1] + 1:] if s == "AMVAcuerpo" and not t.startswith("Las láminas de esta ficha")]
            interp2 = " ".join(cuerpo[:2])
        mask = ver.get("Fracción estimada por la máscara en el polígono y el anillo", "")
        aucs = ver.get("AUC del dNBR en la fecha registrada y un año antes", "")
        cerca = ver.get("Otros registros de la GDB a menos de 1 km entre −90 y +60 días", "")
        registros[str(int(fid))] = {
            "fid": fid, "sitio": sitio, "fecha": fecha, "areaHa": area,
            "optico": {"valoracion": opt, "limite": lopt, "pixeles20m": a1[H1["Píx. 20 m"]],
                        "parPosterior": a1[H1["Par posterior: dNBR (celdas; cobertura)"]],
                        "fase2": a1[H1["FASE 2"]], "auc": a1[H1["AUC"]],
                        "aucControl": aucs.split("/")[1].strip() if "/" in aucs else "",
                        "mascaraPoligono": mask.split("/")[0].strip() if "/" in mask else "",
                        "mascaraAnillo": mask.split("/")[1].strip() if "/" in mask else "",
                        "registrosCercanos": cerca if cerca and cerca not in ("—", "Ninguno") else "",
                        "lectura": lect1, "interpretacion": interp1},
            "radar": {"valoracion": rad, "limite": lrad, "pixeles40m": a2[H2["Píx. 40 m"]],
                       "coherencia": a2[H2["Coherencia InSAR"]], "sigma0": a2[H2["σ⁰ GEE (DiD)"]],
                       "fase2": a2[H2["FASE 2"]], "lectura": lect2, "interpretacion": interp2},
            "paginas": {"tomoI": r[8], "tomoII": r[9]},
        }
    cuenta = lambda clave: {}
    res = {"fuente": "Edición revisada de los informes del 18 de diciembre de 2026 (Tomo I, Tomo II e Informe integral)",
           "umbralAUC": 0.837, "registros": registros}
    json.dump(res, open(salida, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print(len(registros), "registros")

if __name__ == "__main__":
    main(*sys.argv[1:5])
