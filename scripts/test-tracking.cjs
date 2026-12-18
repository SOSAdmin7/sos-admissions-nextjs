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
  vm.runInNewContext(js, { module: testModule, exports: testModule.exports, require: n => mocks[n] || require(n), URLSearchParams, URL, AbortSignal, setTimeout, clearTimeout, ...globals }, { filename: file });
  return testModule.exports;
}
function scenario(hostname = 'sosadmissions.com', preference, {referrer = '', fetch = async () => ({ ok: true }), timers = {}} = {}) {
  let pathname = '/';
  const scripts = [];
  const storage = new Map();
  if (preference) storage.set('sos_measurement_preference_v1', JSON.stringify(preference));
  const window = { location: { hostname, origin: 'https://' + hostname, pathname, href: `https://${hostname}/?gclid=test-only`, search: '?gclid=test-only' } };
  const effects = [];
  const globals = {
    window, document: { head: { appendChild: s => scripts.push(s) }, createElement: () => ({}), referrer, cookie: '' },
    localStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) },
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
assert.deepEqual(Array.from(cmd[0]).slice(0, 2), ['consent', 'default']);
assert.equal(Object.keys(cmd[0][2]).length, 4);
assert.ok(Object.values(cmd[0][2]).every(v => v === 'denied'));
assert.equal(cmd.some(e => e[0] === 'config' && String(e[1]).includes('/')), false, 'no call forwarding cache without Accept');
s.consent.applyMeasurementStorage(true);
const accepted = cmd.find(e => e[1] === 'update')[2];
assert.equal(accepted.analytics_storage, 'granted');
assert.equal(accepted.ad_storage, 'granted');
assert.equal(accepted.ad_user_data, 'granted');
assert.equal(accepted.ad_personalization, undefined, 'personalization stays at its denied default');
assert.equal(cmd.some(e => e[0] === 'config' && String(e[1]).includes('/')), true);
s.storage.set('k2zvCLyEzpQBEMbCnYkD,3109514008_expiresAt', '123');
s.consent.applyMeasurementStorage(false);
assert.equal(cmd.at(-1)[2].ad_storage, 'denied');
assert.equal(cmd.at(-1)[2].ad_user_data, 'denied');
assert.equal(s.storage.has('k2zvCLyEzpQBEMbCnYkD,3109514008_expiresAt'), false);
let navigations = 0, cleared = 0;
const formEvent = { event: 'sos_native_form_submitted', eventCallback: () => navigations++ };
s.consent.publishFormMeasurement(true, formEvent, () => cleared++);
assert.equal(cmd.at(-2)[2].ad_user_data, 'granted');
assert.equal(cmd.at(-1).event, 'sos_native_form_submitted');
const firstCompletion = cmd.at(-1).eventCallback;
s.consent.publishFormMeasurement(true, formEvent, () => cleared++);
assert.equal(cleared, 1);
const currentCompletion = cmd.at(-1).eventCallback;
firstCompletion();
assert.equal(cmd.at(-1).event, 'sos_native_form_submitted', 'late callback cannot revoke a newer grant');
currentCompletion();
assert.equal(cleared, 2); assert.equal(navigations, 2);
assert.equal(cmd.at(-1)[2].ad_user_data, 'denied');
s.consent.publishFormMeasurement(true, formEvent, () => cleared++);
s.consent.applyMeasurementStorage(false);
assert.equal(cleared, 3, 'withdrawal closes a pending form grant immediately');
assert.equal(cmd.at(-1)[2].ad_user_data, 'denied');
s.consent.publishFormMeasurement(false, formEvent);
assert.equal(cmd.at(-1).event, 'sos_native_form_submitted');
s.consent.applyMeasurementStorage(true);
s.consent.publishFormMeasurement(true, formEvent);
cmd.at(-1).eventCallback();
assert.equal(cmd.at(-1)[2].ad_user_data, 'granted', 'form completion preserves the current site grant');
s.consent.publishFormMeasurement(true, formEvent);
const pendingCompletion = cmd.at(-1).eventCallback;
s.consent.applyMeasurementStorage(false);
pendingCompletion();
assert.equal(cmd.at(-1)[2].ad_user_data, 'denied', 'late form completion cannot restore withdrawn permission');
assert.equal(cmd.some(e => e[2]?.ad_personalization === 'granted'), false);
const adsLanding = scenario();
adsLanding.visit('/', '?gad_source=1&gad_campaignid=123&gclsrc=aw.ds&gclid=Test-123&utm_campaign=Fall%202026');
assert.equal(adsLanding.scripts.length, 2);
// Tag Assistant opens the real page with a millisecond timestamp. The
// diagnostic marker must not grant storage, change the goal or leak into its URL.
const debugStamp = String(Date.now());
for (const path of ['/purchase/', '/info-form/', '/payment/', '/thank-you/']) {
  const debug = scenario('sosadmissions.com', undefined, {referrer: 'https://tagassistant.google.com/'});
  debug.visit(path, '?utm_source=internal_test&gtm_debug=' + debugStamp);
  debug.visit(path, '?_dbg=1');
  assert.equal(debug.scripts.length, 2, 'Tag Assistant must be able to load Google tags');
  const events = debug.window.dataLayer.filter(x => x.event === 'sos_route_view');
  assert.equal(events.length, 1);
  assert.equal(events[0].sos_route_url, 'https://sosadmissions.com' + path);
  assert.equal(debug.window.dataLayer.some(x => x[0] === 'event' && x[1] === 'conversion'), false);
  assert.ok(Object.values(debug.window.dataLayer[0][2]).every(v => v === 'denied'));
  assert.equal(debug.window.dataLayer.some(x => x[1] === 'update'), false);
}
for (const query of ['_dbg=1', 'gtm_debug=' + debugStamp + '&_dbg=1']) {
  const debug = scenario();
  debug.visit('/purchase/', '?' + query);
  assert.equal(debug.scripts.length, 2);
}
for (const query of ['gtm_debug=', 'gtm_debug=5551234567', 'gtm_debug=1000000000000',
  'gtm_debug=' + debugStamp + '&gtm_debug=' + debugStamp, 'gtm_debug=test%40example.org',
  '_dbg=2', '_dbg=1&_dbg=1', '_dbg=1&email=test%40example.org',
  'gtm_debug=' + debugStamp + '&unsupported=1', 'gtm_debug=' + debugStamp + '#bad=hash']) {
  const debug = scenario();
  debug.visit('/purchase/', '?' + query);
  assert.equal(debug.scripts.length, 0);
  assert.equal(debug.window.dataLayer.some(x => x.event), false);
}
const legacy = { choice: 'yes', until: Date.now() + 999999, token: 'a'.repeat(64) };
for (const [pref, grants] of [[legacy,false],[{...legacy,googleMeasurement:true},true],[{...legacy,googleMeasurement:true,until:0},false]]) {
  const session = scenario('sosadmissions.com',pref); session.visit('/');
  for (const key of ['analytics_storage', 'ad_storage', 'ad_user_data']) {
    assert.equal(session.window.dataLayer.some(e => e[1] === 'update' && e[2][key] === 'granted'), grants);
  }
}
const referral = scenario('sosadmissions.com', {...legacy, googleMeasurement: true}, {referrer: 'https://example.org/search?q=admissions'});
referral.visit('/');
assert.equal(referral.scripts.length, 2);
assert.ok(referral.scripts.every(script => script.referrerPolicy === 'origin'));
const referralCommands = referral.window.dataLayer;
const refIndex = referralCommands.findIndex(e => e[0] === 'set' && e[1] === 'page_referrer');
assert.equal(referralCommands[refIndex][2], 'https://example.org');
assert.ok(refIndex < referralCommands.findIndex(e => e[0] === 'config'));
for (const query of ['email=test%40example.org', 'first_name=Someone', 'telephone=5551234567', 'q=test%40example.org', 'q=%2B1%20(202)%20555-0199']) {
  const privateReferral = scenario('sosadmissions.com', undefined, {referrer: 'https://example.org/search?' + query});
  privateReferral.visit('/');
  assert.equal(privateReferral.scripts.length, 0, 'sensitive external referral blocks Google tag loading');
}
const originWithPrivateQuery = scenario('sosadmissions.com', undefined, {referrer: 'https://sosadmissions.com/?email=test@example.org'});
originWithPrivateQuery.visit('/');
assert.equal(originWithPrivateQuery.scripts.length, 0);
const unsafe = scenario(); unsafe.visit('/contact-us/', '?email=somebody%40example.test');
assert.equal(unsafe.scripts.length, 0);
assert.equal(unsafe.window.dataLayer.some(e => e.event), false);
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

