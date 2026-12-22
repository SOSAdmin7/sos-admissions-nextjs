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
  const document = Object.assign(new EventTarget(), {
    referrer: '', visibilityState: 'visible',
    querySelector: selector => selector === 'main' ? { focus: () => { mainFocused = true; } } : null,
    getElementById: id => id === 'visit-history-settings' ? footer : null,
  });
  const google = [];
  const mocks = {
    '@/lib/measurement-consent': { preferenceKey: 'sos_measurement_preference_v1',
      readPreference: () => JSON.parse(preferences.get('sos_measurement_preference_v1') || 'null'),
      applyMeasurementStorage: value => google.push(value),
    },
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
    requestAnimationFrame: fn => fn(), exports, require: name => mocks[name] || require(name), crypto, AbortSignal, AbortController,
    URLSearchParams, Uint8Array, document, setTimeout, setInterval, clearTimeout, clearInterval,
    addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events),
    localStorage: { getItem: key => preferences.get(key), setItem: (key, value) => preferences.set(key, value) },
    fetch: async (url, options) => {
      assert.equal(url, '/api/journey/');
      requests.push(options.method || 'GET');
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
    const review = () => tree.root.findAllByProps({ 'aria-label': 'Google cookie settings' }).length;
    const mount = async (route, preference) => {
      await act(async () => { tree.unmount(); });
      path = route;
      preferences.set(key, JSON.stringify(preference));
      await act(async () => { tree = create(component()); });
    };
    await mount('/about-us/', legacy);
    assert.equal(review(), 0);
    await navigate('/purchase/');
    assert.equal(review(), 1);
    const before = google.length;
    await click(tree.root, 'Dismiss');
    assert.equal(review(), 0);
    await navigate('/info-form/');
    assert.equal(review(), 0);
    assert.equal(google.length, before);
    assert.deepEqual(JSON.parse(preferences.get(key)), legacy);
    for (const route of ['/purchase/', '/info-form/']) {
      for (const pref of [{ ...legacy, googleMeasurement: true }, { ...legacy, googleMeasurement: false }, { choice: 'no', until: legacy.until }]) {
        await mount(route, pref);
        assert.equal(review(), 0);
      }
      await mount(route, legacy);
      assert.equal(review(), 1);
      assert.equal(google.at(-1), false);
      const count = google.length;
      await click(tree.root, 'Review settings');
      assert.equal(review(), 0);
      assert.equal(tree.root.findByProps({ id: 'visit-history-options' }).props.hidden, false);
      assert.deepEqual(JSON.parse(preferences.get(key)), legacy);
      assert.equal(google.length, count, 'opening the existing panel cannot change permission');
      const action = route === '/purchase/' ? 'Accept' : 'Decline';
      await click(tree.root, action);
      assert.equal(google.at(-1), action === 'Accept');
      assert.equal(review(), 0);
      const saved = JSON.parse(preferences.get(key));
      assert.equal(saved.googleMeasurement, action === 'Accept');
      if (action === 'Accept') assert.equal(saved.until, legacy.until);
    }
    console.log('PASS: purchase-only access to existing settings, no automatic permission changes.');
    console.log('PASS: ignored prompt, explicit Accept, footer settings and withdrawal with capture disabled.');
  } finally {
    await act(async () => { tree?.unmount(); });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
