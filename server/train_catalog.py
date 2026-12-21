"""Fit local color and brightness prototypes from labeled catalog crops.
Usage: python train_catalog.py scribd.html cover.jpg cup.jpg
No source images are copied into the build.
"""
import html, json, re, sys, unicodedata
from collections import Counter
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance
page, cover, cup=sys.argv[1:]
text=Path(page).read_text().split('data-e2e="bot-text">')[1].split('</div>')[0]
lines=html.unescape(re.sub('<[^>]+>','\n',text)).splitlines()
def tokens(s):
    return set(re.findall('[a-z]{4,}',unicodedata.normalize('NFKD',s.lower()).encode('ascii','ignore').decode()))
# Document frequencies are restricted to terms also found in the VKC register.
known=set().union(*(tokens(p['brand']+' '+p['name']) for p in json.load(open('dist/colombia.json'))))
freq=Counter(w for line in lines for w in tokens(line)&known)
def fit(path,box):
    crop=Image.open(path).convert('RGB').crop(box)
    samples=[]
    for angle in [-5,0,5]:
        for brightness in [.85,1,1.15]:
            im=ImageEnhance.Brightness(crop.rotate(angle,resample=Image.Resampling.BILINEAR,fillcolor='white')).enhance(brightness)
            rgb=np.array(im.resize((12,12),Image.Resampling.BOX)).astype(float)
            samples.append(np.stack([rgb.mean(axis=2),rgb[:,:,0]-rgb[:,:,1],rgb[:,:,2]-rgb[:,:,1]],axis=2))
    return np.rint(np.mean(samples,axis=0)).astype(int).flatten().tolist()
data=dict(cup=fit(cup,(192,464,852,1165)),noel=fit(cover,(115,152,207,244)),freq=dict(freq))
Path('dist/catalog.js').write_text('const coCatalog='+json.dumps(data,separators=(',',':'))+';\n')
print(len([l for l in lines if l.strip()]),len(freq))
