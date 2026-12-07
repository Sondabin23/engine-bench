# 엔진 벤치

양산 가솔린 직렬 4기통 4행정 7종의 공개 다이노 자료로 만든 자연흡기와 순정 터보 비교 시뮬레이터입니다. 자연흡기 4종의 대표 배기량은 2,357.5 cc, 순정 터보 3종은 1,860 cc입니다. 표본은 EPA가 공개한 엔진에 한정되며 양산차 전체를 대표하는 표본 설계가 적용되지 않았습니다.

## 실행과 파일

압축을 풀고 `dist/index.html`을 브라우저에서 엽니다. 구동에는 서버나 패키지 설치가 필요 없습니다. **주행 시작**을 누른 뒤 가속이나 브레이크를 길게 누릅니다. 방향키 또는 W/S로 조작할 수 있습니다. 수동 시동, 변속, 입력 슬라이더는 **세부 조작 및 계기판**에 있습니다. **그래프** 탭에서 엔진 맵과 주행 비교를 확인하거나 주행 입력을 녹화할 수 있습니다.

계기판에는 P, N 또는 D1–D8이 표시됩니다. **최근 변속**에는 주행 시작 후 경과 시간과 그때의 차속이 나옵니다. **그래프** 탭의 변속 단수 그래프와 변속 시점 목록에서 두 엔진을 비교할 수 있습니다.

3D 보기는 드래그로 회전하고 휠 또는 핀치로 확대합니다. 피스톤과 크랭크축은 시뮬레이션의 회전각에 따라 움직입니다. 금속 부품의 형상은 직렬 4기통 구조를 설명하기 위한 공통 모델입니다. WebGL 2를 사용할 수 없는 환경은 2D 단면으로 표시합니다.

- `sources.json`에는 사용한 엔진의 연식, 구성, 배기량, 원본 ZIP, 시험 연료·조건, 보고서, 다른 연료 버전, 완성차 시험 파일, 후속 엔진 목록이 있습니다.
- `dist/data.js`에는 워크북 이름, 원본 SHA-256, 정규화 전 행, 공회전 표본, 실측 전부하와 역구동 곡선 및 EPA ALPHA 맵 값이 있습니다.
- `dist/measurements/average-points.csv`와 `engine-points.csv`에는 평균과 참여 엔진의 값이 있습니다. 빈 값과 참여 엔진 0은 자료 부족입니다. `load_wot_fraction=-1`은 0% 명령 또는 모터링으로 얻은 역구동 계열입니다.
- `dist/measurements`의 Argonne CSV 두 파일과 EPA Mazda6 CSV에는 시간, 속도, 엔진 회전수, 온도, 가속 및 제동 채널이 있습니다. OBD나 CAN 기반 항목은 열 이름에 그 출처를 표시합니다.

## 원본 재처리

Python 3.11 이상과 Node.js 20 이상에서 프로젝트 폴더 기준으로 실행합니다.

```powershell
python -m pip install -r requirements.txt
python build_data.py
python build_road.py
python build_transmission.py
node export.mjs
```

3D 소스인 `engine-model.mjs`를 수정한 후에는 `npm ci`와 `npm run build:model`로 브라우저 번들을 다시 만듭니다.

처음 실행할 때 공개 파일을 `raw/`에 내려받습니다. `build_road.py`가 사용하는 EPA Mazda6 전체 시험 ZIP은 약 365 MB입니다. 원본이 있으면 Python 스크립트에 `--offline`을 붙여 재처리할 수 있습니다. Node 명령은 브라우저와 같은 계산 함수를 사용해 운전점 CSV를 생성하고 검증·주행 계산도 확인합니다.

## 엔진 자료 전처리

