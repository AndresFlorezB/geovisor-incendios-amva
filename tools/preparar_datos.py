"""Publica copias de consulta del atlas sin incluir rutas locales ni credenciales.

Ejecutar en el entorno GIS para conservar la georreferenciación de los rásteres.
Las métricas se copian del CSV original y no se recalculan desde las vistas web.
"""
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil

import numpy as np
from PIL import Image
import rasterio
from rasterio.features import geometry_mask
from rasterio.transform import array_bounds
from rasterio.warp import calculate_default_transform, reproject, Resampling, transform_bounds, transform_geom
from shapely import make_valid, get_parts, union_all
from shapely.geometry import shape, mapping


PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT.parents[1]
ATLAS = ROOT / '02_PROYECTO_TECNICO/ATLAS_HISTORICO_INCENDIOS'
REPORT = ROOT / '01_PARA_COMPARTIR/INFORME_TECNICO_INCENDIOS_AMVA'
CSV = ROOT / '01_PARA_COMPARTIR/ATLAS_INDICES_AMVA/METRICAS_INDICES_147_INCENDIOS.csv'
PUBLIC = PROJECT / 'public'
COLORS = ['#7f3b08', '#d8b365', '#f5f5f5', '#80cdc1', '#01665e']
PALETTE = ['#228b22', '#a6d96a', '#d4ff7f', '#ffff73', '#ffd37f', '#ffaa7f', '#ff777f']
BREAKS = [-.25, -.10, .10, .27, .44, .66]
INDICES = [
    dict(id='dNBR', label='dNBR', name='Cambio por fuego', description='Diferencia entre el NBR de referencia y el NBR observado.',
         min=-1, max=1, colors=PALETTE, breaks=BREAKS,
         labels=['Cambio negativo alto', 'Cambio negativo bajo', 'Sin quemar o cambio bajo', 'Baja severidad',
                 'Media-baja severidad', 'Media-alta severidad', 'Alta severidad']),
    dict(id='NDVI', label='NDVI', name='Verdor', description='Contrasta el infrarrojo cercano con el rojo.', min=-1, max=1, colors=COLORS, breaks=[-1,-.5,0,.5,1]),
    dict(id='SAVI', label='SAVI', name='Vegetación y suelo', description='Verdor con ajuste por suelo visible, L = 0,5.', min=-1, max=1, colors=COLORS, breaks=[-1,-.5,0,.5,1]),
    dict(id='NBR', label='NBR', name='Estado de la vegetación', description='Contrasta el infrarrojo cercano y SWIR2.', min=-1, max=1, colors=COLORS, breaks=[-1,-.5,0,.5,1]),
    dict(id='NDII', label='NDII', name='Señal de humedad', description='Contrasta el infrarrojo cercano y SWIR1.', min=-1, max=1, colors=COLORS, breaks=[-1,-.5,0,.5,1]),
]
PERIODS = [
    dict(id=str(d), days=d, label=('Día del registro' if d == 0 else f'{abs(d)} días '+('antes' if d < 0 else 'después')))
    for d in (-60,-30,-15,-7,0,7,15,30)
]
SCENARIOS = {-60:'02_meses_antes', -30:'01_mes_antes', -15:'15_dias_antes', -7:'07_dias_antes',
             0:'dia_evento', 7:'07_dias_despues', 15:'15_dias_despues', 30:'30_dias_despues'}
STAT_FIELDS = {'mean':'promedio','min':'minimo','max':'maximo','std':'desvest_poblacional','median':'mediana',
               'p25':'p25','p75':'p75','p05':'p05','p95':'p95','n':'n_valido','coverage':'valido_pct',
               'resolution':'resolucion_m','nPolygon':'n_poligono'}


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp=path.with_suffix(path.suffix+'.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf-8')
    tmp.replace(path)


def relative(path):
    return path.relative_to(PUBLIC).as_posix()


def rgb(color):
    return tuple(int(color[k:k+2],16) for k in (1,3,5))


def numeric(value):
    return float(value) if value not in ('',None) else None


