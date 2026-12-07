"""Download pinned public workbooks and extract provenance-preserving engine maps."""
import argparse
import hashlib
import io
import json
import math
import pathlib
import re
import statistics
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parent
SOURCES = json.loads((ROOT / 'sources.json').read_text(encoding='utf-8'))


def download(url):
    path = ROOT / 'raw' / url.rsplit('/', 1)[-1]
    path.parent.mkdir(exist_ok=True)
    if not path.exists():
        with urllib.request.urlopen(url, timeout=90) as response:
            payload = response.read()
        if not zipfile.is_zipfile(io.BytesIO(payload)):
            raise ValueError(f'Invalid ZIP: {url}')
        temp = path.with_suffix('.part')
        temp.write_bytes(payload)
        temp.replace(path)
    return path


def workbook(archive, phrase):
    name = next(n for n in archive.namelist() if n.endswith('.xlsx') and phrase in n)
    return name, openpyxl.load_workbook(io.BytesIO(archive.read(name)), read_only=True, data_only=True)


def number(value, scale=1, lower=-math.inf, upper=math.inf):
    if type(value) in (int, float) and math.isfinite(value) and lower <= value <= upper:
        return round(value * scale, 5)
    return None


def cells(sheet):
    all_rows = sheet.iter_rows(values_only=True)
    for _ in range(3):
        next(all_rows)
    headers = [str(x).strip() for x in next(all_rows)]
    next(all_rows)
    index = {key: i for i, key in enumerate(headers)}
    for row in all_rows:
        rpm, torque = number(row[0], lower=500, upper=8000), number(row[1], lower=-150, upper=600)
        if rpm is None or torque is None:
            continue
        if 'Cylinder Deac' in index and row[index['Cylinder Deac']] != 0:
            continue
        def signal(alternatives, scale=1, lower=-math.inf, upper=math.inf):
            col = next((index[name] for name in alternatives if name in index), None)
            return None if col is None else number(row[col], scale, lower, upper)
        fuel = signal(['Fuel Meter Flow', 'M_FRFUEL'], 1 / 3.6 if 'M_FRFUEL' in index else 1, -.02, 90)
        if fuel is not None:
            fuel = max(fuel, 0)
        press = signal(['Intake Manifold Press', 'P_INTAKE'], 100 if 'P_INTAKE' in index else 1, 0, 320)
        coolant = signal(['Coolant Temp', 'T_COOLOUT'], 1, 30, 150)
        pedal = signal(['Accelerator Pedal'], 1, 0, 100)
        ambient = signal(['Cell Temp', 'T_INLET', 'T_AMB'], 1, -50, 70)
        yield [rpm, torque, fuel, press, coolant, pedal, ambient]


def grouped(rows):
    bins = {}
    for row in rows:
        bins.setdefault(round(row[0] / 50) * 50, []).append(row)
    return sorted(bins.items())


def lerp_curve(curve, rpm):
    for left, right in zip(curve, curve[1:]):
        if left[0] <= rpm <= right[0]:
            f = (rpm - left[0]) / (right[0] - left[0])
            return (1 - f) * left[1] + f * right[1]
    return None


def alpha_data(path, engine):
    with zipfile.ZipFile(path) as archive:
        script = archive.read(next(n for n in archive.namelist() if n.endswith('.m'))).decode(errors='replace')
        name, book = workbook(archive, 'Fuel Map Data')
        def vector(key):
            match = re.search(r'engine\.' + re.escape(key) + r'\s*=\s*\[([^\]]+)\]', script)
            return [] if not match else list(map(float, re.findall(r'[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?', match[1])))
        def curve(key):
            return [[round(w * 30 / math.pi), round(t, 5), None, None, None] for w, t in
                    zip(vector(key + '_speed_radps'), vector(key + '_torque_Nm'), strict=True) if w > 0]
        wot, drag = curve('full_throttle'), curve('closed_throttle')
        wot = [row for row in wot if row[1] > 0]
        assert wot and drag and round(float(re.search(r'engine\.displacement_L\s*=\s*([\d.]+)', script)[1]) * 1000) == engine['cc']
        fuel = [list(row[:3]) for row in book['Fuel Map'].values if len(row) >= 3
                and all(number(row[i]) is not None for i in range(3)) and row[0] > 0 and row[2] >= 0]
        expected_fuel = 'Tier 2' if engine['id'] != 'lcv' else 'Reg E10'
        # EPA's two 2014 Mazda download filenames are reversed relative to their internal titles.
        if expected_fuel not in script[:850]:
            raise ValueError(f'Unexpected ALPHA fuel in {path.name}')
        idle = vector('idle_speed_radps.table')
        return {'wot': wot, 'drag': drag, 'fuel': grouped(fuel), 'file': name,
                'idle': round(idle[0] * 30 / math.pi) if idle else None}


