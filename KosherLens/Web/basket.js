const shoppingBasket=(()=>{
  const drafts=new Map();
  function entries(value){
    const items=new Map();
    // Keep decimal quantities (1,5 l) intact. A weight or fat percentage
    // belongs to the variant, while "2 x milk" is a purchase quantity.
    for(const line of value.replace(/(\d),(?=\d)/g,'$1\u001f').split(/[\r\n;،•,]+/u)){
      let term=line.replace(/\u001f/g,',').trim().replace(/^(?:[-*–—✓☐☑]\s*|\d{1,3}[.)]\s+)?(?:\[[ xX]?\]\s*)?/u,'').trim().replace(/\s+/g,' ');
      if(!term)continue;
      let amount=1;
      const front=term.match(/^(\d{1,3})\s*[x×]\s+(.+)$/i);
      const tail=term.match(/^(.+?)\s+[x×]\s*(\d{1,3})$/i);
      if(front||tail){amount=Number(front?.[1]||tail[2]);term=front?.[2]||tail[1]}
      const key=term.normalize('NFKC').toLowerCase().replace(/['’׳]/g,'');
      const existing=items.get(key);
      items.set(key,{term,amount:(existing?.amount||0)+Math.max(1,amount)});
    }
    return [...items.values()];
  }
  function parse(value){return entries(value).map(x=>x.term)}
  function shops(v){
    const names=v.pages.map(p=>p.store);
    if(v.storeBrand&&v.kind!=='identity')names.push(v.storeBrand);
    return names;
  }
  function caption(row){return (row.amount>1?row.amount+' × ':'')+row.term}
  function summary(rows,t,focus=''){
    const out=[t('My shopping list','רשימת הקניות שלי','Mi lista de compras')+(focus?' · '+focus:'')];
    for(const row of rows){
      const options=(row.variants||[]).filter(v=>!focus||shops(v).includes(focus));
      if(focus&&!options.length)continue;
      out.push('',caption(row));
      if(!options.length)out.push(t('No verified match','אין התאמה מאומתת','Sin coincidencia verificada'));
      for(const v of options){
        const tag=v.kind==='list'?t('Kosher list','רשימת כשרות','Lista kosher'):
          v.kind==='maker'?t('Manufacturer statement','הצהרת היצרן','Declaración del fabricante'):
          v.kind==='conditional'?t('Check restrictions','בדקו תנאים','Verifica las condiciones'):
          v.kind==='identity'?t('Identity only','זיהוי בלבד','Solo identidad'):t('Check source','בדקו מקור','Verifica la fuente');
        out.push('• '+v.name+' — '+tag+(v.note?' · '+v.note:''),v.source);
        if(v.storeBrand)out.push(t('Store brand','מותג פרטי','Marca propia')+' · '+v.storeBrand);
        for(const p of v.pages)if(!focus||focus===p.store)out.push(p.store+' · '+p.url);
      }
    }
    out.push('',t('Confirm the seal and branch availability.','בדקו את החותמת והמלאי בסניף.','Comprueba el sello y las existencias.'));
    return out.join('\n');
  }
  function rank(rows){
    const counts=new Map();
    for(const row of rows){
      const names=new Set(row.variants?.flatMap(shops)||[]);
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
    const prompt=el(root,'label',t('Paste your groceries · up to 30 items','הדביקו רשימת קניות · עד 30 מוצרים','Pega tu lista · hasta 30 productos'));
    const field=el(root,'textarea','');field.dir='auto';field.rows=5;field.maxLength=6000;field.id='basketInput';prompt.htmlFor=field.id;
    field.placeholder=t('Cottage cheese 5%\nDark chocolate\nPenne','קוטג׳ 5%\nשוקולד מריר\nפסטה פנה','Queso cottage 5%\nChocolate negro\nPasta penne');
    field.value=drafts.get(country)||'';
    const tools=el(root,'div','','basketChips');
    const paste=el(tools,'button',t('Paste list','הדבקת רשימה','Pegar lista'));
    const clear=el(tools,'button',t('Clear','ניקוי','Borrar'));
    paste.onclick=async()=>{
      if(busy)return;
      const old=field.value;
      try{
        const value=await navigator.clipboard.readText();
        if(!current()||busy||field.value!==old)return;
        if(!value.trim()||value.length>field.maxLength)throw Error();
        field.value=value;field.oninput();
      }catch{
        if(!current())return;
        field.focus();field.select();
        progress.textContent=t('Paste in the box above. Use a new line or comma between items.','הדביקו בתיבה למעלה. הפרידו בפסיק או בשורה חדשה.','Pega en el cuadro. Separa con comas o saltos de línea.');
      }
    };
    clear.onclick=()=>{if(!busy){field.value='';field.oninput();field.focus()}};
    field.oninput=()=>{
      drafts.set(country,field.value);rows=[];focus='';progress.textContent='';render();
    };
    el(root,'small',t('Catalog and saved results first. Only AI buttons send product names and country to OpenAI and web search.',
      'תחילה נבדקים הקטלוג והתוצאות השמורות. רק כפתורי AI שולחים שמות מוצרים ומדינה ל־OpenAI ולחיפוש באינטרנט.',
      'Primero se consulta el catálogo y los resultados guardados. Solo los botones de IA envían productos y país a OpenAI y a la búsqueda web.'));
    const go=el(root,'button',t('Check catalog','חיפוש בקטלוג','Consultar catálogo'),'primary');
    const all=el(root,'button',t('Find kosher products & supermarkets with AI','איתור מוצרים כשרים ורשתות עם AI','Buscar productos kosher y supermercados con IA'),'basketAll');
    el(root,'small',t('Store search may use one AI request per item. You can check the catalog first.','חיפוש ברשתות עשוי להשתמש בבקשת AI לכל מוצר. אפשר להתחיל בחיפוש בקטלוג.','La búsqueda en tiendas puede usar una consulta de IA por producto. Puedes empezar con el catálogo.'));
    const options=el(root,'div','','basketChips');
    const progress=el(root,'p','');progress.role='status';
    const best=el(root,'div','','basketBest'),items=el(root,'div','','basketItems');
    let rows=[],focus='',busy=false;
    const resolved=row=>row.variants?.some(v=>['maker','list','web'].includes(v.kind));
    const storesNeeded=row=>!row.variants?.some(v=>v.pages.length);
    const storeLine=t('Store brand · Check branch availability','מותג פרטי · בדקו מלאי בסניף','Marca propia · Consulta existencias');
    async function copy(){
      const value=summary(rows,t,focus);
      try{
        await navigator.clipboard.writeText(value);
        if(current())progress.textContent=t('Shopping list copied','רשימת הקניות הועתקה','Lista copiada');
      }catch{
        if(!current())return;
        const field=el(options,'textarea','');field.value=value;field.readOnly=true;field.rows=7;field.dir='auto';
        field.setAttribute('aria-label',t('Copy these results','העתקת התוצאות','Copia los resultados'));
        field.focus();field.select();
      }
    }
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
      if(rows.length&&!busy){
        const exportButton=el(options,'button',t('Copy results','העתקת תוצאות','Copiar resultados'),'white');
        exportButton.onclick=copy;
      }
      const ranks=rank(rows);
      if(rows.length&&!busy){
        const count=rows.filter(r=>r.variants?.some(v=>v.kind==='list'||v.kind==='maker')).length;
        el(best,'strong',count+'/'+rows.length+' · '+t('List or manufacturer matches','התאמות במאגר או אצל יצרן','Coincidencias en lista o fabricante'));
        el(best,'small',t('Other candidates need verification. Check the exact product and seal.','יתר ההצעות דורשות אימות. בדקו את המוצר והחותמת.','Verifica las demás opciones y el sello del envase.'));
      }
      if(ranks.length){
        el(best,'strong',t('Supermarkets by coverage','רשתות לפי כיסוי הסל','Supermercados por cobertura'));
        const choices=el(best,'div','','basketChips');
        for(const [store,count] of ranks){
          const b=el(choices,'button',store+' · '+count+'/'+rows.length);
          b.setAttribute('aria-pressed',String(store===focus));
          b.onclick=()=>{focus=store===focus?'':store;render()};
        }
        el(best,'small',t('Tap a chain to filter. Counts include product links and store brands. Check stock with your branch.',
          'לחצו על רשת לסינון. הספירה כוללת דפי מוצר ומותגים פרטיים. בדקו מלאי בסניף.',
          'Pulsa para filtrar por tienda. Se cuentan fichas y marcas propias. Confirma las existencias.'));
      }
      for(const row of rows){
        const variants=(row.variants||[]).filter(v=>!focus||shops(v).includes(focus));
        if(focus&&!variants.length)continue;
        const card=el(items,'article','');
        el(card,'h3',caption(row)).dir='auto';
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
          if(v.storeBrand)el(line,'div',v.storeBrand+' · '+storeLine,'basketBrand');
          if(!v.pages.length&&!v.storeBrand)el(line,'small',row.checked?
            t('No store listing found','לא נמצא דף מוצר ברשת','Sin tienda localizada'):
            t('Supermarket not checked','טרם נבדקו רשתות','Supermercado sin consultar'));
          if(v.pages.length)el(line,'small',t('Supermarket product pages','דפי מוצר ברשתות','Fichas de supermercados'));
          const pages=el(line,'div','','basketChips');
          for(const p of v.pages)if(!focus||p.store===focus)anchor(pages,p.url,p.store+' ↗');
        }
        if(!row.checked&&storesNeeded(row)&&rows.length>1){
          option(card,resolved(row)?t('AI store search','חיפוש חנויות עם AI','Tiendas con IA'):t('Check with AI','בדיקה עם AI','Consultar con IA'),[row],resolved(row)?'stores':'missing');
        }
      }
    }
    function start(includeStores){
      if(busy)return;
      const terms=entries(field.value);
      if(!terms.length||terms.length>30||terms.some(s=>s.term.length<2||s.term.length>100)){
        progress.textContent=t('Enter 1–30 items, 2–100 characters each.','הזינו 1–30 מוצרים, 2–100 תווים למוצר.','Escribe de 1 a 30 productos de 2 a 100 caracteres.');return;
      }
      rows=terms;
      return checkRows(rows,includeStores?'stores':'catalog');
    }
    go.onclick=()=>start(false);
    all.onclick=()=>start(true);
    async function checkRows(targets,mode){
      if(busy||!current())return;
      focus='';busy=go.disabled=field.disabled=all.disabled=paste.disabled=clear.disabled=true;
      let next=0,done=0;
      const update=()=>{progress.textContent=t('Checked','נבדקו','Revisados')+' '+done+'/'+targets.length+' · '+t('Check exact size, seal and conditions before purchase.','לפני הקנייה בדקו משקל, סימון ותנאי כשרות על האריזה.','Verifica tamaño, sello y condiciones antes de comprar.');render()};
      update();
      async function worker(){
        while(current()&&next<targets.length){
          const row=targets[next++],abort=new AbortController(),timer=setTimeout(()=>abort.abort(),62000);
          try{
            if(!server)throw Error();
            const response=await fetch(server+'/api/basket',{method:'POST',signal:abort.signal,credentials:'omit',redirect:'error',
              headers:{'Content-Type':'application/json',...(mode==='catalog'?{}:{'X-AI-Consent':'yes'})},body:JSON.stringify({country,term:row.term,lang,mode,planning:true})});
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
      if(current()){busy=go.disabled=field.disabled=all.disabled=paste.disabled=clear.disabled=false;render()}
    };
  }
  return {open,parse,rank,entries,summary};
})();
if(typeof module!=='undefined')module.exports=shoppingBasket;
