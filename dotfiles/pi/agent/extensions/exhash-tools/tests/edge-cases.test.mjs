import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, mkdir, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { readText, editText, openDocument } from '../backend.mjs';
const queue=(_path,fn)=>fn();
async function dir(t) { const d=await mkdtemp(join(tmpdir(),'pi-exhash-edge-')); t.after(()=>rm(d,{recursive:true,force:true})); return d; }

test('preview and apply reject output NUL bytes before committing',async t=>{
  const cwd=await dir(t),path=join(cwd,'file.txt'); await writeFile(path,'abc\n');
  const address=(await readText({path},cwd)).text.split('|').slice(0,2).join('|')+'|';
  for(const dryRun of [true,false]) await assert.rejects(editText({path,dryRun,commands:[{address,op:'change',text:'a\0b'}]},cwd,undefined,queue),/NUL/);
  assert.equal(await readFile(path,'utf8'),'abc\n');
});
test('a null command cell overrides the notebook default for an ordinary file',async t=>{
  const cwd=await dir(t),path=join(cwd,'book.ipynb'),dest=join(cwd,'plain.txt');
  await writeFile(path,JSON.stringify({cells:[{id:'cell1',source:'one\n'}]}));
  await editText({path,cell:'cell1',commands:[{path:dest,cell:null,address:'0|AA|',op:'append',text:'plain'}]},cwd,undefined,queue);
  assert.equal(await readFile(dest,'utf8'),'plain\n');
});
test('corrupt bundled artifact fails closed before source writes',async t=>{
  const cwd=await dir(t),copy=join(cwd,'extension'); await mkdir(copy);
  const root=fileURLToPath(new URL('../',import.meta.url));
  for(const name of ['backend.mjs','runner.mjs','engine.json']) await cp(join(root,name),join(copy,name));
  await writeFile(join(copy,'engine.wasm.gz'),'corrupt');
  const portable=await import(pathToFileURL(join(copy,'backend.mjs')).href);
  const path=join(cwd,'source.txt'); await writeFile(path,'unchanged\n');
  await assert.rejects(portable.editText({path,commands:[{address:'0|AA|',op:'append',text:'change'}]},cwd,undefined,queue),/checksum mismatch/);
  assert.equal(await readFile(path,'utf8'),'unchanged\n');
});
test('all bundled upstream code grammars return usable sections',async t=>{
  const cwd=await dir(t);
  const cases={py:'@decorator\ndef f():\n    pass\n',js:'function f() {}\n',ts:'interface F { x: number }\n',tsx:'function F() { return <div/>; }\n',rs:'fn f() {}\n',zig:'fn f() void {}\n',swift:'func f() {}\n'};
  for(const [ext,text] of Object.entries(cases)) {
    const path=join(cwd,'code.'+ext); await writeFile(path,text);
    const result=await openDocument({path},cwd); assert.match(result.text,/1\.\|\d+\|..\|,\d+\|..\|/,ext);
    const token=result.text.match(/(1\.\|\S+)/)[1];
    assert.match((await openDocument({path,tokens:[token]},cwd)).text,/\d+\|..\|/);
  }
});
test('explicit document URLs support outline/search/links without affecting local files',async t=>{
  const server=createServer((req,res)=>{
    if(req.url==='/missing') {res.writeHead(404); res.end();return;}
    res.setHeader('content-type','text/markdown'); res.end('# Remote\nneedle\n[Next](next.md)\n');
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  t.after(()=>new Promise(done=>{server.closeAllConnections();server.close(done);}));
  const path=`http://127.0.0.1:${server.address().port}/doc.md`;
  assert.match((await openDocument({path},tmpdir())).text,/Remote/);
  assert.match((await openDocument({path,pattern:'needle'},tmpdir())).text,/2\|..\|needle/);
  assert.ok((await openDocument({path,links:true},tmpdir())).text.includes(path.replace('doc.md','next.md')));
  await assert.rejects(openDocument({path:path.replace('doc.md','missing')},tmpdir()),/HTTP 404/);
});
