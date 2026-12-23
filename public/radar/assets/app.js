const $ = id => document.getElementById(id);
// Traducción al español de notas técnicas que vienen en inglés dentro de los datos.
const TRADUCCION = new Map([
  ["Equal-weight mean of within-orbit sigma0 temporal log-ratios at each available cell. One platform per relative-orbit/pass, selected by support and scene counts, not change.", "Promedio, con igual peso, de los cambios de sigma0 entre fechas (razón logarítmica) calculados dentro de cada órbita, en cada celda disponible. Se usa una plataforma por órbita relativa y paso, elegida por cobertura y número de escenas, no por el valor del cambio."],
  ["Slope and LIA limits are conservative operational restrictions, not universal satellite validity limits. Sigma0 is not radiometrically terrain flattened.", "Los límites de pendiente y de ángulo de incidencia local son restricciones operativas conservadoras, no límites universales de validez del satélite. El sigma0 no tiene corrección radiométrica del relieve."],
]);
const pasadaEnEspanol = (v) => v === 'ASCENDING' ? 'Ascendente' : v === 'DESCENDING' ? 'Descendente' : v;
const enEspanol = (t) => (typeof t === 'string' && TRADUCCION.get(t.trim())) || t;
const number = value => value === null || value === undefined || value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const fmt = (value, digits = 2) => number(value) === null ? 'Sin dato' : new Intl.NumberFormat('es-CO', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(number(value));
const date = value => value ? String(value).includes('T') && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value)) : String(value).slice(0, 10).split('-').reverse().join('/') : 'Sin fecha';
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const DEFAULT_KEYS = ['pre', 'post', 'change'];
const LABELS = { pre: 'Eco antes · canal VH', post: 'Eco después · canal VH', change: 'Cuánto cambió · canal VH', vvPre: 'Eco antes · canal VV', vvPost: 'Eco después · canal VV', vvChange: 'Cuánto cambió · canal VV' };
const STATUS = { pending: 'Sin procesar', processing: 'En proceso', processed: 'Con resultados', partial: 'Resultado parcial', unavailable: 'Sin resultado apto' };
const state = { event: null, left: 'pre', right: 'post', metric: 'change', opacity: 1, swipe: 50, view: 'map', revision: 0, loading: 0, colorMode: 'general', colorPalette: 'turbo', colorGain: 1 };
state.statsScope = null;
state.terrainEnabled = true;
let selectedOrbitId = null;
let terrainCatalog = { byFid: {} }, terrainOverlay = null;
let expandedCatalog = { byFid: {} }, expandedController = null, expandedRequest = 0, expandedLoading = false;
state.expandedInfo = null;
const detailCache = new Map();
let detailRequest = 0, detailController = null;
const overlays = { left: null, right: null };
const displayed = { left: null, right: null };
let gridCache = new WeakMap(), renderCache = new WeakMap();
const paletteCache = new Map();
let catalog = { events: [] }, map, boundary, controlBoundary, markers, timer, chartPoints = [], lastPixelPoint = null, colorRenderScheduled = false;

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text !== null && text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function option(select, value, text) { const el = node('option', text); el.value = value; select.append(el); }
function toast(message) { clearTimeout(timer); $('toast').textContent = message; $('toast').hidden = false; timer = setTimeout(() => { $('toast').hidden = true; }, 4500); }
function validBounds(bounds) { return Array.isArray(bounds) && bounds.length === 2 && bounds.every(p => Array.isArray(p) && p.length === 2 && p.every(x => number(x) !== null)) && bounds[0][0] < bounds[1][0] && bounds[0][1] < bounds[1][1]; }
function safeLocalURL(url) { return typeof url === 'string' && url.length > 0 && (/^data:image\/png;base64,/i.test(url) || !/^([a-z][a-z\d+.-]*:|\/\/)/i.test(url)); }
function layerData(key) { return state.event?.layers?.[key] || null; }
function layerReady(layer) { return !!layer && layer.available !== false && safeLocalURL(layer.url) && validBounds(layer.bounds || state.event?.bounds); }
function labelFor(key) { return LABELS[key] || layerData(key)?.label || key; }
function layerDates(layer) {
  if (!layer) return 'Sin producto procesado.';
  if (layer.startDate && layer.endDate) return `${date(layer.startDate)} a ${date(layer.endDate)}`;
  return layer.date ? date(layer.date) : 'Fechas no informadas';
}
function effectiveStatus(event) {
  if (event?.status && STATUS[event.status]) return event.status;
  return event?.layers && Object.values(event.layers).some(l => l?.url && l.available !== false) ? 'partial' : 'pending';
}
function hasResults(event) {
  if (!['processed', 'partial'].includes(effectiveStatus(event))) return false;
  const image = Object.values(event.layers || {}).some(layer => layer && layer.available !== false && safeLocalURL(layer.url) && validBounds(layer.bounds || event.bounds));
  const metric = number(event.metrics?.summary?.didMeanDb) !== null || Object.values(event.metrics || {}).some(value => number(value?.site?.mean) !== null || number(value?.control?.mean) !== null);
  return image || metric || event.sarStatus === 'available' || (Array.isArray(event.orbitOptions) && event.orbitOptions.some(o => number(o.coveragePct ?? o.quality?.geometryCoveragePct) > 0));
}

function citizenReason(event) {
  if (event?.detailLoading) return 'Cargando las imágenes y los datos de este registro…';
  if (event?.detailLoadError) return 'No se pudo abrir el detalle del registro. Se puede volver a intentarlo o consultar otro; esto no significa que la señal sea cero.';
  const reasons = {
    no_3pre2post: 'No hay suficientes tomas comparables: se requieren al menos tres anteriores y dos posteriores.',
    no_geometry_support: 'Hay tomas del satélite, pero ninguna parte del área supera los criterios de relieve y calidad empleados.',
    no_cell_centres: 'El área registrada no contiene centros de celda en la malla utilizada. No permite calcular este producto a esa escala.',
    download_error: 'La descarga de las tomas no se completó. No hay un producto listo para interpretar.',
  };
  if (reasons[event?.sarStatus]) return reasons[event.sarStatus];
  if (event?.supportVeryInsufficient || event?.metrics?.summary?.supportVeryInsufficient) return 'Hay imágenes, pero la comparación con vecinos cubre una parte muy pequeña. No permite una conclusión sobre toda el área.';
  if (effectiveStatus(event) === 'unavailable') return 'No hay un producto apto para esta selección. El motivo original se conserva en los detalles del método.';
  if (effectiveStatus(event) === 'pending' || effectiveStatus(event) === 'processing') return 'El registro está incorporado, pero sus imágenes y resultados todavía no están listos.';
  const coverage = number(event?.metrics?.pre?.siteFull?.coveragePct ?? event?.quality?.geometryCoveragePct ?? event?.coveragePct);
  if (effectiveStatus(event) === 'partial' && (coverage === null || coverage < 99.5)) return 'Sólo una parte del área tiene información útil. La lectura se limita a esa parte.';
  if (event?.controlStatus && event.controlStatus !== 'available') return 'Hay imágenes del área, pero no un grupo suficiente de vecinos comparables para calcular el contraste.';
  if (effectiveStatus(event) === 'partial') return 'Las imágenes tienen datos; la comparación con vecinos sólo representa una parte del área.';
  return 'Hay productos disponibles. Antes de interpretar, revisar las fechas, la parte observada y las condiciones de calidad.';
}

function orbitLabel(orbit) {
  const q = orbit?.quality || {}, p = orbit?.platformOrbit || orbit || {};
  const platform = q.platform || p.platform, relative = q.relativeOrbit ?? p.relativeOrbit;
  const pass = q.orbitPass || p.orbitPass || p.pass;
  return [platform ? `Sentinel-1${platform}` : null, relative !== undefined && relative !== null ? `órbita ${relative}` : null, pass === 'ASCENDING' ? 'ascendente' : pass === 'DESCENDING' ? 'descendente' : pass].filter(Boolean).join(' · ') || orbit?.label || orbit?.id || 'Órbita sin identificar';
}

function visibleEvent(base, orbitId) {
  const options = Array.isArray(base.orbitOptions) ? base.orbitOptions : [];
  const selected = options.find(o => String(o.id) === String(orbitId ?? base.selectedOrbitId)) || options.find(o => o.layers && Object.values(o.layers).some(l => l?.available !== false && l?.url)) || options[0];
  selectedOrbitId = selected?.id ?? null;
  const result = selected ? { ...base,
    // Una opción sin soporte no puede heredar cifras o imágenes de la órbita principal.
    layers: {}, metrics: {}, vvMetrics: null, stats: {}, series: [], quality: {}, controlGeometry: null,
    controlStatus: 'not_applicable', scopeDefinitions: {},
    sceneDates: {}, sceneCounts: { pre: selected.preScenes ?? null, post: selected.postScenes ?? null },
    postPersistence: null, support: {}, balance: {}, matching: {}, nPairs: null, nBlocks: null, ci95: null,
    didMeanDb: null, didMedianDb: null, supportVeryInsufficient: false,
    ...selected,
    platformOrbit: { platform: selected.platform, relativeOrbit: selected.relativeOrbit, orbitPass: selected.orbitPass },
    id: base.id, fid: base.fid, name: base.name, municipality: base.municipality, date: base.date,
    areaHa: base.areaHa, geometry: base.geometry, orbitOptions: options, mapRecovery: base.mapRecovery,
    opticalContext: base.opticalContext, selectedOrbitId,
  } : { ...base };
  result.layers = { ...(result.layers || {}) };
  if (result.vvMetrics) result.metrics = { ...(result.metrics || {}), vvPre: result.vvMetrics.pre, vvPost: result.vvMetrics.post, vvChange: result.vvMetrics.change };
  const recovery = base.mapRecovery;
  for (const [source, key, label] of [['change', 'recoveryChange', 'Cambio VH · recuperación multiórbita'], ['vvChange', 'recoveryVVChange', 'Cambio VV · recuperación multiórbita'], ['sourceOrbit', 'recoverySourceOrbit', 'Órbitas que aportan datos'], ['orbitSpread', 'recoverySpread', 'Dispersión entre órbitas']]) {
    if (recovery?.layers?.[source]) result.layers[key] = { ...recovery.layers[source], colorRanges: recovery.colorRanges, label: recovery.layers[source].label || label, definition: enEspanol(recovery.layers[source].definition || recovery.definition || recovery.note) };
  }
  return result;
}

