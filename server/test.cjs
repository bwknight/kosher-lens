const fs = require("fs"),
  z = require("zlib"),
  vm = require("vm"),
  assert = require("assert");
const list = JSON.parse(fs.readFileSync("dist/italy.json")).prodotti,
  il = JSON.parse(z.gunzipSync(fs.readFileSync("dist/index.bin")));
const code = fs.readFileSync("dist/app.js", "utf8");
const ctx = {};
vm.runInNewContext(
  code.slice(code.indexOf("const norm"), code.indexOf("function title")) +
    "\n" +
    fs.readFileSync("dist/match.js", "utf8"),
  ctx,
);
const rank = ctx.buildIndex(
  list.map((r, i) => ({
    key: [r.marca, r.nome, r.formato, r.tipologia].join(" "),
    i,
  })),
);
for (let [q, name] of [
  ["ALPRO Soya Drink Vanilla Light 1 L", "Soya Drink Vanilla light"],
  ["Alpro Soya Drink Vanilla", "Soya Drink Vanilla"],
  ["Alpro soia vaniglia light", "Soya Drink Vanilla light"],
  ["Alpro drink vaniila soya light", "Soya Drink Vanilla light"],
  ["Alpro vanilla dessert 525g", "Soya Vanilla Dessert"],
  ["Alpro vanilla dessert 4x125g", "Vanilla Dessert"],
  ["Tassoni Cedrata", "Cedrata Tassoni"],
]) {
  let a = rank(q);
  console.log(
    q,
    "=>",
    a.slice(0, 3).map((r) => list[r.i].nome),
  );
  assert.equal(list[a[0].i].nome, name);
}
const h = ctx.buildIndex(
  il.map((r, i) => ({ key: r.slice(0, 3).join(" "), i })),
);
for (let q of [
  "Nutella biscuits",
  "נוטלה בי רדי",
  "Loacker Gran Pasticceria Snack Coconut",
])
  console.log(
    q,
    h(q)
      .slice(0, 2)
      .map((r) => il[r.i][0]),
  );
// The live biscuit entries expired on 16 December 2026. Retain the positive ranking test independently.
const biscuitRank=ctx.buildIndex([{i:0,key:"Nutella Peanut"},{i:1,key:"Nutella Biscuits"}]);
assert.match(biscuitRank("Nutella biscuits")[0].key, /nutella biscuits/i);
assert.match(h("נוטלה בי רדי")[0].key, /Nutella B Ready/i);
assert.deepEqual(Array.from(ctx.parts("4x125g")), ["125g"]);
assert(ctx.parts("1 L").includes("1000ml"));
assert(
  ctx
    .labelName([
      [
        { name: "Alpro", h: 30, c: 96, y: 0 },
        { name: "1L", h: 12, c: 92, y: 32 },
      ],
    ])
    .includes("1L"),
);
assert.equal(rank("unrelated unknown food").length, 0);

// Product name, number and weight read separately from an arched wordmark.
for (const label of ["RIGATONI NO 50", "RIGATONI פא 50", "RIGATONI Nº 50"]) {
  const query=ctx.numberedLabel(label+"\n500g ©","RUMMO");
  assert.equal(query,"Rummo Rigatoni No. 50 500 g");
  assert.equal(ctx.units("1 ק״ג").trim(),"1000g");
  const rows=[{key:"Rummo Rigatoni 500g"},{key:"Other Rigatoni 500g"},{key:"Rummo Pasta"},{key:"Rummo Mezzi Rigatoni 500g"},{key:"Rummo Rigatoni 1kg"},{key:"Rummo Rigatoni No 51 500g"}];
  assert.equal(ctx.numberedResults(query,rows,"IL").exact.length,0);
  rows.push({key:"Rummo Rigatoni No 50 500g"});
  assert.equal(ctx.numberedResults(query,rows,"IL").exact.length,1);
}
assert.equal(ctx.numberedLabel("PENNE Nº 73\n250g","EXAMPLE"),"Example Penne No. 73 250 g");
assert.equal(ctx.numberedLabel("RIGATONI NO 50\n500g",""),"");

