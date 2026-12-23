// Shared name index for the scanner and administrative search.
const israelIndex=(()=>{
  const sources={
    osem:['Osem-Nestlé · אסם','shop.osem-nestle.co.il'],
    tara:['Tara · טרה','www.tara.co.il'],
    beit:['Badatz Beit Yosef · בד״ץ בית יוסף','www.badatz.biz'],
    council:['Religious councils · מועצות דתיות','data.gov.il'],
    sugat:['Sugat · סוגת','www.sugat.com'],
    strauss:['Strauss · שטראוס','www.strauss-group.co.il'],
    tnuva:['Tnuva GO · תנובה גו','goscan.tnuva.co.il'],
    tnuvaCottage:['Tnuva · תנובה','shoplistil.com'],
    salt:['Salt of the Earth · מלח הארץ','topharm.co.il'],
    cbc:['CBC · החברה המרכזית','cbcsales.co.il']
  };
  const aliases={בדצ:'בדץ',mehadrin:'מהדרין',badatz:'בדץ',osem:'אסם',ossem:'אסם',אוסם:'אסם',bamba:'במבה',classic:'קלאסית',קלאסי:'קלאסית',nougat:'נוגט',cottage:'קוטג',bissli:'ביסלי',bisli:'ביסלי',grill:'גריל',pizza:'פיצה',falafel:'פלאפל',onion:'בצל',barbecue:'ברביקיו',ketchup:'קטשופ',קטשופ:'קטשופ',פסטה:'פסטה',pasta:'פסטה',spaghetti:'ספגטי',pretzels:'בייגלה',bagel:'בייגלה',soup:'מרק',almonds:'שקדי',chocolate:'שוקולד',cream:'שמנת',biscuits:'ביסקוויט',coffee:'קפה',sugar:'סוכר',white:'לבן',brown:'חום',milk:'חלב',cheese:'גבינה',tara:'טרה',tnuva:'תנובה',yoplait:'יופלה',go:'גו',yogurt:'יוגורט',strawberry:'תות',vanilla:'וניל',sugat:'סוגת',rice:'אורז',strauss:'שטראוס',elite:'עלית',milky:'מילקי',doritos:'דוריטוס',tapuchips:'תפוציפס',yotveta:'יטבתה',achla:'אחלה',actimel:'אקטימל',coca:'קוקה',cola:'קולה',cocacola:'קוקה קולה',neviot:'נביעות',prigat:'פריגת',monster:'מונסטר',fuzetea:'פיוז טי',muller:'מולר',carlsberg:'קרלסברג',rolladin:'רולדין',roladin:'רולדין',אריזה:'אריזה',nestle:'נסטלה'};
  function tokens(text){
    return String(text).normalize('NFKD').toLowerCase().replace(/[\u0591-\u05bd\u0300-\u036f'’"״׳]/g,'').replace(/(\d)\s*(?:grams?|g|גרם)(?![a-zא-ת])/g,'$1 גרם')
      .split(/[^a-zא-ת0-9]+/).filter(Boolean).flatMap(w=>Object.hasOwn(aliases,w)?aliases[w].split(' '):[w]);
  }
  // Retail GTIN references identify a pack, never certify it. Keep them separate
  // from the Tnuva GO source so its weekly refresh cannot erase these rows.
  const cottage={date:'2026-12-23',rows:[
    ['7290004127329',5,'מהדרין'],['7290000041445',5,'בד״ץ'],
    ['7290004127077',3,'מהדרין'],['7290004127336',9,'מהדרין'],['7290000041452',9,'בד״ץ']
  ].map(([code,fat,variant])=>({code,name:"קוטג׳ תנובה "+fat+"% · "+variant,
    size:'250 גרם',url:'https://shoplistil.com/p/'+code}))};
  const salt={date:'2026-12-23',rows:[{
    code:'7290000523514',name:'מלח הארץ · תערובת מלחים מופחת נתרן 50%',size:'250 גרם',
    category:'Salt of the Earth · Reduced sodium salt',
    url:'https://topharm.co.il/מלח-מופחת-נתרן-בצנצנת-250-גרם-מבית-מלח-האר/'
  }]};
  // OCR can lose the brand on the curved black band. Multiple label cues
  // can suggest a pack, but never supply a scanned GTIN or certification.
  // Use color order only to corroborate fragmented OCR. Never infer a
  // barcode, weight, or certification from a color signature.
  function saltBands(canvas){
    if(!canvas?.width||!canvas.height)return false;
    const ctx=canvas.getContext('2d');
    const width=Math.max(1,Math.floor(canvas.width*.30));
    const left=Math.floor((canvas.width-width)/2);
    let stage=0,count=0;
    for(let y=0;y<64;y++){
      const row=ctx.getImageData(left,Math.floor(canvas.height*y/64),width,1).data;
      let hits=0;
      for(let j=0;j<row.length;j+=4){
        const r=row[j],g=row[j+1],b=row[j+2];
        if(stage===1?b>r+40&&b>g+17&&g>r+12:g>r+18&&g>b+12)hits++;
      }
      count=hits>width*.42?count+1:0;
      if(count>=2){if(++stage===3)return true;count=0}
    }
    return false;
  }
  function photoQuery(text,canvas){
    const t=String(text).normalize('NFKC').replace(/[\u0591-\u05bd\u200e\u200f]/g,'').replace(/\s+/g,' ');
    for(const [,size] of t.matchAll(/\b(\d{2,4})\s*(?:g\b|גרם)/gi))if(size!=='250')return '';
    for(const [,percent] of t.matchAll(/\b(\d{1,3})\s*%/g))if(percent!=='50')return '';
    if(/salsana|סלסנה|סלסאנה/i.test(t))return '';
    const brand=/מלח הארץ|salt of the earth/i.test(t);
    const reduced=/מופחת[ת]? נ[תפ]רן|פחות נתרן|reduced[ -]sodium|low sodium|less sodium/i.test(t);
    const mix=/תערובת מלחים|salt (blend|mixture)/i.test(t);
    const partial=/תערובת|מלחים/.test(t)&&/50\s*%/.test(t)&&
      /זורם.{0,6}בקלות|[מחו]לח הא|מופחת נ[תפ]רן/.test(t);
    if(reduced&&partial&&saltBands(canvas))return 'מלח הארץ מופחת נתרן';
    if(reduced&&(brand||mix&&/50\s*%|זורם בקלות/.test(t)))return 'מלח הארץ מופחת נתרן';
    return '';
  }
  function build(data){
    const rows=[],byCode=new Map();
    for(const [key,group] of Object.entries({...data,tnuvaCottage:cottage,salt})){
      if(!Object.hasOwn(sources,key))continue;
      const [source,host]=sources[key];
      for(const r of group.rows){
        if(typeof r.url!=='string'||!r.url.startsWith('https://'+host+'/')||/[<>"\s]/.test(r.url.replaceAll(' ','')))continue;
        const kind=['beit','council'].includes(key)?'Business directory':key==='cbc'?'Certificate directory':r.claim?'Manufacturer label':'Identity only';
        const item={...r,key,source,kind,date:r.date||group.date,id:rows.length};
        let variant='';
        if(key==='tara'&&r.name==="קוטג'"){
          if(r.url.endsWith('/קוטג-5-אחוז-250-גרם.html'))variant='5% · 250 גרם';
          if(r.url.endsWith('/קוטג+5+אחוז+אבא.html'))variant='5%';
        }
        item.display=[r.name,r.size||variant].filter(Boolean).join(' · ');
        item.search=tokens([source,item.display,variant||key==="tnuvaCottage"?"גבינה":"",r.category,r.code].join(' '));
        rows.push(item);
        if(r.code){const c=r.code.padStart(14,'0');byCode.set(c,byCode.has(c)?null:item)}
      }
    }
    function search(q){
      const words=tokens(q);if(!words.length)return [];
      return rows.filter(r=>words.every(w=>r.search.some(t=>t===w||(!/\d/.test(w)&&w.length>=4&&t.startsWith(w)))))
        .sort((a,b)=>Number(!!b.claim)-Number(!!a.claim)||a.search.length-b.search.length);
    }
    return {rows,search,code:n=>byCode.get(String(n).padStart(14,'0'))};
  }
  return {build,sources,photoQuery};
})();
if(typeof module!=='undefined')module.exports=israelIndex;
