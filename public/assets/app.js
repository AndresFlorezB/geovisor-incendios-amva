const $ = (id) => document.getElementById(id);
const PERIODS = ['-60', '-30', '-15', '-7', '0', '7', '15', '30'];
const INDEX_IDS = ['dNBR', 'NDVI', 'SAVI', 'NBR', 'NDII'];
const INDEX_NAMES = {NDVI:'Verdor · NDVI',SAVI:'Verdor y suelo · SAVI',NDII:'Señal de humedad · NDII',NBR:'Vegetación y suelo · NBR',dNBR:'Cambio entre dos imágenes · dNBR'};
const READINGS = {
  NDVI:{name:'NDVI · índice de vegetación de diferencia normalizada',definition:'Combina la luz roja con el infrarrojo cercano, invisible al ojo, para dar una pista sobre el verdor. Un valor más alto suele acompañar vegetación más verde o densa.',fall:'La caída es compatible con una menor señal de vegetación verde. También puede influir cuánto suelo queda visible.',rise:'El aumento es compatible con una mayor señal de vegetación verde; no demuestra por sí solo una recuperación completa.'},
  SAVI:{name:'SAVI · índice de vegetación ajustado por suelo',definition:'También observa el verdor, reduciendo parte de la influencia del suelo visible. Es útil cuando las plantas no cubren todo el terreno.',fall:'La caída puede acompañar menos cobertura verde o más suelo expuesto. SAVI no mide directamente el agua de las plantas.',rise:'El aumento puede acompañar más cobertura verde. Para hablar de agua en la vegetación conviene revisar también la señal de NDII.'},
  NDII:{name:'NDII · índice infrarrojo de diferencia normalizada',definition:'Compara dos franjas de luz invisibles al ojo: infrarrojo cercano y onda corta 1. Es sensible al contenido de agua y a la estructura de la vegetación, además del suelo visible.',fall:'La caída puede ser compatible con menor contenido de agua en la vegetación, pero también con pérdida de hojas o cambios del suelo. No cuantifica cuánta agua se perdió.',rise:'El aumento puede acompañar una mayor señal de humedad o cambios de cobertura. Hace falta mirar las imágenes y el contexto para distinguirlos.'},
  NBR:{name:'NBR · índice normalizado de área quemada',definition:'Combina dos franjas de luz invisibles, infrarrojo cercano y onda corta 2, para describir contrastes de vegetación y suelo. Una imagen aislada no confirma que haya ocurrido una quema.',fall:'La caída es compatible con un cambio de vegetación y suelo, como el que puede producir un incendio. La imagen previa y el contexto ayudan a comprobarlo.',rise:'El aumento puede acompañar cambios de vegetación, humedad o suelo; no demuestra por sí solo recuperación.'},
  dNBR:{name:'dNBR · diferencia del índice NBR',definition:'NBR combina dos bandas infrarrojas sensibles a vegetación y suelo. dNBR resta NBR de la imagen comparada al de la referencia anterior. Un resultado positivo indica que NBR bajó entre esas dos imágenes.',fall:'',rise:''}
};
const periodName = (p) => Number(p) === 0 ? 'Día del registro' : `${Math.abs(Number(p))} días ${Number(p) < 0 ? 'antes' : 'después'}`;
const shortPeriod = (p) => Number(p) === 0 ? 'Día 0' : `${Number(p) > 0 ? '+' : '−'}${Math.abs(Number(p))} días`;
const fmt = (n, decimals = 3) => n === null || n === undefined || n === '' || !Number.isFinite(Number(n)) ? '—' : new Intl.NumberFormat('es-CO', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(n));
const date = (value) => value ? new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`)) : 'Sin fecha';
const numericDate = (value) => value ? value.split('-').reverse().join('/') : '—';
const comparisonMoment = (index, period) => index === 'dNBR' && Number(period) < 0 ? `Referencia de ${Math.abs(Number(period))} días antes` : periodName(period);
const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const state = { event: null, detail: null, leftIndex: 'NDVI', rightIndex: 'NDVI', leftPeriod: '-7', rightPeriod: '15', view: 'map', opacity: .85, swipe: 50, loading: 0 };
const cache = new Map();
const overlays = { left: null, right: null };
let catalog, map, boundary, allEvents, currentBase, pending = 0, timer, study = null;
const OPT_LABEL = { 'Confirmada': 'Afectación confirmada', 'No confirmada': 'Cambio sin confirmar', 'Compatible': 'Cambio compatible sin verificación', 'Insuficiente': 'Evidencia insuficiente' };
const RAD_LABEL = { 'Apoyo': 'Evidencia de apoyo', 'Indicio': 'Indicio no concluyente', 'Sin evidencia': 'Sin evidencia atribuible', 'Solo σ⁰ GEE': 'Solo intensidad del eco (GEE)', 'No evaluable': 'No evaluable con radar' };
const RAD_LIMIT = { '<25 celdas': 'el polígono reúne menos de 25 celdas de 40 m', 'Anillo bajo': 'el entorno perdió estabilidad entre las dos tomas', 'Superposición': 'parte de la ladera quedó con ecos superpuestos', 'Anillo bajo y superposición': 'el entorno perdió estabilidad y parte de la ladera quedó con ecos superpuestos', 'Sin tomas S1 ni datos GEE': 'no hubo tomas de Sentinel-1 en esas fechas', 'Sin compuestos GEE': 'no se reunieron imágenes suficientes del eco', '<25 celdas y sin datos GEE': 'el polígono es pequeño y no se reunieron imágenes del eco' };
const num = (t) => { const v = Number(String(t ?? '').replace('%', '').replace(/\s/g, '').replace('−', '-').replace(',', '.')); return Number.isFinite(v) ? v : null; };

const RADAR_PORTAL = 'https://radar-incendios-amva-2026.tenderglint128.chatgpt.site/';
function radarPortalURL(id, view) {
  const parsed = Number(id), fid = Number.isInteger(parsed) && parsed > 0 && parsed <= 147 ? parsed : 129;
  const target = new URL(RADAR_PORTAL);
  target.hash = new URLSearchParams({ registro: String(fid), vista: view === 'aprender' ? 'aprender' : 'explorar' });
  return target.href;
}
function syncPortalNavigation() {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('incendio');
  const id = state.event?.id ?? fromHash;
  const radar = $('portal-radar'), learn = $('portal-radar-learn');
  radar.href = radarPortalURL(id, 'explorar'); learn.href = radarPortalURL(id, 'aprender');
  const fid = new URL(radar.href).hash.match(/registro=(\d+)/)?.[1] || '129';
  radar.setAttribute('aria-label', `Explorar el radar del registro ${fid}`);
  learn.setAttribute('aria-label', `Aprender a leer el radar con el registro ${fid}`);
  $('portal-selected-record').textContent = `Mismo registro · FID ${String(fid).padStart(3, '0')}.`;
  $('portal-intro').href = `inicio.html#incendio=${fid}`;
  $('portal-optical-learn').href = `aprender-optico.html#incendio=${fid}&indice=${state.leftIndex}`;
  $('read-optical-story').href = $('portal-optical-learn').href;
}

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text !== undefined && text !== null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function option(select, value, text) {
  const el = node('option', text);
  el.value = value;
  select.append(el);
}

