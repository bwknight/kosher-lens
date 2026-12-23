globalThis.ilLocal=(()=>{
  let index,promise;
  function load(){
    if(!promise)promise=fetch('israel-local.json',{cache:'no-cache'}).then(res=>{
      if(!res.ok)throw Error();
      return res.json();
    }).then(data=>index=israelIndex.build(data)).catch(()=>{promise=null});
    return promise;
  }
  function pack(n){
    const row=index?.code(n);
    return row?{ilRow:row,name:row.display,shelfStatus:'Product identified · Check package supervision'}:null;
  }
  function suggestions(q,n,limit=10){
    if(!index&&promise)return '';
    if(!index)return '<small>Local catalog unavailable. Check the certifier directly.</small>';
    const rows=index.search(q).filter(r=>!n||!r.code||r.code.padStart(14,'0')===n.padStart(14,'0'));
    if(!rows.length)return '';
    return '<div class="ilHits"><small>'+rows.length+' Israeli results · Choose the exact item</small>'+
      rows.slice(0,limit).map(r=>button('<bdi>'+esc(r.display)+'</bdi><small>'+esc(r.source)+' · '+esc(r.kind)+'</small>'+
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
    const fresh=r.date<=today()&&Date.parse(today())-Date.parse(r.date)<=30*86400000;
    const tara=r.key==='tara'&&fresh&&r.claim==='בהשגחת הבד״ץ';
    const listed=r.key==='osem'&&fresh&&!!r.claim&&!!r.code;
    const category=({'פרווה':'Pareve','חלבי':'Dairy','בשר':'Meat'})[r.claim?.split('|')[0].trim()];
    const name=r.source+' · '+r.display;
    const source=link(new URL(r.url).href,esc(r.source));
    Object.assign(context,{selected:name,exact,localAuthority:r.source,localSource:source,
      entry:{country:'IL',source:r.url,date:r.date,barcodes:r.code?[r.code]:[]},
      summary:r.claim||r.kind,until:''});
    if(!n&&!context.fromPhoto)globalThis.scanLog?.selectListing(name,listed);
    else save(name,listed?'Kosher listing · Check package':'Unverified',n,name);
    const desc=tara?'Tara reports Badatz supervision':listed?'Kosher listing · '+(category||'Manufacturer'):r.kind+' · Verify package';
    show('Israeli product check',
      '<div class="status'+(listed?' yes registryVerdict':'')+'"><div>'+esc(desc)+
      (listed?'<small>Manufacturer listing · Check the package seal</small>':'')+'</div></div>'+
      '<h3 dir="auto">'+esc(r.display)+'</h3>'+
      (r.category?'<p dir="auto">'+esc(r.category)+'</p>':'')+
      (r.code?'<small>'+(exact?'Matched by barcode':'Listed barcode')+' · '+esc(r.code)+'</small>':'')+
      (r.claim?'<p dir="rtl" lang="he">'+esc(r.claim)+'</p>':'')+
      (tara?'<p>Check the exact product and the Badatz seal on your package. No barcode match is available for this listing.</p>':'')+
      (!fresh?'<p>Older reference. Check the current source.</p>':'')+
      (tara?'':'<p>'+(r.claim?'Compare the package, size, marks and restrictions. The manufacturer’s statement alone cannot verify your package.':'This entry helps identify a product or business. It does not certify your item. Check the current certificate and package.')+'</p>')+
      source+'<small>Source snapshot · '+esc(r.date)+'</small>'+
      (globalThis.scanLog?.deliveryStatus(n)||'')+
      ((listed||tara)?button('I verified the package and seal','finish(1)','primary'):'')+
      button('Unsure or different product','finish(0)')+button('Back to search','back()'),r.source);
  }
  return {load,pack,suggestions,open,more};
})();
