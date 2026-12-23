// The guide is independent of the catalogue so help remains available while it loads.
const storageKey = 'amva-geovisor-incendios.quick-guide.dismissed.v1';
const steps = [
  {
    title: 'Encontrar el lugar que se quiere consultar',
    image: 'guide-overview.webp',
    alt: 'Ejemplo del registro Picacho: buscador, filtros de año y municipio y listado de registros a la izquierda.',
    caption: 'El directorio de la izquierda reúne el buscador, los filtros y las fichas.',
    copy: 'Escriba el nombre del lugar o su número de ficha. También se puede filtrar por año y municipio. Al seleccionar un resultado aparecen su fecha y el área registrada.',
    tip: 'Si no aparece un lugar, pulse «Restablecer» para quitar los filtros y busque de nuevo.',
    highlight: [0.2, 42.2, 20.3, 57.3]
  },
  {
    title: 'Ver el antes y el después con la cortina',
    image: 'guide-compare.webp',
    alt: 'Selectores del índice y el momento de los lados A y B, sobre el mapa dividido por una cortina vertical.',
    caption: 'A corresponde al lado izquierdo y B al derecho. La cortina descubre cada imagen.',
    copy: 'En «Geovisor», elija un índice y un momento para cada lado. Arrastre el círculo de la cortina sobre el mapa para comparar el mismo terreno.',
    tip: 'Para comparar fechas, conserve el mismo índice en A y B. Para comparar índices, elija el mismo momento y revise las dos leyendas.',
    highlight: [1.3, 0.8, 97.4, 6.9]
  },
  {
    title: 'Confirmar cuándo se tomó cada imagen',
    image: 'guide-statistics.webp',
    alt: 'Tarjetas de Picacho con la fecha real de las imágenes: 1 de agosto y 26 de agosto de 2023.',
    caption: 'Bajo el mapa aparecen la fecha real, el satélite y el tamaño de las celdas.',
    copy: '«15 días después» indica el momento que se buscó. La imagen disponible puede haberse tomado unos días antes o después. Revise la fecha real y el satélite antes de interpretar un cambio.',
    tip: 'Un panel sin imagen significa que faltó una observación válida. No equivale a un valor cero ni demuestra que el terreno no se quemó.',
    highlight: [1.9, 18.0, 96.2, 14.4]
  },
  {
    title: 'Acompañar los colores con las cifras',
    image: 'guide-table.webp',
    alt: 'Pestaña Todos los datos con promedios, mínimos, máximos, dispersión y cobertura de las imágenes de Picacho.',
    caption: '«Todos los datos» permite revisar las cifras de cada momento y descargar las métricas.',
    copy: 'Los píxeles son las pequeñas celdas de una imagen. El promedio resume sus valores; el mínimo y el máximo muestran los extremos. La desviación indica cuánto cambian los valores entre celdas.',
    tip: 'Revise también cuántas celdas tienen datos y el porcentaje de área útil. Con poca cobertura, las cifras representan sólo la parte observada.',
    highlight: [22.0, 48.1, 75.8, 40.0]
  },
  {
    title: 'Abrir las láminas y descargar los resultados',
    image: 'guide-plates.webp',
    alt: 'Pestaña Láminas AMVA con composiciones de cuatro mapas anteriores y posteriores, y sus botones de descarga.',
    caption: 'Cada lámina reúne cuatro momentos y conserva sus fechas, leyenda y escala.',
    copy: 'En «Láminas AMVA», seleccione el índice y revise las composiciones de antes y después. «PDF para consulta» abre un documento y «Descargar JPEG» guarda una imagen.',
    tip: '«Descargar datos CSV» guarda las cifras de la ficha en un archivo de valores separados por comas. Para obtener todo el inventario, use la descarga de «Todos los datos».',
    highlight: [22.1, 90.7, 75.7, 6.2]
  },
  {
    title: 'Compartir la vista en revisión',
    image: 'guide-overview.webp',
    alt: 'Botón Compartir vista en la parte superior derecha del Atlas de incendios.',
    caption: 'El botón «Compartir vista» está en el encabezado del sitio.',
    copy: '«Compartir vista» copia un enlace con la ficha, las selecciones A y B del mapa y la pestaña elegida. En «Láminas AMVA» y «Todos los datos», revise también el selector de índice al abrir el enlace.',
    tip: 'Esta explicación se puede abrir de nuevo desde «Guía rápida», en el encabezado. En una pantalla pequeña, busque el botón con el signo de interrogación.',
    highlight: [88.3, 1.7, 10.2, 5.3]
  }
];