def overview_geometry(geometry):
    projected=make_valid(shape(transform_geom('EPSG:4326','EPSG:32618',geometry)))
    polygons=[g for g in get_parts(get_parts(projected)) if g.geom_type=='Polygon']
    simplified=union_all(polygons).simplify(2,preserve_topology=True)
    geographic=make_valid(shape(transform_geom('EPSG:32618','EPSG:4326',mapping(simplified),precision=7)))
    return mapping(union_all([g for g in get_parts(get_parts(geographic)) if g.geom_type=='Polygon']))


def overlay(source, destination, geometry, index):
    """Reproyecta valores con vecino más cercano y conserva transparencias."""
    with rasterio.open(source) as raster:
        data=raster.read(1,masked=True).astype('float32').filled(np.nan)
        inside=geometry_mask([transform_geom('EPSG:4326',raster.crs,geometry)],raster.shape,raster.transform,invert=True)
        data[~inside]=np.nan
        transform,width,height=calculate_default_transform(raster.crs,'EPSG:3857',raster.width,raster.height,*raster.bounds)
        if max(width,height)>1400:
            ratio=1400/max(width,height)
            transform,width,height=calculate_default_transform(raster.crs,'EPSG:3857',raster.width,raster.height,*raster.bounds,
                                                              dst_width=max(1,round(width*ratio)),dst_height=max(1,round(height*ratio)))
        target=np.full((height,width),np.nan,dtype='float32')
        reproject(data,target,src_transform=raster.transform,src_crs=raster.crs,src_nodata=np.nan,
                  dst_transform=transform,dst_crs='EPSG:3857',dst_nodata=np.nan,resampling=Resampling.nearest)
    valid=np.isfinite(target)
    if not valid.any():
        raise ValueError(f'La vista no tiene píxeles válidos: {source}')
    image=np.zeros((*target.shape,4),dtype=np.uint8)
    values=target[valid]
    if index=='dNBR':
        classes=np.searchsorted(np.asarray(BREAKS,dtype='float32'),values,side='right')
        image[valid,:3]=np.asarray([rgb(c) for c in PALETTE],dtype='uint8')[classes]
    else:
        for band in range(3):
            image[valid,band]=np.round(np.interp(values,[-1,-.5,0,.5,1],[rgb(c)[band] for c in COLORS])).astype('uint8')
    image[valid,3]=255
    destination.parent.mkdir(parents=True,exist_ok=True)
    Image.fromarray(image,'RGBA').save(destination,format='WEBP',lossless=True,method=4)
    left,bottom,right,top=transform_bounds('EPSG:3857','EPSG:4326',*array_bounds(height,width,transform),densify_pts=21)
    return dict(url=relative(destination),bounds=[[bottom,left],[top,right]],width=width,height=height,
                resampling='nearest',crs='EPSG:3857')


def publications(folder, event_id):
    result={}
    for phase,suffix in (('before','COMPARACION_AMVA'),('after','EVENTO_Y_POST_AMVA')):
        result[phase]={}
        for info in INDICES:
            index=info['id']
            source=folder/f'{index}_{suffix}.png'
            original_pdf=folder/f'{index}_{suffix}.pdf'
            if not (source.is_file() and original_pdf.is_file()):
                raise FileNotFoundError(source)
            directory=PUBLIC/'media'/event_id
            directory.mkdir(parents=True,exist_ok=True)
            preview=directory/f'{index}_{phase}.webp'
            pdf=directory/f'{index}_{phase}.pdf'
            with Image.open(source) as original:
                display=original.convert('RGB')
                display.thumbnail((1600,1600),Image.Resampling.LANCZOS)
                display.save(preview,format='WEBP',quality=88,method=4)
                # Copia de consulta de la lámina completa. Las fuentes exactas permanecen en el atlas.
                dpi=display.width/(279.4/25.4)
                display.save(pdf,format='PDF',resolution=dpi,quality=88,subsampling=0,optimize=True)
            result[phase][index]=dict(image=relative(preview),pdf=relative(pdf),pdfLabel='PDF para consulta',
                                      pdfOriginalAvailable=True,originalPdfName=original_pdf.name)
    return result