function announceEvent() {
  syncOpticalNavigation();
  window.dispatchEvent(new CustomEvent('radar:event', { detail: { event: state.event, catalog } }));
}

function syncOpticalNavigation() {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('registro');
  const parsed = Number(state.event?.id ?? fromHash), fid = Number.isInteger(parsed) && parsed > 0 && parsed <= 147 ? parsed : 129;
  const target = new URL('../', document.baseURI); target.hash = new URLSearchParams({ incendio: String(fid) });
  for (const id of ['optical-link', 'optical-case-link', 'story-optical-link']) {
    const link = $(id); if (!link) continue;
    link.href = target.href; link.setAttribute('aria-label', `Consultar los índices ópticos del mismo registro ${fid}`);
  }
}

function terrainRecord() { return terrainCatalog.byFid?.[String(state.event?.id)] || null; }

function sameTerrainFrame(context, layer) {
  const grid = layer?.valueGrid;
  if (!context?.available || !safeLocalURL(context.url) || context.crs !== 'EPSG:3857' || grid?.crs !== 'EPSG:3857') return false;
  if (Number(context.width) !== Number(grid.width) || Number(context.height) !== Number(grid.height)) return false;
  if (!Array.isArray(context.transform) || !Array.isArray(grid.transform) || context.transform.length !== 6 || grid.transform.length !== 6) return false;
  if (!context.transform.every((v, i) => number(v) !== null && number(grid.transform[i]) !== null && Math.abs(Number(v) - Number(grid.transform[i])) <= 1e-6)) return false;
  if (!validBounds(context.bounds) || !validBounds(layer.bounds)) return false;
  return context.bounds.every((point, i) => point.every((value, j) => Math.abs(value - layer.bounds[i][j]) <= 1e-8));
}

function clearTerrainContext() {
  if (terrainOverlay && map) map.removeLayer(terrainOverlay);
  terrainOverlay = null;
}

function renderTerrainContext() {
  clearTerrainContext();
  const context = terrainRecord();
  $('terrain-context-toggle').checked = state.terrainEnabled;
  $('map-stage').classList.toggle('terrain-context-on', state.terrainEnabled);
  if (!state.terrainEnabled) {
    $('terrain-context-status').textContent = 'Fondo de relieve desactivado. Las zonas sin medición radar siguen sin datos.'; return;
  }
  if (context?.available && safeLocalURL(context.url) && validBounds(context.bounds) && map) {
    terrainOverlay = L.imageOverlay(context.url, context.bounds, { pane: 'terrainContext', interactive: false, opacity: 1, alt: 'Fondo de relieve de contexto, sin mediciones SAR', className: 'terrain-context-image' }).addTo(map);
    $('terrain-context-status').textContent = 'Fondo de relieve. Las zonas grises no son medidas SAR; ayudan a ubicar las laderas y el contorno del registro.';
  } else $('terrain-context-status').textContent = 'No hay un fondo de relieve local disponible para este registro. El fondo neutro tampoco representa una medición radar.';
}

function expandedComparisonActive() { return [state.left, state.right].some(key => key === 'expandedChange' || key === 'expandedVVChange'); }

function renderExpandedControl() {
  const record = expandedCatalog.byFid?.[String(state.event?.id)];
  const ready = record?.available === true && typeof record.detailUrl === 'string' && layerReady(layerData('recoveryChange'));
  $('show-expanded-coverage').disabled = !ready || expandedLoading;
  $('show-expanded-coverage').textContent = expandedLoading ? 'Cargando la cobertura adicional…' : 'Ver cobertura adicional en laderas';
  $('expanded-availability').textContent = ready ? 'Complemento opcional: se compara la cobertura del cambio conservador con una versión que admite laderas adicionales.' : 'Este registro no tiene un complemento adicional apto. Se conserva la comparación disponible y sus límites.';
  const active = expandedComparisonActive();
  $('expanded-notice').hidden = !active;
  if (!active) return;
  const sameVH = [state.left, state.right].includes('recoveryChange') && [state.left, state.right].includes('expandedChange');
  const sameVV = [state.left, state.right].includes('recoveryVVChange') && [state.left, state.right].includes('expandedVVChange');
  $('expanded-comparison-reading').textContent = sameVH || sameVV ? 'Esta cortina compara dos coberturas del mismo cambio, no dos fechas distintas. La versión adicional conserva los valores originales y sólo incorpora nuevos centros con observaciones reales.' : 'Se ha cambiado la selección de capas. Revisar ambos productos y sus canales: el complemento amplía la cobertura de un cambio; no representa una nueva fecha.';
  $('expanded-statistics-reading').textContent = 'Los estadísticos, las series y los intervalos de esta ficha siguen siendo los del producto conservador y de la órbita elegida. No describen las laderas adicionales del complemento.';
  const summary = state.expandedInfo?.coverageSummary || record.coverageSummary || record;
  const before = number(summary.originalCoveragePct ?? summary.conservativeCoveragePct ?? summary.baselineCoveragePct ?? summary.coverageBaselinePct);
  const after = number(summary.finalCoveragePct ?? summary.expandedCoveragePct ?? summary.coveragePct);
  const added = number(summary.addedCenters ?? summary.additionalCenters ?? summary.newCenters);
  $('expanded-coverage-reading').textContent = before !== null && after !== null ? `Centros de celda con información: ${fmt(before, 1)} % en el producto conservador y ${fmt(after, 1)} % con el complemento.${added !== null ? ` Se incorporan ${fmt(added, 0)} centros adicionales.` : ''} Estos porcentajes no son superficies geométricas exactas.` : 'La cobertura y los criterios propios de este complemento se conservan en sus metadatos. No se asigna una ganancia de cobertura cuando no está documentada.';
}

function syncLayerSelectors() {
  const event = state.event, keys = [...new Set([...DEFAULT_KEYS, ...Object.keys(event.layers || {})])];
  for (const [id, selected] of [['left-layer', state.left], ['right-layer', state.right], ['metrics-layer', state.metric]]) {
    $(id).replaceChildren();
    const choices = id === 'metrics-layer' ? [...new Set([...DEFAULT_KEYS, ...Object.keys(event.metrics || {}).filter(k => k !== 'summary' && event.layers?.[k])])] : keys;
    for (const key of choices) option($(id), key, `${labelFor(key)}${layerReady(layerData(key)) ? '' : ' · sin producto'}`);
    $(id).value = choices.includes(selected) ? selected : DEFAULT_KEYS[id === 'left-layer' ? 0 : id === 'right-layer' ? 1 : 2];
  }
  state.left = $('left-layer').value; state.right = $('right-layer').value; state.metric = $('metrics-layer').value;
}

async function showExpandedCoverage() {
  const fid = String(state.event?.id), record = expandedCatalog.byFid?.[fid];
  if (!record?.available || !record.detailUrl || !layerReady(layerData('recoveryChange'))) return;
  const request = ++expandedRequest;
  expandedController?.abort(); expandedController = new AbortController();
  expandedLoading = true; renderExpandedControl();
  try {
    const data = await fetchEventDetail({ id: fid, detailUrl: record.detailUrl, transportVersion: expandedCatalog.generatedAt || expandedCatalog.version }, expandedController.signal);
    if (request !== expandedRequest || String(state.event?.id) !== fid) return;
    if (!data.layers?.change || !data.layers?.vvChange) throw new Error('El complemento no incluye los dos cambios documentados.');
    const gridLayer = grid => grid?.valueGrid ? grid : grid?.encoding ? { valueGrid: grid } : null;
    state.expandedInfo = { ...data, typeLayer: gridLayer(data.pixelTypeGrid), sourceLayer: gridLayer(data.sourceOrbitGrid) };
    state.event = { ...state.event, layers: { ...state.event.layers,
      expandedChange: { ...data.layers.change, label: 'Cambio VH · cobertura adicional experimental', colorGroup: 'change', colorRanges: data.colorRanges },
      expandedVVChange: { ...data.layers.vvChange, label: 'Cambio VV · cobertura adicional experimental', colorGroup: 'change', colorRanges: data.colorRanges },
    } };
    state.left = 'recoveryChange'; state.right = 'expandedChange'; state.metric = 'change'; state.colorMode = 'general'; state.colorGain = 1;
    syncLayerSelectors(); syncColorControls(); setView('map'); renderComparison(); announceEvent();
  } catch (error) {
    if (request !== expandedRequest || error.name === 'AbortError') return;
    toast('No se pudo abrir el complemento. La comparación conservadora se mantiene disponible.');
  } finally { if (request === expandedRequest) { expandedLoading = false; renderExpandedControl(); } }
}

function updateRoute(values = {}) {
  const params = new URLSearchParams(location.hash.slice(1));
  params.set('registro', state.event?.id ?? '');
  if (selectedOrbitId !== null) params.set('orbita', selectedOrbitId); else params.delete('orbita');
  for (const [key, value] of Object.entries(values)) { if (value === null) params.delete(key); else params.set(key, value); }
  try { history.replaceState(null, '', `#${params}`); } catch { /* La consulta local sigue disponible. */ }
}

