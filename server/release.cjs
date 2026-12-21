const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname,'../KosherLens/Web');
function build(rootDir=root){
const root=rootDir;
function read(name){return fs.readFileSync(path.join(root,name),'utf8')}
function literal(file,name){
  const source=read(file);
  const marker='const '+name+'=';
  if(!source.includes(marker))throw Error('Missing '+name);
  return JSON.parse(source.split(marker)[1].trim().split(/;\s*(?:const |$)/)[0]);
}
  const versions=literal('versions.js','listVersions');
  const codes=literal('versions.js','byGTIN');
  const identities=literal('country-data.js','identities');
  const coCatalog=literal('catalog.js','coCatalog');
  const ajSource=read('ajdut.js');
  const ajRows=JSON.parse(ajSource.split('const items=new Map(')[1].split(');')[0]);
  const ajDate=ajSource.match(/date:'(\d{4}-\d\d-\d\d)'/)[1];
  const files={};
  for(const f of ['italy.json','colombia.json','vision/index.json','index.bin',...fs.readdirSync(root).filter(f=>/^r\d+\.bin$/.test(f))])
    files[f]=fs.readFileSync(path.join(root,f)).toString('base64');
  const payload=JSON.stringify({schema:1,versions,codes,identities,coCatalog,ajRows,ajDate,files});
  return {payload,hash:crypto.createHash('sha256').update(payload).digest('hex')};
}
module.exports={root,build};
