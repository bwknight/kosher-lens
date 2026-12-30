(()=>{
  const panel=el('quality'),status=el('qaState'),scores=el('qaScores'),cases=el('qaCases');
  const action=(route,data)=>api('quality/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-KosherLens-Action':'review'},body:JSON.stringify(data)});
  function button(label,fn){
    const b=make('button',label);b.type='button';b.onclick=async()=>{
      b.disabled=true;try{await fn()}catch(e){status.textContent=e.message}finally{b.disabled=false}
    };return b;
  }
  function result(title,r){
    if(!r)return;
    const sum=k=>r.rows.reduce((s,x)=>s+x[k],0),total=sum('total');
    const section=make('details','');
    section.append(make('summary',title+' · '+date(r.at)+' · '+sum('correct')+'/'+total+' decoded'));
    section.append(make('p',sum('wrong')+' wrong · '+sum('missed')+' missed · '+sum('rescans')+' safe rescans · '+Math.round(r.time/total)+' ms average decoder time'));
    for(const [name,x] of Object.entries(r.groups))section.append(make('div',name+' · '+x.correct+'/'+x.total+' read · '+x.wrong+' wrong'));
    scores.append(section);
  }
  function address(id,variant=''){
    return '/admin/api/quality/photo?'+new URLSearchParams({id,variant});
  }
  async function preview(c,id){
    const res=await fetch(address(id));if(!res.ok)throw Error('Photo unavailable');
    const data=new Uint8Array(await res.arrayBuffer()),v=new DataView(data.buffer);
    c.width=v.getUint16(0);c.height=v.getUint16(2);
    const ctx=c.getContext('2d'),d=ctx.createImageData(c.width,c.height);
    for(let i=4,j=0;i<data.length;i+=3,j+=4){
      d.data[j]=data[i];d.data[j+1]=data[i+1];d.data[j+2]=data[i+2];d.data[j+3]=255;
    }
    ctx.putImageData(d,0,0);
  }
  function sample(r,latest){
    const item=make('details',''),original=document.createElement('canvas'),changed=document.createElement('img');
    changed.alt='Selected transformation';changed.hidden=true;
    const title=r.stage==='test'?'Test example':'Awaiting review';
    item.append(make('summary',[title,r.country,r.code,date(r.at)].filter(Boolean).join(' · ')));
    const pair=make('div','');pair.className='qaPair';pair.append(original,changed);item.append(pair);
    item.ontoggle=()=>{if(item.open&&!original.dataset.loaded)preview(original,r.id).then(()=>original.dataset.loaded='1').catch(e=>status.textContent=e.message)};
    const input=document.createElement('input');input.value=r.code;input.placeholder='Expected barcode';input.setAttribute('aria-label','Expected barcode');
    const save=async actionName=>{await action('review',{id:r.id,version:r.version,code:input.value.trim(),action:actionName});await load()};
    item.append(input,button('Approve for tests',()=>save('approve')),button('Remove photo',async()=>{if(confirm('Delete this photo and its test reports?'))await save('remove')}));
    const row=latest?.rows.find(x=>x.id===r.id&&x.expected===r.code);
    if(row){
      item.append(make('p',row.correct+' of '+row.total+' decoded. Select a failure to compare with the original.'));
      for(const f of row.failures)item.append(button([f.name,f.reason,'Expected '+f.expected,'Read '+(f.actual||'nothing')].join(' · '),async()=>{
        changed.hidden=false;changed.src=address(r.id,f.name);pair.scrollIntoView({block:'nearest'});
      }));
    }
    cases.append(item);
  }
  let timer;
  async function load(){
    clearTimeout(timer);
    try{
      const data=await api('quality'),[now,previous]=data.reports;
      status.textContent=data.error||(data.busy?'Testing '+data.progress:data.rows.length+' private examples · Pending photos expire after 14 days. Approved photos expire after 90 days.');
      for(const name of ['qaQuick','qaFull'])el(name).disabled=data.busy||!data.rows.some(x=>x.stage==='test');
      if(data.busy){timer=setTimeout(()=>{if(panel.open)load()},4000);return}
      scores.replaceChildren();cases.replaceChildren();
      const a=data.ai;
      scores.append(make('p',a?.enabled?
        'Scans: '+a.model+' · Shopping list: '+a.basketModel+' · '+a.day+' UTC · '+a.calls+'/'+a.limit+' requests · '+a.done+' responses · '+a.input+' input tokens · '+a.output+' output tokens · '+a.searches+' web searches':
        'AI off · Configure OPENAI_API_KEY and a positive KL_AI_DAILY_LIMIT on the server.'));
      result('Synthetic release checks',data.release);
      for(const [title,r] of [['Latest',now],['Previous',previous]])if(r)result(title+' · '+r.revision+' · '+(r.full?'Full':'Quick'),r);
      if(previous){
        const count=r=>r.rows.reduce((s,x)=>s+x.correct,0);
        const delta=count(now)-count(previous);
        scores.append(make('p',now.signature===previous.signature?'Change in successful reads: '+(delta>0?'+':'')+delta:'Different test sets. Run the same cases to compare.'));
      }
      for(const row of data.rows)sample(row,now);
    }catch(e){status.textContent=e.message}
  }
  panel.ontoggle=()=>{if(panel.open)load()};
  el('qaRefresh').onclick=load;
  for(const key of ['qaQuick','qaFull'])el(key).onclick=async()=>{
    try{await action('run',{full:key==='qaFull'});await load()}catch(e){status.textContent=e.message}
  };
})();