async function colombiaTest() {
  const term = {value:"Alpina Avena Natural",blur(){}}, matches = {};
  const sandbox = {
    document:{querySelector:s=>s==="#term"?term:matches},
    window:{}, save(){}, show(t,html){sandbox.html=html},
    fetch:async path=>({json:async()=>JSON.parse(fs.readFileSync("dist/"+path))}),
  };
  const section=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b));
  vm.runInNewContext([
    fs.readFileSync("dist/product-data.js","utf8"),fs.readFileSync("dist/resolution.js","utf8"),fs.readFileSync("dist/versions.js","utf8"),fs.readFileSync("dist/signals.js","utf8"),section("const $ =", "let run ="),"let run=0;",
    section("const today =", "for (let [k, m]"),'market="CO";',
    fs.readFileSync("dist/match.js","utf8"),
    section("let colombia;", "function guided("),
    section("async function record(", "function finish(")
  ].join("\n"),sandbox);
  await sandbox.checkName(term.value,"1234567890128");
  assert.match(matches.innerHTML,/record\(0\)/);
  await sandbox.record(0);
  assert.match(sandbox.html,/Jalav Stam/);
  assert.match(sandbox.html,/Dairy · Lácteo/);
  assert.match(sandbox.html,/Barcode read · Verify listing/);
  assert.match(sandbox.html,/koshervkc.com\/productos/);
  const brands=JSON.parse(fs.readFileSync("dist/colombia.json")).map(r=>r.brand);
  const readings=["alpino","alpino","alpine","avila","illa","","BABY FOOD LINE — PARVE"];
  term.value=ctx.catalogFamily(readings,brands);
  assert.equal(term.value,"Alpina Baby Papilla");
  assert.equal(ctx.catalogFamily([...readings.slice(0,6),"Vanilla Rice Porridge"],brands),"");
  assert.equal(ctx.catalogFamily(readings,["Alpina","Alpino"]),"");
  await sandbox.checkName(term.value,"",readings.join("\n"),"","Flavor unclear",true,true);
  assert.match(matches.innerHTML,/Unverified · Current VKC list/);
  assert.match(matches.innerHTML,/Trigo Miel/);
  sandbox.window.choosePapilla("Tres Cereales");
  assert.match(matches.innerHTML,/Alpina Baby Papilla · Tres Cereales/);
  assert.match(matches.innerHTML,/Dairy/);
  assert.doesNotMatch(matches.innerHTML,/record\(/);
  term.value+=" Trigo";
  term.oninput();
  assert.match(matches.innerHTML,/Unverified · Current VKC list/);
  term.value="zzxqqpwuui";
  await sandbox.checkName(term.value);
  assert.match(matches.innerHTML,/Unverified · No listing/);
  console.log("Colombia match, conditions and missing product passed");
}
colombiaTest().catch(e=>{console.error(e);process.exitCode=1});

async function argentinaTest() {
  const term={value:"",blur(){}}, matches={}, external={}, verify={};
  const nodes={"#term":term,"#matches":matches,"#external":external,"#verify":verify};
  const sandbox={document:{querySelector:s=>nodes[s]},save(){},show(t,body){sandbox.body=body}};
  const section=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b));
  vm.runInNewContext([
    fs.readFileSync("dist/product-data.js","utf8"),fs.readFileSync("dist/resolution.js","utf8"),fs.readFileSync("dist/versions.js","utf8"),fs.readFileSync("dist/signals.js","utf8"),section("const $ =", "let run ="),"let run=0;",
    section("function valid(", "function photo("),fs.readFileSync("dist/match.js","utf8"),
    section("const today =", "for (let [k, m]"),'market="AR";',
    section("let colombia;", "async function copyTerm(")
  ].join("\n"),sandbox);
  await sandbox.lookup("1234567890128",true);
  assert(matches.innerHTML.includes('href="https://kosher.org.ar/listakosher/1234567890128"'));
  assert.match(sandbox.body,/Unverified|Barcode read/);
  assert(!verify.innerHTML);
  external.onclick();
  assert.match(verify.innerHTML,/Missing or uncertain/);
  term.value="Café & cacao";
  term.oninput();
  assert(matches.innerHTML.includes("/listakosher/Caf%C3%A9%20%26%20cacao"));
  await sandbox.checkName("Arcor","","Arcor","","",true);
  assert(matches.innerHTML.includes("/listakosher/Arcor"));
  assert.match(sandbox.body,/verdict unknown">Check the label/);
  assert.match(code,/AR: "spa"/);
  z.gunzipSync(fs.readFileSync("dist/spa.traineddata.gz"));
  console.log("Argentina barcode, name, Spanish language data and confirmation passed");
}
argentinaTest().catch(e=>{console.error(e);process.exitCode=1});

