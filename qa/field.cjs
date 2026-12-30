// No production writes. Exercise an isolated SQLite store across actual restarts.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
if(process.argv[2]==='child'){
  const field=require('../server/field.cjs');
  const rows=JSON.parse(fs.readFileSync(0,'utf8'));
  console.log(JSON.stringify({progress:field.ingest(rows),summary:field.list()}));
  return;
}
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'field-'));
try{
  const sent=[];
  function submit(rows){
    const result=cp.spawnSync(process.execPath,[__filename,'child'],{input:JSON.stringify(rows),encoding:'utf8',
      env:{KL_STATE:folder,PATH:process.env.PATH}});
    if(result.status!==0)throw Error(result.stderr);
    const out=result.stdout.trim().split('\n'),last=JSON.parse(out.pop());
    for(const line of out){
      assert(line.startsWith('KL_FIELD_BATCH '));assert(line.length<2200);
      const batch=JSON.parse(line.slice('KL_FIELD_BATCH '.length));
      assert.equal(batch.cases.length,10);
      assert(batch.cases.every(row=>!('id' in row||'at' in row||'name' in row)));
      sent.push(batch);
    }
    return last;
  }
  const rows=Array.from({length:21},()=>({id:crypto.randomUUID(),country:'IL',barcode:'7290000446547',
    method:'photo',reason:'unverified',observed:'review',stage:'photo',build:'v45',label:true,seal:true,expected:''}));
  assert.equal(submit(rows.slice(0,9)).progress.pending,9);
  assert.equal(submit(rows.slice(0,9)).progress.pending,9);
  for(const invalid of [{name:'extra field'},{reason:'arbitrary text'},{barcode:'1234'},{country:'XX'},{expected:'00000000'},{observed:'listed'}])
    assert.throws(()=>submit([rows[9],{...rows[10],...invalid}]),/Invalid field report/);
  assert.equal(submit([]).summary.total,9);
  assert.equal(sent.length,0);
  const tenth=submit([rows[9],rows[9]]);
  assert.deepEqual(tenth.progress,{pending:0,batches:1,target:10,received:2});
  assert.equal(sent.length,1);
  assert.equal(submit([rows[9],rows[10]]).progress.pending,1);
  assert.equal(sent.length,1);
  const last=submit(rows);
  assert.equal(last.summary.total,21);
  assert.equal(last.progress.batches,2);
  assert.equal(last.progress.pending,1);
  assert.equal(sent.length,2);
  assert.notEqual(sent[0].id,sent[1].id);
  assert.equal(submit([{...rows[0],reason:'missed-kosher'},rows[0]]).summary.total,21);
  assert.equal(sent[2].id,sent[0].id);
  assert.equal(sent[2].cases[0].reason,'missed-kosher');
  console.log('Field batches pass at 9, 10, 11, 20 and 21, with duplicate submissions, corrections and restarts');
}finally{fs.rmSync(folder,{recursive:true,force:true})}
