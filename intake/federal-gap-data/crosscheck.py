#!/usr/bin/env python3
"""Cross-checks for the federal files against what the repo already holds.

Reads only files in this repo. Prints plain numbers; nothing is written. Run from the
repo root:  python3 intake/federal-gap-data/crosscheck.py
"""
import csv, collections, os

R = os.path.join(os.path.dirname(os.path.abspath(__file__)))
ENR = os.path.join(R, '..', 'aoe-enrollment', '2026-dashboard', 'Vermont-Education-Dashboard-Enrollment-2004-2026.csv')


def rows(p):
    return list(csv.DictReader(open(os.path.join(R, p), encoding='utf-8', newline='')))


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


ccd_dir = rows('ccd-2024-25/ccd_sch_029_2425_w_1a_073025_VT.csv')
ccd_tch = rows('ccd-2024-25/ccd_sch_059_2425_l_1a_073025_VT.csv')
ccd_lun = rows('ccd-2024-25/ccd_sch_033_2425_l_1a_073025_VT.csv')
crdc_enr = rows('crdc-2023-24/SCH_Enrollment_VT.csv')
crdc_sup = rows('crdc-2023-24/SCH_School_Support_VT.csv')

print('== School lists')
open_ = [r for r in ccd_dir if r['SY_STATUS_TEXT'] == 'Open']
print('CCD 2024-25 directory rows', len(ccd_dir), 'open', len(open_))
print('CRDC 2023-24 school rows', len(crdc_enr))

# CCD ST_SCHID looks like VT-U146-PS106: the last part is AOE's school id.
def aoe_id(st_schid):
    return st_schid.split('-')[-1]

dash = list(csv.DictReader(open(ENR, encoding='utf-8', newline='')))
fall = [r for r in dash if r['Data Collection Name'] == 'DC#06_FALL_ADM_Official']
by_year = collections.defaultdict(dict)
for r in fall:
    by_year[r['School Year']][r['School Identifier']] = r
for y in ('2025', '2026'):
    print('AOE dashboard fall count, file year', y, 'schools', len(by_year[y]),
          'total', int(sum(num(r['Total']) or 0 for r in by_year[y].values())))

print('== Join: CCD school -> AOE school id (the part after the last dash in ST_SCHID)')
ids_open = {aoe_id(r['ST_SCHID']): r for r in open_}
for y in ('2025', '2026'):
    hit = [i for i in ids_open if i in by_year[y]]
    print(f'file year {y}: {len(hit)} of {len(ids_open)} open CCD schools match an AOE dashboard id;',
          'AOE ids with no CCD match:', len([i for i in by_year[y] if i not in ids_open]))

print('== Join: CRDC COMBOKEY -> CCD NCESSCH')
nces = {r['NCESSCH']: r for r in ccd_dir}
miss = [r['SCH_NAME'] for r in crdc_enr if r['COMBOKEY'] not in nces]
print('CRDC schools found in CCD directory:', len(crdc_enr) - len(miss), 'of', len(crdc_enr), '; missing:', miss[:10])

print('== Special education and English learners, CRDC 2023-24 (school level)')
def tot(rs, cols):
    s = 0; hidden = 0; blank = 0
    for r in rs:
        for c in cols:
            v = num(r[c])
            if v is None: blank += 1
            elif v < 0: hidden += 1
            else: s += v
    return s, hidden
enr = tot(crdc_enr, ['TOT_ENR_M', 'TOT_ENR_F', 'TOT_ENR_X'])
ide = tot(crdc_enr, ['TOT_IDEAENR_M', 'TOT_IDEAENR_F', 'TOT_IDEAENR_X'])
el = tot(crdc_enr, ['TOT_ELENR_M', 'TOT_ELENR_F', 'TOT_ELENR_X'])
print('enrollment', enr, 'IDEA', ide, f'({ide[0]/enr[0]:.1%})', 'EL', el, f'({el[0]/enr[0]:.1%})')
print('(second number = cells with a negative code, counted as hidden, not as zero)')
codes = collections.Counter(r['TOT_ELENR_M'] for r in crdc_enr if num(r['TOT_ELENR_M']) is not None and num(r['TOT_ELENR_M']) < 0)
print('EL male cells with a negative code:', dict(codes))

print('== IDEA Part B child count by local education agency (LEA)')
for y in ('2023-24', '2024-25'):
    lines = list(csv.reader(open(os.path.join(R, f'idea-618-lea/bchildcountdisabilitycategorylea{y}_VT.csv'), encoding='utf-8', newline='')))
    h = next(i for i, l in enumerate(lines) if l and l[0] == 'School Year')
    hdr = lines[h]; data = [dict(zip(hdr, l)) for l in lines[h + 1:] if len(l) > 5]
    c = 'Combined Early Childhood and School Age Total'
    sa = 'School Age All Disabilities'
    vals = [num(d[c]) for d in data]
    print(y, 'LEAs', len(data), 'total (visible cells)', int(sum(v for v in vals if v is not None and v >= 0)),
          'hidden totals', sum(1 for v in vals if v is not None and v < 0),
          'school-age total', int(sum(num(d[sa]) for d in data if num(d[sa]) is not None and num(d[sa]) >= 0)))
    cats = [k for k in hdr if k.startswith('School Age ') and k != sa]
    cells = [num(d[k]) for d in data for k in cats]
    print('   disability-category cells', len(cells), 'hidden (-8 or -9)', sum(1 for v in cells if v is not None and v < 0))

