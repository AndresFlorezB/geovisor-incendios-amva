// «El inventario en cifras»: resume data/valoracion.json (edición revisada de los informes técnicos)
// con gráficas en la paleta del Manual de marca AMVA. Todas las cifras se calculan a partir del archivo.
const $ = (id) => document.getElementById(id);
const OPT = [
  { v: 'Confirmada', etiqueta: 'Afectación confirmada', color: '#FF9000', texto: '#7A3E00' },
  { v: 'No confirmada', etiqueta: 'Cambio sin confirmar', color: '#00A7F4', texto: '#00577F' },
  { v: 'Compatible', etiqueta: 'Compatible sin verificación', color: '#FDEB00', texto: '#5C5200', borde: '#C9B800' },
  { v: 'Insuficiente', etiqueta: 'Evidencia insuficiente', color: '#BFBFBF', texto: '#404040' },
];
const RAD = [
  { v: 'Apoyo', etiqueta: 'Evidencia de apoyo', color: '#E770D3', texto: '#7A1F6B' },
  { v: 'Indicio', etiqueta: 'Indicio no concluyente', color: '#F2B6E8', texto: '#8C3480' },
  { v: 'Sin evidencia', etiqueta: 'Sin evidencia atribuible', color: '#808080', texto: '#404040' },
  { v: 'Solo σ⁰ GEE', etiqueta: 'Solo intensidad del eco (GEE)', color: '#9ED7F7', texto: '#00577F' },
  { v: 'No evaluable', etiqueta: 'No evaluable con radar', color: '#D9D9D9', texto: '#595959' },
];
const pct = (a, b) => new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format((100 * a) / b);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function kpis(r) {
  const total = r.length;
  const medibles = r.filter((x) => ['Confirmada', 'No confirmada'].includes(x.optico.valoracion)).length;
  const conf = r.filter((x) => x.optico.valoracion === 'Confirmada').length;
  const apoyo = r.filter((x) => x.radar.valoracion === 'Apoyo');
  const apoyoConf = apoyo.filter((x) => x.optico.valoracion === 'Confirmada').length;
  const items = [
    [total, 'registros de incendio en el inventario', 'AMVA / SIATA · 2017 a 2026'],
    [medibles, 'registros que se pudieron medir con imágenes ópticas', `${pct(medibles, total)} % del inventario`],
    [conf, 'registros con afectación confirmada', `${pct(conf, medibles)} % de los registros medibles`],
    [apoyo.length, 'registros con evidencia de apoyo del radar', apoyoConf === apoyo.length ? 'todos con confirmación óptica' : `${apoyoConf} con confirmación óptica`],
  ];
  $('kpis').innerHTML = items.map(([n, t, s]) => `<article class="kpi"><strong>${n}</strong><span>${esc(t)}</span><small>${esc(s)}</small></article>`).join('');
}

function porAnio(r) {
  const anios = [...new Set(r.map((x) => x.fecha.slice(0, 4)))].sort();
  const W = Math.max(320, Math.min(760, $('grafica-anios').clientWidth || 640)), H = W < 480 ? 260 : 320, l = 34, rgt = W - 6, t = 24, b = H - 42;
  const tot = anios.map((a) => r.filter((x) => x.fecha.startsWith(a)).length);
  const max = Math.ceil(Math.max(...tot) / 10) * 10;
  const bw = ((rgt - l) / anios.length) * 0.62;
  const X = (i) => l + ((i + 0.5) * (rgt - l)) / anios.length;
  const Y = (v) => b - (v / max) * (b - t);
  const out = [`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`];
  for (let v = 0; v <= max; v += 10) {
    out.push(`<line x1="${l}" x2="${rgt}" y1="${Y(v)}" y2="${Y(v)}" stroke="#404040" stroke-opacity=".1"/>`);
    out.push(`<text x="${l - 8}" y="${Y(v) + 4}" font-size="11" text-anchor="end" fill="#595959">${v}</text>`);
  }
  anios.forEach((a, i) => {
    let acc = 0;
    const regs = r.filter((x) => x.fecha.startsWith(a));
    OPT.forEach((c) => {
      const n = regs.filter((x) => x.optico.valoracion === c.v).length;
      if (!n) return;
      const y0 = Y(acc), y1 = Y(acc + n);
      out.push(`<rect x="${X(i) - bw / 2}" y="${y1}" width="${bw}" height="${Math.max(0.5, y0 - y1)}" fill="${c.color}"${c.borde ? ` stroke="${c.borde}" stroke-width="1"` : ''}><title>${a} · ${c.etiqueta}: ${n}</title></rect>`);
      acc += n;
    });
    out.push(`<text x="${X(i)}" y="${Y(acc) - 7}" font-size="12" font-weight="700" text-anchor="middle" fill="#1E6B2A">${acc}</text>`);
    out.push(`<text x="${X(i)}" y="${b + 18}" font-size="${W < 480 ? 10.5 : 12}" text-anchor="middle" fill="#404040">${W < 480 ? '’' + a.slice(2) : a}</text>`);
  });
  out.push(`<line x1="${l}" x2="${rgt}" y1="${b}" y2="${b}" stroke="#404040" stroke-opacity=".5"/>`);
  out.push(`<text x="${l}" y="${H - 6}" font-size="11" fill="#808080">Año de la fecha registrada</text></svg>`);
  $('grafica-anios').innerHTML = out.join('');
  $('leyenda-optica').innerHTML = OPT.map((c) => `<li><i style="background:${c.color}${c.borde ? `;outline:1px solid ${c.borde}` : ''}"></i>${c.etiqueta}</li>`).join('');
}

