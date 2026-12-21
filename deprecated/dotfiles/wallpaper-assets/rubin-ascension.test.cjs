// Run: node --test dotfiles/wallpaper-assets/rubin-ascension.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

function renderer() {
  // Choreography has no DOM dependency. Leave image decoding pending so the
  // browser-only renderer is not initialized in these lightweight unit tests.
  const context = vm.createContext({
    Image: class { decode() { return new Promise(() => {}); } },
    RUBIN_PORTRAIT_DATA: { width: 1220, height: 1080, layers: ['fixture'], stars: [[.5,.5,.5,0]] },
  });
  vm.runInContext(readFileSync(join(__dirname, 'rubin-eye-detail.js'), 'utf8'), context);
  vm.runInContext(readFileSync(join(__dirname, 'rubin-ascension.js'), 'utf8'), context);
  return vm.runInContext('RubinPresence', context);
}

function near(a, b, epsilon = 1e-10) { assert.ok(Math.abs(a-b) < epsilon, `${a} != ${b}`); }

test('preferred defaults, one turn inward, a settled gaze, then one turn back', () => {
  const r = renderer();
  assert.equal(r.defaults.strength, .42);
  assert.equal(r.defaults.motion, .50);
  assert.ok(Object.isFrozen(r.defaults));
  for (let t=10; t<32; t+=.25) assert.ok(r.pose(t+.25).yaw >= r.pose(t).yaw);
  for (let t=32; t<=56; t+=.25) near(r.pose(t).yaw, r.pose(32).yaw);
  for (let t=56; t<78; t+=.25) assert.ok(r.pose(t+.25).yaw <= r.pose(t).yaw);
  near(r.pose(0).yaw, -.11);
  near(r.pose(36).yaw, .02);
  near(r.pose(78).yaw, -.12);
});

test('one approving nod, fully recovered before turning away', () => {
  const r = renderer();
  for (let t=40; t<45; t+=.25) assert.ok(r.pose(t+.25).pitch <= r.pose(t).pitch);
  for (let t=45; t<52; t+=.25) assert.ok(r.pose(t+.25).pitch >= r.pose(t).pitch);
  assert.ok(r.pose(45).pitch < -.04);
  near(r.pose(52).pitch, 0);
  near(r.state(45).approval, 1);
  near(r.state(52).approval, 0);
});

test('omen precedes resolution; departure and reset happen in order', () => {
  const r = renderer();
  assert.ok(r.state(10).omen > 0);
  assert.equal(r.state(10).gather, 0);
  assert.equal(r.state(36).gather, 1);
  assert.equal(r.state(36).omen, 0);
  assert.equal(r.state(56).depart, 0);
  assert.equal(r.state(83).depart, 1);
  for (let t=85; t<112; t+=.25) assert.equal(r.state(t).opacity, 0);
});

test('finite, periodic, continuous poses and smooth gesture boundaries', () => {
  const r = renderer();
  for (let t=-112; t<=224; t+=.5) {
    for (const [key, value] of Object.entries(r.pose(t))) {
      assert.ok(Number.isFinite(value));
      near(value, r.pose(t+112)[key]);
    }
  }
  for (const t of [0,10,32,37,40,42,45,52,56,78,90,108,112]) {
    const before=r.pose(t-.0001), after=r.pose(t+.0001);
    for (const key of Object.keys(before)) near(before[key],after[key],.00001);
  }
});

test('motion off is stationary; invalid tuning is ignored; hold remains visible', () => {
  const r = renderer();
  r.motion = 0;
  r.motion = NaN;
  for (let t=0; t<112; t++) {
    for (const [key,value] of Object.entries(r.pose(t))) near(value,key==='breath'?1:0);
  }
  r.pinned=true;
  assert.equal(r.state(95).opacity,1);
  assert.equal(r.state(95).gather,1);
  assert.equal(r.state(95).depart,0);
});