1. EPA 정상상태 시트를 공통 기반으로 삼고, 변속기 장착 시트와 Toyota EGR 계측 반복은 제외했습니다. Tier 2를 우선했습니다. Malibu는 공개 실측의 Regular E10을 사용했습니다. 다른 연료·동일 엔진 반복·논문 속 동일 시험은 가중치를 추가하지 않습니다. 시험 스로틀이나 고부하 제어 전처리 방식에는 기관 내 차이가 있습니다.
2. Mazda 2.0의 전부하·역구동 스윕과 Chevrolet FEV의 전부하·모터링 전용 시트는 해당 열을 직접 사용했습니다. Chevrolet의 EPA 차대 시험 기반 보정 토크는 실측 곡선에 넣지 않았습니다. 그 외 전부하는 시험계획의 고부하 초기 또는 정상상태 상단 가운데 EPA 전부하 곡선에 ±6% 이내로 부합하는 실제 센서 토크와 Camry 가속 99% 이상 기록을 채택했습니다. 이 선택 기준은 미표기 전부하를 식별하기 위한 근사이며, ALPHA 수치로 실측 토크를 대체하지 않습니다. 2018 Mazda의 실린더 휴지 또는 전환 상태는 제외했습니다.
3. 0% 가속자 또는 시험 보고서가 정의하는 페달 닫힘 자료로 역구동을 잡았습니다. Honda와 Mazda 터보는 연료 유량이 계기 오프셋 수준인 음토크를 선별했습니다. FEV의 별도 무점화 모터링은 실제 가속 해제에 대한 참고 자료입니다. 감속 연료 차단 로직이 엔진마다 달라서 결과의 시험 조건을 함께 표기합니다.
4. 50 RPM 묶음으로 한 엔진의 반복을 정리했습니다. 전부하·역구동은 해당 묶음 실제 RPM의 평균이 좌표입니다. 부분부하의 RPM 단면에서는 최대 토크의 같은 비율을 부하 기준으로 사용했습니다. 엔진별로 해당 토크의 위아래 실측값이 존재할 때 선형 보간했습니다. 인접 RPM 단면도 실측 지원 범위 안에서만 선형 보간합니다. 양 끝 외삽은 하지 않습니다. 최대 부하 650 RPM, 부분 부하 660 RPM, 역구동 1120 RPM보다 큰 RPM 간격은 보간하지 않습니다. 부분부하의 측정 토크 간격은 100 N·m 이하로 제한합니다.
5. 실측 기반은 동력계 센서 토크, 연료 유량계 및 해당 압력·온도 센서만 사용했습니다. 초기 고부하 행에서 연료 유량계가 없으면 연료를 비워두었습니다. 추가 모델 옵션에서는 같은 엔진의 빈 토크·유량 운전점에만 EPA ALPHA 자료를 조회합니다. ALPHA는 최종 맵 전체가 기관 모델입니다. 실제 시험에서 유도된 부분도 이 옵션에서는 EPA 모델로 표시합니다. Mazda 2.0의 Tier 2 ALPHA 파일은 EPA 링크의 파일명이 내부 워크북·MATLAB 제목과 바뀌어 있어 내부 연료 표기를 따라 선택했습니다.
6. 각 운전점의 BMEP는 `4πT/V`이며 1 bar는 100 kPa입니다. 엔진 간 단순 평균에 해당 그룹의 고정 평균 배기량을 곱하고 `4π`로 나누어 평균 토크를 구합니다. 출력은 해당 토크와 각속도의 곱입니다. 엔진별 토크·출력 범위는 각 엔진 원배기량 기준이므로 평균 토크의 대표 배기량 기준과 다를 수 있습니다. 높은 RPM의 연속 구간에서도 엔진 수가 줄어듭니다.

## 주행과 검증

가상 차량은 Argonne Camry XLE 시험의 등가 중량 3,625 lb와 도로 부하 A/B/C 값, EPA가 시험한 UB80E 기어비와 종감속비, Toyota의 타이어 규격을 사용합니다. 0.33435 m는 명목 타이어 치수로 계산한 반지름입니다. 91% 구동 효율, 가속 시 1,350 RPM 출발 결합, P/N 무부하 회전 응답은 비교를 위한 시뮬레이터 가정입니다. 자연흡기 공회전은 Camry와 Mazda6 시험 표본 평균, 터보 공회전은 EPA ALPHA 모델을 사용합니다. 가속 입력은 물리 페달 위치 대신 해당 RPM의 전부하 토크 비율로 적용합니다. 바퀴의 주행 저항과 제동력을 고정 시간 간격으로 적분합니다. 미지원 엔진 토크 구간은 속도 계산에 저항과 제동만 적용하며 비교 화면에 시간을 표시합니다.

자동 변속은 공개 UB80E 차대 시험을 바탕으로 계산합니다. Argonne Camry XLE 61808025·61808027의 저부하 상향과 감속 하향, 61808044의 최대 가속, EPA Camry LE HWFET·US06·가감속 시험의 중간 입력 변속을 사용했습니다. 0.1초 간격 로그에서 단수가 4개 샘플 연속 확인되는 시점을 기록했습니다. EPA의 명령 단수와 페달 위치, Argonne의 CAN 단수와 스로틀 위치를 각각 사용했으며, 원본 채널의 차이는 CSV의 `source` 열로 구분할 수 있습니다. 이벤트는 동일 차량의 반복을 포함합니다. 같은 조건의 변속 차속 중앙값과 표본 수는 **시험 자료** 탭에서 확인할 수 있습니다.

