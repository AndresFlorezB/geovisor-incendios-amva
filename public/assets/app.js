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
let catalog, map, boundary, allEvents, currentBase, pending = 0, timer;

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
  const items = catalog.events.filter((event) => (!year || event.date.startsWith(year)) && (!town || event.municipality === town) && (!query || fold(`${event.name} ${event.municipality} ${event.id} ${String(event.id).padStart(3, '0')}`).includes(query)));
  const frag = document.createDocumentFragment();
  for (const event of items) {
    const button = node('button', null, 'event-option');
    button.type = 'button';
    button.dataset.eventId = event.id;
    button.setAttribute('aria-current', String(event.id === state.event?.id));
    button.append(node('strong', event.name), node('span', `FID ${String(event.id).padStart(3, '0')}`, 'event-id'), node('small', `${event.municipality || 'Sin municipio'} · ${numericDate(event.date)}`));
    button.addEventListener('click', () => selectEvent(event.id));
    frag.append(button);
  }
  if (!items.length) frag.append(node('p', 'No encontramos registros con esos filtros. Prueba con otro lugar o año.', 'list-empty'));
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
  clearResults('Estamos preparando los datos de este registro.');
  $('event-meta').textContent = `${selected.municipality || 'Sin municipio'} · FID ${String(id).padStart(3, '0')}`;
  $('event-name').textContent = selected.name;
  $('event-date').textContent = `Fecha del registro · ${date(selected.date)}`;
  $('event-area').textContent = fmt(selected.areaHa, 2);
  $('inventory-count').textContent = catalog.events.length;
  if (boundary) map.removeLayer(boundary);
  boundary = L.geoJSON(selected.geometry, { pane: 'outline', interactive: false, style: { color: '#fff8cf', weight: 2, fill: false, dashArray: '5 4' } }).addTo(map);
  drawDirectory();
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
    clearResults('No pudimos cargar este registro. Selecciónalo de nuevo para reintentar.', false);
    toast('No pudimos cargar este registro. Vuelve a seleccionarlo.');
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
          empty.replaceChildren(node('strong', 'No cargó esta capa'), node('span', 'Prueba seleccionando de nuevo la fecha.'));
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
  writeHash();
}

