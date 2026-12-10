const $ = id => document.getElementById(id);
const IDS = ['NDVI', 'SAVI', 'NDII', 'NBR', 'dNBR'];
const PRE = ['-60', '-30', '-15', '-7'], POST = ['0', '7', '15', '30'];
const INFO = {
  NDVI: { name: 'Índice de vegetación de diferencia normalizada (NDVI)', question: 'Una pista sobre el verdor.', reading: 'Compara el rojo y el infrarrojo cercano. Ayuda a reconocer diferencias en la señal de la vegetación verde.', limit: 'Una bajada puede acompañar cambios de cobertura. No es una medida directa de agua, biomasa o probabilidad de incendio.', formula: '(NIR − rojo) / (NIR + rojo)', words: 'NIR es el infrarrojo cercano; rojo es la banda roja. Cada término representa reflectancia de superficie: la luz que refleja el terreno en esa banda.' },
  SAVI: { name: 'Índice de vegetación ajustado al suelo (SAVI)', question: 'Mirar la vegetación sin olvidar el suelo.', reading: 'También compara el rojo y el infrarrojo cercano, pero añade un ajuste para reducir la influencia del suelo que queda visible.', limit: 'No mide directamente la humedad. Su cambio puede relacionarse con vegetación, suelo expuesto y otras condiciones de la imagen.', formula: '1,5 × (NIR − rojo) / (NIR + rojo + 0,5)', words: 'NIR es el infrarrojo cercano y rojo, la banda roja. El ajuste L se fijó en 0,5; por eso el factor 1 + L es 1,5. Se aplica a reflectancia de superficie.' },
  NDII: { name: 'Índice de diferencia normalizada en el infrarrojo (NDII)', question: 'Una señal relacionada con el agua de la cobertura.', reading: 'Compara el infrarrojo cercano con una banda de infrarrojo de onda corta. Es sensible al agua de la vegetación y a cambios en la cobertura que observa el sensor.', limit: 'No equivale a un porcentaje de humedad. También pueden influir el suelo visible, la cantidad de hojas y la calidad de la imagen.', formula: '(NIR − SWIR1) / (NIR + SWIR1)', words: 'NIR es el infrarrojo cercano. SWIR1 es la primera banda de infrarrojo de onda corta usada aquí. En la documentación de Landsat esta fórmula también recibe el nombre de índice de humedad de diferencia normalizada (NDMI).' },
  NBR: { name: 'Razón normalizada de quema (NBR)', question: 'Una imagen del estado de la cobertura.', reading: 'Compara el infrarrojo cercano con otra banda de onda corta. Es útil para estudiar cambios de vegetación y superficie relacionados con áreas quemadas.', limit: 'Un valor de una sola fecha no confirma por sí solo un incendio ni su severidad. Importan la imagen previa, la posterior y el contexto del lugar.', formula: '(NIR − SWIR2) / (NIR + SWIR2)', words: 'NIR es el infrarrojo cercano. SWIR2 es la segunda banda de infrarrojo de onda corta usada en este análisis. Se trabaja con reflectancia de superficie.' },
  dNBR: { name: 'Diferencia de la razón normalizada de quema (dNBR)', question: 'El cambio necesita dos imágenes.', reading: 'La razón normalizada de quema (NBR) resume un contraste de la vegetación y la superficie usando bandas infrarrojas. El dNBR resta el NBR posterior al de una referencia previa. Un resultado positivo indica que el NBR bajó entre esas dos imágenes.', limit: 'No anticipa por sí solo un incendio. Su magnitud depende también del estado y la calidad de la referencia elegida.', formula: 'NBR previo − NBR posterior', words: 'Cada NBR se calcula en una imagen. La resta se realiza entre píxeles válidos comparables; después se resume el resultado dentro del área registrada.' },
};
const state = { id: 114, index: 'NDVI', pre: '-7', post: '15', refA: '-60', refB: '-7', detail: null, swipe: 50 };
let catalog, map, boundary, revision = 0, controller, toastTimer;
const layers = { a: null, b: null }, cache = new Map();
const number = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
const fmt = (value, digits = 3) => number(value) === null ? 'Sin dato' : new Intl.NumberFormat('es-CO', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(value));
const date = value => /^\d{4}-\d{2}-\d{2}/.test(String(value || '')) ? String(value).slice(0, 10).split('-').reverse().join('/') : 'Sin fecha';
const moment = value => Number(value) === 0 ? 'Día del registro' : `${Math.abs(Number(value))} días ${Number(value) < 0 ? 'antes' : 'después'}`;
const row = (period, index = state.index) => state.detail?.periods?.[period]?.[index] || null;
const validBounds = b => Array.isArray(b) && b.length === 2 && b.every(p => Array.isArray(p) && p.length === 2 && p.every(v => number(v) !== null)) && b[0][0] < b[1][0] && b[0][1] < b[1][1];
const ready = r => r?.available === true && typeof r.layer?.url === 'string' && !/^([a-z][a-z\d+.-]*:|\/\/)/i.test(r.layer.url) && validBounds(r.layer.bounds);
function node(tag, text, cls) { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; }
function say(text) { clearTimeout(toastTimer); $('page-status').textContent = text; $('page-status').hidden = false; toastTimer = setTimeout(() => { $('page-status').hidden = true; }, 5000); }
function route() {
  const q = new URLSearchParams(location.hash.slice(1)), search = new URLSearchParams(location.search), value = key => q.get(key) || search.get(key), id = Number(value('incendio'));
  if (Number.isInteger(id) && id > 0 && (catalog ? catalog.events.some(e => Number(e.id) === id) : id <= 147)) state.id = id;
  if (IDS.includes(value('indice'))) state.index = value('indice');
  if (PRE.includes(value('pre'))) state.pre = value('pre'); if (POST.includes(value('post'))) state.post = value('post');
  if (PRE.includes(value('refA'))) state.refA = value('refA'); if (PRE.includes(value('refB'))) state.refB = value('refB');
}
function writeRoute(chapter) {
  const target = new URL(location.href); target.searchParams.set('incendio', String(state.id)); target.searchParams.set('indice', state.index);
  for (const [key, fallback] of [['pre', '-7'], ['post', '15'], ['refA', '-60'], ['refB', '-7']]) { if (state[key] !== fallback) target.searchParams.set(key, state[key]); else target.searchParams.delete(key); }
  const current = location.hash.slice(1);
  target.hash = chapter || ($(current) ? current : new URLSearchParams({ incendio: String(state.id), indice: state.index }));
  history.replaceState(null, '', `${target.pathname}${target.search}${target.hash}`); updateLinks();
}
function opticalURL() {
  const q = new URLSearchParams({ incendio: String(state.id), a: state.index, b: state.index, antes: state.index === 'dNBR' ? state.refA : state.pre, despues: state.index === 'dNBR' ? state.refB : state.post, vista: 'map' });
  return `./index.html#${q}`;
}
function updateLinks() {
  for (const a of document.querySelectorAll('[data-optical]')) a.href = opticalURL();
  for (const a of document.querySelectorAll('a[href^="./inicio.html"]')) a.href = `./inicio.html?incendio=${encodeURIComponent(state.id)}`;
  $('radar-link').href = `https://radar-incendios-amva-2026.tenderglint128.chatgpt.site/#${new URLSearchParams({ registro: String(state.id), vista: 'explorar' })}`;
  $('final-radar').href = `https://radar-incendios-amva-2026.tenderglint128.chatgpt.site/#${new URLSearchParams({ registro: String(state.id), vista: 'aprender' })}`;
}
function renderIndex() {
  const info = INFO[state.index];
  for (const button of document.querySelectorAll('[data-index]')) { const selected = button.dataset.index === state.index; button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1; }
  $('index-explanation').setAttribute('aria-labelledby', `tab-${state.index}`);
  for (const [id, value] of [['index-full-name', info.name], ['index-question', info.question], ['index-reading', info.reading], ['index-limit', info.limit], ['index-formula', info.formula], ['index-formula-words', info.words]]) $(id).textContent = value;
  const differential = state.index === 'dNBR';
  $('choose-a-label').textContent = differential ? 'Referencia previa A' : 'Ventana anterior'; $('choose-b-label').textContent = differential ? 'Referencia previa B' : 'Ventana posterior';
  for (const [id, choices, selected] of [['choose-a', PRE, differential ? state.refA : state.pre], ['choose-b', differential ? PRE : POST, differential ? state.refB : state.post]]) { $(id).replaceChildren(); for (const p of choices) { const o = node('option', moment(p)); o.value = p; $(id).append(o); } $(id).value = selected; }
  updateLinks();
}
function initMap() {
  map = L.map('learning-map', { zoomAnimation: false, fadeAnimation: false, minZoom: 6, maxZoom: 20 }).setView([6.26, -75.58], 11);
  for (const [name, z] of [['learningA', 410], ['learningB', 411], ['learningBoundary', 450]]) { map.createPane(name).style.zIndex = z; map.getPane(name).style.pointerEvents = 'none'; }
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map); map.attributionControl.addAttribution('AMVA / SIATA · datos del atlas');
  map.on('move zoom resize', clip); new ResizeObserver(() => { map.invalidateSize(); clip(); }).observe($('learning-map'));
}
function clearLayers() { for (const key of ['a', 'b']) { if (layers[key]) map.removeLayer(layers[key]); layers[key] = null; } }
function clip() {
  if (!map) return;
  const box = map.getContainer().getBoundingClientRect(), edge = box.left + box.width * state.swipe / 100;
  for (const key of ['a', 'b']) { const image = layers[key]?.getElement(); if (!image) continue; const b = image.getBoundingClientRect(), cut = Math.max(0, Math.min(b.width, edge - b.left)); image.style.clipPath = key === 'a' ? `inset(0 ${b.width - cut}px 0 0)` : `inset(0 0 0 ${cut}px)`; }
  $('curtain-line').style.left = `${state.swipe}%`;
}
function fit() { if (state.detail && validBounds(state.detail.bounds)) map.fitBounds(state.detail.bounds, { padding: [55, 55], maxZoom: 18, animate: false }); }
function pair() { return state.index === 'dNBR' ? [row(state.refA), row(state.refB)] : [row(state.pre), row(state.post)]; }
function renderHero() {
  const d = state.detail, product = d?.collages?.after?.[state.index] || d?.collages?.before?.[state.index];
  $('hero-case').textContent = d ? `${d.name} · ${d.municipality} · fecha registrada ${date(d.date)}. Las imágenes muestran sus propias fechas.` : 'Cargando un registro real del atlas…';
  $('hero-image').hidden = !product?.image; $('hero-image-wait').hidden = !!product?.image;
  if (product?.image) { $('hero-image').src = product.image; $('hero-image').alt = `Lámina cartográfica original de ${state.index}, ${d.name}`; } else $('hero-image').removeAttribute('src');
  $('hero-caption').textContent = d ? `Lámina original de ${d.name} · ${INFO[state.index].name}. Los paneles grises conservan las imágenes que faltaron; los colores representan el índice, no una fotografía de color natural.` : 'Las imágenes se consultan en el catálogo original, sin sustituir ausencias por datos inventados.';
}
function renderLegend() {
  const spec = catalog?.indices.find(i => i.id === state.index), box = $('map-legend'); box.replaceChildren(); if (!spec) return;
  box.append(node('p', `Escala del atlas · ${state.index} · valores sin unidades`, 'legend-name'));
  const scale = node('div', undefined, 'legend-scale');
  if (state.index === 'dNBR') for (const color of spec.colors) { const item = node('i'); item.style.backgroundColor = color; scale.append(item); }
  else scale.style.background = `linear-gradient(to right,${spec.colors.join(',')})`;
  box.append(scale); if (state.index !== 'dNBR') { const ticks = node('div', undefined, 'legend-values'); ticks.append(node('span', fmt(spec.min, 1)), node('span', '0'), node('span', fmt(spec.max, 1))); box.append(ticks); }
  if (state.index === 'dNBR') { const categories = node('div', undefined, 'legend-categories'); const b = spec.breaks; for (let i = 0; i < spec.colors.length; i++) { const span = node('span'), swatch = node('i'); swatch.style.backgroundColor = spec.colors[i]; span.append(swatch, node('span', i === 0 ? `< ${fmt(b[0], 2)}` : i === spec.colors.length - 1 ? `≥ ${fmt(b.at(-1), 2)}` : `${fmt(b[i - 1], 2)} a < ${fmt(b[i], 2)}`)); categories.append(span); } box.append(categories, node('p', 'Los colores conservan los rangos cartográficos del atlas. No sustituyen una evaluación de severidad en campo.', 'plain-limit')); }
}
function renderComparison() {
  if (!map) return; clearLayers();
  const [a, b] = pair(), differential = state.index === 'dNBR';
  $('comparison-intro').textContent = differential ? 'Aquí cambia la referencia previa. Cada lado muestra un dNBR: revisar las dos fechas de cada par. Si la posterior coincide, la cortina permite ver cuánto influye cambiar la imagen de antes.' : `Comparación de ${INFO[state.index].name}: una ventana previa y otra del día o posterior al registro, según la selección. La ventana buscada y la fecha real no siempre coinciden.`;
  const missing = [];
  for (const [key, r, period] of [['a', a, differential ? state.refA : state.pre], ['b', b, differential ? state.refB : state.post]]) {
    $(`map-${key}-label`).textContent = `${key.toUpperCase()} · ${state.index} · ${differential ? `referencia ${Math.abs(Number(period))} días antes` : moment(period)}`;
    $(`date-${key}-name`).textContent = `${key.toUpperCase()} · ${differential ? `Referencia buscada: ${moment(period)}` : `Ventana buscada: ${moment(period)}`}`;
    $(`date-${key}`).textContent = r?.available ? differential ? `Previo ${date(r.referenceDate)}; posterior ${date(r.date)}` : date(r.date) : 'Sin imagen válida';
    $(`source-${key}`).textContent = r?.available ? `${r.sensor || 'Sensor no informado'} · ${fmt(r.stats?.resolution, 0)} m · ${fmt(r.stats?.n, 0)} centros · ${fmt(r.stats?.coverage, 1)} % con datos.` : r?.reason || 'El catálogo no incluye un producto válido para esta ventana.';
    if (ready(r)) { const image = L.imageOverlay(r.layer.url, r.layer.bounds, { pane: key === 'a' ? 'learningA' : 'learningB', opacity: 1, interactive: false, alt: `${state.index} · ${differential ? `referencia ${date(r.referenceDate)} y posterior ` : ''}${date(r.date)}` }); image.on('load', clip); image.addTo(map); layers[key] = image; } else missing.push(key.toUpperCase());
  }
  $('map-unavailable').hidden = !missing.length; $('map-unavailable').textContent = missing.length ? `Sin imagen válida en ${missing.join(' y ')}. Ese espacio no permite concluir que no hubo daño. Las cifras que faltan se conservan como «Sin dato».` : '';
  renderLegend(); renderValues(a, b); clip();
}
function renderValues(a, b) {
  const box = $('case-values'); box.replaceChildren();
  for (const [label, r] of [['A · promedio de la imagen', a], ['B · promedio de la imagen', b]]) { const item = node('div'); item.append(node('span', label), node('strong', r?.available ? fmt(r.stats?.mean) : 'Sin dato'), node('small', 'Valor de índice, no porcentaje')); box.append(item); }
  if (a?.available && b?.available && number(a.stats?.mean) !== null && number(b.stats?.mean) !== null) {
    const delta = b.stats.mean - a.stats.mean;
    $('case-reading').textContent = state.index === 'dNBR' ? `Los dNBR promedio son ${fmt(a.stats.mean)} y ${fmt(b.stats.mean)}. ${a.scene === b.scene ? 'La imagen posterior es la misma: la diferencia de referencia participa en el resultado.' : 'Las imágenes posteriores son distintas; no se debe atribuir la diferencia sólo a cambiar la referencia.'}` : `El promedio de ${state.index} ${delta < 0 ? 'es menor' : delta > 0 ? 'es mayor' : 'es igual'} en B: pasa de ${fmt(a.stats.mean)} a ${fmt(b.stats.mean)}. Es una diferencia entre las señales observadas; no un porcentaje de vegetación o agua perdida.`;
  } else $('case-reading').textContent = 'Falta una de las observaciones necesarias. El recorrido no completa esa ausencia con una cifra o una imagen de otro lugar.';
  const same = a?.available && b?.available && a.sensor === b.sensor && a.stats?.n === b.stats?.n && a.stats?.coverage === b.stats?.coverage;
  $('case-support').textContent = (same ? 'Ambas imágenes declaran el mismo sensor, número de centros y cobertura.' : 'Las imágenes pueden tener sensores, coberturas o soportes diferentes; sus promedios se interpretan por separado.') + ' La cobertura no es una precisión de 100 % ni convierte las celdas vecinas en observaciones independientes. La fecha del inventario no confirma la hora de inicio del fuego.';
  const body = $('detail-table').tBodies[0]; body.replaceChildren();
  for (const [key, label] of [['mean', 'Promedio'], ['median', 'Mediana'], ['min', 'Mínimo'], ['max', 'Máximo'], ['std', 'Desviación estándar'], ['p25', 'Percentil 25'], ['p75', 'Percentil 75'], ['n', 'Centros con datos'], ['coverage', 'Cobertura de centros (%)']]) { const tr = node('tr'); tr.append(node('td', label)); for (const r of [a, b]) tr.append(node('td', r?.available ? fmt(r.stats?.[key], key === 'n' ? 0 : key === 'coverage' ? 1 : 4) : 'Sin dato')); body.append(tr); }
}
function renderReferences() {
  const d = state.detail, rows = PRE.map(p => ({ p, r: d?.periods?.[p]?.dNBR }));
  const present = rows.filter(v => v.r?.available), posts = new Set(present.map(v => v.r.scene || v.r.date));
  $('reference-explanation').textContent = present.length ? posts.size === 1 ? `Las ${present.length} comparaciones disponibles usan la misma imagen posterior (${date(present[0].r.date)}). Lo que cambia es la referencia previa.` : 'Estas comparaciones no comparten todas la misma imagen posterior. La tabla conserva cada par; no se presenta como una prueba de posterior fija.' : 'No hay comparaciones previas válidas documentadas para esta prueba de referencia.';
  const body = $('reference-table').tBodies[0]; body.replaceChildren();
  for (const { p, r } of rows) { const tr = node('tr'); for (const value of [moment(p), r?.available ? date(r.referenceDate) : 'Sin par', r?.available ? date(r.date) : 'Sin par', r?.available ? fmt(r.stats?.mean, 4) : 'Sin dato', r?.available ? `${fmt(r.stats?.n, 0)} · ${fmt(r.stats?.coverage, 1)} %` : 'Sin dato']) tr.append(node('td', value)); body.append(tr); }
  const pre = d?.periods?.['-7']?.NBR, post = d?.periods?.['15']?.NBR, difference = d?.periods?.['15']?.dNBR, box = $('real-equation'); box.replaceChildren();
  const comparable = pre?.available && post?.available && difference?.available && pre.scene === difference.referenceScene && post.scene === difference.scene && pre.stats?.n === post.stats?.n && post.stats?.n === difference.stats?.n && pre.stats?.coverage === post.stats?.coverage && Math.abs((pre.stats.mean - post.stats.mean) - difference.stats.mean) < 1e-5;
  if (comparable) { box.append(node('span', `Ejemplo real · previo ${date(pre.date)} y posterior ${date(post.date)}`), node('strong', `${fmt(pre.stats.mean, 4)} − ${fmt(post.stats.mean, 4)} ≈ ${fmt(difference.stats.mean, 4)}`), node('p', 'NBR previo menos NBR posterior. En este par coinciden el soporte declarado y el cálculo archivado; las cifras se redondean sólo para leerlas.')); }
  else if (difference?.available) box.append(node('strong', `dNBR documentado: ${fmt(difference.stats?.mean, 4)}`), node('p', `Referencia ${date(difference.referenceDate)} y posterior ${date(difference.date)}. No se fuerza una resta de promedios cuando sus soportes no permiten comprobarla: el dNBR se calcula píxel a píxel.`));
  else box.append(node('p', 'No hay un par válido de la ventana +15 para mostrar una resta real en este registro.'));
}
function renderRelations() {
  const body = $('linked-indices').tBodies[0]; body.replaceChildren(); let falls = 0, pairs = 0;
  for (const index of IDS.filter(i => i !== 'dNBR')) { const a = row('-7', index), b = row('15', index), tr = node('tr'); tr.append(node('td', INFO[index].name)); for (const r of [a, b]) { const td = node('td', r?.available ? fmt(r.stats?.mean, 4) : 'Sin dato'); if (r?.available) td.append(node('small', `${date(r.date)} · ${fmt(r.stats?.coverage, 1)} %`)); tr.append(td); } const cell = node('td'), button = node('button', `Comparar ${index}`); button.type = 'button'; button.onclick = () => { chooseIndex(index); $('el-caso').scrollIntoView({ block: 'start' }); }; cell.append(button); tr.append(cell); body.append(tr); if (a?.available && b?.available) { pairs++; if (b.stats.mean < a.stats.mean) falls++; } }
  const box = $('linked-reading'); box.replaceChildren();
  if (pairs === 4 && falls === 4) box.append(node('p', 'En estas imágenes los cuatro promedios bajan después de la fecha registrada. La lectura conjunta es compatible con una alteración de la cobertura, pero no separa por sí sola el efecto del fuego de las demás condiciones de las imágenes.'));
  else box.append(node('p', 'No todas las lecturas disponibles tienen por qué cambiar igual. Comparar cada índice, sus fechas y su cobertura ayuda a reconocer coincidencias y diferencias, sin obligarlas a contar una misma historia.'));
  const prior = PRE.map(p => ({ p, s: row(p, 'SAVI'), w: row(p, 'NDII') })), table = $('prior-table').tBodies[0]; table.replaceChildren();
  for (const v of prior) { const tr = node('tr'); for (const value of [moment(v.p), v.s?.available ? date(v.s.date) : v.w?.available ? date(v.w.date) : 'Sin imagen', v.s?.available ? fmt(v.s.stats?.mean, 4) : 'Sin dato', v.w?.available ? fmt(v.w.stats?.mean, 4) : 'Sin dato']) tr.append(node('td', value)); table.append(tr); }
  const observations = prior.filter(v => v.s?.available), values = observations.map(v => v.s.stats.mean), distinct = new Set(observations.map(v => v.s.scene || v.s.date)).size;
  $('prior-reading').textContent = values.length < 4 ? 'Faltan imágenes para describir las cuatro ventanas previas de SAVI. No se inventa una tendencia para completar la historia.' : distinct < 4 ? `Algunas ventanas reutilizan la misma imagen. Hay ${distinct} observaciones previas diferentes; no se concluye una caída continua a partir de cuatro tomas.` : values.every((v, i) => i === 0 || v < values[i - 1]) ? 'Los cuatro promedios SAVI disponibles descienden hacia la fecha registrada. Eso plantea una pregunta sobre la cobertura previa, pero no demuestra pérdida de humedad ni capacidad para anticipar la ignición.' : `Los promedios SAVI no descienden de forma continua: empiezan en ${fmt(values[0], 4)} y terminan en ${fmt(values.at(-1), 4)}. Este caso no respalda una regla de caída continua del SAVI como anuncio del incendio.`;
}
function renderAll() { renderIndex(); renderHero(); renderComparison(); renderReferences(); renderRelations(); }
async function loadCase(id) {
  const entry = catalog.events.find(e => Number(e.id) === Number(id)); if (!entry) return;
  const request = ++revision; controller?.abort(); controller = new AbortController(); state.id = Number(entry.id); state.detail = null;
  clearLayers(); if (boundary) map.removeLayer(boundary); boundary = null; renderHero();
  $('case-title').textContent = entry.name; $('case-meta').textContent = `${entry.municipality} · FID ${String(entry.id).padStart(3, '0')} · fecha registrada ${date(entry.date)} · ${fmt(entry.areaHa, 2)} hectáreas.`;
  $('map-unavailable').hidden = false; $('map-unavailable').textContent = 'Cargando las imágenes y sus cifras reales…';
  $('case-values').replaceChildren(); $('case-reading').textContent = 'La lectura aparecerá al cargar los datos de esta ficha.'; $('case-support').textContent = '';
  for (const id of ['reference-explanation', 'prior-reading', 'date-a', 'date-b', 'source-a', 'source-b']) $(id).textContent = 'Cargando la información de este registro…';
  for (const id of ['reference-table', 'linked-indices', 'prior-table', 'detail-table']) $(id).tBodies[0].replaceChildren(); $('real-equation').replaceChildren(); $('linked-reading').replaceChildren();
  $('event-select').value = String(entry.id); updateLinks(); writeRoute();
  try { let data = cache.get(String(id)); if (!data) { const target = new URL(entry.data, document.baseURI); target.searchParams.set('v', catalog.generatedAt || '20261210'); const response = await fetch(target, { signal: controller.signal }); if (!response.ok) throw new Error('No se pudo cargar el detalle'); data = await response.json(); if (Number(data.id) !== Number(entry.id)) throw new Error('El detalle no corresponde al registro'); cache.set(String(id), data); while (cache.size > 3) cache.delete(cache.keys().next().value); } if (request !== revision) return; state.detail = data; boundary = L.geoJSON(data.geometry, { pane: 'learningBoundary', interactive: false, style: { color: '#fff5cb', weight: 2.5, fill: false } }).addTo(map); renderAll(); fit(); }
  catch (error) { if (request !== revision || error.name === 'AbortError') return; $('map-unavailable').textContent = 'No se pudo cargar este registro. La ausencia de carga no es un valor cero; se puede volver a seleccionarlo.'; say('No se pudo cargar la ficha. Las explicaciones generales siguen disponibles.'); }
}
function chooseIndex(index) { if (!IDS.includes(index)) return; state.index = index; renderIndex(); renderHero(); renderComparison(); writeRoute(); }
function bind() {
  for (const button of document.querySelectorAll('[data-index]')) { button.onclick = () => chooseIndex(button.dataset.index); button.onkeydown = event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const i = IDS.indexOf(state.index), next = event.key === 'Home' ? 0 : event.key === 'End' ? IDS.length - 1 : (i + (event.key === 'ArrowRight' ? 1 : IDS.length - 1)) % IDS.length; chooseIndex(IDS[next]); $(`tab-${IDS[next]}`).focus(); }; }
  $('event-select').onchange = () => loadCase($('event-select').value); $('curtain').oninput = event => { state.swipe = Number(event.target.value); clip(); }; $('fit-map').onclick = fit;
  for (const side of ['a', 'b']) $(`choose-${side}`).onchange = () => { const value = $(`choose-${side}`).value; if (state.index === 'dNBR') state[side === 'a' ? 'refA' : 'refB'] = value; else state[side === 'a' ? 'pre' : 'post'] = value; renderComparison(); writeRoute(); };
  for (const a of document.querySelectorAll('a[href^="#"]')) a.addEventListener('click', event => { const id = a.getAttribute('href').slice(1), target = $(id); if (target) { event.preventDefault(); writeRoute(id); target.scrollIntoView({ block: 'start' }); } });
  const answers = { water: { correct: 'signal', text: 'El índice aporta una señal relacionada con la cobertura. No permite convertir directamente su descenso en un porcentaje de agua perdida.' }, reference: { correct: 'yes', text: 'La referencia previa participa en la resta. Cambiarla puede cambiar el dNBR, aun manteniendo fija la imagen posterior.' }, missing: { correct: 'unknown', text: 'Sin imagen válida no se puede juzgar esa parte con este producto. No equivale a cero ni a ausencia de daño.' } };
  $('self-check').onchange = event => { const answer = answers[event.target.name]; if (answer) $(`answer-${event.target.name}`).textContent = `${event.target.value === answer.correct ? 'Esa es la idea. ' : 'Conviene ajustar esa lectura. '}${answer.text}`; };
  window.addEventListener('hashchange', () => { const old = state.id; route(); if (state.id !== old) loadCase(state.id); else { renderIndex(); renderHero(); renderComparison(); updateLinks(); } });
}
async function start() {
  route(); renderIndex(); writeRoute();
  try { const response = await fetch('data/catalog.json?v=20261210-optico', { cache: 'no-store' }); if (!response.ok) throw new Error('Catálogo no disponible'); catalog = await response.json(); if (!Array.isArray(catalog.events) || !window.L) throw new Error('No están disponibles el catálogo y el mapa local'); route(); if (!catalog.events.some(e => Number(e.id) === state.id)) state.id = Number(catalog.events[0]?.id); for (const e of catalog.events) { const o = node('option', `${String(e.id).padStart(3, '0')} · ${e.name} · ${e.date.slice(0, 4)}`); o.value = String(e.id); $('event-select').append(o); } initMap(); bind(); $('catalog-source').textContent = `Catálogo del atlas: ${date(catalog.generatedAt)}. Fuente: ${catalog.source}.`; await loadCase(state.id); const hash = location.hash.slice(1), chapter = $(hash) ? hash : new URLSearchParams(hash).get('capitulo'); if (chapter && $(chapter)) $(chapter).scrollIntoView({ block: 'start' }); }
  catch { $('case-title').textContent = 'El catálogo no se pudo abrir'; $('case-meta').textContent = 'Las explicaciones se conservan, pero no se muestran cifras de ejemplo inventadas. Recargar la página permite reintentar.'; say('No se pudieron cargar los datos del atlas.'); }
}
start();
