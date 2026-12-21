#!/usr/bin/env python3
"""Cut the Vermont rows out of the national federal files, unchanged.

Run from this folder after downloading the national files (see README.md for the
addresses). Every kept row is copied as the federal file has it: same header, same
column order, same values. Only rows for other states are dropped. Nothing is
recomputed here. Re-running it must reproduce the CSVs in this folder byte for byte.

    python3 extract_vermont.py <download-dir>

<download-dir> holds the files named in the SOURCES table below.
"""
import csv, io, os, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else '.'

# (output path, zip or csv in SRC, member inside the zip, state column, state test)
CCD = [
    ('ccd-2024-25/ccd_sch_029_2425_w_1a_073025_VT.csv', 'ccd_sch_029_2425_w_1a_073025.zip', 'ccd_sch_029_2425_w_1a_073025.csv'),
    ('ccd-2024-25/ccd_sch_033_2425_l_1a_073025_VT.csv', 'ccd_sch_033_2425_l_1a_073025.zip', 'ccd_sch_033_2425_l_1a_073025.csv'),
    ('ccd-2024-25/ccd_sch_059_2425_l_1a_073025_VT.csv', 'ccd_sch_059_2425_l_1a_073025.zip', 'ccd_sch_059_2425_l_1a_073025.csv'),
    ('ccd-2024-25/ccd_lea_029_2425_w_1a_073025_VT.csv', 'ccd_lea_029_2425_w_1a_073025.zip', 'ccd_lea_029_2425_w_1a_073025.csv'),
    ('ccd-2024-25/ccd_lea_059_2425_l_1a_073025_VT.csv', 'ccd_lea_059_2425_l_1a_073025.zip', 'ccd_lea_059_2425_l_1a_073025.csv'),
]
CRDC = [
    ('crdc-2023-24/SCH_Enrollment_VT.csv', 'SCH/Enrollment.csv'),
    ('crdc-2023-24/SCH_School_Support_VT.csv', 'SCH/School Support.csv'),
    ('crdc-2023-24/SCH_School_Characteristics_VT.csv', 'SCH/School Characteristics.csv'),
    ('crdc-2023-24/LEA_LEA_Characteristics_VT.csv', 'LEA/LEA Characteristics.csv'),
]
IDEA = [
    ('idea-618-lea/bchildcountdisabilitycategorylea2023-24_VT.csv', 'idea_lea_2324.csv'),
    ('idea-618-lea/bchildcountdisabilitycategorylea2024-25_VT.csv', 'idea_lea_2425.csv'),
]


def write(path, header, rows):
    full = os.path.join(HERE, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh, lineterminator='\n')
        w.writerow(header)
        w.writerows(rows)
    print(f'{path}: {len(rows)} rows')


def vt_rows(text_stream, col, ok):
    r = csv.reader(text_stream)
    header = next(r)
    i = header.index(col)
    return header, [row for row in r if ok(row[i])]


for out, zname, member in CCD:
    with zipfile.ZipFile(os.path.join(SRC, zname)) as z, z.open(member) as fh:
        header, rows = vt_rows(io.TextIOWrapper(fh, encoding='latin-1', newline=''), 'ST', lambda v: v == 'VT')
    write(out, header, rows)

with zipfile.ZipFile(os.path.join(SRC, 'crdc_2023-24.zip')) as z:
    for out, member in CRDC:
        with z.open(member) as fh:
            header, rows = vt_rows(io.TextIOWrapper(fh, encoding='latin-1', newline=''), 'LEA_STATE', lambda v: v == 'VT')
        write(out, header, rows)

for out, name in IDEA:
    # The IDEA files start with note lines (extraction date, what -8 and -9 mean)
    # and a blank line, then the header row, which begins with "School Year". Keep
    # the note lines: they say what the suppression codes mean. Vermont's FIPS code
    # is 50, in the second column.
    with open(os.path.join(SRC, name), encoding='utf-8-sig', newline='') as fh:
        r = csv.reader(fh)
        notes = []
        for row in r:
            notes.append(row)
            if row and row[0] == 'School Year':
                break
        else:
            raise SystemExit(f'{name}: header row not found')
        rows = [row for row in r if len(row) > 1 and row[1] == '50']
    # The file's own layout is kept: note lines, blank line, header, Vermont rows.
    write(out, notes[0], notes[1:] + rows)

# IDEA Part B child count, state level (one row per environment and disability category).
# Same layout as the LEA files, but it starts "Year, State Name, ..." and Vermont is
# matched by name (the file has no FIPS column).
with open(os.path.join(SRC, 'idea_state_2425.csv'), encoding='utf-8-sig', newline='') as fh:
    r = csv.reader(fh)
    notes = []
    for row in r:
        notes.append(row)
        if row and row[0] == 'Year':
            break
    else:
        raise SystemExit('idea_state_2425.csv: header row not found')
    rows = [row for row in r if len(row) > 1 and row[1] == 'Vermont']
write('idea-618-state/bchildcountandedenvironment2024-25_VT.csv', notes[0], notes[1:] + rows)
