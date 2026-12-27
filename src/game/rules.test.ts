import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acquireAttackToken,
  calculateBulletDamage,
  completeReload,
  computeSpreadRadians,
  createInitialWeapon,
  createInitialZone,
  cycleScopeMode,
  evaluateMatchEnd,
  getBotRoleForIndex,
  groundHeightAt,
  isPointOutsideZone,
  sampleStairHeight,
  stepWeaponTimers,
  stepZoneState,
  tryStartReload,
} from './rules';

test('village center ground is flat while outer hills rise smoothly', () => {
  assert.equal(groundHeightAt(0, 0), 0);
  assert.equal(groundHeightAt(20, -18), 0);
  assert.ok(groundHeightAt(95, 25) > 2);
});

test('stair ramp height interpolates accurately between ground and roof', () => {
  const ramps = [
    { minX: 0, maxX: 10, minZ: 0, maxZ: 2, startY: 0, endY: 4, axis: 'x' as const, direction: 1 as const },
  ];
  assert.equal(sampleStairHeight(0, 1, ramps), 0);
  assert.equal(sampleStairHeight(5, 1, ramps), 2);
  assert.equal(sampleStairHeight(10, 1, ramps), 4);
  assert.equal(sampleStairHeight(5, 5, ramps), null);
});

test('zone transitions from waiting to shrinking and applies distance check', () => {
  let zone = createInitialZone();
  assert.equal(zone.shrinking, false);
  assert.equal(isPointOutsideZone(10, 10, zone), false);
  assert.equal(isPointOutsideZone(90, 0, zone), true);

  const step1 = stepZoneState(zone, zone.timer + 0.5);
  assert.equal(step1.startedShrinking, true);
  assert.equal(step1.zone.shrinking, true);

  const rBefore = step1.zone.radius;
  const step2 = stepZoneState(step1.zone, 5);
  assert.ok(step2.zone.radius < rBefore);
});

test('AKM reload, ammo reserve, recoil recovery, and scope cycle work cleanly', () => {
  const w = createInitialWeapon();
  assert.equal(tryStartReload(w), false); // full mag

  w.magAmmo = 12;
  assert.equal(tryStartReload(w), true);
  assert.equal(w.reloading, true);

  const res = stepWeaponTimers(w, 2.5);
  assert.equal(res.reloadFinished, true);
  assert.equal(w.magAmmo, 30);
  assert.equal(w.reserveAmmo, 132);

  w.magAmmo = 25;
  w.reserveAmmo = 3;
  completeReload(w);
  assert.equal(w.magAmmo, 28);
  assert.equal(w.reserveAmmo, 0);

  assert.equal(cycleScopeMode(0), 2);
  assert.equal(cycleScopeMode(2), 4);
  assert.equal(cycleScopeMode(4), 0);
});

test('spread tightens with crouch/scope and damage scales with headshot and distance', () => {
  const hip = computeSpreadRadians(false, 0, true, 2);
  const crouchedScoped = computeSpreadRadians(true, 4, false, 0);
  assert.ok(crouchedScoped < hip);

  const bodyClose = calculateBulletDamage(30, 10, false);
  const headClose = calculateBulletDamage(30, 10, true);
  const bodyFar = calculateBulletDamage(30, 90, false);
  assert.equal(bodyClose, 30);
  assert.ok(headClose > bodyClose);
  assert.ok(bodyFar < bodyClose);
});

test('bot roles cycle across 3 distinct policies and attack tokens enforce cap', () => {
  assert.equal(getBotRoleForIndex(0), 'chaser');
  assert.equal(getBotRoleForIndex(1), 'flanker');
  assert.equal(getBotRoleForIndex(2), 'marksman');

  const tokens = new Set<number>();
  assert.equal(acquireAttackToken(tokens, 1, 2), true);
  assert.equal(acquireAttackToken(tokens, 2, 2), true);
  assert.equal(acquireAttackToken(tokens, 3, 2), false);
  assert.equal(acquireAttackToken(tokens, 1, 2), true);
});

test('match end evaluates victory and defeat snapshots accurately', () => {
  const win = evaluateMatchEnd({
    phase: 'playing',
    playerHp: 64,
    aliveBots: 0,
    kills: 5,
    damageDealt: 512.4,
    headshots: 2,
    survivalSeconds: 74.8,
  });
  assert.equal(win.nextPhase, 'gameover');
  assert.equal(win.snapshot?.won, true);
  assert.equal(win.snapshot?.rank, 1);
  assert.equal(win.snapshot?.damageDealt, 512);

  const loss = evaluateMatchEnd({
    phase: 'playing',
    playerHp: 0,
    aliveBots: 4,
    kills: 2,
    damageDealt: 210,
    headshots: 0,
    survivalSeconds: 40,
  });
  assert.equal(loss.nextPhase, 'gameover');
  assert.equal(loss.snapshot?.won, false);
  assert.equal(loss.snapshot?.rank, 5);
});