function renderOrbitOptions() {
  const event = state.event, options = event?.orbitOptions || [], select = $('orbit-select');
  select.replaceChildren();
  if (options.length) for (const orbit of options) option(select, String(orbit.id), orbitLabel(orbit));
  else option(select, '', orbitLabel(event));
  select.value = selectedOrbitId === null ? '' : String(selectedOrbitId); select.disabled = options.length < 2;
  const rows = options.length ? options : [event], body = $('orbit-table').tBodies[0]; body.replaceChildren();
  for (const orbit of rows) {
    const q = orbit.quality || {}, scenes = orbit.sceneCounts || {};
    const legacy = q.legacyCoveragePct ?? orbit.legacyCoveragePct;
    const geometry = q.geometryCoveragePct ?? orbit.geometryCoveragePct ?? orbit.support?.sarCoveragePct;
    const tr = node('tr');
    for (const value of [orbitLabel(orbit), STATUS[effectiveStatus(orbit)], fmt(q.preScenes ?? scenes.pre ?? orbit.preScenes, 0), fmt(q.postScenes ?? scenes.post ?? orbit.postScenes, 0), number(legacy) === null ? 'No informado' : `${fmt(legacy, 1)} %`, number(geometry) === null ? 'No informado' : `${fmt(geometry, 1)} %`, orbit.reason || q.message || 'Consultar criterios y soporte de esta órbita']) tr.append(node('td', value));
    if (selectedOrbitId !== null && String(orbit.id) === String(selectedOrbitId)) tr.classList.add('selected-orbit');
    body.append(tr);
  }
  const recovery = event?.mapRecovery;
  $('coverage-recovery').hidden = !recovery;
  if (recovery) {
    $('coverage-original').textContent = number(recovery.legacyCoveragePct) === null ? 'Sin dato' : `${fmt(recovery.legacyCoveragePct, 1)} %`;
    $('coverage-recovered').textContent = number(recovery.coveragePct) === null ? 'Sin dato' : `${fmt(recovery.coveragePct, 1)} %`;
    $('coverage-added').textContent = number(recovery.recoveredCoveragePct) === null ? 'Sin dato' : `${fmt(recovery.recoveredCoveragePct, 1)} puntos`;
    $('recovery-definition').textContent = enEspanol(recovery.definition) || 'Cobertura documentada de centros de celda con un cambio calculable; no es un porcentaje geométrico exacto de área.';
    $('recovery-note').textContent = enEspanol(recovery.note) || 'Cada órbita calcula primero su propio cambio. La recuperación reúne cambios comparables disponibles, no intensidades previas o posteriores de distintas geometrías. Las métricas principales mantienen la órbita elegida.';
    const disagreement = recovery.disagreement;
    $('recovery-disagreement').hidden = number(disagreement?.overlapCenters) === null;
    $('recovery-disagreement').textContent = number(disagreement?.overlapCenters) > 0 ? `En ${fmt(disagreement.oppositeSignsPct, 1)} % de los ${fmt(disagreement.overlapCenters, 0)} centros compartidos, una mirada muestra subida de VH y otra bajada. Las miradas no coinciden en esa parte del lugar; sumar cobertura no elimina esta incertidumbre.` : 'No hay centros compartidos para revisar la coincidencia entre miradas. La recuperación de cobertura no valida por sí sola el cambio.';
    $('show-recovery').disabled = !event.layers.recoveryChange;
  }
  $('orbit-reading').textContent = options.length > 1 ? `${options.length} geometrías consultadas. La selección mantiene juntas plataforma, órbita y pasada. Cambiar de órbita actualiza sus imágenes, fechas y métricas; no encadena sus señales en una sola serie.` : 'La comparación conserva la misma plataforma, órbita relativa y pasada. Las geometrías distintas no se unen como si fueran una sola serie.';
}