print('== Teachers: CCD 2024-25 vs CRDC 2023-24, schools in both')
t_ccd = {r['NCESSCH']: num(r['TEACHERS']) for r in ccd_tch}
t_crdc = {r['COMBOKEY']: num(r['SCH_FTETEACH_TOT']) for r in crdc_sup}
both = [k for k in t_ccd if k in t_crdc and t_ccd[k] is not None and t_crdc[k] is not None and t_ccd[k] >= 0 and t_crdc[k] >= 0]
print('schools in both with a value in each', len(both),
      'CCD total', round(sum(t_ccd[k] for k in both), 1), 'CRDC total', round(sum(t_crdc[k] for k in both), 1))
import statistics
rat = [t_crdc[k] / t_ccd[k] for k in both if t_ccd[k] > 0]
print('CRDC / CCD per school: median', round(statistics.median(rat), 2), 'min', round(min(rat), 2), 'max', round(max(rat), 2))

print('== Free or reduced-price lunch, CCD 2024-25')
g = collections.Counter((r['LUNCH_PROGRAM'], r['DMS_FLAG']) for r in ccd_lun if r['DATA_GROUP'].startswith('Free and Reduced') and r['TOTAL_INDICATOR'] == 'Education Unit Total')
print('education-unit-total rows by flag:', dict(g))
direct = [r for r in ccd_lun if r['DATA_GROUP'] == 'Direct Certification']
print('direct-certification rows', len(direct), dict(collections.Counter(r['DMS_FLAG'] for r in direct)))

print('== Staff: AOE Teacher and Staff FTE Report (FY2025) vs CCD 2024-25 LEA staff')
try:
    import openpyxl
except ImportError:
    print('openpyxl is not installed; skipped (pip install openpyxl)')
else:
    X = os.path.join(R, '..', 'aoe-staff-fte', 'fy2026', 'edu-teacher-and-staff-fte-report-fy2020-fy2026.xlsx')
    ws = openpyxl.load_workbook(X, read_only=True, data_only=True)['DATA1']
    it = ws.iter_rows(values_only=True)
    hdr = list(next(it))[:20]
    aoe = [dict(zip(hdr, r)) for r in it if r[0] is not None]
    fy25 = [d for d in aoe if d['SY'] == 2025]
    teachers = sum(d['StaffFTE'] or 0 for d in fy25 if d['Subclass'] == 'Teacher')
    counselors = sum(d['StaffFTE'] or 0 for d in fy25 if 'Guidance' in (d['STFCAT'] or ''))
    print('AOE FY2025 teachers', round(teachers, 1), 'guidance counselors', round(counselors, 1))
    lea = rows('ccd-2024-25/ccd_lea_059_2425_l_1a_073025_VT.csv')
    for label in ('Teachers', 'Guidance Counselors'):
        v = sum(float(r['STAFF_COUNT']) for r in lea if r['TOTAL_INDICATOR'] == 'Derived - Major Staffing Category' and r['STAFF'] == label)
        print('CCD', label, round(v, 1))


print('== AIR special education groups from the IDEA state file (Vol. IV Exhibit 12, p. 37, groups disability types)')
TIER = {'Specific learning disability': 'Low', 'Speech or language impairment': 'Low', 'Other health impairment': 'Low',
        'Developmental delay': 'Medium', 'Visual impairment': 'Medium', 'Traumatic brain injury': 'Medium',
        'Autism': 'High', 'Hearing impairment': 'High', 'Orthopedic impairment': 'High',
        'Emotional disturbance': 'High', 'Intellectual disability': 'High',
        'Deaf-blindness': 'Very High', 'Multiple disabilities': 'Very High'}
AIR13 = {'Low': 57.9, 'Medium': 12.0, 'High': 28.9, 'Very High': 1.2}  # Vol. IV Exhibit 13, p. 38
lines = list(csv.reader(open(os.path.join(R, 'idea-618-state/bchildcountandedenvironment2024-25_VT.csv'), encoding='utf-8', newline='')))
h = next(i for i, l in enumerate(lines) if l and l[0] == 'Year')
st = [dict(zip(lines[h], l)) for l in lines[h + 1:] if len(l) > 3]
col = 'Age 5 (School Age)-21'
sa = {d['SEA Disability Category']: num(d[col]) for d in st if d['SEA Education Environment'] == 'Total, School Age'}
total = sa.pop('All Disabilities')
groups = collections.Counter()
for k, v in sa.items():
    groups[TIER[k]] += v
print('school-age (5 to 21) total', int(total), 'sum of the 13 categories', int(sum(sa.values())))
for g in ('Low', 'Medium', 'High', 'Very High'):
    print(f'{g:9s} {int(groups[g]):6d} {groups[g] / total:6.1%}   AIR Exhibit 13: {AIR13[g]}%')
