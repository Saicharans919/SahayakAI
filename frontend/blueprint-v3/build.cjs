/* Build-time fixture projection. No network, dependencies or .env reads. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const source = path.resolve(__dirname, '../../contracts/blueprint-v3/fixtures/home_idli.v1.json');
const raw = fs.readFileSync(source); const full = JSON.parse(raw), fixtureSHA = crypto.createHash('sha256').update(raw).digest('hex');
if(full.id !== 'home_idli.v1' || full.provenance?.kind !== 'synthetic_fixture' || full.tasks.length !== 5 || full.cases.length !== 19 || full.locales.join(',') !== 'te,hi,en') throw Error('Unexpected fixture; review before building.');
const {child_learning,cases,...adult} = full;
const products = {'adult-data.js': 'const FIXTURE = ' + JSON.stringify(adult) + ';\n','lesson-data.js':'const LESSON = ' + JSON.stringify(child_learning) + ';\n'};
const check = process.argv.includes('--check');
for(const [name,content] of Object.entries(products)) {
  const p=path.join(__dirname,name);
  if(check) {if(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n')!==content) throw Error('Stale generated file: '+name);}
  else fs.writeFileSync(p,content,'utf8');
}
console.log((check?'Verified':'Projected')+' fixture '+full.id+' SHA256 '+fixtureSHA);
