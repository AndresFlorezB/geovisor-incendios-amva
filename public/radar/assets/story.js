/* Relato de lectura: las cifras y las imágenes se consultan en el mismo catálogo. */
const el = id => document.getElementById(id);
const numeric = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
const format = (value, digits = 2) => numeric(value) === null ? 'Sin dato' : new Intl.NumberFormat('es-CO', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(Number(value));
const dateLabel = value => /^\d{4}-\d{2}-\d{2}/.test(String(value || '')) ? String(value).includes('T') && Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value)) : String(value).slice(0, 10).split('-').reverse().join('/') : 'Sin fecha';
let context = { event: null, catalog: null }, savedScroll = 0, learningWasOpen = false, presentation = false;
const chapters = ['mirada', 'variables', 'ejemplo', 'orbitas', 'cifras', 'alcance'];

function appendText(parent, tag, value, className) {
  const node = document.createElement(tag); node.textContent = value;
  if (className) node.className = className;
  parent.append(node); return node;
}
function updateCitizenLinks(event = null) {
  const params = new URLSearchParams(location.hash.slice(1));
  const fid = params.get('registro') || event?.id || context.event?.id;
  for (const link of document.querySelectorAll('[data-portal-home]')) {
    const target = new URL('../inicio.html', document.baseURI);
    if (fid !== null && fid !== undefined) target.hash = new URLSearchParams({ incendio: String(fid) });
    link.href = target.href;
  }
  const learn = el('story-optical-learning-link');
  if (learn) {
    const target = new URL('../aprender-optico.html', document.baseURI);
    if (fid !== null && fid !== undefined) target.hash = new URLSearchParams({ incendio: String(fid) });
    learn.href = target.href;
  }
}
function setRadarConcept(value, focus = false) {
  const concept = value === 'numeros' ? 'numeros' : 'canales';
  for (const name of ['canales', 'numeros']) el(`lesson-${name}`).hidden = concept !== name;
  for (const button of document.querySelectorAll('.lesson-tabs [data-radar-concept]')) button.setAttribute('aria-pressed', String(button.dataset.radarConcept === concept));
  if (focus) {
    const target = el(`lesson-${concept}`); target.tabIndex = -1; target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }
}
function selectPolarization(channel) {
  const vh = channel === 'VH';
  el('pol-return-v').toggleAttribute('hidden', vh); el('pol-return-h').toggleAttribute('hidden', !vh);
  el('pol-receive-label').textContent = vh ? 'horizontal · H' : 'vertical · V';
  el('pol-lesson-reading').textContent = vh ? 'En VH también se envía vertical. Se mide la parte del regreso orientada en horizontal.' : 'En VV se envía vertical y se mide la parte que vuelve en vertical.';
  el('pol-channel-use').textContent = vh ? 'VH es sensible a cómo la estructura de la vegetación dispersa la señal, con influencia también del suelo, el agua y la forma de observar.' : 'VV ayuda a observar la respuesta de la superficie: la rugosidad, la humedad y la vegetación pueden modificarla.';
  for (const button of document.querySelectorAll('[data-polarization]')) button.setAttribute('aria-pressed', String(button.dataset.polarization === (vh ? 'VH' : 'VV')));
}
function updateDecibelExample() {
  const value = Math.max(-30, Math.min(-5, Number(el('db-value').value))), ratio = 10 ** ((value + 20) / 10);
  const maximumRatio = 10 ** (15 / 10), digits = Math.abs(ratio - Math.round(ratio)) < 1e-9 ? 0 : ratio < 1 ? 2 : 1;
  el('db-current').textContent = `${format(value, 0)} dB`;
  el('db-comparison-label').textContent = `Comparación: ${format(value, 0)} dB`;
  el('db-reference-bar').style.width = `${100 / maximumRatio}%`;
  el('db-comparison-bar').style.width = `${100 * ratio / maximumRatio}%`;
  el('db-relative-power').textContent = `${format(ratio, digits)} ${ratio === 1 ? 'parte' : 'partes'}`;
  const relation = value === -20 ? 'la misma potencia' : value === -23 ? 'aproximadamente la mitad de la potencia' : `${format(ratio, digits)} veces la potencia`;
  el('db-reading').textContent = `${format(value, 0)} dB representa ${relation} de −20 dB. La comparación describe señal devuelta; no dice cuánta vegetación o agua hay.`;
  el('db-value').setAttribute('aria-valuetext', `${format(value, 0)} decibelios; ${format(ratio, digits)} veces la potencia de la referencia`);
}
function updateMedianExample(large) {
  const samples = [2, 3, 4, 5, large ? 400 : 40], mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  el('median-outlier').textContent = String(samples[4]);
  el('median-reading').textContent = `El valor del centro ${large ? 'sigue siendo' : 'es'} 4. El promedio ${large ? 'sube a' : 'es'} ${format(mean, 1)}.`;
  el('median-toggle').setAttribute('aria-pressed', String(large));
  el('median-toggle').textContent = large ? 'Volver al ejemplo inicial' : 'Hacer más alto el último valor';
}
function selectSensorLesson(value) {
  const messages = {
    optico: ['Lo que cuenta la luz', 'Las imágenes ópticas registran luz reflejada. Sus índices ayudan a describir el verdor y otras características de la cobertura, según las bandas utilizadas.'],
    radar: ['Lo que cuenta el regreso de la señal', 'El radar envía microondas y mide su regreso. Esa respuesta cambia con la estructura, el agua, la rugosidad y la forma de mirar el terreno.'],
    juntos: ['Dos pistas para investigar', 'Al mirar ambas observaciones tenemos pistas distintas del mismo lugar. Revisamos sus fechas y su parte visible, y contrastamos con la lluvia y lo observado en campo antes de explicar una causa.']
  };
  const selected = messages[value] ? value : 'optico';
  el('sensor-lesson-title').textContent = messages[selected][0]; el('sensor-lesson-copy').textContent = messages[selected][1];
  el('sensor-optical-symbol').style.opacity = selected === 'radar' ? '.3' : '1';
  el('sensor-radar-symbol').style.opacity = selected === 'optico' ? '.3' : '1';
  for (const button of document.querySelectorAll('[data-sensor-lesson]')) button.setAttribute('aria-pressed', String(button.dataset.sensorLesson === selected));
}
function layerInterval(layer) {
  if (layer?.startDate && layer?.endDate) return `${dateLabel(layer.startDate)} a ${dateLabel(layer.endDate)}`;
  return layer?.date ? dateLabel(layer.date) : 'Fechas no informadas';
}
function setTerrainBackground(id, layer, otherLayer = null) {
  const image = el(id), context = window.RADAR_EXPLORER?.terrainForLayer(layer);
  const other = otherLayer ? window.RADAR_EXPLORER?.terrainForLayer(otherLayer) : context;
  const visible = !!context && !!other && context.url === other.url;
  image.hidden = !visible;
  if (visible) image.src = context.url; else image.removeAttribute('src');
  return visible;
}
function drawRasterBoundary(svg, layer, geometry) {
  svg.replaceChildren(); svg.setAttribute('hidden', '');
  const grid = layer?.valueGrid, projection = window.L?.CRS?.EPSG3857;
  if (!projection || !geometry || grid?.crs !== 'EPSG:3857' || !Array.isArray(grid.transform) || grid.transform.length !== 6 || !grid.width || !grid.height) return false;
  const [a, b, c, d, e, f] = grid.transform.map(Number), determinant = a * e - b * d;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) return false;
  function rings(object) {
    if (object.type === 'Feature') return rings(object.geometry);
    if (object.type === 'Polygon') return object.coordinates;
    if (object.type === 'MultiPolygon') return object.coordinates.flat();
    if (object.type === 'GeometryCollection') return object.geometries.flatMap(rings);
    return [];
  }
  const paths = rings(geometry).map(ring => ring.map((point, i) => {
    const projected = projection.project(window.L.latLng(point[1], point[0])), dx = projected.x - c, dy = projected.y - f;
    const x = (e * dx - b * dy) / determinant, y = (-d * dx + a * dy) / determinant;
    return `${i ? 'L' : 'M'}${x.toFixed(4)} ${y.toFixed(4)}`;
  }).join(' ') + ' Z').join(' ');
  if (!paths) return false;
  svg.setAttribute('viewBox', `0 0 ${grid.width} ${grid.height}`); svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  for (const [stroke, width] of [['#0d3010', 5], ['#fffac3', 2.5]]) svg.append(svgElement('path', { d: paths, fill: 'none', stroke, 'stroke-width': width, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
  svg.removeAttribute('hidden'); return true;
}
function navigate(view, chapter = null) {
  const params = new URLSearchParams(location.hash.slice(1));
  params.set('vista', view);
  const current = window.RADAR_EXPLORER?.getEvent();
  if (current) params.set('registro', current.id);
  if (chapter) params.set('capitulo', chapter); else params.delete('capitulo');
  const hash = `#${params}`;
  if (location.hash === hash) applyRoute(); else location.hash = hash;
}
function applyRoute() {
  const params = new URLSearchParams(location.hash.slice(1)), learning = params.get('vista') === 'aprender';
  if (learning && !learningWasOpen) savedScroll = window.scrollY;
  el('workspace').hidden = learning; el('learning-view').hidden = !learning;
  document.querySelector('.skip').href = learning ? '#learning-title' : '#workspace';
  el('learn-link').toggleAttribute('aria-current', learning); el('explore-link').toggleAttribute('aria-current', !learning);
  if (learning) el('learn-link').setAttribute('aria-current', 'page'); else el('explore-link').setAttribute('aria-current', 'page');
  document.body.classList.toggle('is-learning', learning);
  const chapter = chapters.includes(params.get('capitulo')) ? params.get('capitulo') : 'mirada';
  updateCitizenLinks(context.event);
  document.body.classList.toggle('is-presenting-story', learning && presentation);
  for (const section of document.querySelectorAll('[data-story-chapter]')) section.hidden = learning && presentation && section.dataset.storyChapter !== chapter;
  el('story-presentation-controls').hidden = !learning || !presentation;
  const position = chapters.indexOf(chapter);
  el('story-previous').disabled = position === 0; el('story-next').disabled = position === chapters.length - 1;
  el('story-position').textContent = `${position + 1} de ${chapters.length} · ${document.querySelector(`[data-chapter="${chapter}"]`)?.textContent || ''}`;
  for (const link of document.querySelectorAll('[data-chapter]')) {
    if (link.dataset.chapter === chapter) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current');
  }
  requestAnimationFrame(() => {
    if (learning) {
      const target = el(`relato-${chapter}`); target?.scrollIntoView({ block: 'start' });
      const heading = target?.querySelector('h1,h2'); if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    } else {
      window.RADAR_EXPLORER?.refreshMap();
      if (learningWasOpen) { window.scrollTo({ top: savedScroll }); el('explain-current')?.focus({ preventScroll: true }); }
    }
    learningWasOpen = learning;
  });
}
function valueStrip(event) {
  const root = el('story-case-values'); root.replaceChildren();
  const scope = window.RADAR_EXPLORER?.getStatsScope() === 'full' && event.metrics?.pre?.siteFull ? 'siteFull' : 'site';
  const pre = event.metrics?.pre?.[scope]?.mean, post = event.metrics?.post?.[scope]?.mean, change = event.metrics?.change?.[scope]?.mean;
  for (const [title, value, unit] of [['Antes · canal VH', pre, 'dB'], ['Después · canal VH', post, 'dB'], ['Cambio del eco', change, 'dB']]) {
    const item = document.createElement('div'); appendText(item, 'span', title); appendText(item, 'strong', numeric(value) === null ? 'Sin dato' : `${format(value, 1)} ${unit}`); root.append(item);
  }
}
function renderCase(event, catalog) {
  updateCitizenLinks(event);
  el('story-case-name').textContent = event.name || `Registro ${event.id}`;
  el('story-case-meta').textContent = `${event.municipality || 'Municipio no informado'} · FID ${String(event.id).padStart(3, '0')} · fecha del inventario ${dateLabel(event.date)} · ${format(event.areaHa)} hectáreas registradas.`;
  el('story-case-status').textContent = (window.RADAR_EXPLORER?.explainEvent(event) || 'Consultar el soporte y las condiciones documentadas de este resultado.') + (window.RADAR_EXPLORER?.expandedComparisonActive() ? ' Este recorrido muestra el producto conservador; la cobertura adicional experimental se consulta por separado en el mapa.' : '');
  el('story-example-129').hidden = !catalog.events?.some(e => String(e.id) === '129') || String(event.id) === '129';
  const api = window.RADAR_EXPLORER;
  const hero = api?.renderedLayer('change') || event.layers?.change;
  const heroReady = !!hero?.url && hero.available !== false;
  const heroTerrain = setTerrainBackground('story-hero-terrain', heroReady ? hero : null);
  el('story-hero-image').hidden = !heroReady; el('story-hero-schematic').toggleAttribute('hidden', heroReady);
  if (heroReady) el('story-hero-image').src = hero.url; else el('story-hero-image').removeAttribute('src');
  el('story-hero-label').textContent = heroReady ? `${event.name || event.id} · imagen radar real` : `${event.name || event.id} · sin imagen apta`;
  const heroBoundary = heroReady && drawRasterBoundary(el('story-hero-boundary'), hero, event.geometry);
  if (!heroReady) el('story-hero-boundary').setAttribute('hidden', '');
  el('story-hero-caption').textContent = heroReady ? `Cambio VH · ${layerInterval(hero)}. El color representa el cambio del eco. ${heroBoundary ? 'El contorno claro delimita el área registrada; la imagen también incluye su entorno.' : 'La imagen incluye el área y su entorno; consultar el contorno exacto en el mapa.'}${heroTerrain ? ' Fondo de relieve: las zonas grises no son medidas SAR.' : ''}` : 'Se conserva el motivo de la ausencia. El dibujo es sólo un esquema para explicar cómo observa el satélite.';
  const legend = hero?.legend;
  el('story-hero-legend').hidden = !heroReady || !legend?.colors?.length || numeric(legend.min) === null || numeric(legend.max) === null;
  if (heroReady && legend?.colors?.length) {
    el('story-hero-gradient').style.background = `linear-gradient(to right,${legend.colors.join(',')})`;
    el('story-hero-min').textContent = format(legend.min, 1); el('story-hero-max').textContent = format(legend.max, 1);
    el('story-hero-zero').hidden = !(Number(legend.min) < 0 && Number(legend.max) > 0);
    if (!el('story-hero-zero').hidden) el('story-hero-zero').style.left = `${100 * (0 - Number(legend.min)) / (Number(legend.max) - Number(legend.min))}%`;
  }
  const years = [...new Set((catalog.events || []).map(e => String(e.date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort();
  const period = years.length > 1 ? `${years[0]}–${years.at(-1)}` : years[0] || 'Fechas por consultar';
  const readyCount = (catalog.events || []).filter(e => e.sarStatus === 'available' || ['processed', 'partial'].includes(e.status) && Object.values(e.layers || {}).some(l => l?.url && l.available !== false)).length;
  el('story-catalog-summary').textContent = `${catalog.events?.length || 0} registros · ${period} · ${readyCount} con productos incorporados`;
  const pre = api?.renderedLayer('pre') || event.layers?.pre, post = api?.renderedLayer('post') || event.layers?.post;
  const ready = [pre, post].every(l => l?.url && l.available !== false);
  el('story-real-comparison').hidden = !ready; el('story-no-images').hidden = ready;
  if (ready) {
    const terrain = setTerrainBackground('story-case-terrain', pre, post);
    el('story-before').src = pre.url; el('story-after').src = post.url;
    const curtain = Number(el('story-swipe').value);
    el('story-before').style.clipPath = `inset(0 ${100 - curtain}% 0 0)`;
    el('story-after-clip').style.clipPath = `inset(0 0 0 ${curtain}%)`;
    const outlined = drawRasterBoundary(el('story-case-boundary'), pre, event.geometry);
    const grid = pre.valueGrid, width = numeric(grid?.width), height = numeric(grid?.height);
    el('story-curtain').style.aspectRatio = width && height ? `${width} / ${height}` : '1.45';
    el('story-before-date').textContent = `Antes · resumen de ${format(pre.sceneCount, 0)} tomas · ${layerInterval(pre)}`;
    el('story-after-date').textContent = `Después · resumen de ${format(post.sceneCount, 0)} tomas · ${layerInterval(post)}`;
    const a = pre.legend, b = post.legend;
    const same = a && b && numeric(a.min) === numeric(b.min) && numeric(a.max) === numeric(b.max);
    el('story-image-reading').textContent = (same ? `Imágenes reales del catálogo, sobre la misma geometría. Escala VH compartida: ${format(a.min, 1)} a ${format(a.max, 1)} dB.` : 'Imágenes reales del catálogo. Las escalas se deben consultar por separado en las leyendas del mapa; un mismo color no garantiza el mismo valor.') + (outlined ? ' El contorno claro delimita el área registrada. Fuera de él aparece el entorno, no una extensión del incendio.' : ' La imagen incluye el entorno; consultar el contorno exacto en el mapa.') + (terrain ? ' El gris es un fondo de relieve, sin medidas SAR; no completa las zonas que faltan.' : ' Los espacios transparentes no aportan datos.');
  } else {
    el('story-before').removeAttribute('src'); el('story-after').removeAttribute('src');
    setTerrainBackground('story-case-terrain', null);
    el('story-case-boundary').setAttribute('hidden', '');
    el('story-no-images').textContent = `${window.RADAR_EXPLORER?.explainEvent(event) || 'No hay dos composiciones aptas para esta selección.'} La ausencia se conserva y no se sustituye por una imagen de otro registro.`;
  }
  const reading = el('story-case-reading'); reading.replaceChildren();
  const scope = window.RADAR_EXPLORER?.getStatsScope() === 'full' && event.metrics?.pre?.siteFull ? 'siteFull' : 'site';
  const meanPre = numeric(event.metrics?.pre?.[scope]?.mean), meanPost = numeric(event.metrics?.post?.[scope]?.mean), change = numeric(event.metrics?.change?.[scope]?.mean), summary = event.metrics?.summary;
  if (meanPre !== null && meanPost !== null && change !== null) {
    appendText(reading, 'h3', Math.round(change * 10) === 0 ? 'El promedio cambió poco a la escala mostrada.' : change < 0 ? 'Después, el eco fue más débil.' : 'Después, el eco fue más fuerte.');
    appendText(reading, 'p', `La señal media del canal VH pasó de ${format(meanPre, 1)} a ${format(meanPost, 1)} dB. Ese cambio es una pista: su causa se interpreta con otras observaciones, no sólo con el color.`);
  } else appendText(reading, 'p', 'Esta selección no incluye todos los estadísticos necesarios para construir una lectura de antes y después. El motivo de calidad tiene prioridad sobre cualquier interpretación visual.');
  const support = scope === 'siteFull' ? event.metrics?.pre?.siteFull : event.metrics?.pre?.site;
  if (numeric(support?.coveragePct) !== null) appendText(reading, 'p', `La lectura utiliza el ${format(support.coveragePct, 1)} % de los cuadros del mapa cuyo centro cae dentro del área registrada. ${Number(support.coveragePct) < 99.5 ? 'La parte sin datos no se puede juzgar con este producto.' : 'La cobertura no elimina las demás fuentes de incertidumbre.'}`, 'citizen-support');
  const pairedSite = numeric(event.metrics?.change?.site?.mean), pairedControl = numeric(event.metrics?.change?.control?.mean);
  const detail = document.createElement('details'); detail.className = 'story-technical'; appendText(detail, 'summary', 'Ver el soporte exacto y el contexto óptico'); reading.append(detail);
  if (pairedSite !== null && pairedControl !== null && pairedSite * pairedControl > 0) appendText(detail, 'p', `En la parte que admite vecinos comparables, el eco ${pairedSite < 0 ? 'bajó' : 'subió'} tanto en el área como alrededor. El cambio de sus vecinos fue ${format(pairedControl, 3)} dB: la variación no aparece sólo dentro del registro. Esto debe considerarse antes de atribuirle una causa.`);
  if (meanPre !== null && meanPost !== null && change !== null) appendText(detail, 'p', `Ámbito de estas cifras: ${scope === 'siteFull' ? 'centros del polígono con soporte radar, sin exigir un control emparejado' : 'parejas fijas con control'}. Promedios VH: previo ${format(meanPre, 3)} dB, posterior ${format(meanPost, 3)} dB; cambio ${format(change, 3)} dB. Los dB son una escala de la señal, no un porcentaje de agua o de vegetación.`);
  if (summary && numeric(summary.nPairs) > 0) {
    appendText(detail, 'p', `${scope === 'siteFull' ? 'Por separado, el contraste con vecinos utiliza' : 'Estos estadísticos utilizan'} ${format(summary.nPairs, 0)} parejas fijas de celdas con control. Las parejas representan el ${format(summary.coveragePct, 1)} % de los centros de celda del polígono; no el conjunto completo de su superficie. ${summary.supportVeryInsufficient ? 'El soporte emparejado es muy insuficiente: su contraste se conserva como diagnóstico y no permite una inferencia sobre todo el registro.' : 'La lectura del contraste se limita a esa fracción admitida.'}`);
  } else if (event.mapRecovery || event.orbitOptions) {
    appendText(detail, 'p', 'La cobertura radar y el soporte con un control emparejado son resultados diferentes. Una órbita puede aportar imágenes válidas aunque no exista un contraste con vecinos; no se asigna un control ficticio para completar la ficha.');
  }
  const optical = event.opticalContext;
  if (optical?.available && numeric(optical.dnbr) !== null) {
    appendText(detail, 'p', `El contexto óptico documenta dNBR ${format(optical.dnbr, 3)}, con referencia del ${dateLabel(optical.referenceDate)} y observación del ${dateLabel(optical.observationDate)}. Ese índice compara la respuesta de bandas ópticas antes y después. Sus fechas y resolución son propias: no se restan sus píxeles con VH ni se consideran una validación de campo del radar.`);
  }
  valueStrip(event); renderOrbitContext(event); renderSeries(event); renderEquation(event);
  el('story-catalog-date').textContent = catalog.generatedAt ? `Catálogo consultado: ${dateLabel(catalog.generatedAt)}` : '';
}
function renderOrbitContext(event) {
  const box = el('story-orbit-context'); box.replaceChildren();
  const count = Array.isArray(event.orbitOptions) ? event.orbitOptions.length : event.quality?.relativeOrbit !== undefined ? 1 : 0;
  appendText(box, 'h3', `En ${event.name || 'este registro'}`);
  appendText(box, 'p', count ? `Se documentaron ${count} ${count === 1 ? 'mirada del satélite' : 'miradas del satélite'}. Cada una conserva sus propias fechas y su propia comparación.` : 'No se ha incorporado una mirada alternativa apta. El recorrido no supone que exista una imagen para cubrir el hueco.');
  const r = event.mapRecovery;
  if (r?.available) {
    const detail = document.createElement('details'); detail.className = 'story-technical'; appendText(detail, 'summary', 'Ver qué parte se pudo observar y cómo se cuenta');
    appendText(detail, 'p', `Al aplicar el filtro anterior a estas mismas tomas, la cobertura es ${format(r.legacyCoveragePct, 1)} %. Con el cribado geométrico y las miradas complementarias, es ${format(r.coveragePct, 1)} %. Puede mejorar o mantenerse: disponer de otra mirada no garantiza ganar superficie.`);
    const disagreement = r.disagreement;
    if (numeric(disagreement?.overlapCenters) > 0 && numeric(disagreement.oppositeSignsPct) !== null) appendText(detail, 'p', `${format(disagreement.oppositeSignsPct, 1)} % de los ${format(disagreement.overlapCenters, 0)} centros que comparten varias miradas tienen respuestas opuestas: una muestra subida de VH y otra bajada. Las miradas no coinciden en parte del lugar; sumar cobertura no elimina esta incertidumbre.`);
    appendText(detail, 'p', `La cifra del filtro anterior es una comparación de criterios sobre las mismas tomas históricas, no la cobertura del visor publicado antes de esta actualización. Los centros que se incorporan con el nuevo criterio representan ${format(r.recoveredCoveragePct, 1)} puntos porcentuales del total. No es necesariamente la diferencia neta de coberturas, porque también puede haber centros que se descarten. Los porcentajes cuentan centros de celda; no son superficies geométricas exactas. ${r.definition || ''}`);
    appendText(detail, 'p', r.note || 'El mapa recuperado es un complemento de cambios por órbita. No equivale al contraste con control ni a una única serie de intensidad.'); box.append(detail);
  } else appendText(box, 'p', 'No hay un producto de recuperación multiórbita incluido para este registro. No se muestra una ganancia de cobertura supuesta.');
}
function svgElement(tag, attributes = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}
function renderSeries(event) {
  const box = el('story-series-figure'); box.replaceChildren();
  const full = window.RADAR_EXPLORER?.getStatsScope() === 'full' && event.metrics?.pre?.siteFull;
  const rows = (Array.isArray(event.series) ? event.series : []).map(r => full ? { ...r, vhSiteDb: r.vhSiteFullDb, vhControlDb: null } : r).filter(r => /^\d{4}-\d{2}-\d{2}/.test(String(r.date || '')) && numeric(r.vhSiteDb) !== null).sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) { appendText(box, 'p', 'Sin observaciones VH incorporadas para esta geometría.'); return; }
  const values = rows.flatMap(r => [numeric(r.vhSiteDb), numeric(r.vhControlDb)]).filter(v => v !== null), lo = Math.floor(Math.min(...values) - 1), hi = Math.ceil(Math.max(...values) + 1);
  const time = s => Date.parse(`${String(s).slice(0, 10)}T12:00:00Z`), start = time(rows[0].date), span = Math.max(86400000, time(rows.at(-1).date) - start);
  const x = s => 58 + 420 * (time(s) - start) / span, y = v => 185 - 145 * (v - lo) / (hi - lo || 1);
  const svg = svgElement('svg', { viewBox: '0 0 520 245', role: 'img' });
  const title = svgElement('title'); title.textContent = `Observaciones VH reales de ${event.name || event.id}; ${rows.length} fechas. La tabla del mapa conserva todos los valores.`; svg.append(title);
  for (let i = 0; i < 3; i++) {
    const value = lo + (hi - lo) * i / 2;
    svg.append(svgElement('line', { x1: 58, x2: 478, y1: y(value), y2: y(value), stroke: '#d8d8d8' }));
    const text = svgElement('text', { x: 49, y: y(value) + 5, 'text-anchor': 'end' }); text.textContent = format(value, 1); svg.append(text);
  }
  const registered = time(event.date);
  if (registered >= start && registered <= start + span) svg.append(svgElement('line', { x1: x(event.date), x2: x(event.date), y1: 28, y2: 190, stroke: '#bc7f2f', 'stroke-dasharray': '4 4' }));
  for (const [key, color] of [['vhSiteDb', '#24812c'], ['vhControlDb', '#166e97']]) {
    let previous = null;
    for (const row of rows) {
      const value = numeric(row[key]); if (value === null) { previous = null; continue; }
      if (previous && time(row.date) - time(previous.date) <= (context.catalog?.chartMaxGapDays || 30) * 86400000) svg.append(svgElement('line', { x1: x(previous.date), x2: x(row.date), y1: y(previous[key]), y2: y(value), stroke: color, 'stroke-width': 2 }));
      const dot = svgElement('circle', { cx: x(row.date), cy: y(value), r: 4, fill: color });
      const label = svgElement('title'); label.textContent = `${dateLabel(row.date)} · ${key === 'vhSiteDb' ? 'Área' : 'Control'}: ${format(value, 3)} dB`; dot.append(label); svg.append(dot); previous = row;
    }
  }
  for (const [value, left] of [[rows[0].date, true], [rows.at(-1).date, false]]) {
    const text = svgElement('text', { x: left ? 58 : 478, y: 218, 'text-anchor': left ? 'start' : 'end' }); text.textContent = dateLabel(value); svg.append(text);
  }
  box.append(svg); appendText(box, 'p', full ? 'Verde: centros del polígono con soporte radar. El control emparejado se consulta por separado en el mapa. La línea vertical indica la fecha del inventario; las conexiones entre puntos sólo orientan la lectura.' : 'Verde: área registrada en parejas fijas. Turquesa: control, cuando existe. La línea vertical indica la fecha del inventario. Las conexiones entre puntos sólo orientan la lectura.');
}
function renderEquation(event) {
  const box = el('story-change-equation'); box.replaceChildren();
  const delta = numeric(event.metrics?.change?.site?.mean), control = numeric(event.metrics?.change?.control?.mean), adjusted = numeric(event.metrics?.summary?.didMeanDb);
  if ([delta, control, adjusted].every(n => n !== null)) {
    appendText(box, 'span', 'CONTRASTE DOCUMENTADO EN ESTE SOPORTE', 'eyebrow');
    appendText(box, 'strong', `${format(delta, 3)} − (${format(control, 3)}) = ${format(adjusted, 3)} dB`, 'story-equation');
    appendText(box, 'p', 'Cambio medio del área, menos cambio medio de sus vecinos emparejados. El resultado conserva las unidades dB. No es una probabilidad ni una prueba causal.');
    const ci = event.metrics.summary.ci95;
    if (Array.isArray(ci) && ci.length === 2 && ci.every(v => numeric(v) !== null)) appendText(box, 'p', `Intervalo aproximado: ${format(ci[0], 3)} a ${format(ci[1], 3)} dB, con ${format(event.metrics.summary.nBlocks, 0)} bloques. Su alcance se limita al procedimiento de remuestreo documentado.`);
    else appendText(box, 'p', 'No se incorpora un intervalo aproximado para esta selección. No se interpreta la ausencia del intervalo como incertidumbre cero.');
  } else appendText(box, 'p', 'No hay un contraste emparejado completo en esta selección. Se pueden consultar los cambios radar disponibles, pero no atribuirles una diferencia frente a un control que no existe.');
}
function refresh(detail = {}) {
  context.event = detail.event || window.RADAR_EXPLORER?.getEvent();
  context.catalog = detail.catalog || window.RADAR_EXPLORER?.getCatalog();
  if (context.event && context.catalog) renderCase(context.event, context.catalog);
}
function setPresentation(value) {
  presentation = value; el('story-present').setAttribute('aria-pressed', String(value));
  el('story-present').textContent = value ? 'Salir de presentación' : 'Presentar el recorrido';
  el('story-present-nav').setAttribute('aria-pressed', String(value)); el('story-present-nav').textContent = value ? 'Salir' : 'Presentar'; applyRoute();
}
function stepChapter(direction) {
  const current = new URLSearchParams(location.hash.slice(1)).get('capitulo') || 'mirada';
  const next = Math.max(0, Math.min(chapters.length - 1, chapters.indexOf(current) + direction)); navigate('aprender', chapters[next]);
}
el('begin-story').addEventListener('click', () => navigate('aprender', 'variables'));
el('story-present').addEventListener('click', () => setPresentation(!presentation));
el('story-present-nav').addEventListener('click', () => setPresentation(!presentation));
el('story-exit-presentation').addEventListener('click', () => setPresentation(false));
el('story-previous').addEventListener('click', () => stepChapter(-1)); el('story-next').addEventListener('click', () => stepChapter(1));
document.addEventListener('keydown', event => {
  if (!presentation || el('learning-view').hidden || document.querySelector('dialog[open]') || event.target.closest('input,select,textarea,summary')) return;
  if (['ArrowRight', 'PageDown'].includes(event.key)) { event.preventDefault(); stepChapter(1); }
  else if (['ArrowLeft', 'PageUp'].includes(event.key)) { event.preventDefault(); stepChapter(-1); }
  else if (event.key === 'Escape') { event.preventDefault(); setPresentation(false); }
});
el('learn-link').addEventListener('click', e => { e.preventDefault(); navigate('aprender'); });
el('explore-link').addEventListener('click', e => { e.preventDefault(); navigate('explorar'); });
el('explain-current').addEventListener('click', () => navigate('aprender', 'ejemplo'));
for (const link of document.querySelectorAll('[data-chapter]')) link.addEventListener('click', e => { e.preventDefault(); navigate('aprender', link.dataset.chapter); });
for (const button of document.querySelectorAll('[data-return-map]')) button.addEventListener('click', () => navigate('explorar'));
el('story-example-129').addEventListener('click', async () => { await window.RADAR_EXPLORER?.select('129'); navigate('aprender', 'ejemplo'); });
el('story-go-series').addEventListener('click', async () => { if (context.event) await window.RADAR_EXPLORER?.select(context.event.id, { orbitId: context.event.selectedOrbitId, tab: 'series' }); navigate('explorar'); requestAnimationFrame(() => el('series-tab').focus()); });
el('story-go-orbits').addEventListener('click', () => { navigate('explorar'); document.querySelector('.orbit-details').open = true; requestAnimationFrame(() => el('orbit-title').scrollIntoView({ block: 'start' })); });
el('story-swipe').addEventListener('input', e => { const value = Number(e.target.value); el('story-before').style.clipPath = `inset(0 ${100 - value}% 0 0)`; el('story-after-clip').style.clipPath = `inset(0 0 0 ${value}%)`; el('story-curtain-line').style.left = `${value}%`; });
for (const button of document.querySelectorAll('[data-radar-concept]')) button.addEventListener('click', () => setRadarConcept(button.dataset.radarConcept, true));
for (const button of document.querySelectorAll('[data-polarization]')) button.addEventListener('click', () => selectPolarization(button.dataset.polarization));
el('db-value').addEventListener('input', updateDecibelExample);
for (const button of document.querySelectorAll('[data-db-preset]')) button.addEventListener('click', () => { el('db-value').value = button.dataset.dbPreset; updateDecibelExample(); });
for (const button of document.querySelectorAll('[data-radar-answer]')) button.addEventListener('click', () => {
  const answer = el('radar-check-answer'); answer.hidden = false;
  answer.textContent = button.dataset.radarAnswer === 'senal' ? 'Eso sí describe el número: volvió aproximadamente la mitad de potencia. La cantidad de vegetación perdida requiere otras evidencias.' : 'El radar no mide esa cantidad de vegetación directamente. Una bajada de unos 3 dB describe aproximadamente la mitad de potencia devuelta; la causa se revisa con otras observaciones.';
});
el('median-toggle').addEventListener('click', () => updateMedianExample(el('median-toggle').getAttribute('aria-pressed') !== 'true'));
for (const button of document.querySelectorAll('[data-sensor-lesson]')) button.addEventListener('click', () => selectSensorLesson(button.dataset.sensorLesson));
el('help-start-lesson').addEventListener('click', () => { el('help-dialog').close(); navigate('aprender', 'variables'); });
window.addEventListener('radar:event', e => refresh(e.detail));
window.addEventListener('radar:catalog', e => refresh(e.detail));
window.addEventListener('hashchange', applyRoute);
setRadarConcept('canales'); selectPolarization('VV'); updateDecibelExample(); updateMedianExample(false); selectSensorLesson('optico');
refresh(); applyRoute();