async function maltaAlbaniaTest(){
  const picker={options:[{}],add(o){this.options.push(o)}};
  const nodes={"#country":picker,
    "#source":{},"#browse":{},"#term":{blur(){}},"#matches":{},"#external":{},"#verify":{}};
  const sandbox={Option:function(text,value){return {text,value}},
    document:{querySelector:s=>nodes[s],querySelectorAll:()=>[]},stop(){},endShelf(){},save(){},
    fetch:async()=>({ok:true,json:async()=>({product:{product_name:"Frozen fries"}})}),
    AbortSignal,show(t,body){sandbox.body=body}};
  const section=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b));
  vm.runInNewContext([
    fs.readFileSync("dist/product-data.js","utf8"),fs.readFileSync("dist/resolution.js","utf8"),fs.readFileSync("dist/versions.js","utf8"),fs.readFileSync("dist/signals.js","utf8"),section("const $ =", "let run ="),"let run=0,hist,found;",
    section("function valid(", "function photo("),fs.readFileSync("dist/match.js","utf8"),
    section("const today =", "function save("),
    section("let colombia;", "async function copyTerm(")
  ].join("\n"),sandbox);
  assert(picker.options.some(o=>o.value==="MT"));
  assert.equal(picker.options.filter(o=>o.value==="AL" && o.text==="Albania").length,1);
  assert(!fs.readFileSync("dist/index.html","utf8").includes('id="albania"'));
  picker.value="AL"; picker.onchange({});
  assert.match(nodes["#source"].innerHTML,/OU-marked packages only/);
  await sandbox.checkName("Qumësht","","Qumësht","","",true);
  assert.match(nodes["#matches"].innerHTML,/oukosher.org\/product-search/);
  assert.match(nodes["#matches"].innerHTML,/Chabad in Tirana/);
  assert.match(sandbox.body,/verdict unknown">Check the label/);
  picker.value="MT"; picker.onchange({});
  assert.match(nodes["#source"].innerHTML,/Chabad Jewish Center of Malta/);
  await sandbox.lookup("1234567890128");
  assert.match(nodes["#matches"].innerHTML,/jewishmalta.com/);
  assert(!nodes["#matches"].innerHTML.includes("oukosher.org"));
  assert.match(sandbox.body,/Unverified|Barcode read/);
  nodes["#external"].onclick();
  assert.match(nodes["#verify"].innerHTML,/Missing or uncertain/);
  z.gunzipSync(fs.readFileSync("dist/sqi.traineddata.gz"));
  console.log("Albania and Malta selection, photo term, barcode routing and confirmation passed");
}
maltaAlbaniaTest().catch(e=>{console.error(e);process.exitCode=1});

async function visualFlowTest(){
  const field={value:"",blur(){},scrollIntoView(){}}, matches={},panel={append(b){this.suggestion=b}};
  const nodes={"#term":field,"#matches":matches,"#visual":panel,"#external":{}};
  let lookups=0;
  const s={document:{querySelector:k=>nodes[k],createElement:()=>({})},show(){},save(){},window:{},
    fetch:async p=>({json:async()=>JSON.parse(fs.readFileSync("dist/"+p))})};
  const section=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b));
  vm.runInNewContext([
    fs.readFileSync("dist/product-data.js","utf8"),fs.readFileSync("dist/resolution.js","utf8"),fs.readFileSync("dist/versions.js","utf8"),fs.readFileSync("dist/signals.js","utf8"),section("const $ =", "let run ="),"let run=0,photoSource={};",
    section("const today =", "for (let [k, m]"),'market="IT";',
    fs.readFileSync("dist/match.js","utf8"),fs.readFileSync("dist/visual.js","utf8"),
    section("let colombia;", "async function copyTerm(")
  ].join("\n"),s);
  assert(s.weakLabel("",[]));
  assert(s.weakLabel("onlyword",[[{name:"onlyword",c:94}]]));
  assert(!s.weakLabel("Tassoni Cedrata",[[{name:"Tassoni Cedrata",c:94}]]));
  s.runVision=async()=>{lookups++;return [{i:0,score:.99}]};
  await s.checkName("","","Unreadable","","",true,false,true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(panel.innerHTML,/Unverified/);
  assert.equal(field.value,"");
  assert.equal(lookups,1);
  panel.suggestion.onclick();
  assert.match(field.value,/Tassoni/);
  assert.match(matches.innerHTML,/suggestions/);
  field.value="zxqwzz trplmn";
  await s.checkName(field.value,"",field.value,"","",true);
  assert.equal(lookups,2);
  field.value="Tassoni Cedrata";
  await s.checkName(field.value,"",field.value,"","",true);
  assert.equal(lookups,3);
  let release;
  s.runVision=()=>new Promise(resolve=>release=resolve);
  const pending=s.comparePhoto();
  field.value="User edit";
  release([{i:0,score:.99}]);
  await pending;
  assert.equal(panel.innerHTML,"");
  assert.equal(field.value,"User edit");
  const closing=s.comparePhoto();
  vm.runInNewContext("run++",s);
  panel.innerHTML="Other scan";
  release([{i:0,score:.99}]);
  await closing;
  assert.equal(panel.innerHTML,"Other scan");
  assert.equal(s.visualNames([{i:0,score:.8}],list).length,0);
  console.log("Visual fallback, manual selection, strong text, stale responses and cutoff passed");
}
visualFlowTest().catch(e=>{console.error(e);process.exitCode=1});