def process(event, metrics):
    fid=event['fid']
    ident=f'{fid:03d}'
    folder=ATLAS/event['folder']
    record=read(folder/'incendio.json')
    attrs=record['event']
    candidates=read(ROOT/'02_PROYECTO_TECNICO/ACTUALIZACION_CALIDAD45_20261030/resultados/eventos'/attrs['grupo']/attrs['event_id']/'candidatas.json')
    candidates+=read(folder/'escenas_dia_evento.json')
    scenes={r['id']:r for r in candidates}
    geometry=record['event']['geometry']
    shape_=make_valid(shape(geometry))
    left,bottom,right,top=shape_.bounds
    center=shape_.representative_point()
    summary=dict(id=fid,name=event['name'],municipality=event['town'],date=event['date'],areaHa=event['area'],
                 bounds=[[bottom,left],[top,right]],centroid=[center.y,center.x],geometry=overview_geometry(geometry),
                 data=f'data/events/{ident}.json',notes=event.get('notes',''))
    periods={}
    available=0
    for period in PERIODS:
        days=period['days']; products={}
        for info in INDICES:
            index=info['id']; row=metrics[fid,days,index]
            file=folder/SCENARIOS[days]/(index+'.tif')
            okay=bool(row['promedio']) and file.is_file()
            item=dict(available=okay,date=row['fecha_toma'] or None,targetDate=row['fecha_objetivo'] or None,
                      sensor=row['sensor'] or None,referenceDate=row['fecha_referencia_dnbr'] or None,
                      reason=row['motivo'] or None,status=row['estado'],scene=row['escena'] or None,
                      referenceScene=row['escena_referencia'] or None,
                      coverageScene=scenes.get(row['escena'],{}).get('coverage_pct'),
                      cloudShadowPct=scenes.get(row['escena'],{}).get('cloud_shadow_pct'),
                      stats={key:numeric(row[value]) for key,value in STAT_FIELDS.items()},statsRaw=row)
            if okay:
                item['layer']=overlay(file,PUBLIC/'layers'/ident/f'{index}_{days}.webp',geometry,index)
                available+=1
            products[index]=item
        periods[str(days)]=products
    detailed={**{k:v for k,v in summary.items() if k!='data'},'geometry':geometry,'periods':periods,
              'collages':publications(folder,ident)}
    save(PUBLIC/summary['data'],detailed)
    summary['available']=available
    return summary


def main():
    PUBLIC.mkdir(parents=True,exist_ok=True)
    metadata=read(REPORT/'resultados_metodologicos.json')['events']
    with CSV.open(encoding='utf-8-sig',newline='') as handle:
        rows=list(csv.DictReader(handle))
    assert len(rows)==147*8*5==len({(row['fid'],row['dias_objetivo'],row['indice']) for row in rows})
    metrics={(int(r['fid']),int(r['dias_objetivo']),r['indice']):r for r in rows}
    events=[]
    with ThreadPoolExecutor(max_workers=6) as executor:
        jobs={executor.submit(process,event,metrics):event['fid'] for event in metadata}
        for future in as_completed(jobs):
            events.append(future.result())
            if len(events)%21==0:
                print(f'{len(events)}/147 incendios preparados',flush=True)
    events.sort(key=lambda e:(e['date'],e['id']),reverse=True)
    assert len(events)==147 and len({e['id'] for e in events})==147
    save(PUBLIC/'data/catalog.json',dict(version=1,generatedAt=datetime.now(timezone.utc).isoformat(),indices=INDICES,
         periods=PERIODS,events=events,source='AMVA / SIATA · Atlas histórico',geometryToleranceMeters=2,
         method=dict(optical='Reflectancia de superficie Sentinel-2 y Landsat, nubes y sombras enmascaradas.',
                     dnbr='NBR de referencia menos NBR observado.',windowDays=7,
                     dateMeaning='Fecha registrada en el inventario. En seguimientos puede ser posterior al inicio del fuego.',
                     maps='Georreferenciación EPSG:3857, vecino más cercano. Métricas originales del atlas.',
                     pdf='Láminas de consulta optimizadas. Los originales se conservan en el archivo fuente.')))
    shutil.copyfile(CSV,PUBLIC/'data/METRICAS_INDICES_147_INCENDIOS.csv')
    totals=Counter(p.suffix for p in PUBLIC.rglob('*') if p.is_file())
    size=sum(p.stat().st_size for p in PUBLIC.rglob('*') if p.is_file())
    print(dict(totals),f'{size/1024**2:.1f} MiB',flush=True)


if __name__=='__main__':
    main()