시뮬레이터는 중간 요청을 약한 가속 10%, 중간 가속 50%, 최대 가속 100% 기준점 사이에서 선형 보간합니다. 요청 토크 비율과 시험 페달·스로틀 값은 서로 다른 입력이며, 이 대응은 비교를 위한 근사입니다. 최대 가속에서 4–8단 상향의 자체 실측 표본이 부족해 Toyota 정비 지침의 범위 중앙값을 참고했습니다. 0.32초의 변속 간격과 4 km/h의 상·하향 간격을 두었으며, 엔진 맵 상한 130 RPM 전에는 조기 변속으로 표시합니다. 이 수치는 샘플 범위 내 계산을 위한 가정입니다. 독립 전가속 시험 61808023에서 따로 구한 실측 변속 차속과 시뮬레이션 차속을 비교했습니다. [Toyota 정비 지침](https://estimate.mymitchell.com/t3Portal/document/rm/RM3390U/xhtml/RM1000000012TAW.html?hashId=RM1000000012TAW)

브레이크는 MotorTrend의 Camry XLE 60–0 mph, 122 ft 계측으로 보정했습니다. 일정 감속 등가값에서 그 구간의 평균 도로 저항을 빼서 제동력을 추정했습니다. 주행 실측 검증은 Argonne 61808023 고온 시동 전가속 5회 중 5–55 mph 구간입니다. 60 mph 근처에서 기록된 변속 중 스로틀 후퇴를 피해 끝점을 정했습니다. 원자료는 0.1초 단위이며 속도 임계점 사이를 선형 보간했습니다. 전부하 엔진 교차 검증은 같은 그룹의 다른 두 엔진 이상이 지원하는 RPM에서 제외한 엔진의 원래 배기량으로 예측합니다. MAE, RMSE와 검증 범위를 웹에서 확인할 수 있습니다. 공개된 완성차 검증 사례는 자연흡기 가상 차량 예측에만 적용했습니다.

냉각수 실측은 시험 맵에서 확인할 수 있습니다. 냉각 동역학 계산식은 열용량과 유입열, 방열을 사용하지만, 비교 가능한 냉각계 보정 계수가 없는 평균 모델의 런타임 온도는 자료 부족입니다. 제공한 워밍업 시계열은 Camry 한 대의 공회전 시험입니다. 비교 가능한 부품 전후 시험, 평균 엔진의 과열·과회전 한계, 출력 제한·시동 정지 조건도 현재 적용 가능한 근거가 확인되지 않았습니다. 고부하 85% 표시는 시뮬레이터의 조작 상태 표시입니다.

## 출처

- U.S. Environmental Protection Agency, NVFEL ATAB/NCAT, 엔진·변속기·차대 벤치마킹과 ALPHA. [시험 데이터](https://www.epa.gov/vehicle-and-fuel-emissions-testing/benchmarking-advanced-low-emission-light-duty-vehicle-technology) · [완성 엔진 맵](https://www.epa.gov/vehicle-and-fuel-emissions-testing/combining-data-complete-engine-alpha-maps)
- Argonne National Laboratory, Advanced Mobility Technology Laboratory. Downloadable Dynamometer Database, Camry XLE 61808023 및 61808038과 Accord LX 시험 요약. U.S. Department of Energy 지원. [Argonne D3](https://www.anl.gov/taps/downloadable-dynamometer-database) · [Camry XLE](https://www.anl.gov/taps/d3-2018-toyota-camry-xle) · [Accord LX](https://www.anl.gov/taps/d3-2018-honda-accord-lx)
- Stutenberg 외, 2018 Toyota Camry XLE 차량 시험 및 검증, DOT HS 813 160, 표 7. [NHTSA 자료](https://www.regulations.gov/document/NHTSA-2021-0053-0003)
- Moskalik 외, UB80E 8단 변속기 벤치마킹, SAE 2020-01-1286. [EPA 보고서](https://www.epa.gov/sites/default/files/2020-05/documents/sae-2020-01-1286-benchmark-2018-toyota-camry-ub80e-eight-speed-auto-trans.pdf)
- Toyota, 2018 Camry 사양과 XLE 타이어. [Toyota 카탈로그](https://www.toyotacertified.com/content/dam/tcuv/sections/brochures/en/camry/2018_camry_ebrochure.pdf)
- MotorTrend, Camry XLE 실차 가속·제동 시험. [시험 결과](https://www.motortrend.com/reviews/2018-toyota-camry-first-test-review)