function toast(text) {
  clearTimeout(timer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  timer = setTimeout(() => { $('toast').hidden = true; }, 4500);
}

async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`No pudimos cargar ${url} (${response.status}).`);
  return response.json();
}

function writeHash() {
  if (!state.event) return;
  const data = new URLSearchParams({ incendio: state.event.id, a: state.leftIndex, b: state.rightIndex, antes: state.leftPeriod, despues: state.rightPeriod, vista: state.view });
  history.replaceState(null, '', `#${data}`);
  syncPortalNavigation();
}

function readHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (INDEX_IDS.includes(params.get('a'))) state.leftIndex = params.get('a');
  if (INDEX_IDS.includes(params.get('b'))) state.rightIndex = params.get('b');
  if (PERIODS.includes(params.get('antes'))) state.leftPeriod = params.get('antes');
  if (PERIODS.includes(params.get('despues'))) state.rightPeriod = params.get('despues');
  if (['map', 'plates', 'data'].includes(params.get('vista'))) state.view = params.get('vista');
  return Number(params.get('incendio')) || 114;
}

function setSelectors() {
  ['left-index', 'right-index', 'chart-index', 'plate-index', 'data-index'].forEach((id) => {
    INDEX_IDS.forEach((index) => option($(id), index, INDEX_NAMES[index]));
  });
  ['left-period', 'right-period'].forEach((id) => PERIODS.forEach((p) => option($(id), p, periodName(p))));
  const years = [...new Set(catalog.events.map((e) => e.date.slice(0, 4)))].sort().reverse();
  const towns = [...new Set(catalog.events.map((e) => e.municipality))].sort((a, b) => a.localeCompare(b, 'es'));
  years.forEach((year) => option($('year-filter'), year, year));
  towns.forEach((town) => option($('town-filter'), town, town || 'Sin municipio'));
  syncSelectors();
}

function syncSelectors() {
  $('left-index').value = state.leftIndex;
  $('right-index').value = state.rightIndex;
  $('left-period').value = state.leftPeriod;
  $('right-period').value = state.rightPeriod;
  for (const side of ['left', 'right']) {
    for (const choice of $(`${side}-period`).options) choice.textContent = comparisonMoment(state[`${side}Index`], choice.value);
  }
}

function drawDirectory() {
  const query = fold($('search').value.trim());
  const year = $('year-filter').value;
  const town = $('town-filter').value;
  const result = $('result-filter')?.value || '';
  const items = catalog.events.filter((event) => (!year || event.date.startsWith(year)) && (!town || event.municipality === town) && (!result || study?.registros?.[event.id]?.optico?.valoracion === result) && (!query || fold(`${event.name} ${event.municipality} ${event.id} ${String(event.id).padStart(3, '0')}`).includes(query)));
  const frag = document.createDocumentFragment();
  for (const event of items) {
    const button = node('button', null, 'event-option');
    button.type = 'button';
    button.dataset.eventId = event.id;
    button.setAttribute('aria-current', String(event.id === state.event?.id));
    const title = node('strong', event.name);
    const verdict = study?.registros?.[event.id]?.optico?.valoracion;
    if (verdict) { const dot = node('i', null, 'event-dot'); dot.dataset.v = verdict; dot.title = OPT_LABEL[verdict] || verdict; title.prepend(dot); }
    button.append(title, node('span', `FID ${String(event.id).padStart(3, '0')}`, 'event-id'), node('small', `${event.municipality || 'Sin municipio'} · ${numericDate(event.date)}${verdict ? ` · ${OPT_LABEL[verdict]}` : ''}`));
    button.addEventListener('click', () => selectEvent(event.id));
    frag.append(button);
  }
  if (!items.length) frag.append(node('p', 'No hay registros con esos filtros. Pruebe con otro lugar o año.', 'list-empty'));
  $('event-list').replaceChildren(frag);
  $('result-count').textContent = `${items.length} ${items.length === 1 ? 'registro' : 'registros'}`;
}

function initMap() {
  map = L.map('map', { zoomControl: true, zoomAnimation: false, fadeAnimation: false, minZoom: 6, maxZoom: 21, scrollWheelZoom: true, preferCanvas: true }).setView([6.26, -75.58], 11);
  map.createPane('comparisonA').style.zIndex = 410;
  map.createPane('comparisonB').style.zIndex = 411;
  map.createPane('outline').style.zIndex = 440;
  map.getPane('comparisonA').style.pointerEvents = 'none';
  map.getPane('comparisonB').style.pointerEvents = 'none';
  L.control.scale({ imperial: false, position: 'bottomleft', maxWidth: 110 }).addTo(map);
  setBase('satellite');
  allEvents = L.layerGroup(catalog.events.map((event) => {
    const marker = L.circleMarker(event.centroid, { radius: 4, color: '#ffffff', weight: 1.2, fillColor: '#b7d56b', fillOpacity: .9, pane: 'outline', className: 'event-circle' });
    marker.bindTooltip(`${event.name} · ${numericDate(event.date)}`, { direction: 'top' });
    marker.on('click', () => selectEvent(event.id));
    return marker;
  })).addTo(map);
  map.on('move zoom resize', clipLayers);
  new ResizeObserver(() => { map.invalidateSize(); drawChart(); }).observe($('map-stage'));
}

