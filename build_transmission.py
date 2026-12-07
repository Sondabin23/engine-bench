"""Extract UB80E shift events from public Camry chassis tests."""
import argparse
import csv
import io
import json
import math
import statistics
import urllib.request
import zipfile

import openpyxl

from build_data import ROOT, download

VEHICLE_ZIP = 'https://www.epa.gov/sites/default/files/2020-08/2018-toyota-camry-le-vehicle-tier2-fuel-test-data-package-dated-07-30-20.zip'
BENCH_ZIP = 'https://www.epa.gov/sites/default/files/2020-08/2018-toyota-ub80e-transmission-test-data-package-dated-07-28-20.zip'
BENCH_REPORT = 'https://www.epa.gov/sites/default/files/2020-05/documents/sae-2020-01-1286-benchmark-2018-toyota-camry-ub80e-eight-speed-auto-trans.pdf'
SERVICE = 'https://estimate.mymitchell.com/t3Portal/document/rm/RM3390U/xhtml/RM1000000012TAW.html?hashId=RM1000000012TAW'
ARGONNE_REPORT = 'https://www.anl.gov/taps/d3-2018-toyota-camry-xle'
ARGONNE_DOWNLOAD = 'https://anl.app.box.com/index.php?rm=box_download_shared_file&shared_name=k39kpkwrxcbte0j6340a2ysiz6tvdp44&file_id=f_'
ARGONNE_IDS = {'61808023':'860863443368', '61808025':'860866153290',
               '61808027':'860843896212', '61808044':'860864187811'}
SERVICE_LIGHT = [(6,16),(15,25),(25,35),(30,40),(37,47),(47,57),(60,70)]
SERVICE_FULL = [(25,55),(75,95),(130,145),(180,195),(220,235),(270,285),(335,350)]


def epa_rows(archive, part):
    name = next(n for n in archive.namelist() if n.startswith(part+'-') and n.endswith('.xlsx'))
    book = openpyxl.load_workbook(io.BytesIO(archive.read(name)), read_only=True, data_only=True)
    # EPA's three cycles each contain repeats from the same vehicle.
    for sheet in book.worksheets[1:]:
        rows = sheet.iter_rows(min_row=4, values_only=True)
        heads = next(rows)
        next(rows)
        cols = [heads.index(field) for field in ('Elapsed Time','Dyno Roll Speed','Engine Speed',
                'Command Trans Gear','Accel Pedal','Brake Switch','Trans Oil Temp')]
        yield sheet.title, [tuple(row[i] for i in cols) for row in rows if all(type(row[i]) in (int,float) for i in cols)]
    book.close()


def argonne_rows(id, offline):
    path = ROOT / 'raw' / f'argonne-{id}.txt'
    if not path.exists() and not offline:
        path.parent.mkdir(exist_ok=True)
        with urllib.request.urlopen(ARGONNE_DOWNLOAD+ARGONNE_IDS[id], timeout=100) as result:
            data = result.read()
        if not data.startswith(b'Time[s]_RawFacilities'):
            raise ValueError(f'Invalid D3 source {id}')
        path.write_bytes(data)
    with path.open(encoding='utf-8-sig', newline='') as src:
        reader = csv.DictReader(src, delimiter='\t')
        keys = ('Time[s]_RawFacilities','Dyno_Spd[mph]','Eng_spd_ECM__rpm','Trans_gear_CAN2',
                'Eng_throttle_position_ECM__per','Brake_switch_light_CAN4','Trans_oil_temp_TCU__C')
        rows = []
        for entry in reader:
            try:
                t,mph,rpm,gear,throttle,brake,atf = [float(entry[k]) for k in keys]
                rows.append((t,mph*1.609344,rpm,gear,throttle,brake,atf))
            except (ValueError, TypeError):
                continue
        return rows


def events(source, run, rows):
    current = None
    for i in range(8,len(rows)-3):
        t,speed,rpm,g,_,_,atf = rows[i]
        gear = round(g)
        if t < 0 or not 1 <= gear <= 8 or any(abs(r[3]-gear)>.12 for r in rows[i:i+4]):
            continue
        previous,current=current,gear
        if previous is None or previous==gear or speed<3 or rpm<500 or not 50<=atf<=110:
            continue
        prior = rows[i-8:i-2]
        if t-prior[0][0] > 1.05:
            continue
        pedal = statistics.median(r[4] for r in prior)
        if any(not math.isfinite(x) for x in (speed,t,pedal,rpm,atf)):
            continue
        change = speed - prior[0][1]
        yield dict(source=source, run=run, elapsed_s=round(t,3), from_gear=previous, to_gear=gear,
                   speed_kmh=round(speed,3), rpm=round(rpm), input_pct=round(pedal,3),
                   brake=int(statistics.median(r[5] for r in prior)>.5), atf_c=round(atf,1),
                   delta_kmh=round(change,3))