function dona(r) {
  const ancho = $('grafica-optica').clientWidth || 480, estrecho = ancho < 440;
  const W = estrecho ? Math.max(300, ancho) : 480, H = estrecho ? 560 : 300, cx = estrecho ? W / 2 : 150, cy = 150, R = 118, ri = 74, total = r.length;
  let a0 = -Math.PI / 2;
  const out = [`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`];
  const arco = (a, b) => {
    const p = (ang, rad) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
    const g = b - a > Math.PI ? 1 : 0;
    const [x1, y1] = p(a, R), [x2, y2] = p(b, R), [x3, y3] = p(b, ri), [x4, y4] = p(a, ri);
    return `M${x1} ${y1}A${R} ${R} 0 ${g} 1 ${x2} ${y2}L${x3} ${y3}A${ri} ${ri} 0 ${g} 0 ${x4} ${y4}Z`;
  };
  OPT.forEach((c, k) => {
    const n = r.filter((x) => x.optico.valoracion === c.v).length;
    const a1 = a0 + (n / total) * Math.PI * 2;
    out.push(`<path d="${arco(a0 + 0.008, a1 - 0.008)}" fill="${c.color}"${c.borde ? ` stroke="${c.borde}"` : ''}><title>${c.etiqueta}: ${n}</title></path>`);
    a0 = a1;
    const lx = estrecho ? 10 : 292, y = estrecho ? 322 + k * 58 : 52 + k * 58;
    out.push(`<text x="${lx}" y="${y}" font-size="26" font-weight="800" fill="${c.texto}">${n}</text>`);
    out.push(`<text x="${lx}" y="${y + 18}" font-size="12" fill="#404040">${c.etiqueta}</text>`);
    out.push(`<text x="${lx}" y="${y + 34}" font-size="11.5" fill="#808080">${pct(n, total)} %</text>`);
  });
  out.push(`<text x="${cx}" y="${cy - 2}" font-size="38" font-weight="800" text-anchor="middle" fill="#1E6B2A">${total}</text>`);
  out.push(`<text x="${cx}" y="${cy + 22}" font-size="13" text-anchor="middle" fill="#595959">registros</text></svg>`);
  $('grafica-optica').innerHTML = out.join('');
}

function radar(r) {
  const W = Math.max(300, $('grafica-radar').clientWidth || 1100), H = 64, total = r.length;
  const out = [`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`];
  let acc = 0;
  const leyenda = [];
  RAD.forEach((c) => {
    const n = r.filter((x) => x.radar.valoracion === c.v).length;
    const x0 = (acc / total) * W, w = (n / total) * W;
    out.push(`<rect x="${x0 + 1.5}" y="8" width="${Math.max(0, w - 3)}" height="48" rx="9" fill="${c.color}"><title>${c.etiqueta}: ${n}</title></rect>`);
    if (w > 34) out.push(`<text x="${x0 + w / 2}" y="39" font-size="19" font-weight="800" text-anchor="middle" fill="${c.v === 'Sin evidencia' ? '#fff' : c.texto}">${n}</text>`);
    leyenda.push(`<li><i style="background:${c.color}"></i><span><b style="color:${c.texto}">${n}</b>${c.etiqueta}<small>${pct(n, total)} % del inventario</small></span></li>`);
    acc += n;
  });
  out.push('</svg>');
  $('grafica-radar').innerHTML = out.join('') + `<ul class="leyenda-barras">${leyenda.join('')}</ul>`;
  const apoyo = r.filter((x) => x.radar.valoracion === 'Apoyo');
  $('nota-radar').innerHTML = `Registros con evidencia de apoyo: ${apoyo.map((x) => `<a href="index.html#incendio=${Number(x.fid)}">FID ${x.fid} · ${esc(x.sitio)}</a>`).join(', ')}. La coherencia de Sentinel-1 y el cociente HV/HH de NISAR se contrastaron con fechas o posiciones sin incendio; por sí solos no bastan para confirmar un incendio.`;
}

async function iniciar() {
  try {
    const res = await fetch('data/valoracion.json');
    if (!res.ok) throw new Error(res.status);
    const datos = await res.json();
    const r = Object.values(datos.registros);
    kpis(r); porAnio(r); dona(r); radar(r);
    let espera;
    window.addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => { porAnio(r); dona(r); radar(r); }, 200); });
  } catch (error) {
    const sec = $('cifras');
    if (sec) sec.hidden = true;
    console.warn('No se pudo cargar el resumen del inventario', error);
  }
}
iniciar();
