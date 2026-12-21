import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, stat, readdir, rm, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { commitChanges } from '../backend.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'pi-exhash-commit-test-'));
  t.after(() => rm(dir, {recursive:true,force:true}));
  const files=[];
  for (const id of ['0','1']) {
    const path=join(dir,id+'.txt'); const bytes=Buffer.from('original '+id+'\n'); await writeFile(path,bytes);
    files.push({id,path,bytes,info:await stat(path),exists:true});
  }
  return {dir,files,changes:files.map(f=>({id:f.id,text:'changed '+f.id+'\n'}))};
}
test('second-file I/O failure rolls back the first replacement and cleans staging files',async t=>{
  const {dir,files,changes}=await fixture(t); let calls=0;
  const replace=async(a,b)=>{ if (++calls===2) throw new Error('simulated I/O failure'); return rename(a,b); };
  await assert.rejects(commitChanges(changes,files,new Map(),undefined,{replace}),/rolled back/);
  for(const f of files) assert.deepEqual(await readFile(f.path),f.bytes);
  assert.equal((await readdir(dir)).filter(n=>n.startsWith('.pi-exhash')).length,0);
});
test('rollback refuses to overwrite an external edit and retains a recovery copy',async t=>{
  const {dir,files,changes}=await fixture(t); let calls=0;
  const replace=async(a,b)=>{
    if (++calls===2) { await writeFile(files[0].path,'external writer\n'); throw new Error('simulated I/O failure'); }
    return rename(a,b);
  };
  await assert.rejects(commitChanges(changes,files,new Map(),undefined,{replace}),/Partial commit; DO NOT retry blindly/);
  assert.equal(await readFile(files[0].path,'utf8'),'external writer\n');
  const recovery=(await readdir(dir)).filter(n=>n.startsWith('.pi-exhash')); assert.equal(recovery.length,1);
  assert.deepEqual(await readFile(join(dir,recovery[0])),files[0].bytes);
});
test('cancellation after the commit boundary finishes the transaction',async t=>{
  const {files,changes}=await fixture(t); const controller=new AbortController();
  const replace=async(a,b)=>{ await rename(a,b); controller.abort(); };
  await commitChanges(changes,files,new Map(),controller.signal,{replace});
  for(const f of files) assert.equal(await readFile(f.path,'utf8'),'changed '+f.id+'\n');
});
