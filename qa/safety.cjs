const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=process.env.KL_STATE=fs.mkdtempSync(path.join(os.tmpdir(),'kl-qa-'));
const {scanner,fixture,render,scan}=require('./engine.cjs');
const catalog=require('../server/catalog-admin.cjs').active;
const {audit}=require('../server/catalog-quality.cjs');
const scans=require('../server/scans.cjs');
const countries=Object.keys(require('../server/check-sources.cjs').countries);
const code='7290016104158',other='7290004127800';
const status=(country='IL',barcode=code)=>scans.productStatus({country,barcode});
const event=(country,barcode)=>({id:crypto.randomUUID(),country,barcode,name:'private name',at:Date.now(),reported:false,seq:1,result:'unverified',method:'barcode'});
try{
  console.log('Catalog',audit(catalog));
  const {IL}=catalog.lists;
  for(const [ref,pattern,supervisor] of [['212069',/WATERMELON/i,'OU'],['212105',/^milk chocolate$/i,'משולש K']]){
    const row=IL.find(x=>x[6]===ref&&pattern.test(x[0]));
    assert(row&&row[5]===supervisor&&row[13].includes(supervisor),'Lost package restrictions '+ref);
  }
  const invalid=[...IL];invalid[0]=[...invalid[0]];invalid[0][7]='31/02/2027';
  assert.throws(()=>audit({...catalog,lists:{IL:invalid}}),/expiry/);
  for(const expiry of ['invalid','31/02/2027','01/03/2026',''])assert.equal(scanner.active(expiry,'2026-12-22'),false);
  assert(scanner.active('22/12/2026','2026-12-22'));
  const item={stato:'P',sezione:'snack',codici:[code]};
  assert(scanner.unconditionalItalianRecord(item,[]));
  for(const patch of [{simbolo:true},{note:'lot 10 only'},{note_en:'requires seal'},{stato:'?'},{sezione:''}]){
    assert(!scanner.unconditionalItalianRecord({...item,...patch},[]));
  }
  assert(!scanner.unconditionalItalianRecord(item,[{sezione:'snack'}]));
  assert.deepEqual(scanner.barcodeIds([item,{...item,codici:[other]}],code),[0]);
  assert.deepEqual(scanner.barcodeIds([item,item],code),[0,1]);
  for(const c of [code,other])for(let i=0;i<c.length;i++)for(let d=0;d<10;d++){
    if(c[i]==d)continue;
    assert(!scanner.valid(c.slice(0,i)+d+c.slice(i+1)));
  }
  for(const country of countries){
    const a=event(country,code),b=event(country,code);
    scans.ingest([a,a,b]);
    const review={id:a.id,seq:1,version:0,decision:'kosher',note:'private'};
    scans.review(review);
    assert.deepEqual(status(country,'0'+code),{decision:'kosher',name:'',previousScan:false});
    for(const region of countries)if(region!==country)assert.deepEqual(status(region),{});
    assert.deepEqual(status(country,other),{});
    assert.throws(()=>scans.review({...review,decision:'not-kosher'}),/changed/);
    scans.review({...review,version:1,decision:'not-kosher'});
    assert.equal(status(country).decision,'not-kosher');
    scans.review({...review,version:2,decision:'unresolved'});
    assert.deepEqual(status(country),{});
  }
  const row=event('IL',code);
  scans.ingest([row]);scans.review({...row,version:0,decision:'kosher'});
  const clock=Date.now;
  try{Date.now=()=>clock()+91*86400000;assert.deepEqual(status(),{})}finally{Date.now=clock}
  const empty=render(320,120,(g,w,h)=>{g.fillStyle='white';g.fillRect(0,0,w,h)});
  assert.equal(scan(empty,'IL'),'');assert.equal(scanner.detectMarks(empty).length,0);
  const sheet=render(512,512,g=>{g.drawImage(fixture(code),0,0);g.drawImage(fixture(other),0,256)});
  assert.equal(scan(sheet,'IL'),'','Multiple products need selection');
  // Simulate uneven exposure and a horizontal reflection splitting one barcode.
  const salt='7290000523514';
  const bottle=render(576,1024,g=>{
    g.fillStyle='#ddd';g.fillRect(0,0,576,1024);
    g.drawImage(fixture(salt),161,475,256,200);
    const p=g.getImageData(161,475,256,200);
    for(let i=0;i<256*200;i++){
      const x=i%256,y=Math.floor(i/256);
      const v=(p.data[4*i]<100?20:122)+Math.floor(68*x/256)+(y>94&&y<107?200:0);
      p.data.fill(v,i*4,i*4+3);
    }
    g.putImageData(p,161,475);
  });
  assert.equal(scanner.photoBarcode(bottle).code,salt);
  assert.equal(scan(bottle,'IL'),salt);
  const bad=fixture('7290016104159');
  assert.equal(scan(bad,'IL'),'','Reject corrupt guard/checksum');
  console.log('Critical decisions and cross-device barcode isolation passed for '+countries.length+' markets');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
