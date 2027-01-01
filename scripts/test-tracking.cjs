// Offline behavior tests. No Google requests or live conversions are sent.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, mocks = {}, globals = {}) {
  const testModule = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(js, { module: testModule, exports: testModule.exports, require: n => mocks[n] || require(n), URLSearchParams, URL, AbortController, AbortSignal, setTimeout, clearTimeout, ...globals }, { filename: file });
  return testModule.exports;
}
function scenario(hostname = 'sosadmissions.com', preference, {referrer = '', fetch = async () => ({ ok: true }), timers = {}} = {}) {
  let pathname = '/';
  const scripts = [];
  const storage = new Map();
  if (preference) storage.set('sos_measurement_preference_v1', JSON.stringify(preference));
  const window = Object.assign(new EventTarget(), { location: { hostname, origin: 'https://' + hostname, pathname, href: `https://${hostname}/?gclid=test-only`, search: '?gclid=test-only' } });
  const effects = [];
  const globals = {
    window, document: { head: { appendChild: s => scripts.push(s) }, createElement: () => ({}), referrer, cookie: '' },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) },
    fetch, ...timers,
  };
  const consent = load('src/lib/measurement-consent.ts', {
    './attribution': load('src/lib/attribution.ts'), './phone-forwarding': load('src/lib/phone-forwarding.ts'),
  }, globals);
  const provider = load(path.resolve('src/components/GTMProvider.tsx'), {
    react: { useEffect: fn => effects.push(fn) },
    'next/navigation': { usePathname: () => pathname },
    '@/lib/measurement-consent': consent,
  }, globals);
  const visit = (next, query = '') => {
    pathname = next;
    Object.assign(window.location, { pathname, href: `https://${hostname}${next}${query}`, search: query });
    effects.length = 0; provider.GTMScript(); effects.forEach(fn => fn());
  };
  return { window, scripts, visit, consent, storage, document: globals.document };
}
const s = scenario();
s.visit('/');
const cmd = s.window.dataLayer;
assert.equal(cmd.some(e=>e[0]==='consent'),false);
assert.equal(cmd.find(e=>e[1]==='allow_enhanced_conversions')[2],false);
assert.equal(cmd.find(e=>e[1]==='allow_ad_personalization_signals')[2],false);
assert.equal(cmd.filter(e => e[0] === 'config' && String(e[1]).includes('/')).length, 1);
assert.equal(s.storage.has('sos_measurement_preference_v1'), false);
s.consent.publishFormMeasurement(false,{ event:'sos_native_form_submitted' });
assert.equal(cmd.at(-1).event,'sos_native_form_submitted');
assert.equal(cmd.some(e=>e[2]?.ad_user_data==='granted'),false);
const legacy = {choice:'yes',token:'a'.repeat(64),until:Date.now()+600000};
for (const pref of [{choice:'no',until:0},{choice:'no',until:legacy.until},{choice:'no'}, {...legacy,withdrawn:true}, {...legacy,googleMeasurement:false},{choice:'invalid'}]) {
  const blocked = scenario('sosadmissions.com',pref);
  blocked.document.cookie = '_gcl_aw=unchanged';
  blocked.visit('/purchase/', '?fbclid=campaign');
  blocked.visit('/info-form/');
  assert.equal(blocked.scripts.length,0);
  assert.equal(blocked.window.dataLayer,undefined);
  assert.equal(blocked.document.cookie,'_gcl_aw=unchanged');
  assert.notEqual(blocked.consent.readPreference()?.choice,'yes');
}
for (const pref of [legacy, {...legacy,googleMeasurement:true}, {...legacy,until:0}]) {
  const visit = scenario('sosadmissions.com',pref);
  visit.visit('/info-form/');
  assert.equal(visit.scripts.length,2);
  assert.equal(visit.window.dataLayer.some(e=>e[0]==='consent'),false);
}
for (const path of ['/purchase/','/info-form/','/payment/','/thank-you/']) {
  for (const query of ['?utm_campaign=MBA-2026-2027','?utm_campaign=Class_2026_2027&fbclid=abc12345','?utm_campaign=MBA20270101','?date=2027-01-01','?date=01%2F01%2F2027','?fbclid=abc-23&utm_term=test','?custom=abc#anchor','?_gl=test&gad_source=1&gad_campaignid=32416222045&gclid=abc123456789xy','?gad_source=1&gad_campaignid=19000000000&gbraid=testabcdefgh','?gad_source=1&gad_campaignid=1400000000&wbraid=testabcdefgh','?gtm_debug='+Date.now()+'&_dbg=1','?gad_source=1&gclsrc=aw.ds&gclid=Test-123&utm_campaign=Fall%202026']) {
    const ok=scenario();
    ok.visit(path,query);
    assert.equal(ok.scripts.length,2);
    assert.equal(ok.window.dataLayer.find(e=>e.event==='sos_route_view').sos_route_url,'https://sosadmissions.com'+path);
  }
}
for (const query of ['?email=private%40example.test','?q=person%3D%40example.test','?q=person=%40example.test','?q=private%2540example.test','#contact=private@example.test','?q=%2B1%20(202)%20555-0199','?q=2026-2027%20call2025550199','?tel=2025550199','?phone=call2025550199','?mobile=office2025550199now','?note=number2025550199','?q=202−555−0199','?q=202%E2%88%92555%E2%88%920199','?q=202·555·0199','?phone=202-555-0199x41','?note=2025550199ext123','?q=202%2F555%2F0199EXT.3','?q=2025550199%257841','?gad_campaignid=44770090012','?gad_source=1&gad_campaignid=44770090012','?tel=202%C2%A0555%C2%A00199','?tel=202%25E2%2580%25AF555%25E2%2580%25AF0199','?gad_campaignid=2025550199','?gad_campaignid=12025550199','?q=%252B12025550199','?q=abc&email=someone%40example.org','#310-555-0100']) {
  const unsafe=scenario();
  unsafe.visit('/purchase/',query);
  assert.equal(unsafe.scripts.length,0,query);
  assert.equal(unsafe.window.dataLayer,undefined);
  const referral = scenario('sosadmissions.com',undefined,{referrer:'https://example.org/'+query});
  referral.visit('/info-form/');
  assert.equal(referral.scripts.length,0);
}
for(const name of ['onboarding','newcustomer']) {
  const intake=scenario();
  intake.visit('/'+name+'/');
  assert.equal(intake.window.dataLayer[0][0],'consent');
  assert.equal(intake.window.dataLayer[0][1],'default');
  assert.equal(intake.window.dataLayer[0][2].ad_user_data,'denied');
  assert.equal(intake.window.dataLayer[0][2].ad_storage,undefined);
  assert.equal(intake.scripts.length,2);
}
const embedded=scenario();
embedded.visit('/call2025550199/');
assert.equal(embedded.scripts.length,0);
const hostContact = scenario('sosadmissions.com',undefined,{referrer:'https://2025550199.example.test/'});
hostContact.visit('/purchase/');
assert.equal(hostContact.scripts.length,0);
const changing = scenario();
changing.window.history = {pushState(){}, replaceState(){}};
changing.visit('/purchase/');
changing.window.history.pushState(null,'','?fbclid=xyz');
assert.ok(changing.consent.measurementQueue());
changing.window.history.replaceState(null,'','?tel=2025550199');
assert.equal(changing.window['ga-disable-G-QKZ85G7M1L'],true);
assert.equal(changing.window['ga-disable-AW-824664390'],true);
changing.window.history.pushState(null,'','/info-form/');
assert.equal(changing.consent.measurementQueue(),undefined, 'do not send the previous URL as a virtual referrer');
const referral = scenario('sosadmissions.com',legacy,{referrer:'https://example.org/search?fbclid=123abc'});
referral.visit('/');
assert.equal(referral.scripts.length,2);
assert.ok(referral.scripts.every(script=>script.referrerPolicy==='origin'));
assert.equal(referral.window.dataLayer.find(e=>e[1]==='page_referrer')[2],'https://example.org');
assert.equal(s.scripts.length, 2, 'initializes immediately without interaction/timer');
assert.equal(s.window.dataLayer.filter(e => e.event === 'gtm.js').length, 1);
s.visit('/'); // effect replay/remount
assert.equal(s.scripts.length, 2, 'does not load duplicate libraries');
assert.equal(s.window.dataLayer.filter(e => e.event === 'sos_route_view').length, 1);
s.visit('/purchase/');
s.visit('/purchase/', '?changed=1#anchor');
s.visit('/info-form/');
s.visit('/');
s.visit('/purchase/'); // real revisit/back/forward
const events = s.window.dataLayer.filter(e => e.event === 'sos_route_view');
assert.deepEqual(Array.from(events, e => e.sos_route_path), ['/', '/purchase/', '/info-form/', '/', '/purchase/']);
assert.equal(events[1].sos_route_url, 'https://sosadmissions.com/purchase/', 'queued event URL stays immutable after later navigation');
assert.equal(s.window.dataLayer.filter(e => e[0] === 'event' && e[1] === 'conversion').length, 0, 'site does not duplicate GTM conversions');
for (const host of ['localhost', 'sos-admissions-nextjs.vercel.app', 'archive.sosadmissions.com', 'sosadmissions.com.evil.test']) {
  const p = scenario(host); p.visit('/purchase/'); assert.equal(p.scripts.length, 0); assert.equal(p.window.dataLayer, undefined);
}
const www = scenario('www.sosadmissions.com'); www.visit('/info-form/'); assert.equal(www.scripts.length, 2);
const phone = load(path.resolve('src/lib/phone-forwarding.ts'));
const { PhoneLink } = load(path.resolve('src/components/PhoneLink.tsx'), {
  react: { ...React, useSyncExternalStore: (_subscribe, snapshot) => snapshot() },
  '@/lib/phone-forwarding': phone,
});
const render = children => renderToStaticMarkup(PhoneLink({ className: 'phone', children }));
assert.match(render('Call 310-951-4008'), /href="tel:\+13109514008"/);
let notifications = 0;
const unsubscribe = phone.subscribeForwardingNumber(() => notifications++);
phone.setForwardingNumber('(800) 555-0101', '+18005550101');
const markup = render([React.createElement('svg', {key:'icon', 'aria-hidden':true}), React.createElement('span', {key:'text'}, '(310) 951-4008')]);
assert.match(markup, /href="tel:\+18005550101"/);
assert.match(markup, /<svg/); assert.match(markup, /<span>\(800\) 555-0101<\/span>/);
assert.doesNotMatch(markup, /951-4008/);
assert.match(render('致电310-951-4008'), /致电\(800\) 555-0101/, 'newly mounted/mobile/Chinese link uses same forwarding number');
phone.setForwardingNumber('(800) 555-0101', '+18005550101');
assert.equal(notifications, 1, 'duplicate callback does not rerender');
phone.setForwardingNumber('bad', 'javascript:alert(1)');
assert.equal(notifications, 1, 'invalid dial target rejected');
unsubscribe();
assert.equal(phone.getServerForwardingNumber(), null, 'SSR keeps original number until hydration');
console.log('PASS: immediate loading, route entry/replay/revisit/query handling, immutable queued URLs, host restrictions, no direct conversion duplication, phone fallback/text/dial/icons/new mounts/invalid data. Offline only.');
const { forwardPhoneHtml } = load(path.resolve('src/components/PhoneHtml.tsx'), {'@/lib/phone-forwarding': phone});
const forwarding = phone.getForwardingNumber();
const fixture = '<p>Call <a class="phone" href="tel:+13109514008"><strong>310-951-4008</strong></a> or <a href="tel:+12125550100">212-555-0100</a></p>';
assert.equal(forwardPhoneHtml(fixture, null), fixture);
const forwarded = forwardPhoneHtml(fixture, forwarding);
assert.match(forwarded, /href="tel:\+18005550101"><strong>\(800\) 555-0101<\/strong>/);
assert.match(forwarded, /href="tel:\+12125550100">212-555-0100/);
assert.match(forwardPhoneHtml('310-951-4008', {...forwarding, formatted: '<b>&"'}), /&lt;b&gt;&amp;&quot;/);
const blog = JSON.parse(fs.readFileSync('src/data/blog-content.json','utf8'));
const crisis = JSON.parse(fs.readFileSync('src/data/academic-crisis-consulting-content.json','utf8'));
const strings = value => typeof value === 'string' ? [value] : Object.values(value || {}).flatMap(strings);
let count = 0;
for (const html of [...strings(blog), crisis]) {
  const matches = html.match(/href=["']tel:\+?1?3109514008["']/g) || [];
  if (!matches.length) continue;
  count += matches.length;
  const output = forwardPhoneHtml(html, forwarding);
  assert.doesNotMatch(output, /href=["']tel:\+?1?3109514008["']/);
  assert.equal((output.match(/href="tel:\+18005550101"/g)||[]).length, matches.length);
}
assert.equal(count, 95, 'all 94 article links plus crisis content covered');
console.log('PASS: 95 HTML-content phone links, fallback byte preservation, formatting, unrelated numbers and HTML escaping.');


async function campaign() {
  let inflight;
  const tab=scenario('sosadmissions.com',undefined,{fetch:(_url,opts)=>new Promise(resolve=>{
    inflight=opts.signal;
    inflight.addEventListener('abort',()=>resolve({ok:false}));
  })});
  tab.visit('/','?gclid=pending-click');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(inflight.aborted,false);
  tab.storage.set('sos_measurement_preference_v1',JSON.stringify({choice:'no',until:0}));
  tab.window.dispatchEvent(new Event('storage'));
  assert.equal(inflight.aborted,true);
  assert.equal(tab.consent.measurementQueue(),undefined);
  const requests=[];
  const session=scenario('sosadmissions.com',undefined,{
    fetch: async(url, options)=>{requests.push([url,options.method,JSON.parse(options.body)]);return {ok:true};},
  });
  session.visit('/');
  await new Promise(resolve=>setImmediate(resolve));
  session.visit('/purchase/','?gclid=paid-click&utm_campaign=MBA&fbclid=irrelevant');
  await new Promise(resolve=>setImmediate(resolve));
  session.visit('/get-started/','?utm_campaign=internal');
  await new Promise(resolve=>setImmediate(resolve));
  session.visit('/info-form/');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,[['/api/attribution/','POST',{utm_campaign:'MBA',gclid:'paid-click',referrer:'',landing_page:'/purchase/'}]]);
  assert.equal(JSON.parse(session.storage.get('sos_attribution_data')).gclid,'paid-click');
  assert.equal(session.storage.has('sos_measurement_preference_v1'),false);
  const utm=scenario();
  utm.visit('/', '?utm_campaign=first');
  await new Promise(resolve=>setImmediate(resolve));
  utm.visit('/purchase/', '?utm_campaign=internal');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(JSON.parse(utm.storage.get('sos_attribution_data')).utm_campaign,'first');
  const same=scenario();
  same.window.history = {pushState(_s,_t,url){
    const next=new URL(url,same.window.location.href);
    Object.assign(same.window.location,{search:next.search,href:next.href});
  },replaceState(){}};
  same.visit('/purchase/');
  same.window.history.pushState(null,'','?gclid=second-campaign');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(JSON.parse(same.storage.get('sos_attribution_data')).gclid,'second-campaign');
  assert.equal(same.window.dataLayer.filter(x=>x.event==='sos_route_view').length,1);
  const retries=[];
  const failed=scenario('sosadmissions.com', undefined, {
    fetch: async(_url,opts)=>{retries.push(opts.body); return {ok:retries.length>1};},
  });
  failed.visit('/','?gclid=offline-test');
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(failed.storage.get('sos_attribution_pending'));
  failed.visit('/purchase/');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(JSON.parse(failed.storage.get('sos_attribution_data')).gclid,'offline-test');
  assert.equal(retries.length,2);
  assert.equal(retries[0],retries[1]);
  assert.ok(!failed.storage.get('sos_attribution_pending'));
  console.log('PASS: automatic measurement, unmodified saved declines, campaign retention, contact exclusions, route coverage.');
}
campaign().catch(error=>{console.error(error);process.exitCode=1;});
