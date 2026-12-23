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
    cbc:['CBC · החברה המרכזית','cbcsales.co.il']
  };
  const aliases={osem:'אסם',ossem:'אסם',אוסם:'אסם',bamba:'במבה',classic:'קלאסית',קלאסי:'קלאסית',nougat:'נוגט',cottage:'קוטג',bissli:'ביסלי',bisli:'ביסלי',grill:'גריל',pizza:'פיצה',falafel:'פלאפל',onion:'בצל',barbecue:'ברביקיו',ketchup:'קטשופ',קטשופ:'קטשופ',פסטה:'פסטה',pasta:'פסטה',spaghetti:'ספגטי',pretzels:'בייגלה',bagel:'בייגלה',soup:'מרק',almonds:'שקדי',chocolate:'שוקולד',cream:'שמנת',biscuits:'ביסקוויט',coffee:'קפה',sugar:'סוכר',white:'לבן',brown:'חום',milk:'חלב',cheese:'גבינה',tara:'טרה',tnuva:'תנובה',yoplait:'יופלה',go:'גו',yogurt:'יוגורט',strawberry:'תות',vanilla:'וניל',sugat:'סוגת',rice:'אורז',strauss:'שטראוס',elite:'עלית',milky:'מילקי',doritos:'דוריטוס',tapuchips:'תפוציפס',yotveta:'יטבתה',achla:'אחלה',actimel:'אקטימל',coca:'קוקה',cola:'קולה',cocacola:'קוקה קולה',neviot:'נביעות',prigat:'פריגת',monster:'מונסטר',fuzetea:'פיוז טי',muller:'מולר',carlsberg:'קרלסברג',rolladin:'רולדין',roladin:'רולדין',אריזה:'אריזה',nestle:'נסטלה'};
  function tokens(text){
    return String(text).normalize('NFKD').toLowerCase().replace(/[\u0591-\u05bd\u0300-\u036f'’"״׳]/g,'').replace(/(\d)\s*(?:grams?|g|גרם)(?![a-zא-ת])/g,'$1 גרם')
      .split(/[^a-zא-ת0-9]+/).filter(Boolean).flatMap(w=>Object.hasOwn(aliases,w)?aliases[w].split(' '):[w]);
  }
  function build(data){
    const rows=[],byCode=new Map();
    for(const [key,group] of Object.entries(data)){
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
        item.search=tokens([source,item.display,variant?"גבינה":"",r.category,r.code].join(' '));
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
  return {build,sources};
})();
if(typeof module!=='undefined')module.exports=israelIndex;
