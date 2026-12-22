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
        a.model+' · '+a.day+' UTC · '+a.calls+'/'+a.limit+' requests · '+a.done+' responses · '+a.input+' input tokens · '+a.output+' output tokens · '+a.searches+' web searches':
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