function setBase(type) {
  if (currentBase) map.removeLayer(currentBase);
  currentBase = null;
  if (type === 'satellite') currentBase = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, maxZoom: 21, attribution: 'Imagen de contexto © Esri, Maxar, Earthstar Geographics' });
  if (type === 'streets') currentBase = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { maxZoom: 20, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · © CARTO' });
  if (currentBase) currentBase.addTo(map);
}

function clipLayers() {
  if (!map) return;
  const viewport = map.getContainer().getBoundingClientRect();
  const edge = viewport.left + viewport.width * state.swipe / 100;
  for (const side of ['left', 'right']) {
    const el = overlays[side]?.getElement();
    if (!el) continue;
    const bounds = el.getBoundingClientRect();
    const cut = Math.max(0, Math.min(bounds.width, edge - bounds.left));
    el.style.clipPath = side === 'left' ? `inset(0 ${Math.max(0, bounds.width - cut)}px 0 0)` : `inset(0 0 0 ${cut}px)`;
  }
  $('swipe-line').style.left = `${state.swipe}%`;
}

function row(side) {
  return state.detail?.periods?.[state[`${side}Period`]]?.[state[`${side}Index`]];
}

function fitSelected() {
  if (!state.event) return;
  map.fitBounds(state.event.bounds, { padding: [85, 85], maxZoom: 18, animate: false });
}

function clearResults(message, loading = true) {
  state.loading = 0;
  for (const side of ['left', 'right']) {
    if (overlays[side]) map.removeLayer(overlays[side]);
    overlays[side] = null;
    const label = $(`${side}-map-label`);
    label.textContent = `${state[`${side}Index`]} · ${comparisonMoment(state[`${side}Index`], state[`${side}Period`])}`;
    label.removeAttribute('title');
    const empty = $(`${side}-empty`);
    empty.replaceChildren(node('strong', loading ? 'Cargando resultados' : 'Resultados sin cargar'), node('span', message));
    empty.hidden = loading;
    const head = node('div', null, 'stat-title');
    head.append(node('strong', label.textContent), node('b', side === 'left' ? 'A' : 'B'));
    $(`stats-${side}`).replaceChildren(head, node('p', message, loading ? 'reference-note' : 'stat-warning'));
  }
  $('legend').replaceChildren();
  $('timeline').replaceChildren();
  $('all-stats').tBodies[0].replaceChildren();
  $('plate-grid').replaceChildren(node('p', message, loading ? 'reference-note' : 'stat-warning'));
  const canvas = $('series-chart');
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  $('chart-title').textContent = loading ? 'Preparando la comparación' : 'Comparación sin cargar';
  $('chart-caption').textContent = message;
  $('chart-description').textContent = message;
  $('map-loading').hidden = !loading;
  $('reading-comparison').textContent = message;
}

async function selectEvent(id) {
  const selected = catalog.events.find((e) => e.id === Number(id));
  if (!selected) return;
  const request = ++pending;
  state.event = selected;
  state.detail = null;
  clearResults('Se están preparando los datos de este registro.');
  $('event-meta').textContent = `${selected.municipality || 'Sin municipio'} · FID ${String(id).padStart(3, '0')}`;
  $('event-name').textContent = selected.name;
  $('event-date').textContent = `Fecha del registro · ${date(selected.date)}`;
  $('event-area').textContent = fmt(selected.areaHa, 2);
  $('inventory-count').textContent = catalog.events.length;
  if (boundary) map.removeLayer(boundary);
  boundary = L.geoJSON(selected.geometry, { pane: 'outline', interactive: false, style: { color: '#fff8cf', weight: 2, fill: false, dashArray: '5 4' } }).addTo(map);
  drawDirectory();
  renderStudy(selected.id);
  fitSelected();
  writeHash();
  try {
    let data = cache.get(id);
    if (!data) { data = await fetchJSON(selected.data); cache.set(id, data); }
    if (request !== pending) return;
    state.detail = data;
    updateComparison();
    renderPlates();
    renderTable();
    drawChart();
    writeHash();
    if (data.notes) $('event-date').textContent += ` · ${data.notes}`;
  } catch (err) {
    if (request !== pending) return;
    clearResults('No se pudo cargar este registro. Selecciónelo de nuevo para reintentar.', false);
    toast('No se pudo cargar este registro. Vuelva a seleccionarlo.');
    console.error(err);
  }
}

function updateComparison() {
  if (!state.detail) return;
  syncSelectors();
  state.loading = 0;
  for (const side of ['left', 'right']) {
    const observation = row(side);
    if (overlays[side]) map.removeLayer(overlays[side]);
    overlays[side] = null;
    const index = state[`${side}Index`];
    const period = state[`${side}Period`];
    const label = $(`${side}-map-label`);
    label.textContent = index === 'dNBR' && observation?.available
      ? `dNBR · ref. ${numericDate(observation.referenceDate)} → ${numericDate(observation.date)}`
      : `${index} · ${comparisonMoment(index, period)}`;
    label.title = index === 'dNBR' && observation?.available
      ? `${comparisonMoment(index, period)}. Referencia previa: ${numericDate(observation.referenceDate)}. Imagen comparada: ${numericDate(observation.date)}.`
      : `${index} · ${comparisonMoment(index, period)}`;
    const empty = $(`${side}-empty`);
    empty.replaceChildren();
    empty.hidden = !!observation?.layer;
    if (observation?.layer) {
      state.loading++;
      const layer = L.imageOverlay(observation.layer.url, observation.layer.bounds, { pane: side === 'left' ? 'comparisonA' : 'comparisonB', opacity: state.opacity, interactive: false, alt: index === 'dNBR' ? `dNBR: referencia ${numericDate(observation.referenceDate)}, imagen comparada ${numericDate(observation.date)}` : `${index} del ${numericDate(observation.date)}` });
      overlays[side] = layer;
      layer.on('load error', (e) => {
        if (overlays[side] !== layer) return;
        state.loading = Math.max(0, state.loading - 1);
        $('map-loading').hidden = !state.loading;
        if (e.type === 'error') {
          empty.hidden = false;
          empty.replaceChildren(node('strong', 'No cargó esta capa'), node('span', 'Pruebe a seleccionar de nuevo la fecha.'));
        }
        clipLayers();
      });
      layer.addTo(map);
    } else {
      empty.append(node('strong', 'Sin imagen útil'), node('span', observation?.reason || 'Faltó una imagen o un par compatible para esta ventana.'));
    }
    renderStats(side, observation);
  }
  $('map-loading').hidden = !state.loading;
  clipLayers();
  renderLegend();
  renderTimeline();
  renderCitizenReading();
  drawChart();
  writeHash();
}