def build(engine, paths):
    alpha = alpha_data(paths[engine['alpha']], engine)
    with zipfile.ZipFile(paths[engine['raw']]) as archive:
        name, book = workbook(archive, ' - Test Data')
        def read(title):
            return list(cells(book[title])) if title in book.sheetnames else []
        steady = read('Steady State') or read('FEV - Steady State & WOT Data')
        initial, final = read('High Load Initial'), read('High Load Final')
        wot = read('Max Torque Sweep') or read('FEV - WOT Data')
        drag = read('Min Torque Sweep') or read('Motored Friction')
        if not wot:
            # The EPA reports describe high-load runs as near/WOT. Use only measured
            # upper-envelope rows close to the published full-throttle identification.
            for rpm, bucket in grouped(steady + initial):
                best = max(bucket, key=lambda row: row[1])
                target = lerp_curve(alpha['wot'], best[0])
                if target is not None and best[1] >= .94 * target and best[1] <= 1.06 * target and rpm >= 950:
                    wot.append(best)
                elif best[5] is not None and best[5] >= 99 and best[1] > 50:
                    wot.append(best)
        if not drag:
            for rpm, bucket in grouped(steady):
                if engine['id'] == 'a25':
                    bucket = [row for row in bucket if row[5] is not None and row[5] <= .2]
                elif engine['id'] in ('l15', 'mazda25t'):
                    bucket = [row for row in bucket if row[2] is not None and row[2] <= .015]
                if bucket:
                    point = min(bucket, key=lambda row: row[1])
                    if rpm >= 900 and point[1] < -5:
                        drag.append(point)
        def dedupe_curve(rows, negative=False):
            result = []
            for _, bucket in grouped(rows):
                good = [r for r in bucket if r[1] < 0] if negative else bucket
                if good:
                    result.append([round(statistics.mean([r[0] for r in good]), 2)] +
                                  [number(statistics.mean(v)) if (v := [r[i] for r in good if r[i] is not None])
                                   else None for i in range(1, 5)])
            return sorted(result)
        raw_idle = [r for r in steady if ((engine['id'] == 'mazda25' and 600 <= r[0] <= 710) or
                    (engine['id'] == 'a25' and r[0] < 660))]
        assert steady and wot and drag, engine['id']
        return {**engine, 'workbook': name,
                'sha256': hashlib.file_digest(paths[engine['raw']].open('rb'), 'sha256').hexdigest(),
                'alphaSha256': hashlib.file_digest(paths[engine['alpha']].open('rb'), 'sha256').hexdigest(),
                'rows': {'steady': len(steady), 'highInitial': len(initial), 'highFinal': len(final)},
                'wot': dedupe_curve(wot), 'drag': dedupe_curve(drag, negative=True),
                'slices': grouped([r for r in steady + initial if r[1] >= -2]),
                'idle': raw_idle, 'alphaData': alpha}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true', help='Read original ZIPs from raw/ without internet')
    args = parser.parse_args()
    urls = list(dict.fromkeys(m[key] for m in SOURCES['engines'] for key in ('raw', 'alpha')))
    with ThreadPoolExecutor(max_workers=6) as pool:
        paths = dict(zip(urls, pool.map((lambda url: ROOT / 'raw' / url.rsplit('/', 1)[-1]) if args.offline else download, urls)))
    data = {**SOURCES, 'engines': [build(engine, paths) for engine in SOURCES['engines']]}
    assert len({x['id'] for x in data['engines']}) == len(data['engines'])
    out = ROOT / 'dist'
    out.mkdir(exist_ok=True)
    (out / 'data.js').write_text('globalThis.EngineData = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    for e in data['engines']:
        print(e['id'], e['rows'], 'WOT', len(e['wot']), 'drag', len(e['drag']), 'idle', len(e['idle']))


if __name__ == '__main__':
    main()