const dialog = document.getElementById('help-dialog');
const trigger = document.getElementById('help-open');
const preference = document.getElementById('guide-dismiss');
const previous = document.getElementById('guide-prev');
const next = document.getElementById('guide-next');
const menu = [...document.querySelectorAll('[data-guide-step]')];
const image = document.getElementById('guide-image');
let current = 0;
let returnFocus = null;

function isDismissed() {
  try { return localStorage.getItem(storageKey) === '1'; }
  catch { return false; }
}

function renderStep(index) {
  const navigationFocus = document.activeElement;
  current = Math.max(0, Math.min(steps.length - 1, index));
  const step = steps[current];
  image.src = new URL(`./guide/${step.image}`, import.meta.url).href;
  image.alt = step.alt;
  const dimensions = { 'guide-overview.webp': [1763, 1070], 'guide-compare.webp': [1373, 1032], 'guide-statistics.webp': [1353, 312], 'guide-table.webp': [1763, 956], 'guide-plates.webp': [1763, 1129] };
  [image.width, image.height] = dimensions[step.image];
  document.getElementById('guide-step-count').textContent = `Paso ${current + 1} de ${steps.length}`;
  document.getElementById('guide-step-title').textContent = step.title;
  document.getElementById('guide-step-copy').textContent = step.copy;
  document.getElementById('guide-step-tip').textContent = step.tip;
  document.getElementById('guide-image-caption').textContent = step.caption;
  const highlight = document.getElementById('guide-highlight');
  ['left', 'top', 'width', 'height'].forEach((name, i) => { highlight.style[name] = `${step.highlight[i]}%`; });
  document.getElementById('guide-marker').textContent = String(current + 1);
  menu.forEach((button, i) => {
    if (i === current) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  });
  previous.disabled = current === 0;
  next.disabled = current === steps.length - 1;
  dialog.querySelector('.guide-body').scrollTop = 0;
  const stepMenu = dialog.querySelector('.guide-menu');
  if (stepMenu.scrollWidth > stepMenu.clientWidth) stepMenu.scrollLeft = menu[current].offsetLeft - stepMenu.offsetLeft;
  if (navigationFocus === previous || navigationFocus === next) document.getElementById('guide-step-title').focus({ preventScroll: true });
}

function openGuide(auto = false) {
  if (dialog.open) return;
  returnFocus = auto ? document.getElementById('search') : document.activeElement;
  preference.checked = isDismissed();
  renderStep(0);
  dialog.showModal();
  document.body.classList.add('guide-is-open');
  dialog.querySelector('.guide-body').scrollTop = 0;
  document.getElementById('quick-guide-title').focus({ preventScroll: true });
}

trigger.addEventListener('click', () => openGuide());
document.getElementById('guide-close').addEventListener('click', () => dialog.close());
document.getElementById('guide-accept').addEventListener('click', () => dialog.close());
menu.forEach((button, i) => button.addEventListener('click', () => renderStep(i)));
previous.addEventListener('click', () => renderStep(current - 1));
next.addEventListener('click', () => renderStep(current + 1));

dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
});

dialog.addEventListener('close', () => {
  try {
    if (preference.checked) localStorage.setItem(storageKey, '1');
    else localStorage.removeItem(storageKey);
  } catch { /* Restricted storage must not prevent navigation or access to help. */ }
  document.body.classList.remove('guide-is-open');
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
});

// A direct guide link also works for visitors who previously hid the welcome.
const url = new URL(location.href);
const requested = url.searchParams.get('guia') === '1';
if (requested) {
  url.searchParams.delete('guia');
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}
// La introducción pública presenta el propósito; la guía de botones se abre a petición.
if (requested) openGuide(true);
