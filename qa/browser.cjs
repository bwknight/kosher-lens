// Runs against an isolated server and two separate storage contexts.
const {chromium,webkit,firefox,devices}=require('playwright');
const assert=require('node:assert/strict');
const {fixture}=require('./engine.cjs');
const base='http://127.0.0.1:8913';
const run=async(type,profile)=>{
  const browser=await type.launch({headless:true});
  try{
    const a=await browser.newContext(profile),b=await browser.newContext({...profile,httpCredentials:{username:'admin',password:process.env.KL_ADMIN_PASSWORD}});
    const page=await a.newPage(),admin=await b.newPage();
    const errors=[];for(const p of [page,admin])p.on('pageerror',e=>errors.push(e.message));
    // Fresh catalog fixture for the manual search. Stale data is covered by test-israel.
    await page.route('**/israel-local.json',async route=>{
      const data=require('../KosherLens/Web/israel-local.json');
      const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jerusalem'});
      await route.fulfill({json:{...data,tara:{...data.tara,date}}});
    });
    await page.goto(base);
    for(const lang of ['es','he','en']){
      await page.selectOption('#language',lang);
      await page.reload();
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await page.locator('html').getAttribute('dir'),lang==='he'?'rtl':'ltr');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    }
    await page.selectOption('#country','IL');
    let searches=0,free=0;
    await page.route('**/api/basket',route=>{
      const {country,term,mode}=route.request().postDataJSON();
      if(mode==='catalog'){
        free++;assert(!route.request().headers()['x-ai-consent']);
        return route.fulfill({json:{catalog:true,variants:term==='milk'?[{name:'Milk',kind:'list',source:'https://example.org',pages:[]}]:[]}});
      }
      assert.equal(route.request().headers()['x-ai-consent'],'yes');
      assert.equal(mode,term==='milk'?'stores':'missing');
      searches++;
      assert.equal(country,'IL');
      const pages=[{store:'Store A',url:'https://example.org/a'}];
      if(term==='milk')pages.push({store:'Store B',url:'https://example.org/b'});
      return route.fulfill({json:{variants:[{name:term+' 250g',kind:'web',source:'https://example.org',note:'Check label',pages}]}});
    });
    await page.locator('#basketOpen').click();
    await page.fill('#basketInput','milk\ncheese\nmilk');
    await page.locator('#basketPanel .primary').click();
    const missing=page.getByRole('button',{name:'AI for unresolved items (1)',exact:true});
    await missing.waitFor();assert.equal(free,2);assert.equal(searches,0);
    await missing.click();
    await page.getByRole('button',{name:'Store A · 1/2'}).waitFor();
    assert.equal(searches,1);
    await page.getByRole('button',{name:'Find stores with AI (1)',exact:true}).click();
    await page.getByRole('button',{name:'Store A · 2/2'}).waitFor();
    assert.equal(searches,2);
    await page.getByRole('button',{name:'Store B · 1/2'}).click();
    assert.equal(await page.locator('.basketItems article').count(),1);
    await page.locator('.close').click();
    await page.unroute('**/api/basket');
    await page.route('**/api/basket',route=>{
      const {term,mode,planning}=route.request().postDataJSON();
      assert.equal(planning,true);assert.equal(mode,'stores');
      assert.equal(route.request().headers()['x-ai-consent'],'yes');
      const brand=term==='rice';
      return route.fulfill({json:{checked:1,variants:[{kind:'list',name:brand?'Carrefour Rice':'Penne',
        source:'https://example.org/list',storeBrand:brand?'Carrefour':'',pages:brand?[]:[{store:'Market A',url:'https://example.org/penne'}]}]}});
    });
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
        readText:async()=>'1. 2 x rice\n- Pasta',writeText:async text=>window.copiedBasket=text}});
    });
    await page.locator('#basketOpen').click();
    await page.getByRole('button',{name:'Paste list'}).click();
    await page.locator('.basketAll').click();
    await page.locator('.basketBrand').filter({hasText:'Carrefour'}).waitFor();
    await page.getByRole('button',{name:'Carrefour · 1/2'}).click();
    assert.equal(await page.locator('.basketItems article').count(),1);
    await page.getByRole('button',{name:'Copy results'}).click();
    assert.match(await page.evaluate(()=>window.copiedBasket),/2 × rice/);
    assert(!(await page.evaluate(()=>window.copiedBasket)).includes('Penne'));
    await page.evaluate(()=>{delete navigator.clipboard});
    await page.locator('.close').click();
    await page.fill('#productName','במבה');
    await page.selectOption('#language','he');
    assert.equal(await page.inputValue('#country'),'IL');assert.equal(await page.inputValue('#productName'),'במבה');
    await page.fill('#productName','קוטג׳ טרה');
    await page.locator('#productSearch button').click();
    const cottage=page.locator('.ilHits .item').filter({hasText:'250'});
    await cottage.getByText(/✓ כשר לפי טרה/).waitFor();
    await cottage.click();
    await page.locator('.registryVerdict.yes').filter({hasText:'כשר לפי טרה'}).waitFor();
    assert.equal(await page.locator('.verdict.yes').count(),0);
    await page.locator('.close').click();
    await page.fill('#productName','קוטג׳ תנובה');
    await page.locator('#productSearch button').click();
    await page.locator('.ilHits .item').filter({hasText:'תנובה'}).nth(4).waitFor();
    assert.equal(await page.locator('.ilHits .taraListing').count(),0);
    await page.locator('.close').click();
    // Decode a synthetic barcode photo through the Hebrew product UI.
    await page.locator('.photoTile').click();
    await page.setInputFiles('#file',{name:'jar.png',mimeType:'image/png',buffer:fixture('7290000446547').toBuffer('image/png')});
    await page.locator('#content h3').filter({hasText:'חמאת בוטנים טבעית'}).waitFor({timeout:60000});
    await page.getByText(/התאמה לפי ברקוד.*7290000446547/).waitFor();
    await page.getByRole('button',{name:'לא בטוח או מוצר אחר'}).waitFor();
    if(await page.evaluate(()=>peanutJar().fresh))
      await page.locator('.registryVerdict.yes').filter({hasText:'כשר לפי היצרן B&D'}).waitFor();
    await page.locator('.close').click();
    await page.selectOption('#language','en');
    await page.locator('.manual').click();await page.fill('#code','123');await page.locator('#form button').click();
    await page.getByText(/Invalid barcode/).waitFor();await page.locator('.close').click();
    await page.locator('.manual').click();await page.fill('#code','7290000523514');await page.locator('#form button').click();
    await page.getByText(/Top Pharm lists this as kosher pareve/).first().waitFor();
    assert.match(await page.locator('.verdict').first().innerText(),/Reduced sodium salt/);
    assert.equal(await page.locator('.verdict.yes').count(),0);
    await page.locator('.close').click();
    const code='7290004127800';
    await page.locator('.photoTile').click();
    await page.setInputFiles('#file',{name:'sample.png',mimeType:'image/png',buffer:fixture(code).toBuffer('image/png')});
    await page.locator('.verdict.unknown').filter({hasText:/White cheese 5%.*Show the printed kosher seal/}).waitFor({timeout:60000});
    assert.equal(await page.locator('.verdict.yes').count(),0);
    await page.getByText('Report incorrect recognition').click();
    assert(await page.getByText('Send test photo').isDisabled());
    const upload=page.locator('details input[type=file]');
    await upload.setInputFiles({name:'sample.png',mimeType:'image/png',buffer:fixture(code).toBuffer('image/png')});
    await page.locator('details canvas').waitFor({state:'visible'});
    assert(await page.getByText('Send test photo').isDisabled());
    await page.locator('details input[type=checkbox]').check();
    await page.getByText('Send test photo').click();
    await page.getByText('Photo received for review.').waitFor();
    await page.locator('.close').click();
    await admin.goto(base+'/admin');
    await admin.locator('#aiCosts summary').click();
    await admin.locator('#costSummary').getByText(/API attempts/).waitFor();
    await admin.locator('#aiCache summary').click();
    await admin.locator('#cacheStats').getByText(/AI calls avoided/).waitFor();
    await admin.locator('#quality summary').first().click();
    await admin.locator('#qaState').getByText(/private examples/).waitFor();
    await admin.getByText(/Awaiting review · IL/).click();
    await admin.locator('#qaCases input').fill(code);
    await admin.getByText('Approve for tests').click();
    await admin.getByText(/Test example · IL/).waitFor();
    const row=admin.locator('#scanRows button').filter({hasText:code}).first();
    await row.waitFor({timeout:35000});await row.click();
    await admin.selectOption('#decision','kosher');await admin.locator('#saveReview').click();
    await admin.locator('#scanDialog').waitFor({state:'hidden'});
    async function check(number=code){
      await page.locator('.manual').click();await page.fill('#code',number);await page.locator('#form button').click();
      await page.locator('.verdict:visible, .aiCheck strong:visible').first().waitFor();
    }
    await check();assert.match(await page.locator('.verdict').innerText(),/Admin review/);
    await page.locator('.close').click();
    await page.route('**/api/product-status',r=>r.abort('internetdisconnected'));
    await check();assert.equal(await page.locator('.verdict.yes').count(),0);
    await page.locator('.close').click();
    // Mock only the AI endpoint. Exercise explicit consent and the red verdict gate.
    await page.unroute('**/api/product-status');
    let aiCalls=0;
    await page.route('**/api/ai*',async route=>{
      if(route.request().method()==='GET')return route.fulfill({json:{enabled:true}});
      if(route.request().url().includes('mode=cached'))return route.fulfill({json:{miss:true}});
      aiCalls++;
      assert.equal(route.request().headers()['x-ai-consent'],'yes');
      if(aiCalls>=4)return route.fulfill({json:{name:'Test salt',finding:aiCalls===4?'manufacturer':'listed',conditions:'Check symbol',links:['https://www.badatz.biz/test']}});
      const label=route.request().url().includes('mode=ingredients');
      return route.fulfill({json:label?{item:'pork fat',list:'Ingredients: pork fat, salt',finding:'unknown'}:{name:'Test cheese',finding:'unknown'}});
    });
    await check('7290016104158');
    const ai=page.locator('.aiCheck');
    await ai.locator('input[type=checkbox]').check();
    assert.equal(aiCalls,0);
    await ai.getByText('Check barcode with AI').click();
    await ai.getByText('Test cheese').waitFor();
    await ai.locator('input[type=file]').setInputFiles({name:'label.png',mimeType:'image/png',buffer:fixture(code).toBuffer('image/png')});
    await ai.getByText('Send this label to AI').click();
    await ai.getByText('Ingredients: pork fat, salt').waitFor();
    assert.equal(await page.locator('.verdict.no').count(),0);
    await ai.getByText(/I confirm this exact/).click();
    await page.locator('.verdict.no').waitFor();
    await page.locator('.close').click();
    await check('7290016104158');await ai.getByText('Test cheese').waitFor();
    assert.equal(aiCalls,3);
    await page.locator('.close').click();
    await check('7290016104158');await ai.getByText(/Manufacturer states kosher/).waitFor();
    assert.equal(await ai.locator('.verdict.yes').count(),0);
    await page.locator('.close').click();
    await check('7290016104158');await ai.locator('.verdict.yes').waitFor();
    await ai.getByText('Check symbol',{exact:true}).waitFor();
    await page.locator('.close').click();
    await page.unroute('**/api/ai*');
    await page.route('**/api/ai*',r=>r.fulfill({json:r.request().method()==='GET'?
      {enabled:true}:{reviewed:true,code:'7290000446547'}}));
    await page.route('**/api/product-status',r=>r.fulfill({json:{decision:'not-kosher'}}));
    await page.evaluate(async()=>{
      photoSource=document.createElement('canvas');
      await checkName('Sample','','Sample','','',true,false,false,[]);
      // Simulate delayed delivery of the previous dialog's close event.
      dlg.dispatchEvent(new Event('close'));
      if(!photoSource)throw Error('Late close cancelled a new photo scan');
    });
    await ai.getByText('Send product photo to AI').click();
    await ai.getByText('Check printed number 7290000446547').click();
    await page.locator('.verdict.no').waitFor();
    assert.equal(await page.locator('button[onclick*="openCatalogResult"]').count(),0);
    await page.locator('.close').click();
    await page.unroute('**/api/product-status');
    await page.unroute('**/api/ai*');
    // Use the real photo result screen with controlled OCR and seal outputs.
    await page.selectOption('#country','US');
    for(const [line,positive] of [
      ['Kosher Dairy',true],['Kosher: Dairy',true],['Kosher\nDairy',true],['כשר - חלבי',true],['Kosher Pareve',false],['Not Kosher Dairy',false],
      ['Kosher Dairy\nNo added sugar',true],['כשר חלבי\nללא תוספת סוכר',true],
      ['Kosher Dairy\nCertification revoked',false],['כשר חלבי\nהכשרות הוסרה',false],
      ['Kosher Dairy\nSin certificación kosher',false]
    ]){
      await page.evaluate(line=>checkName('Sample milk 250 ml','',line,'','',true,false,false,
        [{name:'OU',designation:'D',score:.98}]),line);
      assert.equal(await page.locator('#packageClaim .yes').isVisible(),positive);
      assert.equal(await page.locator('#initialResult .unknown').isVisible(),!positive);
      if(!positive)assert.equal(await page.locator('#content .yes').count(),0);
      if(/revoked|הוסרה|Sin certificación/.test(line))
        assert.match(await page.locator('#initialResult').innerText(),/Possible certification warning/);
      await page.locator('.close').click();
    }
    await page.addInitScript(()=>{Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{throw new Error('permission denied')}}})});
    await page.reload();await page.selectOption('#country','IL');
    await page.getByRole('button',{name:'Scan barcode',exact:true}).click();
    await page.getByText('Camera unavailable').waitFor();
    // The tester must explicitly start on the authenticated browser.
    assert(await page.locator('#fieldBar').isHidden());
    await admin.goto(base+'/admin/#field');
    const prior=await admin.evaluate(async()=> (await (await fetch('/admin/api/field')).json()).total);
    await admin.locator('#fieldStart').click();
    await admin.locator('#fieldBar').waitFor();
    await admin.waitForFunction(()=>document.getElementById('fieldCount').textContent.includes('/10'));
    await admin.selectOption('#country','IL');
    const count=()=>admin.evaluate(async()=> (await (await fetch('/admin/api/field')).json()).total);
    // Poll resolved HTTP responses in Node; an async page predicate can be truthy before its fetch resolves.
    const waitCount=async total=>{
      const deadline=Date.now()+15000;
      let actual;
      do{
        actual=await count();
        if(actual===total)return;
        assert(actual<total,`Unexpected extra field reports: ${actual}, expected ${total}`);
        await new Promise(resolve=>setTimeout(resolve,100));
      }while(Date.now()<deadline);
      assert.equal(actual,total,'Field report did not reach the server');
    };
    const enter=async n=>{
      await admin.locator('.manual').click();
      await admin.fill('#code',n);await admin.locator('#form button').click();
      await admin.locator('.fieldFeedback').waitFor();
    };
    await enter(code);
    await admin.locator('.verdict.yes').waitFor();
    await admin.locator('.close').click();
    await enter('7290000523514');
    assert.equal(await count(),prior);
    await admin.locator('.fieldFeedback summary').click();
    await admin.locator('.fieldFeedback input').fill('7290000446547');
    await admin.locator('[data-field-reason="wrong-product"]').click();
    await admin.locator('.close').click();
    await waitCount(prior+1);
    await enter('7290000523514');
    assert.equal(await count(),prior+1,'No provisional failures');
    await admin.locator('.close').click();
    await waitCount(prior+2);
    await admin.reload();await admin.locator('#fieldBar').waitFor();
    await admin.selectOption('#country','IL');
    await admin.evaluate(()=>{
      const shared=new Map(),b={code:'7290000523514',type:'review',name:'Sample'};
      for(let i=0;i<15;i++){
        const detail={...b};scanLog.shelf({shared},detail);
        fieldTest.observe(detail,'live',{marks:[{}],text:'private text'});
      }
      fieldTest.finish();
    });
    await waitCount(prior+3);
    const of=await admin.evaluate(async()=> (await (await fetch('/admin/api/field')).json()).rows);
    const recent=of.slice(0,3);
    const shelfFailure=recent.find(row=>row.method==='shelf');
    assert(shelfFailure,JSON.stringify(recent));
    assert.equal(shelfFailure.label,1);assert.equal(shelfFailure.seal,1);
    assert.equal(recent.filter(row=>row.method==='manual'&&row.reason==='unverified').length,1,JSON.stringify(recent));
    assert.equal(recent.filter(row=>row.expected==='7290000446547'&&row.reason==='wrong-product').length,1,JSON.stringify(recent));
    await admin.locator('#fieldStop').click();
    await admin.locator('#fieldBar').waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log(type.name(),profile.viewport,'language, offline checks, camera denial, scan and admin sync passed');
  }finally{await browser.close()}
};
const profiles={ios:[webkit,devices['iPhone 13']],android:[chromium,devices['Pixel 5']],desktop:[firefox,{viewport:{width:1280,height:800}}],small:[chromium,{viewport:{width:320,height:568}}]};
run(...profiles[process.argv[2]]).catch(e=>{console.error(e);process.exitCode=1});