function renderInventorySummary() {
  const events = catalog.events;
  const groups = new Set(events.flatMap(e => e.orbitOptions?.map(orbitLabel) || (e.platformOrbit || e.quality?.relativeOrbit ? [orbitLabel(e)] : [])));
  $('inventory-ready').textContent = events.filter(hasResults).length;
  $('inventory-unavailable').textContent = events.filter(e => effectiveStatus(e) === 'unavailable').length;
  $('inventory-orbits').textContent = groups.size || '—';
  const years = [...new Set(events.map(e => String(e.date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort();
  $('inventory-period').textContent = years.length ? years.length === 1 ? years[0] : `${years[0]}–${years.at(-1)}` : 'Catálogo SAR';
  const selectedYear = $('year-filter').value;
  $('year-filter').replaceChildren(); option($('year-filter'), 'all', 'Todos los años');
  for (const year of [...years].reverse()) option($('year-filter'), year, year);
  $('year-filter').value = years.includes(selectedYear) ? selectedYear : 'all';
}

function configureStatsScope() {
  const full = Object.values(state.event?.metrics || {}).some(m => m?.siteFull);
  const paired = Object.values(state.event?.metrics || {}).some(m => number(m?.site?.mean) !== null) || number(state.event?.metrics?.summary?.nPairs) > 0;
  const select = $('stats-scope'), previous = state.statsScope;
  select.replaceChildren();
  if (full) option(select, 'full', 'Polígono observado · soporte radar');
  if (paired) option(select, 'paired', 'Parejas fijas · área y control');
  if (!full && !paired) option(select, 'full', 'Sin estadísticos disponibles');
  select.value = [...select.options].some(o => o.value === previous) ? previous : select.options[0].value;
  select.disabled = select.options.length < 2; state.statsScope = select.value;
  $('stats-scope-reading').textContent = state.statsScope === 'full' ? 'Las cifras y la serie describen los centros válidos del polígono en esta órbita. No requieren un vecino emparejado y no se combinan con la serie del control.' : 'Las cifras y la serie usan las parejas fijas admitidas con un vecino. Su cobertura puede ser menor que la cobertura de las imágenes radar.';
}

function decodeGrid(layer) {
  if (!layer || typeof layer !== 'object') return null;
  if (gridCache.has(layer)) return gridCache.get(layer);
  const source = layer.valueGrid; let grid = null;
  try {
    if (!source || source.encoding !== 'float32-le-base64' || source.crs !== 'EPSG:3857') throw new Error('No hay una malla compatible.');
    const width = Number(source.width), height = Number(source.height), transform = source.transform;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || !Array.isArray(transform) || transform.length !== 6 || !transform.every(v => number(v) !== null)) throw new Error('Dimensiones o transformación no válidas.');
    const binary = atob(source.data), count = width * height;
    if (!Number.isSafeInteger(count) || binary.length !== count * 4) throw new Error('El tamaño de la malla no coincide.');
    const bytes = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const view = new DataView(bytes.buffer), values = new Float32Array(count);
    for (let i = 0; i < count; i++) values[i] = view.getFloat32(i * 4, true);
    grid = { width, height, transform: transform.map(Number), values };
  } catch { grid = null; }
  gridCache.set(layer, grid); return grid;
}

function renderRange(layer) {
  const group = layer.colorGroup || (layer === layerData('change') ? 'change' : null);
  const base = (layer.colorRanges || state.event?.colorRanges)?.[group]?.[state.colorMode];
  if (!Array.isArray(base) || base.length !== 2 || base.some(x => number(x) === null) || base[1] <= base[0]) return null;
  const center = group === 'change' ? 0 : (Number(base[0]) + Number(base[1])) / 2;
  const half = (group === 'change' ? Math.max(Math.abs(base[0]), Math.abs(base[1])) : (base[1] - base[0]) / 2) / state.colorGain;
  return { min: center - half, max: center + half, group, center: group === 'change' ? 0 : null };
}

function paletteValues(id) {
  const spec = catalog.colorRendering?.palettes?.[id];
  if (!Array.isArray(spec?.colors) || spec.colors.length < 2 || !spec.colors.every(c => /^#[0-9a-f]{6}$/i.test(c))) return null;
  if (!paletteCache.has(id)) paletteCache.set(id, spec.colors.map(color => [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)]));
  return { colors: spec.colors, rgb: paletteCache.get(id), label: spec.label || id };
}

function renderedLayer(key) {
  const layer = layerData(key); if (!layer) return null;
  const grid = decodeGrid(layer), range = renderRange(layer);
  const paletteId = range?.group === 'change' ? (catalog.colorRendering?.defaultDivergingPalette || 'Spectral') : state.colorPalette;
  const palette = paletteValues(paletteId);
  if (!grid || !range || !palette) return { ...layer, colorNotice: 'Se conserva el PNG original: no hay malla o configuración de color suficiente para aplicar el realce.' };
  const cacheKey = `${state.colorMode}|${paletteId}|${state.colorGain}|${range.min}|${range.max}`;
  if (!renderCache.has(layer)) renderCache.set(layer, new Map());
  const cache = renderCache.get(layer); if (cache.has(cacheKey)) return cache.get(cacheKey);
  try {
    const canvas = document.createElement('canvas'); canvas.width = grid.width; canvas.height = grid.height;
    const context = canvas.getContext('2d'); context.imageSmoothingEnabled = false;
    const image = context.createImageData(grid.width, grid.height); let valid = 0, below = 0, above = 0;
    for (let i = 0; i < grid.values.length; i++) {
      const value = grid.values[i]; if (!Number.isFinite(value)) continue;
      valid++; if (value < range.min) below++; if (value > range.max) above++;
      const t = Math.max(0, Math.min(1, (value - range.min) / (range.max - range.min))), rgb = palette.rgb[Math.round(t * (palette.rgb.length - 1))], offset = i * 4;
      image.data[offset] = rgb[0]; image.data[offset + 1] = rgb[1]; image.data[offset + 2] = rgb[2]; image.data[offset + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    const rendering = { ...layer, url: canvas.toDataURL('image/png'), legend: { min: range.min, max: range.max, center: range.center, colors: palette.colors, discrete: false }, colorDisplay: { paletteId, label: palette.label, mode: state.colorMode, gain: state.colorGain, valid, below, above }, colorNotice: '' };
    if (cache.size >= 4) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, rendering); return rendering;
  } catch { return { ...layer, colorNotice: 'No se pudo aplicar el realce local; se conserva el PNG original.' }; }
}

function syncColorControls() {
  const available = Object.values(state.event?.layers || {}).some(layer => !!decodeGrid(layer));
  $('color-mode').value = state.colorMode; $('color-palette').value = state.colorPalette; $('color-gain').value = String(state.colorGain);
  $('gain-value').textContent = `${fmt(state.colorGain, 2)}×`;
  for (const id of ['color-mode', 'color-palette', 'color-gain']) $(id).disabled = !available;
  if (expandedComparisonActive()) { state.colorMode = 'general'; $('color-mode').value = 'general'; $('color-mode').disabled = true; }
  const palette = catalog.colorRendering?.palettes?.[state.colorPalette], steps = palette?.colors?.length;
  $('color-reading').textContent = (state.colorPalette === 'turbo' ? 'Turbo recorre una gama amplia de azules, cianes, verdes, amarillos, naranjas y rojos. ' : `${palette?.label || state.colorPalette} es la gama elegida para las intensidades. `) + (steps ? `La paleta usa ${fmt(steps, 0)} posiciones de color. ` : '') + (state.colorMode === 'detail' ? 'Detalle emplea un rango propio del incendio, compartido entre sus fechas; los colores no se comparan directamente entre incendios. ' : 'General mantiene la misma escala entre incendios. ') + 'El cambio de VH usa una gama divergente con cero neutro. Más tonos no crean píxeles del terreno ni modifican las cifras originales.';
}

function gridValue(layer, projected) {
  const grid = decodeGrid(layer); if (!grid || !projected) return null;
  const [a, b, c, d, e, f] = grid.transform, det = a * e - b * d; if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const dx = projected.x - c, dy = projected.y - f;
  const col = Math.floor((e * dx - b * dy) / det), row = Math.floor((-d * dx + a * dy) / det);
  if (col < 0 || row < 0 || col >= grid.width || row >= grid.height) return null;
  const value = grid.values[row * grid.width + col]; return Number.isFinite(value) ? value : null;
}

function orbitNamesForMask(value, entries = state.event?.mapRecovery?.contributingOrbits) {
  if (number(value) === null || !entries) return [];
  return Object.entries(entries).filter(([bit]) => (Math.round(value) & Number(bit)) !== 0).map(([, name]) => {
    if (typeof name === 'object') return orbitLabel(name);
    const match = String(name).match(/^([A-Z]+)_(\d+)_(ASCENDING|DESCENDING)$/);
    return match ? orbitLabel({ platform: match[1], relativeOrbit: match[2], orbitPass: match[3] }) : String(name);
  });
}

function readPixel(latlng) {
  lastPixelPoint = latlng || null;
  $('pixel-a-label').textContent = `A · ${labelFor(state.left)}`; $('pixel-b-label').textContent = `B · ${labelFor(state.right)}`;
  if (!latlng) { $('pixel-location').textContent = 'Señale un punto o toque el mapa para leer sus valores originales.'; for (const key of ['a', 'b', 'pre', 'post', 'change']) $(`pixel-${key}`).textContent = 'Sin dato'; $('pixel-orbit-source').textContent = ''; $('pixel-expanded-source').textContent = ''; return; }
  const projected = L.CRS.EPSG3857.project(latlng);
  $('pixel-location').textContent = `Punto ${fmt(latlng.lat, 5)}, ${fmt(latlng.lng, 5)} · valores originales de la celda, sin efecto del realce.`;
  for (const [target, key] of [['a', state.left], ['b', state.right], ['pre', 'pre'], ['post', 'post'], ['change', 'change']]) { const value = gridValue(layerData(key), projected); $(`pixel-${target}`).textContent = value === null ? 'Sin dato' : key === 'recoverySourceOrbit' ? value === 0 ? 'Sin aporte de órbitas' : orbitNamesForMask(value).join('; ') || 'Sin contribución identificada' : `${fmt(value, 3)} ${layerData(key)?.units || 'dB'}`; }
  const recovery = state.event?.mapRecovery, source = recovery?.layers?.sourceOrbit;
  const bitmask = source ? gridValue(source, projected) : null;
  const labels = orbitNamesForMask(bitmask);
  $('pixel-orbit-source').textContent = recovery ? labels.length ? `Recuperación en esta celda: ${labels.join('; ')}. El cambio combina sólo estas contribuciones; las intensidades previas y posteriores permanecen por órbita.` : 'Esta celda no tiene una contribución multiórbita identificada en el catálogo.' : '';
  $('pixel-expanded-source').textContent = '';
  if (expandedComparisonActive() && state.expandedInfo) {
    const type = gridValue(state.expandedInfo.typeLayer, projected), source = gridValue(state.expandedInfo.sourceLayer, projected);
    const names = orbitNamesForMask(source, state.expandedInfo.contributingOrbits);
    $('pixel-expanded-source').textContent = type === 1 ? 'Complemento en esta celda: valor conservador original, sin modificación.' : type === 2 ? `Complemento en esta celda: observación adicional real de la zona experimental de laderas.${names.length ? ` Miradas: ${names.join('; ')}.` : ''} No es una interpolación del hueco.` : 'Esta celda no tiene un valor SAR del complemento. El fondo gris, si aparece, es únicamente relieve.';
  }
}

function contextLayers(){
 const select=$('base-map'),toggle=$('town-lines'),note=$('base-note')
 let tiles,limits
 map.createPane('townLines').style.cssText='z-index:430;pointer-events:none'
 fetch('data/municipios.geojson').then(r=>r.json()).then(data=>{
  limits=L.geoJSON(data,{pane:'townLines',interactive:false,style:{color:'#fbad48',weight:2.5,dashArray:'8 5',fill:false}})
  toggle.onchange=()=>toggle.checked?limits.addTo(map):limits.remove()
  toggle.onchange()
 }).catch(()=>{toggle.disabled=true;toggle.checked=false;toggle.parentNode.append(' · Sin conexión con la capa')})
 select.onchange=()=>{
  if(tiles)tiles.remove()
  tiles=null
  note.textContent=''
  state.terrainEnabled=select.value==='local'
  renderTerrainContext()
  if(state.terrainEnabled)return
  const satellite=select.value==='satellite'
  tiles=L.tileLayer(satellite?'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}':'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',{maxNativeZoom:satellite?19:20,maxZoom:21,attribution:satellite?'© Esri, Maxar, Earthstar Geographics':'© OpenStreetMap contributors · © CARTO'})
  const current=tiles
  tiles.on('tileerror',()=>{if(current===tiles){select.value='local';select.onchange();note.textContent='El mapa en línea no cargó. Se volvió al fondo local.'}})
  tiles.addTo(map)
 }
 $('terrain-context-toggle').addEventListener('change',()=>{if($('terrain-context-toggle').checked&&tiles){select.value='local';select.onchange()}})
}
function initMap() {
  map = L.map('map', { zoomControl: true, zoomAnimation: false, fadeAnimation: false, minZoom: 6, maxZoom: 21, preferCanvas: true }).setView([6.26, -75.58], 11);
  for (const [name, z] of [['terrainContext', 350], ['comparisonA', 410], ['comparisonB', 411], ['boundaries', 450]]) { map.createPane(name).style.zIndex = z; map.getPane(name).style.pointerEvents = 'none'; }
  contextLayers();
  L.control.scale({ imperial: false, position: 'bottomleft', maxWidth: 90 }).addTo(map);
  map.attributionControl.addAttribution('Catálogo SAR local · AMVA');
  markers = L.layerGroup(catalog.events.filter(e => validBounds(e.bounds)).map(e => {
    const center = [(e.bounds[0][0] + e.bounds[1][0]) / 2, (e.bounds[0][1] + e.bounds[1][1]) / 2];
    const marker = L.circleMarker(center, { radius: 4, color: '#fff4e5', weight: 1, fillColor: '#8dd967', fillOpacity: .9 });
    marker.bindTooltip(`${e.name || 'Registro'} · ${date(e.date)} · ubicación de referencia; el contorno exacto aparece al seleccionar`);
    marker.on('click', () => selectEvent(e.id));
    return marker;
  })).addTo(map);
  map.on('move zoom resize', clipLayers);
  map.on('mousemove click', event => { if (state.event && event.latlng) readPixel(event.latlng); });
  new ResizeObserver(() => { map.invalidateSize(); clipLayers(); drawSeries(); }).observe($('map-stage'));
}

function drawDirectory() {
  const query = fold($('search').value.trim()), filter = $('status-filter').value, year = $('year-filter').value;
  const events = catalog.events.filter(e => (year === 'all' || String(e.date || '').slice(0, 4) === year) && (!query || fold(`${e.name} ${e.municipality || ''} ${e.id} ${String(e.id).padStart(3, '0')}`).includes(query)) && (filter === 'all' || filter === 'processed' && hasResults(e) || filter !== 'processed' && effectiveStatus(e) === filter || filter === 'pending' && effectiveStatus(e) === 'processing'));
  const fragment = document.createDocumentFragment();
  for (const event of events) {
    const button = node('button', null, 'event-option'); button.type = 'button'; button.setAttribute('aria-current', String(event.id === state.event?.id));
    button.append(node('strong', event.name || `Registro ${event.id}`), node('span', `FID ${String(event.id).padStart(3, '0')}`, 'event-id'), node('small', `${event.municipality || 'Sin municipio'} · ${date(event.date)}`), node('span', STATUS[effectiveStatus(event)], 'event-state'));
    button.onclick = () => selectEvent(event.id); fragment.append(button);
  }
  if (!events.length) fragment.append(node('p', catalog.events.length ? 'No hay registros con estos filtros.' : 'Todavía no se ha incorporado un catálogo de resultados. Las fichas pendientes aparecerán como «Sin procesar».', 'list-empty'));
  $('event-list').replaceChildren(fragment);
  $('result-count').textContent = `${events.length} ${events.length === 1 ? 'registro' : 'registros'}`;
}

function clearLayers() {
  state.revision++; state.loading = 0;
  for (const side of ['left', 'right']) { if (overlays[side]) map.removeLayer(overlays[side]); overlays[side] = null; displayed[side] = null; }
  $('map-loading').hidden = true;
}

async function decodeDetailResponse(response, signal) {
  let bytes = new Uint8Array(await response.arrayBuffer());
  const aborted = () => { if (signal?.aborted) throw new DOMException('La selección cambió.', 'AbortError'); };
  aborted();
  // Algunos alojamientos ya descomprimen Content-Encoding; sólo se infla si quedan bytes gzip.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    let inflated = null;
    if (typeof DecompressionStream === 'function') {
      try { inflated = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
      catch { aborted(); /* Se conserva el respaldo local para implementaciones incompatibles. */ }
    }
    if (inflated) bytes = inflated;
    else {
      const library = window.fflate;
      if (!library?.gunzipSync) throw new Error('No cargó el lector local de datos comprimidos.');
      bytes = await new Promise((resolve, reject) => {
        let stop = null;
        const cleanup = () => signal?.removeEventListener('abort', cancel);
        const cancel = () => { if (typeof stop === 'function') stop(); cleanup(); reject(new DOMException('La selección cambió.', 'AbortError')); };
        signal?.addEventListener('abort', cancel, { once: true });
        if (signal?.aborted) { cancel(); return; }
        try {
          stop = library.gunzip(bytes, (error, result) => { cleanup(); if (error) reject(error); else resolve(result); });
        } catch {
          // Si un navegador bloquea Workers, la misma biblioteca puede resolver el archivo localmente.
          cleanup();
          try { resolve(library.gunzipSync(bytes)); } catch (error) { reject(error); }
        }
      });
    }
  }
  aborted(); return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

async function fetchEventDetail(base, signal) {
  if (!base.detailUrl) return base;
  if (detailCache.has(base.detailUrl)) {
    const detail = detailCache.get(base.detailUrl); detailCache.delete(base.detailUrl); detailCache.set(base.detailUrl, detail); return { ...base, ...detail, detailUrl: base.detailUrl };
  }
  const target = new URL(base.detailUrl, document.baseURI);
  if (target.origin !== location.origin || !/\.json(?:\.gz)?$/i.test(target.pathname)) throw new Error('La ruta del detalle no es un archivo JSON del mismo sitio.');
  target.searchParams.set('v', String(base.transportVersion || catalog.generatedAt || catalog.version || '20261209-historico'));
  const response = await fetch(target.href, { signal });
  if (!response.ok) throw new Error(`Detalle no disponible (${response.status}).`);
  const data = await decodeDetailResponse(response, signal), detail = data.event || data;
  if (String(detail.id ?? detail.fid) !== String(base.id ?? base.fid)) throw new Error('El detalle recibido no corresponde al registro seleccionado.');
  detailCache.set(base.detailUrl, detail);
  while (detailCache.size > 4) detailCache.delete(detailCache.keys().next().value);
  return { ...base, ...detail, detailUrl: base.detailUrl };
}

async function selectEvent(id, orbitId = null) {
  const base = catalog.events.find(e => String(e.id) === String(id)); if (!base) return;
  const request = ++detailRequest;
  detailController?.abort(); detailController = new AbortController();
  if (expandedComparisonActive()) { state.left = 'pre'; state.right = 'post'; }
  expandedRequest++; expandedController?.abort(); expandedLoading = false; state.expandedInfo = null;
  clearTerrainContext();
  if (boundary) map.removeLayer(boundary); if (controlBoundary) map.removeLayer(controlBoundary);
  boundary = null; controlBoundary = null;
  if (base.detailUrl && !detailCache.has(base.detailUrl)) {
    clearLayers(); state.event = { ...base, layers: {}, metrics: {}, series: [], detailLoading: true, reason: 'Cargando las imágenes y el detalle de este registro…' };
    $('lectura').hidden=true;
    $('event-name').textContent = base.name || `Registro ${base.id}`;
    $('event-meta').textContent = `${base.municipality || 'Sin municipio'} · FID ${String(base.id).padStart(3, '0')} · RADAR SAR`;
    $('event-date').textContent = `Fecha del inventario · ${date(base.date)}`;
    $('event-area').textContent = number(base.areaHa) === null ? '—' : fmt(base.areaHa);
    $('status-explanation').textContent = state.event.reason; $('event-status').textContent = 'Cargando detalle';
    drawDirectory(); renderComparison(); renderMetrics(); renderOpticalContext(); renderContrast(); renderQuality(); renderOrbitOptions(); renderObservations(); drawSeries();
    $('export-data').disabled = true; renderTerrainContext(); announceEvent();
  }
  let detail;
  try { detail = await fetchEventDetail(base, detailController.signal); }
  catch (error) {
    if (request !== detailRequest || error.name === 'AbortError') return;
    detail = { ...base, orbitOptions: [], layers: {}, metrics: {}, series: [], detailLoadError: true, reason: `No se pudo cargar el detalle: ${error.message} La ficha del inventario se conserva; la ausencia de carga no representa un valor cero.` };
    toast('No se pudo leer el detalle de este registro. Puede seleccionar otro o volver a intentarlo.');
  }
  if (request !== detailRequest) return;
  const event = visibleEvent(detail, orbitId);
  gridCache = new WeakMap(); renderCache = new WeakMap();
  clearLayers(); state.event = event;
  if (boundary) map.removeLayer(boundary); if (controlBoundary) map.removeLayer(controlBoundary);
  boundary = null; controlBoundary = null;
  if (event.geometry) boundary = L.geoJSON(event.geometry, { pane: 'boundaries', interactive: false, style: { color: '#f0cc9e', weight: 2, fill: false } }).addTo(map);
  if (event.controlGeometry) controlBoundary = L.geoJSON(event.controlGeometry, { pane: 'boundaries', interactive: false, style: { color: '#63afd2', weight: 1.8, fill: false, dashArray: '5 4' } }).addTo(map);
  $('event-name').textContent = event.name || `Registro ${event.id}`;
  $('event-meta').textContent = `${event.municipality || 'Sin municipio'} · FID ${String(event.id).padStart(3, '0')} · RADAR SAR`;
  $('event-date').textContent = `Fecha del inventario · ${date(event.date)}${event.possibleFollowup ? ' · posible seguimiento' : ''}. No confirma la hora de inicio.`;
  $('event-area').textContent = number(event.areaHa) === null ? '—' : fmt(event.areaHa);
  $('event-status').textContent = STATUS[effectiveStatus(event)];
  $('status-explanation').textContent = citizenReason(event);
  guideEvent(event); $('lectura').hidden=false;
  syncLayerSelectors();
  configureStatsScope(); syncColorControls(); readPixel(null);
  drawDirectory(); fitEvent(); renderTerrainContext(); renderComparison(); renderMetrics(); renderOpticalContext(); renderContrast(); renderQuality(); renderOrbitOptions(); renderObservations(); drawSeries();
  $('export-data').disabled = !normalSeries().length;
  updateRoute(); announceEvent();
}

function guideEvent(e){
 const m=e.metrics?.change?.siteFull, pct=m?.coveragePct, delta=m?.mean, paired=e.didMeanDb
 const n=v=>v.toLocaleString('es-CO',{maximumFractionDigits:2})
 const site=e.name||'Este registro'
 $('read-site').textContent=Number.isFinite(pct)?site+' · El radar pudo comparar el '+n(pct)+' % del área registrada en la capa principal VH. Esa cifra indica dónde hay mediciones comparables antes y después. La superficie quemada no se puede deducir de ese porcentaje.':site+' · '+citizenReason(e)+' Una medición ausente no equivale a un cambio de cero.'
 $('read-signal').textContent=Number.isFinite(delta)?'El radar envía una señal y mide el eco que regresa. VH es uno de sus canales. En la parte observable del polígono, el eco medio '+(delta>0?'aumentó ':delta<0?'disminuyó ':'cambió en ')+n(Math.abs(delta))+' decibelios (dB) entre los dos periodos. El decibelio expresa la intensidad del eco en una escala logarítmica.':'Revise las capas disponibles en los selectores. Solo se presenta una diferencia cuando existen datos comparables.'
 $('read-control').textContent=Number.isFinite(paired)&&e.nPairs>0?'¿También cambió el entorno? Para averiguarlo se compararon '+n(e.nPairs)+' parejas de puntos, uno dentro y otro de referencia. Al restar el cambio del entorno al cambio interior, la diferencia media fue de '+n(paired)+' dB. Un valor positivo indica un cambio más alto dentro y uno negativo, más bajo. Esta comparación usa solo las parejas disponibles.':'Sin parejas válidas no se puede calcular cuánto difirió el cambio interior del observado en el entorno.'
}
function fitEvent() {
  if (!map || !state.event) return;
  const bounds = state.event.viewBounds || state.event.bounds;
  if (validBounds(bounds)) map.fitBounds(bounds, { padding: [60, 60], maxZoom: 18, animate: false });
}

function clipLayers() {
  if (!map) return;
  const viewport = map.getContainer().getBoundingClientRect(), edge = viewport.left + viewport.width * state.swipe / 100;
  for (const side of ['left', 'right']) {
    const element = overlays[side]?.getElement(); if (!element) continue;
    const bounds = element.getBoundingClientRect(), cut = Math.max(0, Math.min(bounds.width, edge - bounds.left));
    element.style.clipPath = side === 'left' ? `inset(0 ${bounds.width - cut}px 0 0)` : `inset(0 0 0 ${cut}px)`;
  }
  $('swipe-line').style.left = `${state.swipe}%`;
}

function renderComparison() {
  syncColorControls();
  clearLayers(); const revision = state.revision, clipping = [];
  for (const side of ['left', 'right']) {
    const key = state[side], layer = renderedLayer(key), empty = $(`${side}-empty`), ready = layerReady(layer);
    displayed[side] = layer;
    $(`${side}-label`).textContent = labelFor(key); $(`${side}-label`).title = `${labelFor(key)} · ${layerDates(layer)}`;
    const description = ready ? `${number(layer.sceneCount) !== null ? `Resumen de ${fmt(layer.sceneCount, 0)} tomas · ` : ''}${layerDates(layer)} · ${layer.quantity || 'Producto SAR'}${layer.units ? ` · ${layer.units}` : ''}` : layer?.reason || 'Sin producto procesado para esta selección.';
    $(`${side}-date`).textContent = description;
    empty.replaceChildren(node('strong', effectiveStatus(state.event) === 'unavailable' ? 'Sin resultado apto' : ready ? 'Cargando…' : state.event?.detailLoading ? 'Cargando detalle' : 'Sin producto para esta selección'), node('span', ready ? 'Leyendo la imagen local.' : citizenReason(state.event)));
    empty.hidden = ready;
    const letter = side === 'left' ? 'A' : 'B', color = layer?.colorDisplay;
    if (color && color.valid > 0) clipping.push(`${letter}: ${fmt(100 * (color.below + color.above) / color.valid, 1)} % de valores válidos saturan la escala (${fmt(100 * color.below / color.valid, 1)} % por debajo; ${fmt(100 * color.above / color.valid, 1)} % por encima)`);
    else if (ready && layer?.colorNotice) clipping.push(`${letter}: ${layer.colorNotice}`);
    else clipping.push(`${letter}: sin producto procesado`);
    if (ready) {
      state.loading++;
      const overlay = L.imageOverlay(layer.url, layer.bounds || state.event.bounds, { pane: side === 'left' ? 'comparisonA' : 'comparisonB', opacity: state.opacity, interactive: false, alt: `${labelFor(key)} · ${layerDates(layer)}` });
      overlays[side] = overlay;
      overlay.on('load error', e => {
        if (revision !== state.revision || overlays[side] !== overlay) return;
        state.loading = Math.max(0, state.loading - 1); $('map-loading').hidden = state.loading === 0;
        if (e.type === 'error') { empty.hidden = false; empty.replaceChildren(node('strong', 'No cargó la imagen'), node('span', 'El catálogo la identifica, pero no se pudo leer su archivo.')); }
        clipLayers();
      });
      overlay.addTo(map);
    }
  }
  $('map-loading').hidden = state.loading === 0;
  $('color-clipping').textContent = clipping.join(' · ');
  $('comparison-reading').textContent = state.event?.comparisonNote || 'Conviene comparar productos de la misma variable y revisar ambas fechas. Los colores solo se interpretan con la escala de cada leyenda. Si un producto falta, su mitad queda identificada como «Sin procesar».';
  renderLegends(); clipLayers(); readPixel(lastPixelPoint); renderExpandedControl();
}

function renderLegends() {
  const fragment = document.createDocumentFragment();
  const selections = state.left === state.right ? [[state.left, 'A / B', displayed.left]] : [[state.left, 'A', displayed.left], [state.right, 'B', displayed.right]];
  for (const [key, side, layer] of selections) {
    const spec = layer?.legend; if (!layerReady(layer) || !spec?.colors?.length) continue;
    const item = node('div', null, 'legend-item'), name = node('div', null, 'legend-name'); name.append(node('span', `${side} · ${labelFor(key)}${layer.colorDisplay ? ` · ${layer.colorDisplay.label}` : ''}`), node('span', layer.units || ''));
    if (key === 'recoverySourceOrbit') {
      name.lastChild.textContent = 'Categorías, sin unidades dB';
      const description = node('p', 'Los colores distinguen combinaciones de miradas. Señalar una celda muestra los nombres de las órbitas que aportaron datos.');
      description.style.lineHeight = '1.7'; item.append(name, description);
      if (Array.isArray(spec.categories) && spec.categories.length) {
        const details = node('details'), summary = node('summary', 'Ver colores de las miradas'); details.append(summary);
        for (const category of spec.categories) {
          const row = node('div', null, 'orbit-color-category'), swatch = node('i'); swatch.style.backgroundColor = category.color;
          row.append(swatch, node('span', number(category.value) === 0 ? 'Sin aporte de órbitas' : orbitNamesForMask(category.value).join(' + ') || category.label || 'Combinación no identificada')); details.append(row);
        }
        item.append(details);
      }
      fragment.append(item); continue;
    }
    const colors = node('div', null, 'legend-colors');
    if (spec.discrete === true) { for (const color of spec.colors) { const swatch = node('i'); swatch.style.backgroundColor = color; colors.append(swatch); } }
    else colors.style.background = `linear-gradient(to right,${spec.colors.join(',')})`;
    const ticks = node('div', null, 'legend-ticks'); ticks.append(node('span', `${layer.colorDisplay?.below > 0 ? '≤ ' : ''}${fmt(spec.min, 1)}`), node('span', `${layer.colorDisplay?.above > 0 ? '≥ ' : ''}${fmt(spec.max, 1)}`));
    if (number(spec.center) !== null && number(spec.min) !== null && number(spec.max) !== null && spec.max > spec.min) { const tick = node('span', fmt(spec.center, 1)); tick.style.position = 'absolute'; tick.style.left = `${100 * (spec.center - spec.min) / (spec.max - spec.min)}%`; tick.style.transform = 'translateX(-50%)'; ticks.style.position = 'relative'; ticks.append(tick); }
    item.append(name, colors, ticks); fragment.append(item);
  }
  if (selections.some(([, , layer]) => layerReady(layer))) { const missing = node('div', null, 'legend-nodata'); missing.append(node('i', null, 'nodata-key'), node('span', 'Fuera del soporte válido')); fragment.append(missing); }
  $('legends').replaceChildren(fragment);
}

function renderMetrics() {
  const key = state.metric, layer = layerData(key), metrics = state.event?.metrics?.[key] || layer?.stats || {}, body = $('metrics').tBodies[0];
  const full = state.statsScope === 'full';
  const fields = [['mean', 'Promedio'], ['median', 'Mediana'], ['min', 'Mínimo'], ['max', 'Máximo'], ['std', 'Desviación estándar'], ['p10', 'Percentil 10'], ['p90', 'Percentil 90'], ['n', 'Valores válidos'], ['coveragePct', 'Centros representados']];
  $('metrics-title').textContent = full ? `Estadísticos de ${key.startsWith('vv') ? 'VV' : 'VH'} en el polígono observado` : `Estadísticos de ${key.startsWith('vv') ? 'VV' : 'VH'} en parejas fijas`;
  $('metrics-site-heading').textContent = full ? 'Polígono · soporte radar' : 'Área · parejas fijas';
  $('metrics-control-heading').textContent = full ? 'Control · no aplica' : 'Control emparejado';
  body.replaceChildren();
  for (const [field, name] of fields) {
    const tr = node('tr'); tr.append(node('td', name));
    for (const zone of ['site', 'control']) {
      const source = full ? zone === 'site' ? metrics.siteFull : null : metrics[zone];
      const value = source?.[field], numeric = number(value);
      tr.append(node('td', full && zone === 'control' ? 'No aplica' : numeric === null ? 'Sin dato' : fmt(numeric, field === 'n' ? 0 : field === 'coveragePct' ? 1 : 3) + (field === 'coveragePct' ? ' %' : field === 'n' || !layer?.units ? '' : ` ${layer.units}`)));
    }
    body.append(tr);
  }
  $('metric-definition').textContent = (full ? 'Ámbito seleccionado: centros válidos del polígono, sin exigir emparejamiento con control. ' : 'Ámbito seleccionado: parejas fijas con control. ') + (enEspanol(layer?.definition || metrics.definition) || (metrics.siteFull || metrics.site || metrics.control ? `${labelFor(key)}. Consultar la definición de este producto.` : 'Sin métricas procesadas para esta selección.')) + ' La cobertura indica centros de celda representados; no una fracción geométrica exacta de la superficie.';
}

function known(value) { return value === true ? 'Comprobado' : value === false ? 'No comprobado' : value === null || value === undefined || value === '' ? 'Por verificar' : String(value); }
function renderOpticalContext() {
  const context = state.event?.opticalContext;
  $('optical-context').hidden = !context;
  $('optical-context-values').textContent = ''; $('optical-context-quality').textContent = '';
  if (!context) return;
  if (context.available !== true) { $('optical-context-values').textContent = context.reason || 'No hay un par óptico documentado para esta selección.'; return; }
  const pairs = [['NBR', context.nbrPre, context.nbrPost], ['NDII', context.ndiiPre, context.ndiiPost], ['SAVI', context.saviPre, context.saviPost]].map(([label, before, after]) => `${label} previo ${fmt(before, 3)} y posterior ${fmt(after, 3)}`).join('; ');
  $('optical-context-values').textContent = `Referencia previa ${date(context.referenceDate)}; imagen comparada ${date(context.observationDate)}; sensor ${context.sensor || 'Sin dato'}. dNBR ${fmt(context.dnbr, 3)}; ${pairs}. Cobertura útil ${fmt(context.coveragePct, 1)} %; ${fmt(context.n, 0)} valores válidos; resolución ${number(context.resolutionM) === null ? 'Sin dato' : `${fmt(context.resolutionM, 0)} m`}.`;
  $('optical-context-quality').textContent = (number(context.coveragePct) !== null && context.coveragePct < 60 ? 'La cobertura óptica es parcial; estas cifras describen la fracción válida. ' : '') + 'Se presenta como contexto separado. No se han combinado sus píxeles con el radar ni se ha estimado una correlación entre sensores.';
}
function renderContrast() {
  const summary = state.event?.metrics?.summary;
  const available = !!summary && number(summary.nPairs) !== 0;
  $('contrast-summary').hidden = !available;
  $('contrast-facts').replaceChildren(); $('contrast-reading').textContent = ''; $('contrast-persistence').textContent = '';
  if (!available) return;
  $('contrast-reading').textContent = (summary.supportVeryInsufficient === true ? 'El soporte emparejado es muy insuficiente; estas cifras se conservan solo como diagnóstico. ' : '') + 'Las cifras se calculan sobre parejas fijas de píxeles del área y su control. No son el promedio de todo el polígono. La diferencia compara los cambios de esas parejas y conserva las unidades dB.';
  const ci = Array.isArray(summary.ci95) && summary.ci95.length === 2 && summary.ci95.every(x => number(x) !== null) ? `${fmt(summary.ci95[0], 3)} a ${fmt(summary.ci95[1], 3)} dB` : number(summary.nBlocks) !== null && summary.nBlocks < 5 ? 'Sin intervalo: menos de cinco bloques' : 'Sin intervalo calculado';
  const values = [['Diferencia media de cambios', number(summary.didMeanDb) === null ? 'Sin dato' : `${fmt(summary.didMeanDb, 3)} dB`], ['Mediana de las diferencias', number(summary.didMedianDb) === null ? 'Sin dato' : `${fmt(summary.didMedianDb, 3)} dB`], ['Parejas fijas', fmt(summary.nPairs, 0)], ['Bloques de remuestreo', fmt(summary.nBlocks, 0)], ['Intervalo aproximado', ci], ['Centros de celda representados', number(summary.coveragePct) === null ? 'Sin dato' : `${fmt(summary.coveragePct, 1)} %`]];
  for (const [label, value] of values) { const row = node('div'); row.append(node('dt', label), node('dd', value)); $('contrast-facts').append(row); }
  const persistence = summary.persistence;
  if (persistence && number(persistence.nEvaluable) !== null) $('contrast-persistence').textContent = `Persistencia: ${fmt(persistence.nEvaluable, 0)} observaciones evaluables; ${fmt(persistence.nSameSign, 0)} conservan el signo de la diferencia principal. Mediana disponible: ${number(persistence.medianDidDb) === null ? 'Sin dato' : `${fmt(persistence.medianDidDb, 3)} dB`}.`;
}
function renderQuality() {
  const quality = state.event?.quality || {}, event = state.event || {}, platform = quality.platform || event.platformOrbit?.platform || event.platform;
  const facts = [['Órbita / pasada', pasadaEnEspanol(quality.orbitPass || event.platformOrbit?.orbitPass || event.orbitPass)], ['Órbita relativa', quality.relativeOrbit ?? event.platformOrbit?.relativeOrbit ?? event.relativeOrbit], ['Satélite', platform ? `Sentinel-1${platform}` : null], ['Adquisiciones previas', quality.preScenes ?? event.sceneCounts?.pre ?? event.preScenes], ['Adquisiciones posteriores', quality.postScenes ?? event.sceneCounts?.post ?? event.postScenes], ['Parejas comparables', quality.pairCount ?? event.metrics?.summary?.nPairs]];
  $('quality-facts').replaceChildren(...facts.map(([label, value]) => { const row = node('div'); row.append(node('dt', label), node('dd', known(value))); return row; }));
  const notes = Array.isArray(quality.notes) ? [...quality.notes] : quality.notes ? [quality.notes] : [];
  if (!notes.length) notes.push('Los criterios de calidad se incorporarán con los resultados del procesamiento.');
  if (event.reason) notes.unshift(`Motivo técnico original: ${event.reason}`);
  if (event.possibleFollowup) notes.unshift('Posible seguimiento o registro posterior según el inventario: la fecha no se interpreta como una ignición independiente confirmada.');
  if (!state.event?.controlGeometry) notes.push('No se ha incorporado una geometría de control a esta ficha.');
  if (state.event?.metrics?.summary) notes.push('Las métricas del área y del control se limitan a las parejas fijas válidas, no a todo el polígono. La cobertura del control puede no estar definida.');
  $('quality-notes').replaceChildren(...notes.map(value => node('li', String(value))));
  $('quality-essential').textContent = citizenReason(state.event);
  $('quality-essential').hidden = !$('quality-essential').textContent;
}

function time(value) { const n = Date.parse(String(value || '').includes('T') ? value : `${value}T12:00:00Z`); return Number.isFinite(n) ? n : null; }
function normalSeries() {
  const rows = Array.isArray(state.event?.series) ? state.event.series : [];
  return rows.filter(r => time(r.date) !== null).map(r => ({ ...r, ...(state.statsScope === 'full' ? { vhSiteDb: r.vhSiteFullDb ?? null, vvSiteDb: r.vvSiteFullDb ?? null, vhControlDb: null, vvControlDb: null } : {}), timestamp: time(r.date) })).sort((a, b) => a.timestamp - b.timestamp);
}
function renderObservations() {
  const body = $('observations').tBodies[0], rows = normalSeries(); body.replaceChildren();
  if (!rows.length) { const tr = node('tr'), td = node('td', 'Sin observaciones procesadas.'); td.colSpan = 5; tr.append(td); body.append(tr); return; }
  for (const row of rows) { const tr = node('tr'); tr.append(node('td', date(row.date))); for (const field of ['vhSiteDb', 'vhControlDb', 'vvSiteDb', 'vvControlDb']) tr.append(node('td', fmt(row[field], 3))); body.append(tr); }
}

function drawSeries() {
  const canvas = $('series-chart'), rows = normalSeries(), pol = $('series-polarization').value.toLowerCase(), keys = [`${pol}SiteDb`, `${pol}ControlDb`];
  const width = canvas.clientWidth; if (!width) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2), height = 280;
  canvas.width = Math.floor(width * ratio); canvas.height = height * ratio;
  const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio); chartPoints = [];
  const values = rows.flatMap(r => keys.map(k => number(r[k])).filter(v => v !== null));
  $('series-empty').hidden = values.length > 0;
  if (!values.length) { $('series-description').textContent = 'Sin observaciones procesadas para esta polarización.'; $('chart-readout').textContent = 'No hay una serie disponible para esta selección.'; return; }
  const left = 54, right = Math.max(80, width - 20), top = 18, bottom = height - 43;
  const low = Math.floor(Math.min(...values) - 1), high = Math.ceil(Math.max(...values) + 1);
  let first = rows[0].timestamp, last = rows[rows.length - 1].timestamp; if (first === last) { first -= 86400000; last += 86400000; }
  const x = stamp => left + (stamp - first) / (last - first) * (right - left), y = value => bottom - (value - low) / (high - low || 1) * (bottom - top);
  ctx.font = '11px Arial'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) { const v = low + (high - low) * i / 4; ctx.strokeStyle = '#e5e5e5'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(left, y(v)); ctx.lineTo(right, y(v)); ctx.stroke(); ctx.fillStyle = '#787878'; ctx.textAlign = 'right'; ctx.fillText(fmt(v, 1), left - 8, y(v)); }
  ctx.textAlign = 'center'; for (let i = 0; i <= 3; i++) { const t = first + (last - first) * i / 3; ctx.fillStyle = '#787878'; ctx.fillText(date(new Date(t).toISOString().slice(0, 10)), x(t), bottom + 23); }
  const registered = time(state.event?.date);
  if (registered !== null && registered >= first && registered <= last) { ctx.strokeStyle = '#d7a35f'; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(x(registered), top); ctx.lineTo(x(registered), bottom); ctx.stroke(); ctx.setLineDash([]); }
  const colors = ['#308e30', '#2d799c'];
  keys.forEach((key, series) => {
    let previous = null;
    for (const row of rows) {
      const value = number(row[key]); if (value === null) { previous = null; continue; }
      const point = { x: x(row.timestamp), y: y(value), row, value, label: series === 0 ? 'Área' : 'Control' };
      if (previous && row.timestamp - previous.row.timestamp <= (catalog.chartMaxGapDays || 30) * 86400000) { ctx.strokeStyle = colors[series]; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(previous.x, previous.y); ctx.lineTo(point.x, point.y); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(point.x, point.y, 3.6, 0, Math.PI * 2); ctx.fillStyle = colors[series]; ctx.fill(); ctx.strokeStyle = 'white'; ctx.lineWidth = 1; ctx.stroke(); chartPoints.push(point); previous = point;
    }
  });
  $('series-description').textContent = rows.map(r => `${date(r.date)}: área ${fmt(r[keys[0]])} dB; control ${fmt(r[keys[1]])} dB`).join('. ');
  canvas.setAttribute('aria-describedby', 'series-description');
  $('chart-readout').textContent = `${values.length} valores disponibles de ${$('series-polarization').value}. La línea vertical marca la fecha del inventario; las líneas entre puntos no añaden observaciones.`;
}

function setView(view) {
  state.view = view;
  for (const id of ['map', 'series']) { $(`${id}-view`).hidden = id !== view; $(`${id}-tab`).setAttribute('aria-selected', String(id === view)); $(`${id}-tab`).tabIndex = id === view ? 0 : -1; }
  requestAnimationFrame(() => { if (view === 'map') { map?.invalidateSize(); clipLayers(); } else drawSeries(); });
}
function updateFullscreenButton() {
  const expanded = !!document.fullscreenElement || $('map-stage').classList.contains('is-expanded');
  $('fullscreen').textContent = expanded ? '×' : '⛶';
  $('fullscreen').title = expanded ? 'Salir del mapa ampliado' : 'Ampliar mapa';
  $('fullscreen').setAttribute('aria-label', expanded ? 'Salir del mapa ampliado' : 'Ampliar mapa');
}
function expandMap(expanded) {
  $('map-stage').classList.toggle('is-expanded', expanded); document.body.classList.toggle('map-expanded', expanded);
  updateFullscreenButton(); requestAnimationFrame(() => { map?.invalidateSize(); clipLayers(); });
}
function exportData() {
  // La elección de ámbito cambia la lectura en pantalla, no los campos originales descargados.
  const rows = (Array.isArray(state.event?.series) ? state.event.series : []).filter(r => time(r.date) !== null).slice().sort((a, b) => time(a.date) - time(b.date)); if (!rows.length) return;
  const fields = [...new Set(rows.flatMap(r => Object.keys(r)))].filter(k => k !== 'timestamp');
  const text = '\uFEFF' + [fields, ...rows.map(r => fields.map(k => r[k] ?? ''))].map(r => r.map(v => `"${(v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v)).replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const link = node('a'); link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); link.download = `SAR_FID${String(state.event.id).padStart(3, '0')}${selectedOrbitId ? `_${String(selectedOrbitId).replace(/[^a-z\d_]/gi, '')}` : ''}_observaciones.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

function bind() {
  $('search').oninput = drawDirectory; $('status-filter').onchange = drawDirectory; $('year-filter').onchange = drawDirectory;
  $('reset-filter').onclick = () => { $('search').value = ''; $('status-filter').value = 'all'; $('year-filter').value = 'all'; drawDirectory(); };
  $('orbit-select').onchange = () => selectEvent(state.event.id, $('orbit-select').value);
  $('terrain-context-toggle').onchange = () => { state.terrainEnabled = $('terrain-context-toggle').checked; renderTerrainContext(); announceEvent(); };
  $('show-expanded-coverage').onclick = showExpandedCoverage;
  $('stats-scope').onchange = () => { state.statsScope = $('stats-scope').value; configureStatsScope(); renderMetrics(); renderObservations(); drawSeries(); announceEvent(); };
  $('show-recovery').onclick = () => { state.right = 'recoveryChange'; $('right-layer').value = state.right; setView('map'); renderComparison(); $('map-tab').focus(); };
  for (const side of ['left', 'right']) $(`${side}-layer`).onchange = () => { state[side] = $(`${side}-layer`).value; renderComparison(); };
  $('swap').onclick = () => { [state.left, state.right] = [state.right, state.left]; $('left-layer').value = state.left; $('right-layer').value = state.right; renderComparison(); };
  $('metrics-layer').onchange = () => { state.metric = $('metrics-layer').value; renderMetrics(); };
  const updateColor = () => {
    state.colorMode = $('color-mode').value; state.colorPalette = $('color-palette').value;
    state.colorGain = Math.max(1, Math.min(3, number($('color-gain').value) ?? 1));
    syncColorControls();
    if (colorRenderScheduled) return; colorRenderScheduled = true;
    requestAnimationFrame(() => { colorRenderScheduled = false; renderComparison(); });
  };
  $('color-mode').onchange = updateColor; $('color-palette').onchange = updateColor; $('color-gain').oninput = updateColor;
  $('swipe').oninput = e => { state.swipe = Number(e.target.value); clipLayers(); };
  $('opacity').oninput = e => { state.opacity = Number(e.target.value) / 100; Object.values(overlays).forEach(layer => layer?.setOpacity(state.opacity)); };
  $('fit-event').onclick = fitEvent;
  $('fit-all').onclick = () => { const bounds = catalog.events.map(e => e.bounds).filter(validBounds); if (bounds.length) map.fitBounds(L.latLngBounds(bounds.flat()), { padding: [40, 40], animate: false }); };
  $('fullscreen').onclick = async () => {
    if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { expandMap(false); } return; }
    if ($('map-stage').classList.contains('is-expanded')) { expandMap(false); return; }
    if (typeof $('map-stage').requestFullscreen === 'function') { try { await $('map-stage').requestFullscreen(); updateFullscreenButton(); } catch { expandMap(true); } }
    else expandMap(true);
  };
  document.addEventListener('fullscreenchange', () => { updateFullscreenButton(); requestAnimationFrame(() => { map?.invalidateSize(); clipLayers(); }); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && $('map-stage').classList.contains('is-expanded')) expandMap(false); });
  document.querySelectorAll('[data-view]').forEach(button => {
    button.onclick = () => setView(button.dataset.view);
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); const view = event.key === 'Home' ? 'map' : event.key === 'End' ? 'series' : state.view === 'map' ? 'series' : 'map';
      setView(view); $(`${view}-tab`).focus();
    });
  });
  $('series-polarization').onchange = drawSeries; $('export-data').onclick = exportData;
  $('open-help').onclick = () => $('help-dialog').showModal();
  $('help-dialog').addEventListener('click', event => { if (event.target === $('help-dialog')) { const r = event.target.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) event.target.close(); } });
  $('series-chart').onmousemove = event => {
    if (!chartPoints.length) return; const rect = event.currentTarget.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
    const nearest = [...chartPoints].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (Math.hypot(nearest.x - x, nearest.y - y) < 45) $('chart-readout').textContent = `${date(nearest.row.date)} · ${nearest.label} · ${fmt(nearest.value, 3)} dB · ${$('series-polarization').value}`;
  };
  window.addEventListener('resize', drawSeries);
  window.addEventListener('hashchange', () => {
    const params = new URLSearchParams(location.hash.slice(1)), id = params.get('registro'), orbit = params.get('orbita');
    if (id && (String(state.event?.id) !== id || orbit && String(selectedOrbitId) !== orbit)) selectEvent(id, orbit);
  });
}

async function loadCatalog() {
  if (window.RADAR_CATALOG && typeof window.RADAR_CATALOG === 'object') return window.RADAR_CATALOG;
  const response = await fetch('data/catalog.json?v=20261209-historico', { cache: 'no-store' });
  if (!response.ok) throw new Error(`Catálogo no disponible (${response.status}).`);
  return response.json();
}

async function loadTerrainCatalog() {
  try {
    const response = await fetch('data/contexto_relieve.json?v=20261210-relieve', { cache: 'no-store' });
    if (!response.ok) return { byFid: {} };
    const data = await response.json(); return data && typeof data.byFid === 'object' ? data : { byFid: {} };
  } catch { return { byFid: {} }; }
}

async function loadExpandedCatalog() {
  try {
    const response = await fetch('data/cobertura_ampliada.json?v=20261210-adicional', { cache: 'no-store' });
    if (!response.ok) return { byFid: {} };
    const data = await response.json(); return data && typeof data.byFid === 'object' ? data : { byFid: {} };
  } catch { return { byFid: {} }; }
}

async function start() {
  try {
    [catalog, terrainCatalog, expandedCatalog] = await Promise.all([loadCatalog(), loadTerrainCatalog(), loadExpandedCatalog()]); if (!Array.isArray(catalog.events)) throw new Error('El catálogo no contiene la lista de registros.');
    state.colorMode = ['general', 'detail'].includes(catalog.colorRendering?.defaultMode) ? catalog.colorRendering.defaultMode : 'general';
    state.colorPalette = ['turbo', 'plasma', 'viridis'].includes(catalog.colorRendering?.defaultPalette) ? catalog.colorRendering.defaultPalette : 'turbo';
    state.colorGain = Math.max(1, Math.min(3, number(catalog.colorRendering?.defaultGain) ?? 1));
    if (!window.L) throw new Error('No cargó la biblioteca local del mapa.');
    initMap(); bind();
    $('inventory-total').textContent = catalog.events.length;
    $('inventory-processed').textContent = `${catalog.events.filter(hasResults).length} con productos incorporados`;
    renderInventorySummary();
    $('catalog-date').textContent = catalog.generatedAt ? `Catálogo · ${date(catalog.generatedAt)}` : 'Catálogo local · resultados pendientes';
    const requested = new URLSearchParams(location.hash.slice(1)).get('registro');
    const first = catalog.events.find(e => String(e.id) === requested) || catalog.events.find(e => String(e.id) === String(catalog.defaultEventId)) || catalog.events[0];
    if (first) await selectEvent(first.id, new URLSearchParams(location.hash.slice(1)).get('orbita')); else { $('event-name').textContent = 'Esperando el primer resultado'; $('event-date').textContent = 'El catálogo aún no contiene fichas.'; drawDirectory(); }
    window.dispatchEvent(new CustomEvent('radar:catalog', { detail: { catalog, event: state.event } }));
  } catch (error) {
    $('event-name').textContent = 'Esperando el catálogo local';
    $('event-date').textContent = 'No se han podido leer los resultados. La ficha no muestra datos de ejemplo.';
    $('event-list').replaceChildren(node('p', error.message, 'list-empty'));
    $('result-count').textContent = 'Sin catálogo cargado';
    $('open-help').onclick = () => $('help-dialog').showModal();
    console.error(error);
  }
}

window.RADAR_EXPLORER = {
  getCatalog: () => catalog,
  getEvent: () => state.event,
  getStatsScope: () => state.statsScope,
  explainEvent: event => citizenReason(event),
  terrainForLayer: layer => state.terrainEnabled && sameTerrainFrame(terrainRecord(), layer) ? terrainRecord() : null,
  expandedComparisonActive: () => expandedComparisonActive(),
  renderedLayer: key => renderedLayer(key),
  refreshMap: () => requestAnimationFrame(() => { map?.invalidateSize(); clipLayers(); drawSeries(); }),
  select: async (id, options = {}) => {
    if (options.left) state.left = options.left;
    if (options.right) state.right = options.right;
    await selectEvent(id, options.orbitId);
    setView(options.tab === 'series' ? 'series' : 'map');
  },
};
syncOpticalNavigation();
start();
