import openpyxl,sys
f=sys.argv[1]; maxr=int(sys.argv[2]) if len(sys.argv)>2 else 30
wb=openpyxl.load_workbook(f,data_only=False)
for ws in wb.worksheets:
    print("=== sheet",ws.title,ws.max_row,ws.max_column)
    for r in ws.iter_rows(min_row=1,max_row=min(ws.max_row,maxr)):
        vals=[(c.coordinate,c.value) for c in r if c.value is not None]
        if vals: print(vals)
