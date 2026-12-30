globalThis.ilLocal=(()=>{
  let index,promise,last=0;
  function load(refresh=false){
    if(index&&(!refresh||Date.now()-last<3600000))return Promise.resolve();
    if(!promise)promise=fetch('israel-local.json',{cache:'no-cache'}).then(res=>{
      if(!res.ok)throw Error();
      return res.json();
    }).then(data=>{index=israelIndex.build(data);last=Date.now()}).catch(()=>{}).finally(()=>{promise=null});
    return promise;
  }
  function saltNote(){
    const lang=globalThis.document?.documentElement?.lang;
    return lang==='he'?'לפי טופ פארם המוצר כשר פרווה. בדקו את חותמת הכשרות על האריזה.':lang==='es'?
      'Top Pharm indica kosher parve. Comprueba el sello del envase.':
      'Top Pharm lists this as kosher pareve. Check the seal on the package.';
  }
  function pack(n){
    const row=index?.code(n);
    if(row?.key==='salt')return {name:row.category+' · 250 g',hebrew:row.display,
      identityOnly:true,identityProvider:'Top Pharm',identitySource:row.url,
      shelfStatus:'Product identified · Check the package'};
    if(row?.key==='tnuvaCottage')return {name:row.display,hebrew:row.display,
      identityOnly:true,identityProvider:'ShopListil',identitySource:row.url,
      shelfStatus:'Product identified · Check the package'};
    return row?{ilRow:row,name:row.display,shelfStatus:'Product identified · Check package supervision'}:null;
  }
  function freshClaim(r){
    const age=Date.parse(today())-Date.parse(r.date);
    return age>=0&&age<=30*86400000;
  }
  function taraListing(r,n){
    return r.key==='tara' && r.claim==='בהשגחת הבד״ץ' && freshClaim(r) &&
      !n && !context?.fromPhoto;
  }
  function taraTitle(){
    const lang=globalThis.document?.documentElement?.lang;
    return lang==='he'?'כשר לפי טרה · בהשגחת הבד״ץ':lang==='es'?
      'Kosher según Tara · Supervisión Badatz':'Kosher according to Tara · Badatz supervision';
  }
  function suggestions(q,n,limit=10){
    if(!index&&promise)return '';
    if(!index)return '<small>Local catalog unavailable. Check the certifier directly.</small>';
    const rows=index.search(q).filter(r=>!n||!r.code||r.code.padStart(14,'0')===n.padStart(14,'0'));
    if(!rows.length)return '';
    return '<div class="ilHits"><small>'+rows.length+' Israeli results · Choose the exact item</small>'+
      rows.slice(0,limit).map(r=>button('<bdi>'+esc(r.display)+'</bdi><small>'+esc(r.source)+'</small>'+
        (taraListing(r,n)?'<strong class="taraListing" dir="auto">✓ '+esc(taraTitle())+'</strong>':'<small>'+esc(r.kind)+'</small>')+
        (r.category?'<small dir="auto">'+esc(r.category)+'</small>':''),'ilLocal.open('+r.id+')','item')).join('')+
      (rows.length>limit?button('More Israeli results','ilLocal.more('+(limit+20)+')'):'')+'</div>';
  }
  function more(limit){
    const block=document.querySelector('#matches .ilHits');
    if(block&&market==='IL')block.outerHTML=suggestions(context.q,context.n,limit);
  }
  function open(id){
    const r=index?.rows[id];
    if(!r||!context||market!=='IL')return;
    const n=context.n||'',exact=!!n&&index.code(n)===r;
    if(n&&r.code&&!exact)return;
    const fresh=freshClaim(r);
    const tara=r.key==='tara'&&fresh&&r.claim==='בהשגחת הבד״ץ';
    const listed=exact&&context.resolution?context.resolution.type==='listed':
      taraListing(r,n)||(r.key==='osem'&&fresh&&!!r.claim&&!!r.code);
    const category=({'פרווה':'Pareve','חלבי':'Dairy','בשר':'Meat'})[r.claim?.split('|')[0].trim()];
    const name=r.source+' · '+r.display;
    const source=link(new URL(r.url).href,r.key==='salt'?'Top Pharm · Retail listing':r.key==='tnuvaCottage'?'ShopListil · ID only':esc(r.source));
    Object.assign(context,{selected:name,exact,localAuthority:r.source,localSource:source,
      entry:{country:'IL',source:r.url,date:r.date,barcodes:r.code?[r.code]:[]},
      summary:r.claim||r.kind,until:''});
    if(!n&&!context.fromPhoto)globalThis.scanLog?.selectListing(name,listed);
    else save(name,listed?'Kosher listing · Check package':'Unverified',n,name);
    const desc=tara&&listed?taraTitle():tara?'Tara reports Badatz supervision':listed?'Kosher listing · '+(category||'Manufacturer'):r.kind+' · Verify package';
    show('Israeli product check',
      '<div class="status'+(listed?' yes registryVerdict':'')+'"><div>'+esc(desc)+
      (listed&&!tara?'<small>Manufacturer listing · Check the package seal</small>':'')+'</div></div>'+
      (context.marks?.length?markReport(context.marks):'')+'<h3 dir="auto">'+esc(r.display)+'</h3>'+
      (r.category?'<p dir="auto">'+esc(r.category)+'</p>':'')+
      (r.code?'<small>'+(exact?'Matched by barcode':'Listed barcode')+' · '+esc(r.code)+'</small>':'')+
      (r.key==='salt'?'<p>'+esc(saltNote())+'</p>':'')+
      (r.claim?'<p dir="rtl" lang="he">'+esc(r.claim)+'</p>':'')+
      (tara?'<p>Check the exact product and the Badatz seal on your package. No barcode match is available for this listing.</p>':'')+
      (!fresh?'<p>Older reference. Check the current source.</p>':'')+
      (r.key==='tnuvaCottage'?'<p>Retail listing only. Check the printed kosher seal, fat percentage and size on this package.</p>':tara?'':'<p>'+(r.claim?'Compare the package, size, marks and restrictions. The manufacturer’s statement alone cannot verify your package.':'This entry helps identify a product or business. It does not certify your item. Check the current certificate and package.')+'</p>')+
      source+'<small>Source snapshot · '+esc(r.date)+'</small>'+
      (globalThis.scanLog?.deliveryStatus(n)||'')+
      ((listed||tara||r.key==='tnuvaCottage')?button('I verified the package and seal','finish(1)','primary'):'')+
      button('Unsure or different product','finish(0)')+button('Back to search','back()'),r.source);
  }
  return {load,pack,suggestions,open,more,saltNote};
})();
