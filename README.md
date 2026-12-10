# Atlas de incendios del Valle de Aburrá

[Abrir el geovisor en línea](https://andresflorezb.github.io/geovisor-incendios-amva/)

Geovisor estático de 147 registros del inventario AMVA/SIATA, con índices ópticos, dNBR, estadísticas y láminas cartográficas antes y después de la fecha registrada.

## Consulta

La bienvenida presenta una guía rápida ilustrada de seis pasos: buscar un registro, comparar imágenes con la cortina, revisar las fechas reales, consultar estadísticas, descargar resultados y compartir una vista. Puede reabrirse desde **Guía rápida** (el botón **?** en pantallas pequeñas). La opción **No volver a mostrar al iniciar** guarda la preferencia sólo en ese navegador; no requiere una cuenta ni envía la elección a un servidor. Si el navegador restringe el almacenamiento, la ayuda continúa funcionando.

[Abrir directamente la guía rápida](https://andresflorezb.github.io/geovisor-incendios-amva/?guia=1)

Selecciona un incendio, el índice y el momento a cada lado del mapa. Arrastra la cortina para comparar. La pestaña Láminas AMVA permite ampliar y descargar cada composición en PDF de consulta o JPEG. La pestaña Todos los datos conserva los estadísticos y permite descargar las métricas originales.

La navegación superior reúne **Índices ópticos**, **Radar** y **Aprender a leer el radar**. Los dos accesos al radar conservan el FID seleccionado: abren la misma ficha en la comparación o en el recorrido explicativo. Cuando todavía no se ha elegido una ficha, el acceso utiliza el registro 129.

[Abrir radar y recorrido explicativo](https://radar-incendios-amva-2026.tenderglint128.chatgpt.site/)

El radar compara el eco del satélite antes y después, con sus fechas y su cobertura. Complementa la lectura de los índices ópticos; sus valores no son una medida directa del agua ni una clase de severidad del incendio.

## Ejecutar en este computador

Ejecuta `ABRIR_GEOVISOR.ps1` con Python disponible y visita `http://127.0.0.1:8790`.

## Publicar en GitHub Pages

El contenido público está en `public/`. El flujo de GitHub Actions publica esa carpeta al actualizar la rama `main`. En Settings → Pages selecciona GitHub Actions como origen. Los enlaces son relativos y funcionan en un subdirectorio de GitHub Pages.

Sitio público: https://andresflorezb.github.io/geovisor-incendios-amva/

Repositorio: https://github.com/AndresFlorezB/geovisor-incendios-amva

## Datos y precisión

Las cifras son las del atlas original. Cada observación conserva fechas, procedencia, referencia dNBR y estadísticas completas. Las capas se reproyectaron a Web Mercator con vecino más cercano y transparencia en píxeles sin datos. Los colores usan escalas fijas. El mapa satelital de fondo es de contexto y tiene fechas independientes de las observaciones. El tamaño de los píxeles no representa resolución adicional al acercar.

Los PDF para consulta y las previsualizaciones están optimizados para la web. Los PDF de impresión originales se conservan en la carpeta local del atlas. Un panel sin observación indica la razón disponible en el inventario.

Las cuatro ventanas negativas de dNBR corresponden a referencias previas diferentes frente a una imagen posterior fija por registro. Las ventanas del día del registro y posteriores usan el par documentado en cada observación. El visor presenta ambas fechas y separa esos grupos en la gráfica. No deben leerse como una única evolución cronológica.

## Recursos

Identidad AMVA aportada por el usuario y contrastada con el portal institucional. Leaflet 1.9.4 y sus licencias en `public/vendor/`. Fuente Work Sans y licencia OFL en `public/fonts/`. Fondos Esri World Imagery y CARTO/OpenStreetMap con atribución en el mapa.
