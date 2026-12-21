function regional(n){
  if(!n||!valid(n))return null;
  const key=n.padStart(14,'0');
  if(market==='AR')return typeof ajdutLookup==='function'?ajdutLookup(n):null;
  if(market==='IL'&&key==='07290018893746'&&listVersions.IL.version==='7fdd4b4fd784'&&active('30/07/2027')){
    return {name:'CHOCKETA PRETZELS TOMATO HERBS',note:'Check all lot and date restrictions and the original packaging.',source:listVersions.IL.source,authority:'Chief Rabbinate',date:listVersions.IL.date,row:4524};
  }
  return null;
}
function savedProduct(n){
  if(!n||!valid(n))return '';
  const hits=new Set(confirmedExamples().filter(e=>e.country===market&&e.barcode&&e.barcode.padStart(14,'0')===n.padStart(14,'0')).map(e=>e.name));
  return hits.size===1?[...hits][0]:'';
}
function photoLibrary(){
  endShelf();
  show('My package photos','<p>Save a product for '+esc(area().name)+'. Add up to 8 views of the same package, or save just the barcode. Saved names are suggestions only.</p>'+
    '<label for="refName">Brand, variety and size</label><input id="refName" maxlength="180" placeholder="Product name">'+
    '<label for="refCode">Barcode (optional)</label><input id="refCode" inputmode="numeric" placeholder="EAN or UPC">'+
    button('Find name and photo by barcode','fetchReference()')+
    '<small>Optional lookup sends only the barcode to Open Food Facts. Check the name and package before saving.</small><div id="refPreview"></div>'+
    '<label for="refFiles">Your photos</label><input id="refFiles" type="file" multiple accept="image/*">'+
    button('Save on this device','addReferences()','primary')+
    '<p role="status" id="refStatus">'+confirmedExamples().length+' / 180 local references. Only names, codes and visual fingerprints are saved.</p>'+
    '<details><summary>Contribute examples</summary><p>Export names, barcodes and visual fingerprints for this country. Share the file manually with your administrator only if you want these details distributed to other scanners. No photos or certification decisions are included.</p>'+
    button('Export examples for review','exportExamples()')+'</details>'+
    button('Clear these references','clearReferences()')+button('Back to shelf scanner','startShelf()'));
}
function clearReferences(){
  if(!confirm('Remove all saved product references for '+area().name+' on this device?'))return;
  localStorage.removeItem('examples-'+market);photoLibrary();
}
async function fetchReference(){
  const n=$('#refCode').value.trim(),status=$('#refStatus'),preview=$('#refPreview'),t=run;
  preview.replaceChildren();
  if(!valid(n)){status.textContent='Enter a valid barcode first.';return}
  status.textContent='Looking up barcode…';
  try{
    const r=await fetch('https://world.openfoodfacts.org/api/v2/product/'+n+'.json?fields=brands,product_name,quantity,image_front_small_url',{signal:AbortSignal.timeout(10000)});
    const p=(await r.json()).product;
    if(run!==t||$('#refCode').value.trim()!==n)return;
    if(!p)throw Error();
    $('#refName').value=[p.brands,p.product_name,p.quantity].filter(Boolean).join(' ').slice(0,180);
    status.textContent='Check the suggested name before saving. You can add your own photos.';
    if(!p.image_front_small_url?.startsWith('https://images.openfoodfacts.org/'))return;
    const img=new Image();img.crossOrigin='anonymous';img.src=p.image_front_small_url;
    try{await img.decode()}catch{return}
    if(t!==run||$('#refCode').value.trim()!==n)return;
    img.alt='Open Food Facts package';img.style.maxWidth='100%';img.dataset.code=n;
    preview.innerHTML='<small>'+link('https://world.openfoodfacts.org/product/'+n,'Open Food Facts contributors')+' · '+link('https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0')+'</small><label><input type="checkbox" id="refUse" style="width:auto"> Include this image</label>';
    preview.prepend(img);
  }catch{status.textContent='No name available. Enter the name and add your own photos.'}
}
async function addReferences(){
  const name=$('#refName').value.trim(),barcode=$('#refCode').value.trim(),status=$('#refStatus'),t=run;
  const files=Array.from($('#refFiles').files),front=$('#refUse')?.checked&&$('#refPreview img');
  if(!name||(!files.length&&!front&&!barcode)||files.length>8||barcode&&!valid(barcode)||front&&front.dataset.code!==barcode){status.textContent='Check the product name and barcode. Supply a barcode or 1–8 photos of this item.';return}
  const saveButton=$('#refFiles').nextElementSibling;saveButton.disabled=true;
  try{
    const vectors=[];
    for(const file of [...files,...(front?[front]:[])]){
      status.textContent='Reading photo '+(vectors.length+1)+'…';
      const img=file===front?file:await createImageBitmap(file);
      try{
        if(t!==run)return;
        const hits=await runVision(shelfCanvas(img,900));
        if(t!==run)return;
        vectors.push(hits.vector);
      }finally{img.close?.()}
    }
    if(!vectors.length)vectors.push([]);
    const old=confirmedExamples().filter(e=>!vectors.some(v=>v.length?v.join()===e.vector.join():barcode===e.barcode&&!e.vector.length));
    const rows=vectors.map(vector=>({name,barcode,vector,country:market,source:'user',date:new Date().toISOString()}));
    localStorage.setItem('examples-'+market,JSON.stringify(rows.concat(old).slice(0,180)));
    status.textContent='Saved '+name+' for '+area().name+'. Check the official source separately.';
    $('#refName').value=$('#refCode').value=$('#refFiles').value='';$('#refPreview').replaceChildren();
  }catch{status.textContent='Could not save. Try a smaller photo or check available storage.'}
  finally{saveButton.disabled=false}
}
// OFF supplies product identity only. No certification fields are imported.
function catalogIdentity(code){
  if(!valid(code)||typeof identities==='undefined')return null;
  const key=code.padStart(14,'0');
  return identities[market]?.[key]||Object.values(identities).map(group=>group[key]).find(Boolean);
}
function suggestions(){
  const personal=confirmedExamples();
  if(typeof coCatalog!=="undefined")for(const r of coCatalog.reviewedViews||[]){
    if(r.country===market)personal.push({name:r.name,vector:r.vector});
  }
  if(typeof identities==='undefined')return personal;
  const seen=new Set();
  for(const entries of [identities[market]||{},...Object.values(identities)]){
    for(const [name,barcode,vector] of Object.values(entries)){
      if(!vector||seen.has(barcode))continue;
      personal.push({name,barcode,vector});seen.add(barcode);
    }
  }
  return personal;
}
function dataCredit(){
  const catalog=typeof identities==='undefined'?{}:identities;
  const codes=[...new Set(Object.values(catalog).flatMap(c=>Object.values(c).map(x=>x[1])))];
  return '<p>Additional package names and barcodes from '+link('https://world.openfoodfacts.org/','Open Food Facts contributors')+' · '+link('https://opendatacommons.org/licenses/odbl/1-0/','ODbL')+'. Image fingerprints derived from package photos · '+link('https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0')+'. '+link('country-data.js','Download identity data')+'.</p><details><summary>Product sources ('+codes.length+')</summary>'+codes.map(n=>link('https://world.openfoodfacts.org/product/'+n,n)).join(' · ')+'</details>';
}