function aucMeter(auc, control, maskIn, maskOut, width) {
  const W = Math.max(280, Math.min(640, width || 520)), H = maskIn === null ? 92 : 172, x0 = 10, x1 = W - 12, lo = 0.5, hi = 1;
  const X = (v) => x0 + (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * (x1 - x0);
  const t = 0.837, out = [];
  out.push(`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`);
  out.push(`<defs><linearGradient id="aucg" x2="1"><stop offset="0" stop-color="#D9D9D9"/><stop offset=".66" stop-color="#E0F3D4"/><stop offset="1" stop-color="#66CC33"/></linearGradient></defs>`);
  out.push(`<text x="${x0}" y="12" font-size="12" font-weight="700" fill="#404040">Separación frente al entorno (AUC)</text>`);
  out.push(`<rect x="${x0}" y="38" width="${x1 - x0}" height="14" rx="7" fill="url(#aucg)"/>`);
  out.push(`<line x1="${X(t)}" x2="${X(t)}" y1="33" y2="58" stroke="#1E6B2A" stroke-width="2.5" stroke-dasharray="4 3"/>`);
  out.push(`<text x="${Math.min(x1 - 34, X(t))}" y="70" font-size="11" text-anchor="middle" fill="#1E6B2A" font-weight="700">umbral 0,837</text>`);
  [0.5, 0.6, 0.7, 0.8, 0.9, 1].forEach((v) => out.push(`<text x="${X(v)}" y="86" font-size="10" text-anchor="${v === 0.5 ? 'start' : v === 1 ? 'end' : 'middle'}" fill="#808080">${String(v.toFixed(1)).replace('.', ',')}</text>`));
  if (control !== null) out.push(`<circle cx="${X(control)}" cy="45" r="7" fill="#fff" stroke="#808080" stroke-width="2.5"><title>Mismo lugar un año antes: ${fmt(control, 2)}</title></circle>`);
  if (auc !== null) out.push(`<circle cx="${X(auc)}" cy="45" r="9" fill="#FF9000" stroke="#fff" stroke-width="2.5"/><text x="${Math.min(x1 - 14, Math.max(x0 + 14, X(auc)))}" y="29" font-size="12.5" text-anchor="middle" font-weight="800" fill="#7A3E00">${fmt(auc, 2)}</text>`);
  if (maskIn !== null) {
    const y = 112, w = x1 - x0;
    out.push(`<text x="${x0}" y="${y}" font-size="12" font-weight="700" fill="#404040">Superficie marcada por la máscara de cambio</text>`);
    out.push(`<rect x="${x0}" y="${y + 8}" width="${w}" height="10" rx="5" fill="#ECECEC"/><rect x="${x0}" y="${y + 8}" width="${w * Math.min(1, maskIn / 100)}" height="10" rx="5" fill="#FF9000"/>`);
    out.push(`<rect x="${x0}" y="${y + 24}" width="${w}" height="6" rx="3" fill="#ECECEC"/><rect x="${x0}" y="${y + 24}" width="${w * Math.min(1, (maskOut || 0) / 100)}" height="6" rx="3" fill="#808080"/>`);
    out.push(`<text x="${x0}" y="${y + 50}" font-size="12" fill="#404040"><tspan font-weight="800" fill="#7A3E00">${fmt(maskIn, 1)} %</tspan> del área registrada · <tspan font-weight="700">${fmt(maskOut, 1)} %</tspan> del entorno</text>`);
  }
  out.push('</svg>');
  return out.join('');
}

function renderStudy(id) {
  const box = $('study-result');
  const rec = study?.registros?.[id];
  if (!box) return;
  if (!rec) { box.hidden = true; return; }
  box.hidden = false;
  const o = rec.optico, r = rec.radar;
  const ob = $('study-optical-badge'); ob.dataset.v = o.valoracion; ob.textContent = OPT_LABEL[o.valoracion] || o.valoracion;
  $('study-optical-text').textContent = String(o.lectura || '').replace(/^(Afectación confirmada|Cambio sin confirmar|Cambio compatible sin verificación|Evidencia insuficiente)\.\s*/, '');
  $('study-optical-more').textContent = o.interpretacion || 'La ficha técnica no registra una interpretación adicional.';
  const auc = num(o.auc), control = num(o.aucControl), mi = num(o.mascaraPoligono), mo = num(o.mascaraAnillo);
  const meter = $('study-optical-meter');
  meter.innerHTML = auc !== null ? aucMeter(auc, control, mi, mo, meter.clientWidth || meter.parentElement.clientWidth - 36) : '';
  $('study-optical-meter').hidden = auc === null;
  const rb = $('study-radar-badge'); rb.dataset.v = r.valoracion; rb.textContent = RAD_LABEL[r.valoracion] || r.valoracion;
  let rt = r.lectura || '';
  if (r.limite && r.limite !== '—' && RAD_LIMIT[r.limite]) rt += ` Límite de observación: ${RAD_LIMIT[r.limite]}.`;
  $('study-radar-text').textContent = rt.trim();
  $('study-radar-more').textContent = r.interpretacion || 'La ficha técnica no registra una interpretación adicional.';
  const cerca = o.registrosCercanos ? ` Otros registros a menos de 1 km en fechas cercanas: ${o.registrosCercanos}.` : '';
  $('study-foot').innerHTML = `<strong>Fuente:</strong> edición revisada de los informes técnicos (18 de diciembre de 2026): ficha óptica en la página ${rec.paginas.tomoI} del Tomo I y ficha de radar en la página ${rec.paginas.tomoII} del Tomo II.${cerca} El punto naranja es el resultado en la fecha registrada y el círculo gris, el mismo lugar un año antes.`;
}

function renderCitizenReading() {
  const a=row('left'),b=row('right'),ia=state.leftIndex,ib=state.rightIndex;
  const defA=READINGS[ia],defB=READINGS[ib];
  $('reading-title').textContent=ia===ib?defA.name:'Dos índices: dos preguntas distintas';
  $('reading-definition').textContent=ia===ib?defA.definition:`A · ${defA.name}. ${defA.definition} B · ${defB.name}. ${defB.definition}`;
  let text='';
  if(!a?.available||!b?.available||a.stats?.mean==null||b.stats?.mean==null)text='Una de las imágenes no tiene información útil para esta ventana. La ausencia de datos no significa ausencia de vegetación ni de daño.';
  else if(ia!==ib)text='Se comparan variables diferentes. Aunque los colores se parezcan, no tienen el mismo significado. Conviene revisar la leyenda de cada lado y comparar cada índice consigo mismo en otra fecha.';
  else if(ia==='dNBR') {
    text=`A resta NBR del ${numericDate(a.date)} al de la referencia del ${numericDate(a.referenceDate)}; su promedio es ${fmt(a.stats.mean)}. B usa la referencia del ${numericDate(b.referenceDate)} y la imagen del ${numericDate(b.date)}; su promedio es ${fmt(b.stats.mean)}.`;
    if(Number(state.leftPeriod)<0&&Number(state.rightPeriod)<0)text+=' Las etiquetas de días anteriores indican qué referencia se eligió: no son mediciones del daño antes del fuego.';
  } else {
    const av=Number(a.stats?.mean),bv=Number(b.stats?.mean);
    text=`El promedio de la parte observada es ${fmt(av)} en A (${numericDate(a.date)}) y ${fmt(bv)} en B (${numericDate(b.date)}). `;
    if(a.date===b.date)text+='Las dos ventanas eligieron la misma toma; no son dos observaciones independientes.';
    else if(b.date<a.date)text+='B es una imagen anterior a A. Conviene ordenar las fechas reales antes de interpretar una subida o una caída.';
    else if(Math.abs(bv-av)<.001)text+='Los promedios son muy parecidos a esta precisión. Conviene revisar también la variación de los cuadros.';
    else text+=bv<av?defA.fall:defA.rise;
  }
  $('reading-comparison').textContent=text;
  const sameSensor=a?.sensor&&b?.sensor&&a.sensor===b.sensor;
  $('reading-caution').textContent=`Cada promedio reúne sólo los cuadros válidos de su imagen: pueden ser partes distintas del lugar. ${sameSensor?'Las dos imágenes indican el mismo sensor, pero eso no elimina efectos de nubes, sombras, relieve o estación del año.':'Conviene revisar si cambió el sensor; los tamaños de cuadro y las respuestas de las bandas pueden ser diferentes.'} Los índices comparten bandas de luz: su coincidencia ayuda a interpretar, pero no equivale a varias pruebas independientes. En dNBR también importa qué imagen se escogió como referencia. Las fechas del inventario pueden corresponder a seguimientos.`;
}

function renderStats(side, obs) {
  const container = $(`stats-${side}`);
  const head = node('div', null, 'stat-title');
  const isDnbr = state[`${side}Index`] === 'dNBR';
  head.append(node('strong', `${state[`${side}Index`]} · ${comparisonMoment(state[`${side}Index`], state[`${side}Period`])}`), node('b', side === 'left' ? 'A' : 'B'));
  const dates = node('div', null, 'stat-dates');
  if (isDnbr && obs?.available) {
    dates.append(node('span', `Referencia previa · ${date(obs.referenceDate)}`));
    dates.append(node('span', `Imagen comparada · ${date(obs.date)} · ${obs.sensor || ''} · ${obs.stats?.resolution || '—'} m`));
    if (Number(state[`${side}Period`]) < 0) dates.append(node('span', 'La imagen posterior queda fija al cambiar entre las referencias de antes.'));
  } else dates.append(node('span', obs?.date ? `${date(obs.date)} · ${obs.sensor || ''} · ${obs.stats?.resolution || '—'} m` : 'Sin toma disponible'));
  container.replaceChildren(head, dates);
  if (!obs?.available || !obs.stats || obs.stats.mean === null) {
    container.append(node('p', obs?.reason || 'Esta ventana quedó sin valores útiles dentro del área registrada.', 'stat-warning'));
    return;
  }
  const metrics = node('div', null, 'metric-grid');
  [['mean', 'Promedio'], ['min', 'Mínimo'], ['max', 'Máximo'], ['std', 'Desviación'], ['median', 'Mediana'], ['n', 'Píxeles']].forEach(([key, label]) => {
    const item = node('div', null, 'metric');
    item.append(node('strong', fmt(obs.stats[key], key === 'n' ? 0 : 3)), node('span', label));
    metrics.append(item);
  });
  const coverage = node('div', null, 'coverage-row');
  coverage.append(node('span', 'Área visible'));
  const track = node('span', null, 'coverage-track');
  const fill = node('i');
  fill.style.width = `${Math.min(100, Math.max(0, Number(obs.stats.coverage) || 0))}%`;
  track.append(fill);
  coverage.append(track, node('strong', `${fmt(obs.stats.coverage, 1)} %`));
  const average=node('p',null,'citizen-average');average.append(node('strong',fmt(obs.stats.mean)),node('span','Promedio de los cuadros con información'));
  const more=node('details',null,'citizen-stat-details');more.append(node('summary','Ver mínimos, máximos y variación'),metrics);
  more.append(node('p','El mínimo y el máximo son los extremos. La mediana deja la mitad de los cuadros a cada lado. La desviación estándar resume cuánto se alejan del promedio: cuanto mayor sea, más diferentes son los valores dentro del área.','reference-note'));
  more.append(node('p',`Los percentiles ordenan los valores: el 25 % queda por debajo de P25 y el 75 % por debajo de P75. Esa mitad central va de ${fmt(obs.stats.p25)} a ${fmt(obs.stats.p75)}. P05 y P95 dejan el 5 % y el 95 % por debajo: ${fmt(obs.stats.p05)} / ${fmt(obs.stats.p95)}.`,'reference-note'));
  container.append(average,coverage,more);
  if (obs.stats.n < 10 || obs.stats.coverage < 60) container.append(node('p', 'Pocos píxeles o parte del área visible. El promedio describe esa fracción del lugar.', 'stat-warning'));
}

function renderLegend() {
  const combinations = state.leftIndex === state.rightIndex ? [[state.leftIndex, 'A / B']] : [[state.leftIndex, 'A'], [state.rightIndex, 'B']];
  const frag = document.createDocumentFragment();
  for (const [index, side] of combinations) {
    const spec = catalog.indices.find((i) => i.id === index);
    const el = node('div', null, 'legend-item');
    const title = node('div', null, 'legend-title');
    title.append(node('b', side), node('span', index === 'dNBR' ? 'dNBR · cambio de NBR' : index));
    const colors = node('div', null, 'legend-colors');
    (spec?.colors || []).forEach((color,i) => { const swatch = node('i'); swatch.style.backgroundColor = color; if(index==='dNBR'){const breaks=spec.breaks;const range=i===0?`Menor que ${fmt(breaks[0],2)}`:i===spec.colors.length-1?`Desde ${fmt(breaks.at(-1),2)}`:`Desde ${fmt(breaks[i-1],2)} hasta menos de ${fmt(breaks[i],2)}`;swatch.title=range;swatch.setAttribute('role','img');swatch.setAttribute('aria-label',range);} colors.append(swatch); });
    const ticks = node('div', null, 'legend-ticks');
    (index === 'dNBR' ? ['< −0,25', '≥ 0,66'] : ['−1', '0', '1']).forEach((t) => ticks.append(node('span', t)));
    el.append(title, colors, ticks);
    frag.append(el);
  }
  $('legend').replaceChildren(frag);
}

function renderTimeline() {
  const side = $('timeline-side').value;
  const frag = document.createDocumentFragment();
  for (const period of PERIODS) {
    const obs = state.detail?.periods?.[period]?.[state[`${side}Index`]];
    const isReference = state[`${side}Index`] === 'dNBR' && Number(period) < 0;
    const button = node('button', `${isReference ? 'Ref. ' : ''}${shortPeriod(period)}`);
    button.classList.toggle('current', state[`${side}Period`] === period);
    button.classList.toggle('void', !obs?.available);
    button.setAttribute('aria-pressed', String(state[`${side}Period`] === period));
    const displayedDate = isReference ? obs?.referenceDate : obs?.date;
    button.title = obs?.date ? (state[`${side}Index`] === 'dNBR' ? `Referencia ${numericDate(obs.referenceDate)} → imagen comparada ${numericDate(obs.date)}` : `Foto real ${numericDate(obs.date)}`) : 'Sin imagen útil';
    button.append(node('small', displayedDate ? displayedDate.slice(5).split('-').reverse().join('/') : 'Sin imagen'));
    button.onclick = () => { state[`${side}Period`] = period; updateComparison(); };
    frag.append(button);
  }
  $('timeline').replaceChildren(frag);
}

function renderTable() {
  if (!state.detail) return;
  const index = $('data-index').value;
  $('all-stats').tHead.rows[0].cells[0].textContent = index === 'dNBR' ? 'Referencia / momento' : 'Momento';
  $('all-stats').tHead.rows[0].cells[1].textContent = index === 'dNBR' ? 'Imagen comparada' : 'Foto real';
  const body = $('all-stats').tBodies[0];
  const frag = document.createDocumentFragment();
  for (const period of PERIODS) {
    const data = state.detail.periods[period]?.[index];
    const tr = node('tr');
    tr.append(node('td', index === 'dNBR' && Number(period) < 0 ? `Referencia ${shortPeriod(period)}` : shortPeriod(period)), node('td', numericDate(data?.date)), node('td', data?.sensor || '—'));
    for (const key of ['mean', 'min', 'max', 'std', 'median', 'p25', 'p75', 'n', 'coverage']) tr.append(node('td', data?.available ? fmt(data.stats[key], key === 'n' ? 0 : key === 'coverage' ? 1 : 3) + (key === 'coverage' ? ' %' : '') : '—'));
    tr.append(node('td', data?.referenceDate ? numericDate(data.referenceDate) : data?.reason || '—'));
    frag.append(tr);
  }
  body.replaceChildren(frag);
}

function renderPlates() {
  if (!state.detail) return;
  const index = $('plate-index').value;
  const frag = document.createDocumentFragment();
  for (const [phase, title] of [['before', 'Antes del registro'], ['after', 'Día del registro y después']]) {
    const plate = state.detail.collages?.[phase]?.[index];
    const article = node('article', null, 'plate');
    const plateTitle = index === 'dNBR' ? (phase === 'before' ? 'Referencias previas frente a la misma foto posterior' : 'Comparaciones del día del registro y después') : title;
    article.append(node('h4', plateTitle, 'plate-title'));
    if (plate?.image) {
      const button = node('button', null, 'plate-button');
      button.setAttribute('aria-label', `Ampliar lámina de ${index} · ${title}`);
      const img = node('img');
      img.src = plate.image;
      img.alt = `Lámina compuesta ${index} de ${state.event.name} · ${title}`;
      img.loading = 'lazy';
      button.append(img);
      button.onclick = () => { $('full-plate').src = plate.image; $('full-plate').alt = img.alt; $('image-dialog').showModal(); };
      article.append(button);
      const actions = node('div', null, 'plate-actions');
      for (const [url, label] of [[plate.pdf, 'PDF para consulta'], [plate.image, 'Imagen ampliada']]) {
        if (!url) continue;
        const a = node('a', label);
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener';
        actions.append(a);
      }
      const download = node('button', 'Descargar JPEG', 'text-button');
      download.type = 'button';
      const filename = `FID${String(state.event.id).padStart(3, '0')}_${index}_${phase}.jpg`;
      download.onclick = () => downloadJPEG(plate.image, filename, download);
      actions.append(download);
      article.append(actions);
    } else article.append(node('p', 'Lámina sin archivo disponible.', 'stat-warning'));
    frag.append(article);
  }
  $('plate-grid').replaceChildren(frag);
}

async function downloadJPEG(url, filename, button) {
  button.disabled = true;
  button.textContent = 'Preparando JPEG…';
  let objectURL;
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('No cargó la lámina.'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('No se pudo convertir la lámina.')), 'image/jpeg', .94));
    objectURL = URL.createObjectURL(blob);
    const link = node('a');
    link.href = objectURL;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectURL), 1000);
  } catch (error) {
    if (objectURL) URL.revokeObjectURL(objectURL);
    toast('No se pudo preparar el JPEG. Pruebe otra vez o abra la imagen ampliada.');
    console.error(error);
  } finally {
    button.disabled = false;
    button.textContent = 'Descargar JPEG';
  }
}

