"""Extract Argonne validation and warm-up series and EPA time-response signals."""
import argparse
import csv
import json
import math
import pathlib
import statistics
import urllib.request
import zipfile

from build_data import ROOT, SOURCES, download, workbook

ARGONNE = SOURCES['roadTests'][0]
COLS = {
    'time_s': 'Time[s]_RawFacilities', 'speed_mph': 'Dyno_Spd[mph]', 'force_N': 'Dyno_TractiveForce[N]',
    'ambient_C': 'Cell_Temp[C]', 'rpm_can': 'Eng_spd_ECM__rpm', 'temp_C_can': 'Eng_coolant_temp_ECM__C',
    'throttle_pct_can': 'Eng_throttle_position_ECM__per', 'brake_switch_can': 'Brake_switch_light_CAN4',
    'fuel_g_s': 'Eng_FuelFlow_Direct3_total[gps]', 'rpm_water_pump_can': 'Eng_water_pump_speed_ECM__rpm',
    'rad_air_out_C': 'Radiator_Air_Outlet_Temp[C]',
}


def read_argonne(url, filename, offline):
    path = ROOT / 'raw' / filename
    if not offline and not path.exists():
        path.parent.mkdir(exist_ok=True)
        with urllib.request.urlopen(url, timeout=90) as response:
            payload = response.read()
        if not payload.startswith(b'Time[s]_RawFacilities\t'):
            raise ValueError('Unexpected Argonne response')
        path.write_bytes(payload)
    with path.open(encoding='utf-8-sig', newline='') as src:
        inputs = csv.DictReader(src, delimiter='\t')
        rows = []
        for row in inputs:
            record = {}
            for key, column in COLS.items():
                try:
                    value = float(row[column])
                    record[key] = value if math.isfinite(value) else None
                except (ValueError, TypeError):
                    record[key] = None
            if record['time_s'] is not None:
                rows.append(record)
        return rows


def export(name, rows):
    output = ROOT / 'dist' / 'measurements'
    output.mkdir(exist_ok=True, parents=True)
    with (output / name).open('w', encoding='utf-8', newline='') as dest:
        writer = csv.DictWriter(dest, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def measure_launches(rows):
    last = 0
    entry = None
    lengths = []
    starts = []
    for row in rows:
        speed, t = row['speed_mph'], row['time_s']
        if speed < 1:
            entry = None
            last = 0
        if entry is None and last < 5 <= speed:
            entry = t - .1 * (speed - 5) / (speed - last)
        if entry is not None and last < 55 <= speed and row['throttle_pct_can'] >= 65:
            finish = t - .1 * (speed - 55) / (speed - last)
            lengths.append(round(finish - entry, 3))
            starts.append(round(entry, 3))
            entry = None
        last = speed
    assert len(lengths) == 5, lengths
    return {'run':'61808023', 'fromMph':5, 'toMph':55, 'starts':starts, 'seconds':lengths,
            'mean':round(statistics.mean(lengths),3), 'testAmbient':23.34}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true')
    args = parser.parse_args()
    rows = read_argonne(ARGONNE['sample'], 'argonne-61808023.txt', args.offline)
    parsed = measure_launches(rows)
    export('argonne-61808023-wot.csv', rows)
    idle = read_argonne(ARGONNE['warmup'], 'argonne-61808038.txt', args.offline)
    export('argonne-61808038-idle.csv', idle)
    parsed['idleObserved'] = {str(t):next((row['temp_C_can'] for row in idle if
        t <= row['time_s'] < t + 1 and row['temp_C_can'] and row['rpm_can'] and row['rpm_can'] > 300), None)
        for t in (0, 60, 300, 600, 1200, 1800)}
    path = SOURCES['roadTests'][2]['raw']
    path = ROOT / 'raw' / path.rsplit('/', 1)[-1] if args.offline else download(path)
    with zipfile.ZipFile(path) as archive:
        _, book = workbook(archive, 'Acceleration and Deceleration')
        cols = {'time_s':0,'speed_kph':1,'force_N':2,'pedal_pct_obd':3,'brake_MPa_obd':6,'brake_switch_obd':7,
                'temp_C_obd':9,'torque_Nm_obd':13,'gear_obd':20,'map_kPa':24,'rpm':35}
        raw = [r for r in book['Drive'].iter_rows(min_row=6,values_only=True) if type(r[0]) in (int,float)]
        export('epa-mazda6-accel-decel.csv', [{k:r[i] for k,i in cols.items()} for r in raw])
    (ROOT / 'dist' / 'road-data.js').write_text('globalThis.RoadChecks = '+json.dumps(parsed)+';\n', encoding='utf-8')
    print(parsed)


if __name__ == '__main__':
    main()
