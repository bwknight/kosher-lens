"""Convert the VKC directory into the app's searchable snapshot."""
import csv, json, urllib.request, io
from pathlib import Path

source = 'https://koshervkc.com/wp-content/uploads/kosher/productos-kosher.csv'
with urllib.request.urlopen(source, timeout=30) as response:
    rows = csv.reader(io.StringIO(response.read().decode('utf-8-sig')), delimiter=';')
    assert next(rows)[:3] == ['Nombre','Marca','Estatus']
    products = []
    for row in rows:
        if not any(row): continue
        assert not any(row[6:])
        name,brand,status,category,maker,note = map(str.strip,row[:6])
        if status == 'PDF': continue  # category guidance only
        assert name and status in ('Lácteo','Parve','Cárnico')
        products.append(dict(name=name,brand=brand,status=status,category=category,maker=maker,note=note))
assert products
Path('dist/colombia.json').write_text(json.dumps(products,ensure_ascii=False))
