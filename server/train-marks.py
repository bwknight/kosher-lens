"""Fit rotation-specific nearest-centroid classifiers to printed symbol samples.
Inputs: Chabad Latvia kosher guide p.26 and USDA canned dried beans May 2021 p.23,
rendered via pdftoppm -scale-to 4080 -singlefile -png.
https://chabad.lv/media/pdf/1063/OxGI10635681.pdf
https://www.ams.usda.gov/sites/default/files/media/Commodity_Specification_for_Canned_Dried_Beans_May_2021.pdf
"""
from PIL import Image, ImageFont, ImageDraw, ImageFilter
import numpy as np, json,sys
out=[]
def train(name,im,angle):
    samples=[]
    for delta in (-3,0,3):
        for blur in (0,1.6):
            pic=im.rotate(angle+delta,resample=Image.Resampling.BICUBIC,expand=True).filter(ImageFilter.GaussianBlur(blur))
            pic=pic.point(lambda p:255 if p>115 else 0)
            pic=pic.crop(pic.getbbox())
            samples.append(np.array(pic.resize((16,16),Image.Resampling.BOX))/255)
    v=np.mean(samples,axis=0).flatten()
    v-=v.mean()
    out.append([name,np.rint(v/np.linalg.norm(v)*512).astype(int).tolist()])
for f,boxes in zip(sys.argv[1:3],[
[('OU',116,455,161,498),('OK',115,537,160,581),('Star-K',369,121,411,159),('Badatz Beit Yosef',364,254,409,286),('Badatz Yerushalayim',365,455,444,496)],
[('Kof-K',82,196,140,247),('OU',79,126,130,168),('OK',334,124,397,170),('Star-K',187,126,235,169)]]):
    im=Image.open(f).convert('L').point(lambda p:255-p)
    for name,*box in boxes:
        pic=im.crop(tuple(n*6 for n in box))
        for angle in (-8,0,8):train(name,pic,angle)
for style in ['Sans','Sans-Bold','Serif','Serif-Bold']:
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVu'+style+'.ttf',90)
    for ch in 'DPAREVOUKB0C':
        im=Image.new('L',(170,170));ImageDraw.Draw(im).text((20,20),ch,font=font,fill=255)
        train(ch,im,0)
open('dist/marks.js','w').write('const markWeights='+json.dumps(out,separators=(',',':'))+';\n')
