const assert=require('node:assert/strict'),fs=require('node:fs');
const ids=new Set();let hits=0,wrong=0,rescans=0,time=0;
for(let i=0;i<20;i++){
  const r=JSON.parse(fs.readFileSync('qa/results/full-'+i+'.json'));
  assert.equal(r.shard,i);assert.equal(r.size,20);assert.equal(r.mode,'full');
  assert.equal(r.rows.length,25);
  for(const row of r.rows){
    assert.equal(row.total,100);ids.add(row.expected);
    hits+=row.correct;wrong+=row.wrong;rescans+=row.rescans;
  }
  time+=r.time;
}
assert.equal(ids.size,500);
const result=['## Generated barcode benchmark','500 products × 100 cases','',hits+' reads, '+rescans+' safe rescans, '+wrong+' wrong barcodes. Mean decoder time '+Math.round(time/50000)+' ms.','No customer photos in this run.'].join('\n');
console.log(result);
if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,result);
assert.equal(wrong,0);