def rule(rows, condition, minimum=2):
    selected=[e for e in rows if condition(e)]
    if len(selected)<minimum:
        return None
    speeds=[e['speed_kmh'] for e in selected]
    return {'kmh':round(statistics.median(speeds),2),'n':len(selected),
            'min':round(min(speeds),2),'max':round(max(speeds),2),
            'origin':selected[0]['source']}


def manual(pair):
    return {'kmh':statistics.mean(pair),'n':0,'min':pair[0],'max':pair[1],'origin':'Toyota'}


def build_schedule(epa, argonne):
    observed=[e for e in argonne if e['run']!='61808023']
    up=[]
    down=[]
    for f in range(1,8):
        l,h=SERVICE_LIGHT[f-1]
        a=[e for e in observed if e['from_gear']==f and e['to_gear']==f+1 and not e['brake'] and e['delta_kmh']>0]
        b=[e for e in epa if e['from_gear']==f and e['to_gear']==f+1 and not e['brake'] and e['delta_kmh']>0]
        light=rule(a,lambda e:e['run']!='61808044' and .8<=e['input_pct']<6 and l<=e['speed_kmh']<=h+3) or manual((l,h))
        full=(rule(a,lambda e:e['run']=='61808044' and e['input_pct']>=70
              and SERVICE_FULL[f-1][0]<=e['speed_kmh']<=SERVICE_FULL[f-1][1])
              or manual(SERVICE_FULL[f-1]))
        middle=rule(b,lambda e:35<=e['input_pct']<=65 and light['kmh']<=e['speed_kmh']<=full['kmh'])
        if middle is None:
            middle={'kmh':round((light['kmh']+full['kmh'])/2,2),'n':0,'origin':'interpolated'}
        up.append({'from':f,'light':light,'middle':middle,'full':full})
        a=[e for e in observed if e['run']!='61808044' and e['from_gear']==f+1 and e['to_gear']==f and e['delta_kmh']<0]
        b=[e for e in epa if e['from_gear']==f+1 and e['to_gear']==f and e['delta_kmh']<0]
        coast=rule(a,lambda e:e['input_pct']<.8) or rule(b,lambda e:e['input_pct']<1)
        under_load=rule(a,lambda e:15<=e['input_pct']<35 and e['speed_kmh']>coast['kmh'])
        down.append({'from':f+1,'coast':coast,'load':under_load})
    return up,down


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true')
    args=parser.parse_args()
    path=ROOT/'raw'/VEHICLE_ZIP.rsplit('/',1)[-1] if args.offline else download(VEHICLE_ZIP)
    with zipfile.ZipFile(path) as archive:
        epa=[event for part in ('4b','4c','4j') for run,rows in epa_rows(archive,part)
             for event in events('EPA',run,rows)]
    argonne=[event for run in ARGONNE_IDS for event in events('Argonne',run,argonne_rows(run,args.offline))]
    up,down=build_schedule(epa,argonne)
    held_out={str(f):rule(argonne,lambda e:e['run']=='61808023' and e['from_gear']==f and e['to_gear']==f+1
            and e['input_pct']>=70 and e['delta_kmh']>0 and not e['brake']) for f in (1,2,3)}
    assert all(item['n']==5 for item in held_out.values())
    assert all(r['light']['kmh'] <= r['middle']['kmh'] <= r['full']['kmh'] for r in up)
    output=ROOT/'dist'
    measures=output/'measurements'
    measures.mkdir(parents=True,exist_ok=True)
    all_events=epa+argonne
    with (measures/'ub80e-shift-events.csv').open('w',encoding='utf-8-sig',newline='') as file:
        writer=csv.DictWriter(file,fieldnames=list(all_events[0]))
        writer.writeheader()
        writer.writerows(all_events)
    data=dict(name='Toyota UB80E 8단 자동', up=up, down=down, heldOut=held_out,
        eventCounts={'epa':len(epa),'argonne':len(argonne)},
        sources={'epaVehicle':VEHICLE_ZIP,'epaBench':BENCH_ZIP,'epaReport':BENCH_REPORT,
                 'argonneReport':ARGONNE_REPORT,'argonneRuns':{k:ARGONNE_DOWNLOAD+v for k,v in ARGONNE_IDS.items()},'toyotaService':SERVICE})
    (output/'transmission-data.js').write_text('globalThis.TransmissionData = '+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
    for a,b in zip(up,down,strict=True):
        print(a,b)
    print('Held out',held_out, '|',data['eventCounts'])


if __name__=='__main__':
    main()
