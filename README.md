# Atlas de incendios del Valle de Aburrá

[Abrir el geovisor en línea](https://andresflorezb.github.io/geovisor-incendios-amva/)

Geovisor estático de 147 registros del inventario AMVA/SIATA, con índices ópticos, dNBR, estadísticas y láminas cartográficas antes y después de la fecha registrada.

## Consulta

La entrada sin una ficha seleccionada abre **Conocer el geoportal**, una introducción con diagramas de luz y radar, preguntas para elegir un recorrido, ejemplos de navegación y un glosario desplegable. Los enlaces a fichas concretas siguen abriendo directamente sus mapas.

[Introducción interactiva](https://andresflorezb.github.io/geovisor-incendios-amva/inicio.html) · [Recorrido de índices ópticos](https://andresflorezb.github.io/geovisor-incendios-amva/aprender-optico.html#incendio=114) · [Recorrido de radar](https://radar-incendios-amva-2026.tenderglint128.chatgpt.site/#registro=114&vista=aprender)

El recorrido óptico explica NDVI, SAVI, NDII, NBR y dNBR con imágenes y valores originales, fechas reales y comparaciones de la misma zona. La ayuda **En palabras sencillas** del mapa cambia al elegir índice o momento. Muestra primero el significado y el promedio; mínimos, máximos, variación y percentiles permanecen disponibles como detalle. Los números no se presentan como porcentajes de vegetación o agua ni como predicciones de ignición.

La guía rápida ilustrada de seis pasos se abre desde **Guía rápida** (el botón **?** en pantallas pequeñas) o mediante el enlace directo siguiente. Explica buscar, comparar, revisar fechas, consultar cifras, descargar y compartir. Los recorridos de lectura complementan esta guía de herramientas.

[Abrir directamente la guía rápida](https://andresflorezb.github.io/geovisor-incendios-amva/?guia=1)

Se selecciona un incendio, el índice y el momento a cada lado del mapa, y se arrastra la cortina para comparar. La pestaña Láminas AMVA permite ampliar y descargar cada composición en PDF de consulta o JPEG. La pestaña Todos los datos conserva los estadísticos y permite descargar las métricas originales.

La navegación superior reúne **Conocer el geoportal**, **Índices ópticos**, **Aprender a leer los índices**, **Radar** y **Aprender a leer el radar**. Los accesos conservan el número de ficha seleccionado. Son visores conectados, con sus propias variables y escalas; los índices ópticos y el radar no se combinan en una sola magnitud.

[Abrir radar y recorrido explicativo](https://radar-incendios-amva-2026.tenderglint128.chatgpt.site/)

El radar compara el eco del satélite antes y después, con sus fechas y su cobertura. Complementa la lectura de los índices ópticos; sus valores no son una medida directa del agua ni una clase de severidad del incendio.

## Identidad institucional (Manual de marca AMVA V.4-2026)

El portal aplica el manual de marca del Área Metropolitana del Valle de Aburrá en sus tres secciones (inicio, índices ópticos y radar):

- **Paleta.** Primarios Pantone 7740 C (`#339933`) y 368 C (`#66CC33`); secundarios 803 C (`#FDEB00`), 151 C (`#FF9000`), 2375 C (`#E770D3`) y 299 C (`#00A7F4`); grises de 75, 65, 50 y 15 %. Para texto pequeño y fondos amplios se usa un tono profundo del 7740 C (`#1E6B2A`), que mantiene el contraste de lectura AA. Las escalas de color de los índices no cambian.
- **Tipografía.** Segoe UI para el texto y Avenir o Gotham para los titulares. Si el equipo no tiene esas fuentes, el sitio usa Open Sans y Montserrat (licencia OFL, en `public/fonts/`).
- **Logotipo.** Tomado del manual (`public/brand/amva-logo.png` y su versión a una tinta `amva-logo-blanco.png`), con su área segura.
- **Contenedores y patas.** Píldoras de «mensaje destacado», contenedores verdes y la pata institucional con @areametropol, www.metropol.gov.co, teléfono y dirección.
- La capa de estilo está en `public/assets/marca-amva.css`; la sección de radar (`public/radar/`) también la carga, junto con las fuentes y el logotipo comunes. `tools/aplicar_paleta_amva.py` llevó los colores de la interfaz, de las ilustraciones y de las líneas del mapa a la paleta. Las escalas de color de los datos radar no cambian.
- En la sección de radar, las notas de método que vienen en inglés dentro de los datos se muestran traducidas al español.

## Resultado del estudio por registro

`public/data/valoracion.json` resume, para cada uno de los 147 registros, la valoración óptica (AUC frente al entorno, comparación con el año anterior y superficie marcada) y la valoración del radar, con la lectura de cada ficha. Procede de la edición revisada de los informes técnicos (18 de diciembre de 2026) y se genera con:

```
python tools/preparar_valoracion.py TOMO_I.docx TOMO_II.docx INFORME_INTEGRAL.docx public/data/valoracion.json
```

Con esos datos el visor muestra la tarjeta **Resultado del estudio**, un filtro por resultado óptico y un punto de color en cada registro del directorio. La introducción incluye **El inventario en cifras**, con gráficas por año y por valoración.

Las capturas de la guía rápida se regeneran con `tools/capturar_guia.py` (requiere Playwright y el sitio en `http://127.0.0.1:8790`).

## Ejecutar en este computador

Ejecutar `ABRIR_GEOVISOR.ps1` con Python disponible y abrir `http://127.0.0.1:8790`.

## Publicar en GitHub Pages

El contenido público está en `public/`. El flujo de GitHub Actions publica esa carpeta al actualizar la rama `main`. En Settings → Pages debe estar seleccionado GitHub Actions como origen. Los enlaces son relativos y funcionan en un subdirectorio de GitHub Pages.

Sitio público: https://andresflorezb.github.io/geovisor-incendios-amva/

Repositorio: https://github.com/AndresFlorezB/geovisor-incendios-amva

## Datos y precisión

Las cifras son las del atlas original. Cada observación conserva fechas, procedencia, referencia dNBR y estadísticas completas. Las capas se reproyectaron a Web Mercator con vecino más cercano y transparencia en píxeles sin datos. Los colores usan escalas fijas. El mapa satelital de fondo es de contexto y tiene fechas independientes de las observaciones. El tamaño de los píxeles no representa resolución adicional al acercar.

Los PDF para consulta y las previsualizaciones están optimizados para la web. Los PDF de impresión originales se conservan en la carpeta local del atlas. Un panel sin observación indica la razón disponible en el inventario.

Las cuatro ventanas negativas de dNBR corresponden a referencias previas diferentes frente a una imagen posterior fija por registro. Las ventanas del día del registro y posteriores usan el par documentado en cada observación. El visor presenta ambas fechas y separa esos grupos en la gráfica. No deben leerse como una única evolución cronológica.

## Recursos

Identidad según el Manual de marca AMVA V.4-2026. Leaflet 1.9.4 y sus licencias en `public/vendor/`. Fuentes Open Sans y Montserrat con licencia OFL en `public/fonts/`. Fondos Esri World Imagery y CARTO/OpenStreetMap con atribución en el mapa.
