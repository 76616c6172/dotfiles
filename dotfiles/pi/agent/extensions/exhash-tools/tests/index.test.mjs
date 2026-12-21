// Optional host integration: PI_PACKAGE_DIR=/path/to/@earendil-works/pi-coding-agent npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
const base=process.env.PI_PACKAGE_DIR;
test('actual Pi registration, input/output schemas, renderers and mutation queue', {skip:!base}, async t=>{
  const {createJiti}=await import(pathToFileURL(join(base,'node_modules/jiti/lib/jiti.mjs')).href);
  const jiti=createJiti(import.meta.url,{alias:{
    '@earendil-works/pi-coding-agent':join(base,'dist/index.js'),
    '@earendil-works/pi-ai':join(base,'node_modules/@earendil-works/pi-ai'),
    '@earendil-works/pi-tui':join(base,'node_modules/@earendil-works/pi-tui'),
    typebox:join(base,'node_modules/typebox/build/index.mjs'),
  }});
  const {Check}=await import(pathToFileURL(join(base,'node_modules/typebox/build/value/index.mjs')).href);
  const extension=await jiti.import(fileURLToPath(new URL('../index.ts',import.meta.url)),{default:true});
  const tools={},commands={}; extension({registerTool(tool){tools[tool.name]=tool;},registerCommand(name,command){commands[name]=command;}});
  assert.deepEqual(Object.keys(tools),['exhash_read','exhash_edit','exhash_open']);
  const dir=await mkdtemp(join(tmpdir(),'pi-exhash-host-')); t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'f.txt'); await writeFile(path,'abc\n');
  const ctx={cwd:dir};
  const run=async(name,args)=>{
    const tool=tools[name]; assert.ok(Check(tool.parameters,args));
    const value=await tool.execute('test',args,undefined,undefined,ctx);
    assert.ok(Check(tool.outputSchema,value.structuredContent),JSON.stringify(value)); return value;
  };
  const view=await run('exhash_read',{path}); const address=view.content[0].text.split('|').slice(0,2).join('|')+'|';
  const result=await run('exhash_edit',{path,commands:[{address,op:'change',text:'.\n..'}]});
  assert.equal(result.structuredContent.committed,true); assert.equal(await readFile(path,'utf8'),'.\n..\n');
  await run('exhash_open',{path});
  const theme={fg:(_c,s)=>s,bold:s=>s};
  for(const tool of Object.values(tools)) {
    assert.ok(tool.renderCall({},theme));
    assert.ok(tool.renderResult(view,{expanded:true,isPartial:false},theme,{args:{path},isError:false}));
  }
  let status; await commands.exhash.handler('',{ui:{notify(message){status=message;}}}); assert.match(status,/bundled WASI/);
});
