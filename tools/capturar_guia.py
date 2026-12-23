# Regenera las capturas de la guía rápida con el diseño institucional y calcula las zonas resaltadas.
import json, sys
from PIL import Image
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2]
W, H = 1763, 1070
res = {}
def box(pg, sel, all_=False):
    return pg.evaluate("""([s,a])=>{const els=a?[...document.querySelectorAll(s)]:[document.querySelector(s)];
      const r=els.filter(Boolean).map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.height);
      const x0=Math.min(...r.map(q=>q.left)),y0=Math.min(...r.map(q=>q.top)),x1=Math.max(...r.map(q=>q.right)),y1=Math.max(...r.map(q=>q.bottom));
      return {x:x0+scrollX,y:y0+scrollY,w:x1-x0,h:y1-y0};}""", [sel, all_])
def pct(b, clip):
    return [round(100*(b['x']-clip['x'])/clip['width'],1), round(100*(b['y']-clip['y'])/clip['height'],1), round(100*b['w']/clip['width'],1), round(100*b['h']/clip['height'],1)]
def grow(b, p):
    return {'x':b['x']-p,'y':b['y']-p,'w':b['w']+2*p,'h':b['h']+2*p}
def save(pg, name, clip):
    tmp = f"/tmp/{name}.png"
    pg.screenshot(path=tmp, clip=clip, full_page=True)
    Image.open(tmp).convert('RGB').save(f"{OUT}/{name}.webp", quality=84, method=6)
    return list(Image.open(tmp).size)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': W, 'height': H})
    pg.add_init_script("localStorage.setItem('amva-geovisor-incendios.quick-guide.dismissed.v1','1')")
    pg.goto(BASE + "/index.html#incendio=114&izq=NDVI&der=NDVI", wait_until='networkidle')
    pg.wait_for_timeout(1500)
    pg.select_option('#basemap', 'none')
    pg.wait_for_timeout(1500)
    full = {'x': 0, 'y': 0, 'width': W, 'height': H}
    dims = {}
    dims['guide-overview.webp'] = save(pg, 'guide-overview', full)
    res['buscar'] = pct(grow(box(pg, '.filters, #event-list', True), 4), full)
    res['buscar'][3] = min(res['buscar'][3], 100 - res['buscar'][1] - 0.5)
    res['compartir'] = pct(grow(box(pg, '#share-link'), 6), full)
    ws = box(pg, '.workspace-content')
    cc = box(pg, '.compare-controls'); ms = box(pg, '#map-stage')
    clip = {'x': ws['x'] + 20, 'y': cc['y'] - 14, 'width': ws['w'] - 40, 'height': (ms['y'] + ms['h'] + 14) - (cc['y'] - 14)}
    dims['guide-compare.webp'] = save(pg, 'guide-compare', clip)
    res['comparar'] = pct(grow(cc, 6), clip)
    sc = box(pg, '.stat-comparison')
    clip = {'x': sc['x'] - 14, 'y': sc['y'] - 14, 'width': sc['w'] + 28, 'height': sc['h'] + 28}
    dims['guide-statistics.webp'] = save(pg, 'guide-statistics', clip)
    res['fechas'] = pct(grow(box(pg, '.stat-dates', True), 6), clip)
    pg.click('#data-tab'); pg.wait_for_timeout(800)
    tb = box(pg, '.table-scroll'); vb = box(pg, '.view-bar')
    clip = {'x': 0, 'y': vb['y'] - 330, 'width': W, 'height': min(1120, tb['y'] + tb['h'] + 120 - (vb['y'] - 330))}
    dims['guide-table.webp'] = save(pg, 'guide-table', clip)
    res['tabla'] = pct(grow(tb, 6), clip)
    pg.click('#plates-tab'); pg.wait_for_timeout(2500)
    gr = box(pg, '#plate-grid'); vb = box(pg, '.view-bar')
    clip = {'x': 0, 'y': vb['y'] - 330, 'width': W, 'height': min(1250, gr['y'] + gr['h'] + 40 - (vb['y'] - 330))}
    dims['guide-plates.webp'] = save(pg, 'guide-plates', clip)
    res['laminas'] = pct(grow(box(pg, '.plate-actions', True), 6), clip)
    b.close()
print(json.dumps({'resaltados': res, 'dimensiones': dims}))
