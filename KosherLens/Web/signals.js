// Identity, package evidence and certification are separate.
function variants(s){
  const normalized=norm(s);
  const flavors=[
    ['Dark',/\b(dark|fondente|negro|amargo|noir|dunkel)\b/],
    ['Milk',/\b(milk|latte|leche|lait|milch)\b/],
    ['White',/\b(white|bianco|blanco|blanc)\b/],
    ['Vanilla',/\b(vanilla|vaniglia|vainilla|vanille)\b/],
    ['Strawberry',/\b(strawberry|fragola|fresa|fraise)\b/],
    ['Chocolate',/\b(chocolate|cioccolato|chocolat)\b/],
    ['Sugar free',/\b(sugar free|senza zuccheri|sin azucar)\b/],
    ['Gluten free',/\b(gluten free|senza glutine|sin gluten)\b/]
  ].filter(([,r])=>r.test(normalized)).map(([key])=>key);
  const sizes=[...new Set(parts(s).filter(x=>/^\d+(g|ml|oz)$/.test(x)))];
  return {flavors,sizes};
}
function variantScore(hint,name){
  const a=variants(hint),b=variants(name);
  let bonus=0;
  if(a.sizes.length===1 && b.sizes.length){
    if(!b.sizes.includes(a.sizes[0]))return -Infinity;
    bonus+=.08;
  }
  for(const group of [['Milk','Dark','White'],['Vanilla','Strawberry']]){
    const x=a.flavors.filter(v=>group.includes(v)),y=b.flavors.filter(v=>group.includes(v));
    if(x.length===1&&y.length&&!y.includes(x[0]))return -Infinity;
  }
  return bonus+.04*a.flavors.filter(v=>b.flavors.includes(v)).length;
}
// A package statement is evidence for the reader, never a verified status.
function labelEvidence(raw){
  const s=String(raw||"").normalize("NFD").replace(/[\u0591-\u05c7\u200e\u200f]/g,"");
  const line=s.split(/[\r\n]/).find(x=>/(?:^|[^א-ת])כשר(?:\s+לפסח|\s+פרו+ה|\s+חלבי|\s+בשרי)(?![א-ת])/.test(x));
  if(!line)return "";
  return '<p class="note"><strong>Label text · Check the package</strong><br><bdi dir="rtl">'+esc(line.trim().slice(0,160))+'</bdi></p>';
}
// This describes the photographed label only. Never publish it as a listing.
function certificationWarning(text){
  const s=String(text||'').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1-\u05c7\u200e\u200f]/g,'')
    .replace(/[-־–—\s]+/g,' ');
  return /\b(?:non|not|no|without|sin)\s+(?:(?:a|longer|certified|valid|certificacion|sello|certificado|under)\s+){0,3}(?:kosher|kasher|kashrut|hechsher)\b/.test(s) ||
    /\b(?:kosher|kashrut|certification|certificate|supervision|certificacion)\b.{0,32}\b(?:revoked|withdrawn|suspended|removed|expired|cancelled|canceled|revocada|retirada|vencida)\b/.test(s) ||
    /\b(?:revoked|withdrawn|expired|suspended|unauthorized|fake)\s+(?:kosher|certification|certificate|hechsher)\b/.test(s) ||
    /(?:לא|אינו|איננו|אינה|איננה|ללא|אין|בלי) (?:עוד |תעודת |השגחת )?(?:כשר|הכשר|השגח)|(?:הכשרות|ההשגחה|ההכשר|תעודת הכשרות) (?:הוסר|נשלל|בוטל|פג|הופסק)|(?:הוסר[ה]?|נשלל[ה]?|בוטל[ה]?|פג תוקף) (?:הכשרות|ההשגחה|ההכשר|תעודת הכשרות)/.test(s);
}
function labelMatch(c){
  if(!c?.fromPhoto || c.sourceListing || c.warning || c.familyOnly || !(c.n || c.q?.trim()) || !c.marks?.length)return '';
  const allowed=['OU','OK','Star-K','Kof-K','Badatz Beit Yosef','Badatz Yerushalayim'];
  const m=c.marks[0];
  if(!c.marks.every(x=>allowed.includes(x.name)&&x.score>=.85&&x.designation===m.designation))return '';
  const raw=String(c.text||'').normalize('NFKC')
    .replace(/[\u0591-\u05c7\u200e\u200f]/g,'');
  // Remove only familiar ingredient exclusions, never a certification warning.
  const caution=raw.replace(/\b(?:no|without)\s+(?:added\s+)?(?:sugar|salt|preservatives|artificial colors?)\b|ללא\s+(?:תוספת\s+)?(?:סוכר|מלח|חומרים משמרים)/gi,'');
  if(!(m.score>=.85) || certificationWarning(raw) || /\b(?:not|no|non|without|expired|fake|unauthorized|warning|except|only if|requires|if|unless)\b|לא\s+כשר|אינו|ללא|בתנאי|רק עם|לפסח|passover|[?]/i.test(caution))return '';
  const lines=raw.replace(/^(kosher|כשר)[ \t]*\r?\n[ \t]*(?=dairy|pareve|parve|meat|חלבי|פרו+ה|בשרי)/gim,'$1 ')
    .split(/[\r\n]+/).map(x=>x.trim().replace(/[ \t]+/g,' ').replace(/^(kosher|כשר)\s*[:·\-]\s*/i,'$1 '));
  const claims=new Set();
  for(const line of lines){
    const tag=/^(?:certified\s+)?kosher\s+(dairy|pareve|parve|meat)[.!]?$/i.exec(line)?.[1]?.toLowerCase()
      || /^כשר\s+(חלבי|פרו+ה|בשרי)$/.exec(line)?.[1];
    if(tag)claims.add(/^(dairy|חלבי)$/.test(tag)?'D':/^(meat|בשרי)$/.test(tag)?'Meat':'Pareve');
  }
  if(claims.size!==1||!claims.has(m.designation))return '';
  return m;
}
function printedKosher(c){
  const m=labelMatch(c);
  if(!m||typeof standardReview==='function'&&standardReview())return '';
  const lang=globalThis.document?.documentElement?.lang;
  const title=lang==='he'?'כשר לפי התווית':lang==='es'?'Kosher según la etiqueta':'Kosher according to label';
  const note=lang==='he'?'בדקו את הסמל והתנאים על האריזה. אין אימות ממאגר.':lang==='es'?'Revisa el sello y las condiciones. Sin verificar en el registro.':'Check the printed seal and conditions. No registry verification.';
  return verdict(title,m.name+' · '+m.designation+' · '+note,1);
}
function signalSummary(final=false){
  const marks=context.marks||[], data=variants(context.evidence||'');
  const details=[...data.flavors,...data.sizes].join(' · ');
  const product=identityFor(context.n);
  const status=product?'Matched by barcode · Product only':context.exact?'Matched by barcode':context.n?'Barcode read · Verify listing':'Check the package';
  return (final && !context.exact && !product ? '' : '<div class="status">'+status+'</div>')+
    (product?'<small>'+esc(product)+' · Bologna catalog · '+listVersions.IT.date+'. Verify separately in '+esc(area().name)+'.</small>':'')+
    (details?'<small>Label clues · '+esc(details)+'</small>':'')+
    labelEvidence(context.text)+
    '<div id="markReport" aria-live="polite">'+markReport(marks)+'</div>'+
    '<button class="white" onclick="document.getElementById(\'sealPhoto\').click()">Check a symbol close-up</button>';
}
function markReport(marks){
  return marks.length?'<p class="note"><strong>Possible symbol · '+marks.map(b=>esc(b.name+(b.designation?'-'+b.designation:''))).join(' / ')+'</strong><br>Experimental. Check the printed mark and any letters beside it. A missing suffix is unknown.</p>':
    context.fromPhoto?'<small>No clear symbol detected. Try a close-up.</small>':'';
}
function safeDetect(src){
  try{return detectMarks(src)}catch{return []}
}
async function inspectSymbol(input){
  const file=input.files[0],active=context,report=$('#markReport');
  input.value='';
  if(!file||!active||!report)return;
  const ticket=active.sealTicket=(active.sealTicket||0)+1;
  const current=()=>context===active&&report.isConnected&&active.sealTicket===ticket;
  const banner=$('#packageClaim'),initial=$('#initialResult');
  if(banner)banner.innerHTML='';
  if(initial)initial.hidden=false;
  active.marks=[];
  report.textContent="Checking the symbol…";
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    if(!current())return;
    const marks=safeDetect(img);
    active.marks=marks;
    if(banner){
      banner.innerHTML=printedKosher(active);
      if(initial)initial.hidden=!!banner.innerHTML;
    }
    report.innerHTML=markReport(marks)||'<small>No clear symbol detected. Check the package manually.</small>';
  }catch{if(current())report.textContent='Unable to read this image.'}
  finally{URL.revokeObjectURL(url)}
}
function versionNote(){
  const meta=listVersions[market];
  return '<small>'+esc(meta ? 'List snapshot · '+meta.date+' · '+meta.version : 'Guided check · Review the current source')+'</small>';
}
function confirmedExamples(){
  try{
    const rows=JSON.parse(localStorage.getItem('examples-'+market)||'[]');
    return Array.isArray(rows)?rows.filter(r=>r&&typeof r.name==="string"&&Array.isArray(r.vector)&&r.vector.every(Number.isFinite)).slice(0,180):[];
  }catch{return []}
}
function rememberExample(){
  const name=$('#term').value.trim(),notice=$('#memoryNotice');
  if(!name||!context.vector){notice.textContent='Check or enter the exact product name first.';return}
  try{
    const entries=confirmedExamples().filter(x=>x.vector.join()!==context.vector.join());
    entries.unshift({name:name.slice(0,180),barcode:context.n||'',country:market,source:area().url,
      date:new Date().toISOString(),vector:context.vector});
    localStorage.setItem('examples-'+market,JSON.stringify(entries.slice(0,180)));
    notice.textContent='Saved on this device for future suggestions. Clear country history to remove it.';
  }catch{notice.textContent='Could not save on this device.'}
}
function exportExamples(){
  const bridge=window.webkit?.messageHandlers?.shareExamples;
  if(bridge){bridge.postMessage(JSON.stringify(confirmedExamples()));return}
  const url=URL.createObjectURL(new Blob([JSON.stringify(confirmedExamples())],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='KosherLens-'+market+'-examples.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function unconditionalItalianRecord(row,notes){
  return !!row && Array.isArray(notes) && !!row.sezione && ['P','L','P Pesce'].includes(row.stato) &&
    !row.simbolo && !row.note && !row.note_en && !notes.some(note=>note.sezione===row.sezione);
}
function barcodeIds(products,n){
  if(!valid(n))return [];
  const gtin=n.padStart(14,"0");
  return products.flatMap((p,i)=>p.codici?.some(code=>valid(code)&&code.padStart(14,"0")===gtin)?[i]:[]);
}
function rememberBarcode(n,previous){
  if(!previous?.vector||!previous.q)return;
  const entries=confirmedExamples();
  const entry=entries.find(e=>e.name===previous.q && e.vector.join()===previous.vector.join());
  if(!entry||entry.barcode)return;
  entry.barcode=n;
  try{localStorage.setItem("examples-"+market,JSON.stringify(entries))}catch{}
}
function identityFor(n){
  if(!n||market==="IT")return "";
  const entries=byGTIN[n.padStart(14,"0")];
  return entries?.length===1 ? entries[0][1] : "";
}