(()=>{
  const panel=el('aiCache'),status=el('cacheStats'),rows=el('cacheRows');
  let offset=0,version=0;
  async function load(){
    const ticket=++version;
    try{
      const d=await api('ai-cache?'+new URLSearchParams({offset,q:el('cacheQuery').value}));
      if(ticket!==version)return;
      if(offset&&offset>=d.total){offset=0;return load()}
      status.textContent=d.pending+' pending overall · '+d.total+' results · '+d.views+' cache hits · '+d.calls+' AI calls avoided · $'+
        (d.micros/1e6).toFixed(3)+' estimated savings (tokens and web search)';
      rows.replaceChildren();
      el('cachePrev').disabled=!offset;el('cacheNext').disabled=offset+25>=d.total;
      for(const row of d.rows){
        const r=row.result,card=make('section','');
        card.append(make('h2',[row.country,row.gtin,r.name||'Unidentified'].join(' · ')),
          make('p',row.approved?'Admin · '+r.decision:r.corrected?'Corrected identity · Unverified':
            r.unclear?'Unclear':r.finding==='unknown'?'Unverified':'Possible '+r.finding+' · Check source'),
          make('p',date(row.at)+' · Expires '+date(row.expires)+' · '+row.hits+' hits'));
        for(const url of r.links||[]){
          const a=make('a',new URL(url).hostname+' ');a.href=url;a.target='_blank';a.rel='noopener noreferrer';card.append(a);
        }
        const fields=make('div','');fields.className='filters';card.append(fields);
        const input=(title,value)=>{
          const label=make('label',title+' '),field=make('input','');
          field.dir='auto';field.value=value||'';field.maxLength=120;label.append(field);fields.append(label);return field;
        };
        const name=input('Product',r.name),maker=input('Manufacturer',r.manufacturer);
        const error=make('p','');error.role='alert';card.append(error);
        for(const [action,label] of Object.entries({correct:'Save identity only',kosher:'Publish kosher','not-kosher':'Publish not kosher',delete:'Delete'})){
          if(row.approved&&action==='correct')continue;
          const b=make('button',label);
          b.onclick=async()=>{
            if(action!=='correct'&&!confirm(label+' for '+row.country+' / '+row.gtin+'? '+(row.approved&&action==='delete'?'This also removes this approval.':'')))return;
            b.disabled=true;
            try{
              await api('ai-cache',{method:'POST',headers:{'Content-Type':'application/json','X-KosherLens-Action':'review'},
                body:JSON.stringify({token:row.token,action,name:name.value,manufacturer:maker.value})});
              await load();
            }catch(e){error.textContent=e.message;b.disabled=false}
          };
          fields.append(b);
        }
        rows.append(card);
      }
    }catch(e){status.textContent=e.message}
  }
  panel.ontoggle=()=>{if(panel.open)load()};
  el('cacheRefresh').onclick=()=>{offset=0;load()};
  el('cacheQuery').onkeydown=e=>{if(e.key==='Enter')el('cacheRefresh').click()};
  el('cachePrev').onclick=()=>{offset=Math.max(0,offset-25);load()};
  el('cacheNext').onclick=()=>{offset+=25;load()};
})();

