const fs=require('fs'),vm=require('vm'),assert=require('assert'),{createCanvas}=require('@napi-rs/canvas');
global.window={};
const elements={},db={},el=()=>({classList:{add(){},remove(){}},value:'',focus(){},blur(){},showModal(){},querySelector(){},append(){},prepend(){},style:{},add(){},setAttribute(){}});
let env={ajdut:require("./ajdut-records.json").records,assert,console,document:{querySelector:s=>elements[s]??=el(),querySelectorAll:()=>[],createElement:t=>t==='canvas'?createCanvas(1,1):el()},lucide:{createIcons(){}},Option:class{},window:{addEventListener(){}},ZXingBrowser:require(process.cwd()+'/dist/z.js'),localStorage:{getItem:k=>db[k],setItem:(k,v)=>db[k]=v},setTimeout,clearTimeout,Response,DecompressionStream,AbortSignal,fetch:async p=>new Response(fs.readFileSync('dist/'+p))};
const run=s=>vm.runInNewContext(s,env);
for(let x of ['catalog','match','marks','detect','versions','product-data','resolution','signals','country-data','ajdut','local','visual','shelf-detect','shelf','app'])run(fs.readFileSync('dist/'+x+'.js','utf8'));
run(`(async()=>{
const it=await (await fetch("italy.json")).json(),data=it.prodotti;
let codes=Object.keys(byGTIN),bad=0,missing=0;
for(let [i,p] of data.entries())for(let c of p.codici||[]){
if(!valid(c))bad++;else if(!byGTIN[c.padStart(14,'0')]?.some(r=>r[0]===i))missing++;
}
console.log('codes',codes.length,'ambiguous',codes.filter(c=>byGTIN[c].length>1).length,'invalid raw',bad,'missing',missing);
for(let c of codes){assert(valid(c));for(let [i] of byGTIN[c])assert(barcodeIds([data[i]],c).length)}
const demo=sampleShelfCanvas();
const warped=straighten(demo,[[22,12],[975,6],[996,732],[8,727]]);
assert(warped);assert.equal(shelfLayout(warped,2,2).map(b=>shelfCode(shelfCrop(warped,b))).filter(Boolean).length,4);
const fp=smallPrint(demo),bt={x:0,y:0,w:.5,h:.5,fingerprint:fp,id:7};
assert.equal(matchTrack({...bt,x:.04},fp,[bt]).id,7);assert(!matchTrack({...bt,x:.4},fp,[bt]));assert(!matchTrack(bt,new Uint8Array(256),[bt]));
console.log("Tracking and perspective passed");
market="AR";for(const [id,[name,note,ns]] of Object.entries(ajdut))for(const n of ns){assert(valid(n));assert.equal(regional(n).name,name);assert.equal(codeInfo(n,data).type,"review");assert(regional(n).source.endsWith("/"+id));market="US";assert(!regional(n));market="AR"}
market="IL";assert.equal(regional("7290018893746").row,4524);assert((await loadList())[4524][1].includes("7290018893746"));
for(let m of Object.keys(markets)){
picker.value=m;change();assert(!hist.length);assert($('#source').innerHTML.includes(area().url));
let count=0;
for(let c of codes){
let d=codeInfo(c,data,it.note);if(d.type==='listed'){
count++;assert(m==='IT');assert(byGTIN[c].length===1);let p=data[byGTIN[c][0][0]];assert(!p.simbolo&&!p.note&&!p.note_en&&p.stato&&!it.note.some(a=>a.sezione===p.sezione));
}
let bad=c.slice(0,-1)+(+c.slice(-1)+1)%10;assert(!valid(bad)&&codeInfo(bad,data).type==='review')
}
startShelf();freezeShelf(demo);
while(!shelfSession.boxes.every(b=>b.done))await new Promise(r=>setTimeout(r,10));
let boxes=shelfSession.boxes;assert.equal(boxes.map(b=>b.code).join(','),'8005613000005,8019428000105,1234567890128,5411188122890');assert.equal(boxes.filter(b=>b.type==='listed').length,m==='IT'?1:0);
await openShelfItem(1);assert(box.innerHTML.includes(area().authority));assert(box.innerHTML.includes('Back to shelf'));
if(area().kind){assert($('#matches').innerHTML.includes(area().url));$('#external').onclick();assert($('#verify').innerHTML.includes('finish(-1)'))}
for(let n of [1,-1,0]){finish(n);assert.equal(boxes[1].type,n===1?'listed':n===0?'review':'negative')}
shelfReturn();assert(shelfSession.boxes===boxes);dlg.onclose();
await lookup('1234567890128',true);assert(!box.innerHTML.includes('class="status yes'));assert(box.innerHTML.includes(area().authority));
$('#term').value=({IT:'Tassoni Cedrata',CO:'Alpina Avena Natural',IL:'Nutella B Ready'})[m]||'Café & Milk 100 g';await checkName($('#term').value);
if(area().kind)assert($('#matches').innerHTML.includes(area().url));else assert($('#matches').innerHTML.includes('record('),$('#matches').innerHTML);
for(const group of Object.values(identities))for(const [key,[name,n,v]] of Object.entries(group)){assert(valid(n)&&n.padStart(14,'0')===key);assert(!v||v.length===256);assert(catalogIdentity(n));if(!byGTIN[key])assert.equal(codeInfo(n,data).type,'review')}console.log(m,count,'ok');
}
picker.value="AR";change();await lookup("7790045001591",true);assert($("#matches").innerHTML.includes("producto/4081"));picker.value="IL";change();await lookup("7290018893746",true);assert(box.innerHTML.includes("CHOCKETA"));assert(box.innerHTML.includes("30/07/2027"));
assert(valid("7290003643387"));await lookup("7290003643387");assert(box.innerHTML.includes("Sugat White Sugar · 1 kg jar"));assert(!box.innerHTML.includes("&quot;"));assert($("#sugarRecords").innerHTML.includes("סוגת"));assert($("#sugarRecords").innerHTML.includes("SUDZUCKER"));assert(!context.exact);assert.equal(codeInfo("07290003643387",data).status,"Product identified · Check manufacturer and origin");market="US";assert(!domesticPackage("7290003643387"));market="IL";
for(const query of ["במבה","Bamba","Osem Bamba","במבה אסם"]){
  $("#term").value=query;await checkName(query,"","No clear text","","",true,false,true);
  assert.equal(($("#matches").innerHTML.match(/openSnack/g)||[]).length,3);
}
assert(snackSuggestions("במבה נוגט").includes("Nougat"));
assert(!snackSuggestions("במבה נוגט").includes("Classic"));
assert(!snackSuggestions("Bambara"));
for(const s of osemSnacks)for(const code of Object.keys(s.packs)){
  assert(valid(code),code);
  await lookup(code);
  assert(context.exact&&box.innerHTML.includes(s.name)&&box.innerHTML.includes("osem-nestle.co.il"),code);
  assert.equal(codeInfo("0"+code,data).name,context.selected);
}
market="US";assert(!snackSuggestions("Bamba"));assert(!domesticPackage("7290000066318"));market="IL";
assert.strictEqual(importSearchRows(idx),idx);
for(const query of ["ben and jerrys ice cream","Ben & Jerry’s","Ben & Jerry's Cookie Dough","בן אנד ג׳ריס","גלידת בן וג'ריס","בן & גריס"]){
  $("#term").value=query;await checkName(query);
  assert($("#matches").innerHTML.includes("openIceCreamListing()"),query);
}
openIceCreamListing();
assert(!context.exact);assert(box.innerHTML.includes("badatz.biz"));assert(box.innerHTML.includes("seal only"));
assert(!isLocalIceCream("Ben cream")&&!isLocalIceCream("Jerry's pizza"));
market="US";assert(!isLocalIceCream("Ben and Jerrys"));market="IL";
$("#term").value="Nutella biscuits";await checkName("Nutella biscuits");
assert(!$("#matches").innerHTML.toLowerCase().includes("nutella peanut"));
for(let base=0;base<idx.length;base+=1000){
  const chunk=await unpack("r"+base/1000);
  assert.equal(chunk.length,Math.min(1000,idx.length-base));
  chunk.forEach((row,i)=>assert(registryAligned(idx[base+i],row)));
}
const sample=(await unpack("r4"))[524];
assert(registryAligned(idx[4524],sample));assert(registryAligned(idx[4524].slice(0,4),sample));
assert(!registryAligned(idx[4524],[...sample.slice(0,3),"wrong",...sample.slice(4)]));
for(const query of ["Sugat White Sugar","סוגת סוכר לבן","Sugat White Sugar 1 kg jar"]){
  $("#term").value=query;await checkName(query);
  const html=$("#matches").innerHTML;assert(html.includes("SUDZUCKER"),html.slice(0,250));
  for(const [,id] of html.matchAll(/record[(]([0-9]+)[)]/g))assert(sugatImporter(idx[id]));
}
market="CA";assert(!visualNames([{i:0,score:.86}],[{marca:"Foreign"}]).length);market="IL";
await lookup("7290002564928");assert(box.innerHTML.includes("Badatz Beit Yosef"));assert(!box.innerHTML.includes("suggestions"));assert(!box.innerHTML.includes('class="status yes'));
$("#packageUnsure").onclick();assert(box.innerHTML.includes("Unverified"));await lookup("07290002564928");$("#packageYes").onclick();assert(box.innerHTML.includes("Kosher · Pareve · Seal confirmed by you"));assert.equal(codeInfo("7290002564928",data).type,"review");
assert.equal(photoCodes('07290002564928','7290002564928').length,1);
assert.equal(photoCodes('7290004127800','7290002564928').length,2);
const jarCode='7290000446547';
assert(valid(jarCode));assert(domesticPackage(jarCode).peanut);
assert(peanutJar('2026-12-28').fresh);assert(!peanutJar('2027-02-01').fresh);
assert(jarText('B&D חמאת בוטנים טבעית 350 גרם').exact);
assert(jarText('B and D Natural Peanut Butter 350g').exact);
assert.equal(photoCodes('EAN-8: 96385074','7290000446547').length,2);
assert.equal(photoCodes('96385074').length,0);
assert.equal(photoCodes('ברקוד: 7290000446547')[0],'7290000446547');
const naturalJar='B&D Natural Peanut Butter 350 g';
assert(jarText(naturalJar+'\\nNutrition per 100 g\\nFat 52 g').exact);
assert(jarText('B&D חמאת בוטנים טבעית 350 גרם\\nל-100 גרם\\nשומן 52 גרם').exact);
assert(!jarText(naturalJar+'\\nNet weight 100 g').exact);
assert(!jarText(naturalJar+'\\nמשקל נקי 40 גרם').exact);
assert(!jarText(naturalJar+'\\n0.5 kg').exact);
for(const wrong of ['R&B Natural Peanut Butter 350g','B&D Natural Crunchy Peanut Butter 350g','B&D Natural Peanut Butter 1kg','B&D חמאת בוטנים טבעית 500 גרם'])
  assert(!jarText(wrong).exact);
await lookup(jarCode);
assert(box.innerHTML.includes('Pricez'));assert(box.innerHTML.includes(jarCode));
assert.equal(box.innerHTML.includes('registryVerdict'),peanutJar().fresh);
assert.equal(codeInfo(jarCode,data).type,peanutJar().fresh?'listed':'review');
await lookup(jarCode,true,'','',{marks:[{name:'Badatz Beit Yosef',score:.97}]});
assert(!box.innerHTML.includes('registryVerdict'));
await checkName('B&D','','B&D חמאת בוטנים טבעית 350 גרם','','',true,false,false,[{name:'Badatz Yerushalayim',score:.91}]);
assert(box.innerHTML.includes(jarCode));assert.equal(box.innerHTML.includes('registryVerdict'),peanutJar().fresh);
market='US';assert(!domesticPackage(jarCode));market='IL';
const sealFixture={name:'Badatz Beit Yosef',score:.96,designation:'Pareve'};
await lookup('7290002564928',true,'','',{marks:[sealFixture]});
assert(box.innerHTML.includes('Matching seal detected'));
assert(box.innerHTML.includes('packageYes'));
assert.equal(context.marks[0].name,sealFixture.name);
for(const wrong of [{designation:'D'},{score:.60},{name:'OU'}]){
  await lookup('7290002564928',true,'','',{marks:[{...sealFixture,...wrong}]});
  assert(!box.innerHTML.includes('Matching seal detected'));
}
const labelFixture={fromPhoto:true,q:'Example 250 g',text:'Kosher Dairy',marks:[{name:'OU',designation:'D',score:.92}]};
for(const caution of ['Certification revoked','הכשרות הוסרה','non-kosher','איננו כשר','Sin certificación kosher']){
  assert(!printedKosher({...labelFixture,text:'Kosher Dairy\\n'+caution}));
  assert(!jarText(naturalJar+'\\n'+caution).exact);
  await lookup(jarCode,true,'',caution,{marks:[]});
  assert(box.innerHTML.includes('Review required')&&!box.innerHTML.includes('registryVerdict'));
}
for(const label of ['Kosher Dairy\\nNo added sugar','כשר חלבי\\nללא תוספת סוכר'])
  assert(printedKosher({...labelFixture,text:label}));
assert(printedKosher(labelFixture).includes('Kosher according to label'));
assert(printedKosher({...labelFixture,text:'כשר חלבי'}));
for(const change of [{text:'Not kosher dairy'},{text:'Kosher Pareve'},{text:'Kosher Dairy\\nKosher Pareve'},{familyOnly:true},{warning:true},{q:''},{marks:[]},{marks:[...labelFixture.marks,sealFixture]}])
  assert(!printedKosher({...labelFixture,...change}));
market="US";assert(!domesticPackage("7290002564928"));market="IL";assert(!domesticPackage("7290002564929"));
picker.value='CO';change();$('#term').value='Alpina Papilla Trigo Miel';await checkName('Alpina Papilla Trigo Miel');console.log($('#matches').innerHTML.slice(0,130));
market="IT";italy=it;
let compared=0;
for(const c of codes){
  const tile=resolveScan(codeInfo(c,data,it.note),null);
  await lookup(c);
  const expected=byGTIN[c].length===1&&unconditionalItalianRecord(data[byGTIN[c][0][0]],it.note);
  assert.equal(tile.type==='listed',expected,c);
  assert.equal(box.innerHTML.includes('class="status verdict yes'),expected,'detail '+c);
  assert.notEqual(resolveScan(codeInfo(c,data,it.note),{decision:'not-kosher'}).type,'listed');
  compared++;
}
assert(compared>100);
console.log('Barcode and shelf parity on real Italian GTINs:',compared);
const shared=codes.find(c=>byGTIN[c].length>1);await lookup(shared);await record(byGTIN[shared][0][0]);assert(!context.exact);assert(!box.innerHTML.includes("Listed by ARI · Review"));
assert(!unconditionalItalianRecord({stato:"P",sezione:"Example"},[{sezione:"Example"}]));
const sampleRecord={...data[0],marca:"Rummo",nome:"Rigatoni No. 50",formato:"500 g",codici:[]};
italy={...it,prodotti:[sampleRecord]};$("#term").value="Rummo Rigatoni No. 50 500 g";await checkName($("#term").value);assert($("#matches").innerHTML.includes("record(0)"));italy=it;
assert(!valid(7290003643387));assert(!active("31/02/2099"));assert(!active("unknown"));assert(active("29/02/2028","2028-02-29"));
market="GB";assert.match(codeInfo("8019428000105",data).status,/Identity only/);
market="IL";$("#term").value="סוגת סוכר לבן";await checkName("סוגת סוכר לבן");assert($("#matches").innerHTML.includes("Importer: סוגת"));assert($("#matches").innerHTML.includes("Origin:"));
const jar="7290016104158";
assert(codeInfo("7290004127800",[]).name.includes("White cheese 5%"));
assert(valid(jar));assert(codeInfo(jar,[]).name.includes('date syrup'));
assert(!labelEvidence('לא מאושר'));assert(labelEvidence('כשר לפסח פרווה').includes('כשר לפסח'));
await lookup(jar,true,'','כשר לפסח');
assert(box.innerHTML.includes('date syrup')&&box.innerHTML.includes('כשר לפסח')&&!box.innerHTML.includes('class="status verdict yes'));
globalThis.scanLog={begin(){},save(){},deliveryStatus(){},productStatus:async()=>({decision:'kosher',previousScan:false})};
await lookup(jar);
assert(box.innerHTML.includes('Admin review')&&box.innerHTML.includes('class="status verdict yes')&&box.innerHTML.includes('date syrup'));
for(const pack of [packageSeed.peanut,...packageSeed.snacks]){
  const expected=scanPolicy.fresh(pack.date,today());
  for(const review of [null,{decision:'kosher'}]){
    scanLog.productStatus=async()=>review;
    await lookup(pack.code);
    assert.equal(box.innerHTML.includes('registryVerdict'),expected,pack.name);
    assert.equal(resolveScan(codeInfo(pack.code,data),review).type==='listed',expected,pack.name);
  }
}
scanLog.productStatus=async()=>({decision:'not-kosher',name:'<unsafe>'});
await lookup(jar);assert(box.innerHTML.includes('Not kosher')&&!box.innerHTML.includes('<unsafe>'));
for(const method of ['barcode','catalog','reviewed']){
  await lookup(jarCode,false,'','',null,method);
  assert(box.innerHTML.includes('Not kosher')&&!box.innerHTML.includes('openCatalogResult')&&!box.innerHTML.includes('registryVerdict'));
}
scanLog.resume=()=>{};
const tiles=shelfLayout(demo,2,2).map((b,i)=>({...b,code:[jarCode,'0'+jarCode,'1234567890128',jarCode][i],done:true,read:true,type:'listed'}));
const pages=[tiles.slice(0,3),tiles.slice(3)];
shelfSession={src:demo,boxes:pages[0],groups:pages,page:0,active:-1,check:()=>({type:'listed'})};
tiles[1].pendingReview=true;
await openShelfItem(0);
assert(box.innerHTML.includes('Not kosher'));
shelfReturn();
assert.deepEqual(tiles.map(b=>b.type),['negative','negative','listed','negative']);
assert.equal(tiles[0].tile.className,'negative');
assert(!tiles[1].pendingReview&&!shelfSession.check);
scanLog.productStatus=async()=>null;
await openShelfItem(0);
shelfReturn();
assert.equal(tiles[0].tile.className,'review');
assert.equal(tiles[3].type,'review');
scanLog.productStatus=async()=>({decision:'kosher',name:'Sample'});
tiles[2].type='review';
await openShelfItem(2);
shelfReturn();
assert.equal(tiles[2].tile.className,'listed');
assert(tiles[2].adminReviewed);
tiles[2].warning='Read from wider crop';
await openShelfItem(2);
shelfReturn();
assert.equal(tiles[2].tile.className,'review');
assert(tiles[2].status.includes('Check barcode'));
delete tiles[2].warning;
await openShelfItem(2);
shelfReturn();
scanLog.productStatus=async()=>null;
await openShelfItem(2);
shelfReturn();
assert.equal(tiles[2].tile.className,'review');
endShelf();
await lookup(jarCode,false,'','',null,'reviewed');
assert(box.innerHTML.includes('Review required')&&!box.innerHTML.includes('verdict yes'));
scanLog.productStatus=async()=>({decision:'kosher',previousScan:true});
await lookup(jar);assert(box.innerHTML.includes('Review required')&&!box.innerHTML.includes('verdict yes'));
scanLog.productStatus=async()=>({decision:'kosher'});
market="IT";await lookup("8005613000005");assert(box.innerHTML.includes("Review required"));
scanLog.productStatus=async()=>({decision:'not-kosher'});
await lookup("8019428000105");assert(box.innerHTML.includes("Review required"));
market="IL";
delete globalThis.scanLog;
const il=await unpack('index');let rows=[];for(let i=0;i<30;i++)rows.push(...await unpack('r'+i));console.log('IL',il.length,rows.length,'active',il.filter(r=>active(r[3],'2026-12-15')).length,'indexed');console.log('CO',colombia.length,'IT',data.length);
})()`).catch(e=>{console.error(e);process.exitCode=1})
