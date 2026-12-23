const shoppingBasket=(()=>{
  const drafts=new Map();
  function parse(value){
    const items=new Map();
    for(const line of value.split(/[\n;,،]+/)){
      const term=line.trim().replace(/^[-•*]\s*/,'').replace(/\s+/g,' ');
      if(term)items.set(term.normalize('NFKC').toLowerCase().replace(/['’׳]/g,''),term);
    }
    return [...items.values()];
  }
  function rank(rows){
    const counts=new Map();
    for(const row of rows){
      const names=new Set(row.variants?.flatMap(v=>v.pages.map(p=>p.store))||[]);
      for(const store of names)counts.set(store,(counts.get(store)||0)+1);
    }
    return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  }
  function open(){
    if(!market){picker.focus();return}
    const country=market,lang=document.documentElement.lang,server=globalThis.scanLog?.endpoint?.();
    const t=(en,he,es)=>lang==='he'?he:lang==='es'?es:en;
    show(t('Shopping list','סל קניות','Lista de compras'),'<div id="basketPanel"></div>');
    const root=document.getElementById('basketPanel'),ticket=run;
    const current=()=>root.isConnected&&dlg.open&&run===ticket&&market===country;
    const el=(parent,tag,text,cls='')=>{
      const node=document.createElement(tag);node.textContent=text;node.className=cls;parent.append(node);return node;
    };
    function anchor(parent,url,text){
      const a=el(parent,'a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
    }
    const prompt=el(root,'label',t('One product per line · up to 15','מוצר בכל שורה · עד 15 מוצרים','Un producto por línea · hasta 15'));
    const field=el(root,'textarea','');field.dir='auto';field.rows=4;field.maxLength=1800;field.id='basketInput';prompt.htmlFor=field.id;
    field.placeholder=t('Cottage cheese 5%\nDark chocolate\nPenne','קוטג׳ 5%\nשוקולד מריר\nפסטה פנה','Queso cottage 5%\nChocolate negro\nPasta penne');
    field.value=drafts.get(country)||'';
    field.oninput=()=>{
      drafts.set(country,field.value);rows=[];focus='';progress.textContent='';render();
    };
    el(root,'small',t('Catalog and saved results first. Only AI buttons send product names and country to OpenAI and web search.',
      'תחילה נבדקים הקטלוג והתוצאות השמורות. רק כפתורי AI שולחים שמות מוצרים ומדינה ל־OpenAI ולחיפוש באינטרנט.',
      'Primero se consulta el catálogo y los resultados guardados. Solo los botones de IA envían productos y país a OpenAI y a la búsqueda web.'));
    const go=el(root,'button',t('Check catalog','חיפוש בקטלוג','Consultar catálogo'),'primary');
    const options=el(root,'div','','basketChips');
    const progress=el(root,'p','');progress.role='status';
    const best=el(root,'div','','basketBest'),items=el(root,'div','','basketItems');
    let rows=[],focus='',busy=false;
    const resolved=row=>row.variants?.some(v=>['maker','list','web'].includes(v.kind));
    const storesNeeded=row=>!row.variants?.some(v=>v.pages.length);
    function option(parent,label,targets,mode){
      if(busy||!targets.length)return;
      const b=el(parent,'button',label+' ('+targets.length+')','white');
      b.onclick=()=>checkRows(targets,mode);
    }
    function render(){
      best.replaceChildren();items.replaceChildren();options.replaceChildren();
      const missing=rows.filter(r=>!resolved(r)&&!r.checked);
      const stores=rows.filter(r=>resolved(r)&&storesNeeded(r)&&!r.checked);
      option(options,t('AI for unresolved items','בדיקת AI למוצרים ללא הכרעה','IA para productos sin resolver'),missing,'missing');
      option(options,t('Find stores with AI','חיפוש רשתות עם AI','Buscar tiendas con IA'),stores,'stores');
      const ranks=rank(rows);
      if(ranks.length){
        el(best,'strong',t('Most items found','הרשתות שמכסות הכי הרבה מהסל','Mayor cobertura'));
        const choices=el(best,'div','','basketChips');
        for(const [store,count] of ranks){
          const b=el(choices,'button',store+' · '+count+'/'+rows.length);
          b.setAttribute('aria-pressed',String(store===focus));
          b.onclick=()=>{focus=store===focus?'':store;render()};
        }
        el(best,'small',t('Tap a chain to filter. Catalog links are possible matches, not live branch stock.',
          'לחצו על רשת לסינון. הקישורים מצביעים על התאמות בקטלוג, ללא אישור מלאי בסניף.',
          'Pulsa una tienda para filtrar. Son coincidencias de catálogo, sin garantía de existencias.'));
      }
      for(const row of rows){
        const variants=(row.variants||[]).filter(v=>!focus||v.pages.some(p=>p.store===focus));
        if(focus&&!variants.length)continue;
        const card=el(items,'article','');
        el(card,'h3',row.term).dir='auto';
        if(!row.variants){el(card,'small',t('Searching…','מחפש…','Buscando…'));continue}
        if(row.cached)el(card,'small',t('Saved search','חיפוש שמור','Búsqueda guardada'));
        if(row.error)el(card,'small',row.error==='limit'?t('Search limit reached','הגעת למגבלת החיפוש','Límite alcanzado'):t('Store search unavailable','חיפוש ברשתות אינו זמין','Tiendas no disponibles'));
        if(!variants.length){
          el(card,'p',t('No supported option found. Kosher status unknown.','לא נמצאה גרסה עם מקור מתאים. הכשרות לא ידועה.','Sin opción documentada. Estado desconocido.'));
          const check=el(card,'button',t('Search local lists','חיפוש במאגר המקומי','Buscar en listas locales'),'white');
          check.onclick=()=>search(row.term);
        }
        for(const v of variants){
          const line=el(card,'div','','basketVariant');
          el(line,'strong',v.name).dir='auto';
          const label=v.kind==='identity'?t('Product identified · Kosher status unknown','המוצר זוהה · הכשרות לא אומתה','Identidad del producto · Kosher sin verificar'):
            v.kind==='conditional'?t('Check listing restrictions','בדקו את תנאי הרישום','Verifica las condiciones'):
            v.kind==='maker'?t('Manufacturer supervision statement','הצהרת כשרות של היצרן','Declaración del fabricante'):
            v.kind==='list'?t('Kosher list entry','רישום ברשימת כשרות','Ficha en lista kosher'):
              t('Possible kosher option · verify source','אפשרות כשרה לבדיקה · יש לאמת במקור','Posible opción kosher · verificar fuente');
          anchor(line,v.source,label+' ↗');
          if(v.note)el(line,'small',v.note).dir='auto';
          if(!v.pages.length&&row.checked)el(line,'small',t('No store listing found','לא נמצא דף מוצר ברשת','Sin tienda localizada'));
          const pages=el(line,'div','','basketChips');
          for(const p of v.pages)if(!focus||p.store===focus)anchor(pages,p.url,p.store+' ↗');
        }
        if(!row.checked&&storesNeeded(row)&&rows.length>1){
          option(card,resolved(row)?t('AI store search','חיפוש חנויות עם AI','Tiendas con IA'):t('Check with AI','בדיקה עם AI','Consultar con IA'),[row],resolved(row)?'stores':'missing');
        }
      }
    }
    go.onclick=async()=>{
      const terms=parse(field.value);
      if(!terms.length||terms.length>15||terms.some(s=>s.length<2||s.length>100)){
        progress.textContent=t('Enter 1–15 items, 2–100 characters each.','הזינו 1–15 מוצרים, 2–100 תווים למוצר.','Escribe de 1 a 15 productos de 2 a 100 caracteres.');return;
      }
      rows=terms.map(term=>({term}));
      await checkRows(rows,'catalog');
    };
    async function checkRows(targets,mode){
      if(busy||!current())return;
      focus='';busy=go.disabled=field.disabled=true;
      let next=0,done=0;
      const update=()=>{progress.textContent=t('Checked','נבדקו','Revisados')+' '+done+'/'+targets.length+' · '+t('Check exact size, seal and conditions before purchase.','לפני הקנייה בדקו משקל, סימון ותנאי כשרות על האריזה.','Verifica tamaño, sello y condiciones antes de comprar.');render()};
      update();
      async function worker(){
        while(current()&&next<targets.length){
          const row=targets[next++],abort=new AbortController(),timer=setTimeout(()=>abort.abort(),62000);
          try{
            if(!server)throw Error();
            const response=await fetch(server+'/api/basket',{method:'POST',signal:abort.signal,credentials:'omit',redirect:'error',
              headers:{'Content-Type':'application/json',...(mode==='catalog'?{}:{'X-AI-Consent':'yes'})},body:JSON.stringify({country,term:row.term,lang,mode})});
            if(!response.ok)throw Error();
            const result=await response.json();
            if(!Array.isArray(result.variants))throw Error();
            Object.assign(row,{error:null},result);
          }catch{row.error='offline';row.variants??=[]}
          finally{clearTimeout(timer)}
          if(current()){done++;update()}
        }
      }
      await Promise.all([worker(),worker()]);
      if(current()){busy=go.disabled=field.disabled=false;render()}
    };
  }
  return {open,parse,rank};
})();
if(typeof module!=='undefined')module.exports=shoppingBasket;