function drawChart() {
  if (!state.detail || state.view !== 'map') return;
  const canvas = $('series-chart');
  const width = canvas.clientWidth;
  if (!width) return;
  const height = 290, ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(width * ratio); canvas.height = height * ratio; canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  const family = getComputedStyle(document.body).fontFamily;
  const font = (size, weight = 400) => `${weight} ${size}px ${family}`;
  const index = $('chart-index').value;
  const isDnbr = index === 'dNBR';
  const main = isDnbr ? '#FF9000' : '#339933', mainDark = isDnbr ? '#B35F00' : '#1E6B2A';
  $('chart-title').textContent = isDnbr ? 'dNBR: dos formas de comparar las fotos' : `${INDEX_NAMES[index] || index} a través de las fechas`;
  $('chart-caption').textContent = isDnbr
    ? 'A la izquierda cambia la referencia previa y la foto posterior queda fija. A la derecha cambia la imagen comparada. Los dos grupos no forman una sola serie temporal.'
    : 'Promedio de los cuadros con información en cada momento. Los anillos naranja (A) y azul (B) señalan las fechas que se comparan en el mapa.';
  const points = PERIODS.map((p) => ({ p, row: state.detail.periods[p]?.[index] }));
  const ok = (pt) => pt.row?.available && Number.isFinite(pt.row.stats?.mean);
  const values = points.filter(ok).map((pt) => pt.row.stats.mean);
  const narrow = width < 520;
  const left = narrow ? 40 : 54, right = width - (narrow ? 10 : 22), top = 46, bottom = height - 52;
  let lo = values.length ? Math.min(...values) : -1, hi = values.length ? Math.max(...values) : 1;
  if (isDnbr) { lo = Math.min(lo, 0); hi = Math.max(hi, 0.1); }
  const span = Math.max(hi - lo, 0.1);
  const step = [0.05, 0.1, 0.2, 0.25, 0.5].find((st) => span / st <= 4) || 0.5;
  const min = Math.floor((lo - span * 0.08) / step) * step, max = Math.ceil((hi + span * 0.12) / step) * step;
  const ticks = Math.round((max - min) / step);
  const y = (v) => bottom - (v - min) / (max - min || 1) * (bottom - top);
  const x = (i) => left + (i + 0.5) / 8 * (right - left);
  const split = (x(3) + x(4)) / 2;
  // bandas de contexto
  ctx.fillStyle = '#F0F9EA'; ctx.fillRect(left, top - 30, split - left, bottom - top + 30);
  ctx.fillStyle = '#E5F6FE'; ctx.fillRect(split, top - 30, right - split, bottom - top + 30);
  ctx.font = font(12, 700); ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillStyle = '#1E6B2A'; ctx.fillText(isDnbr ? (narrow ? 'Referencia previa' : 'Cambia la referencia previa') : (narrow ? 'Antes' : 'Antes del registro'), (left + split) / 2, top - 16);
  ctx.fillStyle = '#00577F'; ctx.fillText(isDnbr ? (narrow ? 'Imagen comparada' : 'Cambia la imagen comparada') : (narrow ? 'Día 0 y después' : 'Día del registro y después'), (split + right) / 2, top - 16);
  // rejilla y eje
  ctx.font = font(11); ctx.textAlign = 'right';
  for (let k = 0; k <= ticks; k++) {
    const v = min + step * k;
    ctx.strokeStyle = 'rgba(64,64,64,.12)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(left, y(v)); ctx.lineTo(right, y(v)); ctx.stroke();
    ctx.fillStyle = '#595959'; ctx.fillText(fmt(v, 2), left - 9, y(v));
  }
  if (min < 0 && max > 0) { ctx.strokeStyle = 'rgba(64,64,64,.45)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(left, y(0)); ctx.lineTo(right, y(0)); ctx.stroke(); }
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(split, top - 30); ctx.lineTo(split, bottom); ctx.stroke();
  // tramos continuos
  const groups = isDnbr ? [[0, 1, 2, 3], [4, 5, 6, 7]] : [[0, 1, 2, 3, 4, 5, 6, 7]];
  for (const g of groups) {
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const grad = ctx.createLinearGradient(0, top, 0, bottom);
        grad.addColorStop(0, isDnbr ? 'rgba(255,144,0,.28)' : 'rgba(102,204,51,.30)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.beginPath(); ctx.moveTo(x(run[0]), bottom);
        run.forEach((i) => ctx.lineTo(x(i), y(points[i].row.stats.mean)));
        ctx.lineTo(x(run.at(-1)), bottom); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
        ctx.beginPath(); run.forEach((i, k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, x(i), y(points[i].row.stats.mean)));
        ctx.strokeStyle = main; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      }
      run = [];
    };
    g.forEach((i) => { if (ok(points[i])) run.push(i); else flush(); });
    flush();
  }
  // puntos, valores y etiquetas
  const picks = { A: state.leftIndex === index ? state.leftPeriod : null, B: state.rightIndex === index ? state.rightPeriod : null };
  points.forEach((pt, i) => {
    ctx.textAlign = 'center'; ctx.fillStyle = '#404040'; ctx.font = font(narrow ? 10.5 : 12, 600);
    const label = Number(pt.p) === 0 ? (narrow ? '0' : 'Día 0') : `${isDnbr && Number(pt.p) < 0 && !narrow ? 'Ref. ' : ''}${Number(pt.p) > 0 ? '+' : '−'}${Math.abs(Number(pt.p))}${narrow ? '' : ' d'}`;
    ctx.fillText(label, x(i), bottom + 20);
    const shown = isDnbr && Number(pt.p) < 0 ? pt.row?.referenceDate : pt.row?.date;
    ctx.font = font(narrow ? 9 : 10); ctx.fillStyle = '#6E6E6E';
    ctx.fillText(shown ? numericDate(shown).slice(0, 5) : (narrow ? '—' : 'sin imagen'), x(i), bottom + 36);
    if (!ok(pt)) {
      ctx.beginPath(); ctx.arc(x(i), bottom - 8, 5, 0, Math.PI * 2); ctx.strokeStyle = '#BFBFBF'; ctx.lineWidth = 2; ctx.setLineDash([2, 2]); ctx.stroke(); ctx.setLineDash([]);
      return;
    }
    const yi = y(pt.row.stats.mean);
    for (const [tag, color] of [['A', '#FF9000'], ['B', '#00A7F4']]) {
      if (picks[tag] === pt.p) {
        ctx.beginPath(); ctx.arc(x(i), yi, tag === 'A' && picks.B === pt.p ? 15 : 11, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke();
      }
    }
    ctx.beginPath(); ctx.arc(x(i), yi, 6, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = mainDark; ctx.lineWidth = 3; ctx.stroke();
    ctx.font = font(narrow ? 10 : 11, 700); ctx.fillStyle = mainDark;
    ctx.fillText(fmt(pt.row.stats.mean, 2), x(i), yi - 18);
  });
  $('chart-description').textContent = points.map((p) => `${comparisonMoment(index, p.p)}: ${p.row?.available ? `${fmt(p.row.stats.mean)}${isDnbr ? `; referencia ${numericDate(p.row.referenceDate)}, imagen comparada ${numericDate(p.row.date)}` : ''}` : 'sin datos'}`).join('. ');
  canvas.setAttribute('aria-describedby', 'chart-description');
}

function setView(view) {
  state.view = view;
  for (const id of ['map', 'plates', 'data']) { $(`${id}-view`).hidden = view !== id; $(`${id}-tab`).setAttribute('aria-selected', String(view === id)); }
  if (view === 'map') requestAnimationFrame(() => { map.invalidateSize(); clipLayers(); drawChart(); });
  if (view === 'plates') renderPlates();
  if (view === 'data') renderTable();
  writeHash();
}

function exportEvent() {
  if (!state.detail) return;
  const rows = PERIODS.flatMap((p) => INDEX_IDS.map((index) => state.detail.periods[p][index].statsRaw));
  const headers = Object.keys(rows[0]);
  const csv = '\uFEFF' + [headers, ...rows.map((row) => headers.map((key) => row[key] ?? ''))].map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const a = node('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `metricas_FID${String(state.event.id).padStart(3, '0')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function bind() {
  $('portal-optical').addEventListener('click', (event) => { event.preventDefault(); $('workspace').scrollIntoView({ block: 'start' }); });
  ['search', 'year-filter', 'town-filter', 'result-filter'].forEach((id) => $(id).addEventListener(id === 'search' ? 'input' : 'change', drawDirectory));
  $('reset-filter').onclick = () => { ['search', 'year-filter', 'town-filter', 'result-filter'].forEach((id) => { $(id).value = ''; }); drawDirectory(); };
  for (const [id, key] of [['left-index', 'leftIndex'], ['right-index', 'rightIndex'], ['left-period', 'leftPeriod'], ['right-period', 'rightPeriod']]) $(id).onchange = () => { state[key] = $(id).value; updateComparison(); };
  $('swap').onclick = () => { [state.leftIndex, state.rightIndex] = [state.rightIndex, state.leftIndex]; [state.leftPeriod, state.rightPeriod] = [state.rightPeriod, state.leftPeriod]; updateComparison(); };
  $('swipe').oninput = (e) => { state.swipe = Number(e.target.value); clipLayers(); };
  $('opacity').oninput = (e) => { state.opacity = Number(e.target.value) / 100; Object.values(overlays).forEach((layer) => layer?.setOpacity(state.opacity)); };
  $('timeline-side').onchange = renderTimeline;
  $('basemap').onchange = (e) => setBase(e.target.value);
  $('fit-event').onclick = fitSelected;
  $('fit-all').onclick = () => map.fitBounds(L.latLngBounds(catalog.events.flatMap((event) => event.bounds)), { padding: [45, 45], animate: false });
  $('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('map-stage').requestFullscreen(); } catch { toast('El navegador no permite ampliar el mapa a pantalla completa.'); } };
  document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
  $('chart-index').onchange = drawChart;
  $('data-index').onchange = renderTable;
  $('plate-index').onchange = renderPlates;
  $('export-event').onclick = exportEvent;
  $('export-all').onclick = () => { const a = node('a'); a.href = catalog.metricsCsv || 'data/METRICAS_INDICES_147_INCENDIOS.csv'; a.download = 'METRICAS_INDICES_147_INCENDIOS.csv'; a.click(); };
  $('share-link').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('Enlace copiado con el registro y las capas seleccionadas.'); } catch { toast('Copie la dirección del navegador para compartir esta vista.'); } };
  $('image-dialog').addEventListener('click', (event) => { if (event.target === $('image-dialog')) { const rect = $('image-dialog').getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('image-dialog').close(); } });
  window.addEventListener('hashchange', () => { const id = readHash(); syncSelectors(); setView(state.view); selectEvent(id); });
  window.addEventListener('resize', () => { drawChart(); if (state.event) renderStudy(state.event.id); });
  document.querySelectorAll('[role="tab"]').forEach((tab, i, tabs) => tab.addEventListener('keydown', (e) => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; next.click(); next.focus(); }));
}

async function start() {
  try {
    catalog = await fetchJSON('data/catalog.json');
    try { study = await fetchJSON('data/valoracion.json'); } catch (error) { study = null; console.warn('Sin resumen del estudio', error); }
    if (!window.L) throw new Error('La biblioteca del mapa no cargó. Recargue la página.');
    const id = readHash();
    setSelectors(); initMap(); bind();
    $('chart-index').value = state.leftIndex;
    $('plate-index').value = state.leftIndex;
    $('data-index').value = state.leftIndex;
    setView(state.view);
    await selectEvent(id);
  } catch (error) {
    $('event-name').textContent = 'No se pudo abrir el atlas';
    $('event-date').textContent = 'Recargue esta página. Para una copia local, use el servidor incluido en el proyecto.';
    $('event-list').replaceChildren(node('p', error.message, 'list-empty'));
    console.error(error);
  }
}

syncPortalNavigation();
start();