function renderCitizenReading() {
  const a=row('left'),b=row('right'),ia=state.leftIndex,ib=state.rightIndex;
  const defA=READINGS[ia],defB=READINGS[ib];
  $('reading-title').textContent=ia===ib?defA.name:'Dos índices: dos preguntas distintas';
  $('reading-definition').textContent=ia===ib?defA.definition:`A · ${defA.name}. ${defA.definition} B · ${defB.name}. ${defB.definition}`;
  let text='';
  if(!a?.available||!b?.available||a.stats?.mean==null||b.stats?.mean==null)text='Una de las imágenes no tiene información útil para esta ventana. La ausencia de datos no significa ausencia de vegetación ni de daño.';
  else if(ia!==ib)text='Se comparan variables diferentes. Aunque los colores se parezcan, no tienen el mismo significado. Revisa la leyenda de cada lado y compara cada índice consigo mismo en otra fecha.';
  else if(ia==='dNBR') {
    text=`A resta NBR del ${numericDate(a.date)} al de la referencia del ${numericDate(a.referenceDate)}; su promedio es ${fmt(a.stats.mean)}. B usa la referencia del ${numericDate(b.referenceDate)} y la imagen del ${numericDate(b.date)}; su promedio es ${fmt(b.stats.mean)}.`;
    if(Number(state.leftPeriod)<0&&Number(state.rightPeriod)<0)text+=' Las etiquetas de días anteriores indican qué referencia se eligió: no son mediciones del daño antes del fuego.';
  } else {
    const av=Number(a.stats?.mean),bv=Number(b.stats?.mean);
    text=`El promedio de la parte observada es ${fmt(av)} en A (${numericDate(a.date)}) y ${fmt(bv)} en B (${numericDate(b.date)}). `;
    if(a.date===b.date)text+='Las dos ventanas eligieron la misma toma; no son dos observaciones independientes.';
    else if(b.date<a.date)text+='B es una imagen anterior a A. Conviene ordenar las fechas reales antes de interpretar una subida o una caída.';
    else if(Math.abs(bv-av)<.001)text+='Los promedios son muy parecidos a esta precisión. Revisa también la variación de los cuadros.';
    else text+=bv<av?defA.fall:defA.rise;
  }
  $('reading-comparison').textContent=text;
  const sameSensor=a?.sensor&&b?.sensor&&a.sensor===b.sensor;
  $('reading-caution').textContent=`Cada promedio reúne sólo los cuadros válidos de su imagen: pueden ser partes distintas del lugar. ${sameSensor?'Las dos imágenes indican el mismo sensor, pero eso no elimina efectos de nubes, sombras, relieve o estación del año.':'Revisa si cambió el sensor; los tamaños de cuadro y las respuestas de las bandas pueden ser diferentes.'} Los índices comparten bandas de luz: su coincidencia ayuda a interpretar, pero no equivale a varias pruebas independientes. En dNBR también importa qué imagen se escogió como referencia. Las fechas del inventario pueden corresponder a seguimientos.`;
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
    toast('No pudimos preparar el JPEG. Prueba otra vez o abre la imagen ampliada.');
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
  const height = 210, ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(width * ratio); canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  const index = $('chart-index').value;
  const isDnbr = index === 'dNBR';
  $('chart-title').textContent = isDnbr ? 'dNBR: dos formas de comparar las fotos' : 'El índice a través de las fechas';
  $('chart-caption').textContent = isDnbr
    ? 'A la izquierda cambia la referencia previa; la foto posterior queda fija. A la derecha cambia la imagen comparada. Revisa ambas fechas de cada par: estos grupos no forman una sola serie temporal.'
    : 'Promedios de las imágenes disponibles para este registro.';
  const points = PERIODS.map((p) => ({ p, row: state.detail.periods[p]?.[index] }));
  const values = points.filter((p) => p.row?.available && Number.isFinite(p.row.stats.mean)).map((p) => p.row.stats.mean);
  const chartLeft = 48, right = width - 18, top = isDnbr ? 32 : 13, bottom = height - 34;
  const min = values.length ? Math.floor((Math.min(...values) - .05) * 10) / 10 : -1;
  const max = values.length ? Math.ceil((Math.max(...values) + .05) * 10) / 10 : 1;
  const y = (v) => bottom - (v - min) / (max - min || 1) * (bottom - top);
  const x = (i) => chartLeft + i / 7 * (right - chartLeft);
  ctx.font = '11px Arial'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const value = min + (max - min) * i / 4;
    ctx.strokeStyle = '#e7ece5'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(chartLeft, y(value)); ctx.lineTo(right, y(value)); ctx.stroke();
    ctx.fillStyle = '#7a897c'; ctx.textAlign = 'right'; ctx.fillText(fmt(value, 2), chartLeft - 9, y(value));
  }
  const divider = isDnbr ? (x(3) + x(4)) / 2 : x(4);
  ctx.strokeStyle = '#b3c6aa'; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(divider, top); ctx.lineTo(divider, bottom); ctx.stroke(); ctx.setLineDash([]);
  if (isDnbr) {
    ctx.textAlign = 'center'; ctx.fillStyle = '#65756e'; ctx.font = '10px Arial';
    ctx.fillText('Referencia previa', (x(0) + x(3)) / 2, 12);
    ctx.fillText('Imagen comparada', (x(4) + x(7)) / 2, 12);
    ctx.font = '11px Arial';
  }
  ctx.strokeStyle = '#3d724e'; ctx.lineWidth = 2;
  let prior = false;
  points.forEach((point, i) => {
    if (isDnbr && i === 4) prior = false;
    const valid = point.row?.available && Number.isFinite(point.row.stats.mean);
    if (!valid) { prior = false; return; }
    const yi = y(point.row.stats.mean);
    if (prior) { ctx.lineTo(x(i), yi); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(x(i), yi); prior = true;
  });
  points.forEach((point, i) => {
    ctx.textAlign = 'center'; ctx.fillStyle = '#71806f';
    ctx.fillText(Number(point.p) === 0 ? 'Día 0' : `${isDnbr && Number(point.p) < 0 ? 'R' : ''}${Number(point.p) > 0 ? '+' : '−'}${Math.abs(Number(point.p))}`, x(i), bottom + 22);
    if (point.row?.available && Number.isFinite(point.row.stats.mean)) {
      ctx.beginPath(); ctx.arc(x(i), y(point.row.stats.mean), 4.5, 0, Math.PI * 2); ctx.fillStyle = '#3e7a45'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.strokeStyle = '#3d724e';
    }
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
  ['search', 'year-filter', 'town-filter'].forEach((id) => $(id).addEventListener(id === 'search' ? 'input' : 'change', drawDirectory));
  $('reset-filter').onclick = () => { ['search', 'year-filter', 'town-filter'].forEach((id) => { $(id).value = ''; }); drawDirectory(); };
  for (const [id, key] of [['left-index', 'leftIndex'], ['right-index', 'rightIndex'], ['left-period', 'leftPeriod'], ['right-period', 'rightPeriod']]) $(id).onchange = () => { state[key] = $(id).value; updateComparison(); };
  $('swap').onclick = () => { [state.leftIndex, state.rightIndex] = [state.rightIndex, state.leftIndex]; [state.leftPeriod, state.rightPeriod] = [state.rightPeriod, state.leftPeriod]; updateComparison(); };
  $('swipe').oninput = (e) => { state.swipe = Number(e.target.value); clipLayers(); };
  $('opacity').oninput = (e) => { state.opacity = Number(e.target.value) / 100; Object.values(overlays).forEach((layer) => layer?.setOpacity(state.opacity)); };
  $('timeline-side').onchange = renderTimeline;
  $('basemap').onchange = (e) => setBase(e.target.value);
  $('fit-event').onclick = fitSelected;
  $('fit-all').onclick = () => map.fitBounds(L.latLngBounds(catalog.events.flatMap((event) => event.bounds)), { padding: [45, 45], animate: false });
  $('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('map-stage').requestFullscreen(); } catch { toast('Tu navegador no permite ampliar el mapa a pantalla completa.'); } };
  document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
  $('chart-index').onchange = drawChart;
  $('data-index').onchange = renderTable;
  $('plate-index').onchange = renderPlates;
  $('export-event').onclick = exportEvent;
  $('export-all').onclick = () => { const a = node('a'); a.href = catalog.metricsCsv || 'data/METRICAS_INDICES_147_INCENDIOS.csv'; a.download = 'METRICAS_INDICES_147_INCENDIOS.csv'; a.click(); };
  $('share-link').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('Enlace copiado con el registro y las capas seleccionadas.'); } catch { toast('Copia la dirección del navegador para compartir esta vista.'); } };
  $('image-dialog').addEventListener('click', (event) => { if (event.target === $('image-dialog')) { const rect = $('image-dialog').getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) $('image-dialog').close(); } });
  window.addEventListener('hashchange', () => { const id = readHash(); syncSelectors(); setView(state.view); selectEvent(id); });
  window.addEventListener('resize', drawChart);
  document.querySelectorAll('[role="tab"]').forEach((tab, i, tabs) => tab.addEventListener('keydown', (e) => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; next.click(); next.focus(); }));
}

async function start() {
  try {
    catalog = await fetchJSON('data/catalog.json');
    if (!window.L) throw new Error('La biblioteca del mapa no cargó. Recarga la página.');
    const id = readHash();
    setSelectors(); initMap(); bind();
    $('chart-index').value = state.leftIndex;
    $('plate-index').value = state.leftIndex;
    $('data-index').value = state.leftIndex;
    setView(state.view);
    await selectEvent(id);
  } catch (error) {
    $('event-name').textContent = 'No pudimos abrir el atlas';
    $('event-date').textContent = 'Recarga esta página. Para una copia local, usa el servidor incluido en el proyecto.';
    $('event-list').replaceChildren(node('p', error.message, 'list-empty'));
    console.error(error);
  }
}

syncPortalNavigation();
start();