(()=>{
  const panel=el('aiCosts'),summary=el('costSummary'),body=el('costRows');
  let offset=0,version=0;
  async function load(){
    const ticket=++version;
    try{
      const d=await api('ai-calls?days='+el('costDays').value+'&offset='+offset);
      if(ticket!==version)return;
      const fx=Number(el('costFx').value);
      const usd=v=>v==null?'—':'$'+(v/1e9).toFixed(6);
      const ils=v=>v==null||!(fx>0)?'—':'₪'+(fx*v/1e9).toFixed(5);
      summary.textContent=d.calls+' API attempts · '+d.priced+' priced · '+(d.calls-d.priced)+' without cost data (including older calls) · Total '+usd(d.total)+' / '+ils(d.total)+' · Average '+usd(d.priced?d.total/d.priced:null);
      el('costPrev').disabled=offset===0;el('costNext').disabled=offset+25>=d.logged;
      body.replaceChildren();
      for(const r of d.rows){
        const tr=make('tr','');
        for(const text of [date(r.at),r.country,r.mode,r.model,r.status,r.input,r.cached,r.output,r.searches,usd(r.nano),ils(r.nano)])
          tr.append(make('td',text??'—'));
        body.append(tr);
      }
    }catch(e){summary.textContent=e.message}
  }
  panel.ontoggle=()=>{if(panel.open)load()};
  el('costDays').onchange=el('costReload').onclick=()=>{offset=0;load()};
  el('costFx').onchange=load;
  el('costPrev').onclick=()=>{offset=Math.max(0,offset-25);load()};
  el('costNext').onclick=()=>{offset+=25;load()};
})();

(()=>{
  const panel=el('field'),state=el('fieldState'),start=el('fieldStart');
  let offset=0,ticket=0;
  async function load(){
    const id=++ticket;
    try{
      const data=await api('field?offset='+offset);
      if(id!==ticket)return;
      if(offset&&!data.rows.length){offset=0;return load()}
      state.textContent=data.pending+'/'+data.target+' toward next batch · '+data.batches+' batches queued in 90 days · '+data.total+' failures';
      el('fieldPrev').disabled=!offset;el('fieldNext').disabled=offset+data.rows.length>=data.total;
      const rows=el('fieldRows');rows.replaceChildren();
      for(const r of data.rows){
        const item=make('details','');
        item.append(make('summary',[r.reason,r.method,r.country,r.barcode||'No barcode',date(r.at)].join(' · ')),
          make('p',[r.build,r.stage,'Result '+r.observed,r.seal?'Seal detected':'No seal',r.label?'Label detected':'No label',
            r.expected?'Expected barcode '+r.expected:'',r.batch?'Batch '+r.batch:'Collecting'].filter(Boolean).join(' · ')));
        rows.append(item);
      }
    }catch(e){state.textContent=e.message}
  }
  start.onclick=async()=>{
    start.disabled=true;
    try{
      await api('field/start',{method:'POST',headers:{'X-KosherLens-Action':'review'}});
      localStorage.setItem('kl-field-active','1');
      location.assign('/');
    }catch(e){state.textContent=e.message;start.disabled=false}
  };
  el('fieldRefresh').onclick=load;
  el('fieldNext').onclick=()=>{offset+=30;load()};
  el('fieldPrev').onclick=()=>{offset=Math.max(0,offset-30);load()};
  panel.ontoggle=()=>{if(panel.open)load()};
  if(location.hash==='#field'){panel.open=true;panel.scrollIntoView()}
})();
