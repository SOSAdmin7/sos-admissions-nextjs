// Exercise the actual consent component with an offline journey endpoint.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { create, act } = require('react-test-renderer');

async function run() {
  let path = '/';
  let enabled = true;
  const requests = [];
  const preferences = new Map();
  const footer = {};
  const events = new EventTarget();
  let mainFocused = false;
  let lockRequests = 0;
  let blockWrites = false, blockReads = false, blockRemoval = false;
  let pauseDelete;
  const deletions = [];
  let pendingWrite;
  const locks = { request: async (key, fn) => {
    assert.equal(key, 'sos_measurement_preference_v1');
    lockRequests++;
    if (pendingWrite) { pendingWrite(); pendingWrite = undefined; }
    return fn();
  } };
  const document = Object.assign(new EventTarget(), {
    referrer: '', visibilityState: 'visible',
    querySelector: selector => selector === 'main' ? { focus: () => { mainFocused = true; } } : null,
    getElementById: id => id === 'visit-history-settings' ? footer : null,
  });
  const google = [];
  const localStorage = {
    getItem: k => { if (blockReads) throw new Error('no read'); return preferences.get(k) ?? null; },
    setItem: (k,v) => { if (blockWrites) throw new Error('no write'); preferences.set(k,v); },
    removeItem: k => { if (blockRemoval) throw new Error('no removal'); preferences.delete(k); },
  };
  const tab = new Map();
  const sessionStorage = {
    getItem: k => tab.get(k) ?? null,
    setItem: (k,v) => tab.set(k,v),
    removeItem: k => tab.delete(k),
  };
  const measurement = {};
  const compiled = ts.transpileModule(fs.readFileSync('src/lib/measurement-consent.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  vm.runInNewContext(compiled, { exports: measurement, localStorage, sessionStorage, require: () => ({}) });
  const mocks = {
    '@/lib/measurement-consent': { ...measurement, applyMeasurementStorage: value => google.push(value) },
    'next/navigation': { usePathname: () => path, useSearchParams: () => new URLSearchParams() },
    'react-dom': { createPortal: (content, host) => {
      assert.equal(host, footer);
      return React.createElement('footer', {}, content);
    } },
    '@/lib/attribution': { campaignKeys: [] },
    '@/lib/journey-client': { setJourneyPending() {} },
  };
  const source = fs.readFileSync('src/components/JourneyAttribution.tsx', 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(js, {
    navigator: { locks }, exports, require: name => mocks[name] || require(name), crypto, AbortSignal, AbortController,
    URLSearchParams, Uint8Array, document, setTimeout, setInterval, clearTimeout, clearInterval,
    addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events),
    localStorage, sessionStorage,
    fetch: async (url, options) => {
      assert.equal(url, '/api/journey/');
      requests.push(options.method || 'GET');
      if (options.method === 'DELETE') {
        deletions.push(options.headers['x-sos-consent-generation']);
        if (pauseDelete) await new Promise(resolve => { pauseDelete = resolve; });
      }
      return { ok: true, json: async () => ({ enabled, withdrawalProof: null }) };
    },
  });
  const component = () => React.createElement(exports.JourneyAttribution);
  let tree;
  const click = async (root, label) => {
    const button = root.findAllByType('button').find(node => node.children.join('') === label);
    assert.ok(button && !button.props.disabled);
    for (let node = button; node; node = node.parent) assert.notEqual(node.props.hidden, true);
    await act(async () => { button.props.onClick(); });
  };
  const navigate = async next => {
    path = next;
    await act(async () => { tree.update(component()); });
  };
  try {
    await act(async () => { tree = create(component()); });
    await navigate('/contact-us/');
    assert.ok(requests.includes('GET'));
    assert.ok(requests.every(method => method === 'GET'), 'ignoring the prompt across routes sends no visit');
    assert.equal(preferences.size, 0);
    await click(tree.root, 'Details');
    assert.equal(tree.root.findByProps({ id: 'cookie-details' }).props.hidden, false);
    assert.equal(preferences.size, 0);
    assert.ok(requests.every(method => method === 'GET'));
    await click(tree.root, 'Accept');
    assert.deepEqual(google, [false,true]);
    assert.equal(mainFocused, true);
    assert.equal(requests.filter(method => method === 'POST').length, 1);
    let settings = tree.root.findByType('footer');
    assert.equal(settings.findByProps({ 'aria-controls': 'visit-history-options' }).props['aria-expanded'], false);
    await navigate('/about-us/');
    assert.equal(requests.filter(method => method === 'POST').length, 2, 'remembered permission records subsequent visits');
    enabled = false;
    await act(async () => { events.dispatchEvent(new Event('online')); });
    settings = tree.root.findByType('footer');
    await click(settings, 'Visit-history settings');
    assert.equal(settings.findByProps({ 'aria-controls': 'visit-history-options' }).props['aria-expanded'], true);
    await click(settings, 'Decline');
    assert.equal(google.at(-1), false);
    assert.ok(requests.includes('DELETE'), 'withdrawal works while capture is disabled');
    enabled = true;
    await navigate('/college-admissions/');
    assert.equal(requests.filter(method => method === 'POST').length, 2, 'withdrawal stops further recording');
    assert.equal(tree.root.findByType('footer').findByProps({ 'aria-controls': 'visit-history-options' }).props['aria-expanded'], false);
    const key = 'sos_measurement_preference_v1';
    const legacy = { choice: 'yes', until: Date.now() + 600000, token: 'a'.repeat(64) };
    const sync = async pref => {
      preferences.set(key, JSON.stringify(pref));
      await act(async () => { events.dispatchEvent(Object.assign(new Event('storage'), { key })); });
    };
    const offered = () => tree.root.findAllByProps({ 'aria-label': 'We use cookies' }).length;
    await act(async () => { tree.unmount(); });
    preferences.set(key, JSON.stringify(legacy));
    path = '/purchase/';
    await act(async () => { tree = create(component()); });
    assert.equal(offered(), 1, 'earlier SOS-only acceptance needs a Google cookie choice');
    assert.equal(google.at(-1), false);
    await navigate('/info-form/');
    assert.equal(offered(), 1);
    assert.equal(google.at(-1), false, 'navigation cannot upgrade the earlier choice');
    assert.deepEqual(JSON.parse(preferences.get(key)), legacy);
    mainFocused = false;
    await click(tree.root, 'Accept');
    assert.equal(google.at(-1), true);
    assert.equal(mainFocused, true);
    assert.equal(offered(), 0);
    const updated = JSON.parse(preferences.get(key));
    assert.deepEqual(updated, { ...legacy, googleMeasurement: true }, 'do not reset the generation or extend the term');
    await sync(updated);
    assert.equal(offered(), 0);
    assert.equal(google.at(-1), true);
    await sync(legacy);
    assert.equal(offered(), 1);
    assert.equal(google.at(-1), false);
    await click(tree.root, 'Decline');
    assert.equal(offered(), 0);
    assert.equal(google.at(-1), false);
    assert.equal(JSON.parse(preferences.get(key)).choice, 'no');
    await sync({ choice: 'no', until: legacy.until });
    assert.equal(offered(), 0, 'a previous refusal must stay in effect');
    assert.equal(google.at(-1), false);
    await sync({ ...legacy, googleMeasurement: false });
    assert.equal(offered(), 0, 'explicit false is not an unanswered choice');
    assert.equal(google.at(-1), false);
    await sync(legacy);
    // A storage write is visible before its queued storage event reaches us.
    const refusal = { choice: 'no', token: legacy.token, until: legacy.until, withdrawn: true, googleMeasurement: false };
    preferences.set(key, JSON.stringify(refusal));
    await click(tree.root, 'Accept');
    assert.deepEqual(JSON.parse(preferences.get(key)), refusal, 'a stale offer cannot overwrite a refusal');
    assert.equal(google.at(-1), false);
    assert.equal(offered(), 0);
    await sync(legacy);
    await click(tree.root, 'Accept');
    await sync(refusal);
    assert.equal(google.at(-1), false, 'a later refusal overrides an earlier opt-in');
    await sync(legacy);
    const expired = { ...legacy, until: Date.now() - 1 };
    preferences.delete(key);
    await click(tree.root, 'Accept');
    assert.equal(google.at(-1), false, 'a cleared preference cannot be silently restored');
    assert.equal(preferences.has(key), false);
    await sync(legacy);
    preferences.set(key, JSON.stringify(expired));
    await click(tree.root, 'Accept');
    assert.equal(google.at(-1), false, 'do not renew an expired legacy grant from a stale offer');
    assert.deepEqual(JSON.parse(preferences.get(key)), expired);
    await sync(updated);
    assert.equal(google.at(-1), true);
    await sync({ ...updated, until: Date.now() + 60 });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 130)); });
    assert.equal(google.at(-1), false, 'a shorter same-choice expiry must rearm the timer');
    assert.equal(offered(), 1);
    const writeRefusal = () => preferences.set(key, JSON.stringify(refusal));
    writeRefusal();
    await click(tree.root, 'Accept');
    assert.deepEqual(JSON.parse(preferences.get(key)), refusal, 'unanswered prompt must not replace a stored refusal');
    assert.equal(google.at(-1), false);
    await sync(updated);
    await click(tree.root, 'Visit-history settings');
    pendingWrite = writeRefusal;
    await click(tree.root, 'Accept');
    assert.deepEqual(JSON.parse(preferences.get(key)), refusal, 'footer checks the choice after acquiring the lock');
    assert.equal(google.at(-1), false);
    await sync(legacy);
    pendingWrite = writeRefusal;
    await click(tree.root, 'Accept');
    assert.deepEqual(JSON.parse(preferences.get(key)), refusal, 'migration must recheck inside the lock');
    assert.equal(google.at(-1), false);
    assert.ok(lockRequests >= 3);
    await sync(legacy);
    pendingWrite = () => preferences.set(key, JSON.stringify(updated));
    await click(tree.root, 'Decline');
    assert.equal(google.at(-1), false, 'a queued decline still stops measurement');
    assert.equal(JSON.parse(preferences.get(key)).choice, 'no');
    await sync(legacy);
    blockWrites = true;
    await click(tree.root, 'Accept');
    assert.equal(google.at(-1), false, 'a failed Accept must stay limited');
    blockWrites = false;
    preferences.delete(key);
    await click(tree.root, 'Accept');
    assert.equal(google.at(-1), false, 'a failed write and subsequent clear must not revive the old preference');
    assert.equal(preferences.has(key), false);
    const nextRefusal = { choice: 'no', until: legacy.until, googleMeasurement: false };
    const firstGeneration = 'b'.repeat(64), secondGeneration = 'c'.repeat(64);
    pauseDelete = true;
    await sync({ ...nextRefusal, token: firstGeneration });
    assert.equal(typeof pauseDelete, 'function');
    await sync({ ...nextRefusal, token: secondGeneration });
    await act(async () => { const finish = pauseDelete; pauseDelete = null; finish(); });
    assert.deepEqual(deletions.slice(-2), [firstGeneration, secondGeneration]);
    assert.deepEqual(JSON.parse(preferences.get(key)), { ...nextRefusal, token: secondGeneration, withdrawn: true });
    assert.equal(google.at(-1), false);
    console.log('PASS: failed write followed by clearing, generation change during delayed withdrawal.');
    await sync(updated);
    await click(tree.root, 'Visit-history settings');
    blockWrites = true;
    await click(tree.root, 'Decline');
    assert.equal(google.at(-1), false);
    assert.equal(preferences.has(key), false, 'clear the previously stored grant if saving Decline fails');
    await act(async () => { events.dispatchEvent(Object.assign(new Event('storage'), { key })); });
    assert.equal(google.at(-1), false, 'tabs receiving the removal stay denied');
    await act(async () => { tree.unmount(); });
    await act(async () => { tree = create(component()); });
    assert.equal(google.at(-1), false, 'reload cannot revive the previous grant');
    blockWrites = false;
    tab.clear();
    console.log('PASS: failed Decline removes the prior grant for reloads and storage listeners.');
    blockReads = true;
    await sync(refusal);
    await click(tree.root, 'Accept');
    assert.equal(google.at(-1), false, 'a failed read cannot be treated as a blank choice');
    assert.deepEqual(JSON.parse(preferences.get(key)), refusal);
    blockReads = false;
    await sync(updated);
    await click(tree.root, 'Visit-history settings');
    blockWrites = blockRemoval = true;
    await click(tree.root, 'Decline');
    assert.equal(google.at(-1), false);
    assert.equal(tree.root.findAllByProps({role:'alert'}).length, 1);
    await act(async () => { tree.unmount(); });
    await act(async () => { tree = create(component()); });
    assert.equal(google.at(-1), false, 'storage without removal rights cannot restore a grant');
    blockWrites = blockRemoval = false;
    await act(async () => { tree.unmount(); });
    await act(async () => { tree = create(component()); });
    assert.equal(google.at(-1), false, 'the tab keeps its refusal when local storage access returns');
    tab.clear();
    await sync(updated);
    await click(tree.root, 'Visit-history settings');
    pauseDelete = true;
    await click(tree.root, 'Decline');
    assert.equal(typeof pauseDelete, 'function');
    assert.equal(measurement.readPreference().choice, 'no');
    await act(async () => { tree.unmount(); });
    const resumeDelete = pauseDelete;
    pauseDelete = null;
    await act(async () => { tree = create(component()); });
    assert.equal(google.at(-1), false);
    assert.equal(measurement.readPreference().withdrawn, true, 'pending withdrawal retries on reload');
    await act(async () => { resumeDelete(); });
    console.log('PASS: real preference reader, blocked reads, unavailable mutations and reload during withdrawal.');
    await sync(updated);
    await click(tree.root, 'Visit-history settings');
    blockWrites = true;
    pauseDelete = true;
    await click(tree.root, 'Decline');
    assert.equal(typeof pauseDelete, 'function');
    assert.equal(preferences.has(key), false);
    const outstanding = pauseDelete;
    pauseDelete = null;
    const before = deletions.length;
    await act(async () => { tree.unmount(); });
    await act(async () => { tree = create(component()); });
    assert.equal(google.at(-1), false);
    // The token can be sent before the cookie proof resolves, then with proof.
    assert.ok(deletions.length > before && deletions.length <= before + 2, 'retry the same withdrawal on reload');
    assert.ok(deletions.slice(before).every(id => id === updated.token));
    assert.equal(deletions.at(-1), updated.token);
    assert.equal(measurement.readPreference().withdrawn, true);
    await act(async () => { outstanding(); });
    blockWrites = false;
    tab.clear();
    // No new grant without a lock, even when no refusal is visible yet.
    locks.request = undefined;
    await sync(legacy);
    await click(tree.root, 'Accept');
    assert.deepEqual(JSON.parse(preferences.get(key)), legacy, 'a grant cannot race an unlocked withdrawal');
    assert.equal(google.at(-1), false);
    await sync(legacy);
    writeRefusal();
    await click(tree.root, 'Accept');
    assert.equal(google.at(-1), false);
    assert.deepEqual(JSON.parse(preferences.get(key)), refusal);
    console.log('PASS: stale banner, footer and migration clicks, lock ordering, and no-lock fallback.');
    console.log('PASS: legacy choice, withdrawal, concurrent writes, cleared and expired state, and shorter cross-tab expiry.');
    console.log('PASS: ignored prompt, explicit Accept, footer settings and withdrawal with capture disabled.');
  } finally {
    await act(async () => { tree?.unmount(); });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
