// Exercise the retired UI and outstanding withdrawals without sending data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const {create,act}=require('react-test-renderer');
const source=fs.readFileSync('src/components/JourneyAttribution.tsx','utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText;
async function check(saved,expected) {
  let pref=saved;
  const events=new EventTarget(),requests=[],api={};
  const mocks={'@/lib/measurement-consent':{preferenceKey:'legacy',readPreference:()=>pref}};
  vm.runInNewContext(js,{
    exports:api,require:n=>mocks[n]||require(n),AbortSignal,AbortController,setTimeout,clearTimeout,
    addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),
    localStorage:{setItem:(key,value)=>{assert.equal(key,'legacy');pref=JSON.parse(value);}},
    fetch:async(url,opts)=>{
      assert.equal(url,'/api/journey/');
      requests.push(opts.method||'GET');
      if(opts.method==='DELETE') {
        if (saved.token && requests.length===1) assert.deepEqual({...opts.headers},{'x-sos-consent-generation':saved.token});
        else assert.deepEqual({...opts.headers},{'x-sos-withdrawal-proof':saved.withdrawalProof||'other-cookie-proof'});
      }
      return {ok:true,json:async()=>({withdrawalProof:'other-cookie-proof',hasIdentity:true})};
    }
  });
  let tree;
  try {
    await act(async()=>{tree=create(React.createElement(api.JourneyAttribution));});
    assert.equal(tree.toJSON(),null);
    assert.deepEqual(requests,expected);
    if(expected.length)assert.deepEqual(pref,{...saved,withdrawn:true});
    else assert.deepEqual(pref,saved);
  } finally {await act(async()=>{tree?.unmount();});}
}
(async()=>{
  await check(null,[]);
  await check({choice:'yes',token:'b'.repeat(64)},[]);
  await check({choice:'no',withdrawn:true},[]);
  await check({choice:'no',token:'a'.repeat(64)},['DELETE']);
  await check({choice:'no',token:'a'.repeat(64),withdrawalProof:'original-proof'},['DELETE','DELETE']);
  await check({choice:'no'},['GET','DELETE']);
  assert.doesNotMatch(fs.readFileSync('src/components/Footer.tsx','utf8'),/visit-history-settings|Visit-history settings/);
  assert.doesNotMatch(fs.readFileSync('src/app/privacy-policy/page.tsx','utf8'),/Optional visit and advertising measurement/);
  console.log('PASS: no prompt, no footer settings, no promotional opt-in generated, pending withdrawal honored.');
})().catch(e=>{console.error(e);process.exitCode=1;});