async function identityTest(){
  const cut=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b));
  let saved={};
  const s={document:{querySelector:()=>({})},window:{},show(t,body){s.body=body},save(){},
    localStorage:{getItem:key=>saved[key],setItem:(k,v)=>saved[k]=v},
    fetch:async path=>({json:async()=>JSON.parse(fs.readFileSync('dist/'+path))})};
  vm.runInNewContext([
    cut("const $ =","let run ="),"let run=0;",
    cut("function valid(","function photo("),cut("const today =","for (let [k, m]"),'market="IT";',
    ...["match","versions","product-data","resolution","signals","visual"].map(f=>fs.readFileSync("dist/"+f+".js","utf8")),
    cut("let colombia;","function finish(")
  ].join("\n"),s);
  await s.lookup("8005613000005",true,"Tassoni","",{marks:[{name:"OU",designation:"D"}]});
  assert.match(s.body,/Matched by barcode/);
  assert.match(s.body,/Possible symbol · OU-D/);
  assert.match(s.body,/Listed barcodes/);
  assert.match(s.body,/Source version/);
  assert.equal(s.barcodeIds(list,"8005613000006").length,0);
  assert.deepEqual([...s.barcodeIds(list,"08005613000005")],[0]);
  const products=["Milk Chocolate 100g","Dark Chocolate 200g","Dark Chocolate 100g","Dark Chocolate","Chocolate"].map(nome=>({nome}));
  const choices=s.visualNames(products.map((_,i)=>({i,score:.98-i*.01})),products,"Dark Chocolate 100 g");
  assert.deepEqual([...choices],["Dark Chocolate 100g","Dark Chocolate","Chocolate"]);
  assert.equal(s.variantScore("Milk Chocolate","Dark Chocolate"),-Infinity);
  assert.equal(s.variantScore("200 g","100g"),-Infinity);
  assert.equal(s.variantScore("0.2 kg","200g"),.08);
  vm.runInNewContext('context={q:"My item",marks:[{name:"OU"}],fromPhoto:true}',s);
  assert(!s.signalSummary().includes("Matched"));
  assert.equal(s.confirmedExamples().length,0);
  console.log("GTIN, symbol evidence, version and variant tests passed");
}
identityTest().catch(e=>{console.error(e);process.exitCode=1});

{
  const db=new Map(),field={value:"Dark chocolate 100g"},notice={};
  const sandbox={market:"IT",area:()=>({url:"https://example.org/"}),$:s=>s==="#term"?field:notice,
    localStorage:{getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)},
    context:{q:field.value,vector:[42,12]}};
  vm.runInNewContext(fs.readFileSync('dist/signals.js','utf8')+fs.readFileSync('dist/versions.js','utf8'),sandbox);
  sandbox.rememberExample();
  sandbox.rememberBarcode("8005613000005",sandbox.context);
  assert.equal(sandbox.confirmedExamples()[0].barcode,"8005613000005");
  sandbox.context.vector=[2,20];sandbox.rememberExample();
  assert.equal(sandbox.confirmedExamples().length,2);
  sandbox.market="MT";
  assert.equal(sandbox.confirmedExamples().length,0);
  assert.match(sandbox.identityFor("8005613000005"),/Tassoni/);
  assert(!sandbox.identityFor("1234567890128"));
  console.log("Two saved angles, barcode binding and market isolation passed");
}
