import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMOTE_PACK,
  OUTFIT_PACK,
  TOTAL_BOTS,
  acquireAttackToken,
  applyArmorMitigation,
  applyHealItem,
  calculateWeaponDamage,
  completeReload,
  computeSpreadRadians,
  createInitialArmor,
  createInitialWeaponState,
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
  assert.equal(groundHeightAt(35, -24), 0);
  assert.ok(groundHeightAt(125, 35) > 2);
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

test('outfit & emote packs have all 4 requested items and total bots is 15', () => {
  assert.equal(OUTFIT_PACK.length, 4);
  assert.equal(EMOTE_PACK.length, 4);
  assert.equal(TOTAL_BOTS, 15);
});

test('zone transitions from waiting to shrinking and checks bounds', () => {
  const zone = createInitialZone();
  assert.equal(isPointOutsideZone(15, 15, zone), false);
  assert.equal(isPointOutsideZone(110, 0, zone), true);

  const step1 = stepZoneState(zone, zone.timer + 0.5);
  assert.equal(step1.startedShrinking, true);
  assert.equal(step1.zone.shrinking, true);
  const step2 = stepZoneState(step1.zone, 5);
  assert.ok(step2.zone.radius < step1.zone.radius);
});

test('4-weapon reload, switch slots, AWM 8x scope cycle, and damage scale accurately', () => {
  const w = createInitialWeaponState();
  assert.equal(tryStartReload(w), false);
  w.slots[0].magAmmo = 12;
  assert.equal(tryStartReload(w), true);
  const res = stepWeaponTimers(w, 2.5);
  assert.equal(res.reloadFinished, true);
  assert.equal(w.slots[0].magAmmo, 30);
  assert.equal(w.slots[0].reserveAmmo, 132);

  w.slots[0].magAmmo = 25;
  w.slots[0].reserveAmmo = 3;
  completeReload(w);
  assert.equal(w.slots[0].magAmmo, 28);

  // Scope cycles cleanly up to 8x on AWM and 4x on AKM
  assert.equal(cycleScopeMode(0, 4), 2);
  assert.equal(cycleScopeMode(2, 4), 4);
  assert.equal(cycleScopeMode(4, 4), 0);
  assert.equal(cycleScopeMode(4, 8), 8);
  assert.equal(cycleScopeMode(8, 8), 0);

  // AWM Sniper far outweighs M416 and Katta excels up close
  assert.ok(calculateWeaponDamage('awm', 40, true) > 180);
  assert.ok(calculateWeaponDamage('m416', 20, false) < calculateWeaponDamage('akm', 20, false));
  assert.ok(computeSpreadRadians('awm', true, 8, false, 0) < computeSpreadRadians('katta', false, 0, true, 2));
});

test('Level 1-3 Helmet & Vest armor reduces damage and healing restores HP/boost', () => {
  const base = createInitialArmor();
  assert.equal(applyArmorMitigation(40, base, false).finalDamage, 40);

  const lvl3 = { helmetLevel: 3 as const, vestLevel: 3 as const, vestDurability: 100 };
  assert.equal(applyArmorMitigation(100, lvl3, false).finalDamage, 45);
  assert.equal(applyArmorMitigation(100, lvl3, true).finalDamage, 45);

  assert.equal(applyHealItem('medkit', 30, 100, 0).hp, 95);
  assert.equal(applyHealItem('bandage', 30, 100, 0).hp, 55);
  assert.equal(applyHealItem('energy', 80, 100, 20).boost, 65);
});

test('bot roles cycle cleanly and attack token cap + match end snapshots work', () => {
  assert.equal(getBotRoleForIndex(0), 'chaser');
  assert.equal(getBotRoleForIndex(1), 'flanker');
  assert.equal(getBotRoleForIndex(2), 'marksman');

  const tokens = new Set<number>();
  assert.equal(acquireAttackToken(tokens, 1, 2), true);
  assert.equal(acquireAttackToken(tokens, 2, 2), true);
  assert.equal(acquireAttackToken(tokens, 3, 2), false);

  const win = evaluateMatchEnd({
    phase: 'playing',
    playerHp: 80,
    aliveBots: 0,
    kills: 8,
    damageDealt: 780.4,
    headshots: 3,
    survivalSeconds: 95,
  });
  assert.equal(win.nextPhase, 'gameover');
  assert.equal(win.snapshot?.won, true);
  assert.equal(win.snapshot?.rank, 1);
});