async function testAttributionRequests() {
  const turn = () => new Promise(resolve => setImmediate(resolve));
  const requests = [], scheduled = [];
  let failed = 0;
  const session = scenario('sosadmissions.com', undefined, {
    fetch: async (_url, request) => {
      requests.push(request.method);
      if (failed++ === 0) throw new Error('offline');
      return { ok: failed > 2 };
    },
    timers: { setTimeout: callback => { scheduled.push(callback); return callback; }, clearTimeout: () => {} },
  });
  session.visit('/');
  scheduled.splice(0); // These synchronous timers sweep Google storage; DELETE retries start after fetch.
  await turn();
  for (let i = 0; i < 2; i++) { assert.equal(scheduled.length, 1); scheduled.shift()(); await turn(); }
  assert.deepEqual(requests, ['DELETE', 'DELETE', 'DELETE']);
  assert.equal(scheduled.length, 0, 'successful deletion is acknowledged');
  const sequence = [];
  let finishPost;
  const delayed = scenario('sosadmissions.com', undefined, {
    fetch: async (_url, request) => {
      sequence.push(request.method);
      if (request.method === 'POST') await new Promise(resolve => { finishPost = resolve; });
      return {ok: true};
    },
  });
  delayed.visit('/', '?utm_source=test'); await turn();
  delayed.consent.applyMeasurementStorage(true); await turn();
  delayed.consent.applyMeasurementStorage(false); await turn();
  assert.deepEqual(sequence, ['DELETE', 'POST']);
  finishPost(); await turn();
  assert.deepEqual(sequence, ['DELETE', 'POST', 'DELETE']);
  assert.equal(delayed.storage.has('sos_attribution_set'), false);
  console.log('PASS: attribution deletion retries network and HTTP failures, and follows a pending grant.');
}
testAttributionRequests().catch(error => { console.error(error); process.exitCode = 1; });

const timers = new Set();
const racing = scenario('sosadmissions.com', undefined, { timers: {
  setTimeout: fn => { timers.add(fn); return fn; },
  clearTimeout: fn => timers.delete(fn),
} });
racing.visit('/');
racing.consent.applyMeasurementStorage(true);
racing.consent.applyMeasurementStorage(false);
const denialSweeps = Array.from(timers);
assert.equal(denialSweeps.length, 3);
racing.document.cookie = '_ga=late-write';
racing.storage.set('_gcl_ls', 'late-write');
denialSweeps[0]();
assert.match(racing.document.cookie, /_ga=; Max-Age=0/);
assert.equal(racing.storage.has('_gcl_ls'), false);
racing.consent.applyMeasurementStorage(true);
assert.equal(timers.size, 0, 'a new Accept cancels pending sweeps');
racing.document.cookie = '_ga=accepted';
racing.storage.set('_gcl_ls', 'accepted');
denialSweeps[1](); // A previously dispatched timer can still finish.
assert.equal(racing.document.cookie, '_ga=accepted');
assert.equal(racing.storage.get('_gcl_ls'), 'accepted');
