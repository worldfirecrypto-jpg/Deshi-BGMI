import type {
  ArmorState,
  BotRole,
  EmoteSpec,
  GamePhase,
  HealItemId,
  MatchSnapshot,
  OutfitId,
  OutfitSpec,
  ScopeMode,
  StairRamp,
  WeaponId,
  WeaponRuntimeState,
  WeaponSpec,
  ZoneState,
} from './types';

export const WORLD_PLAY_RADIUS = 86;
export const WORLD_TERRAIN_SIZE = 320;
export const TOTAL_BOTS = 15;
export const TOTAL_PLAYERS = TOTAL_BOTS + 1;
export const MAX_CONCURRENT_ATTACKERS = 2;

export const DESHI_BOT_NAMES: readonly string[] = [
  'Veeru',
  'Babloo',
  'Chotu',
  'Kalia',
  'Bunty',
  'Guddu',
  'Raju',
  'Sheru',
  'Sattu',
  'Munna',
  'Gabbar',
  'Pappu',
  'Ranga',
  'Billa',
  'Rocky',
];

export const OUTFIT_PACK: readonly OutfitSpec[] = [
  {
    id: 'kurta',
    name: 'Kurta-Pajama & Gamcha',
    tag: 'Classic Gaon Look',
    uniformHex: 0xeee6d3,
    pantsHex: 0xe6ddc8,
    accentHex: 0xdc2626,
    vestHex: 0x5c3d2e,
    hasGamcha: true,
  },
  {
    id: 'punjabi',
    name: 'Haryanvi Jacket & Pagdi',
    tag: 'Deshi Swag Look',
    uniformHex: 0x1e3a5f,
    pantsHex: 0x2c2e33,
    accentHex: 0xf59e0b,
    vestHex: 0x7c2d12,
    hasPagdi: true,
  },
  {
    id: 'commando',
    name: 'Army Commando Dress',
    tag: 'Tactical Camo Look',
    uniformHex: 0x455233,
    pantsHex: 0x354028,
    accentHex: 0x84a957,
    vestHex: 0x23271e,
    hasBeret: true,
  },
  {
    id: 'rajababu',
    name: 'Raja Babu Suit & Chashma',
    tag: 'VIP Boss Look',
    uniformHex: 0x7f1d1d,
    pantsHex: 0x1c1917,
    accentHex: 0xfbbf24,
    vestHex: 0x292524,
    hasChashma: true,
    hasTie: true,
  },
];

export const EMOTE_PACK: readonly EmoteSpec[] = [
  { id: 'bhangra', name: 'Bhangra Dance', duration: 4.2 },
  { id: 'namaste', name: 'Namaste Swag', duration: 2.8 },
  { id: 'pushups', name: 'Dand-Baithak', duration: 4.0 },
  { id: 'thumka', name: 'Victory Thumka', duration: 4.0 },
];

export const VOICE_QUICK_CHAT: readonly string[] = [
  'Saamne banda hai! Cover do!',
  'Gaadi me baitho jaldi!',
  'Medkit chahiye!',
  'Balle Balle! Ek gaya!',
];

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  akm: {
    id: 'akm',
    name: 'AKM',
    caliber: '7.62mm',
    damage: 34,
    headshotMult: 1.9,
    fireInterval: 0.11,
    magSize: 30,
    reloadDuration: 2.05,
    recoilPitch: 0.019,
    recoilYaw: 0.012,
    baseSpread: 0.019,
    pellets: 1,
    maxScope: 4,
    range: 135,
    colorHex: 0xb45309,
  },
  m416: {
    id: 'm416',
    name: 'M416',
    caliber: '5.56mm',
    damage: 25,
    headshotMult: 1.85,
    fireInterval: 0.082,
    magSize: 30,
    reloadDuration: 1.75,
    recoilPitch: 0.011,
    recoilYaw: 0.007,
    baseSpread: 0.013,
    pellets: 1,
    maxScope: 4,
    range: 140,
    colorHex: 0x3b82f6,
  },
  awm: {
    id: 'awm',
    name: 'AWM Sniper',
    caliber: '.300',
    damage: 98,
    headshotMult: 2.1,
    fireInterval: 1.15,
    magSize: 5,
    reloadDuration: 2.6,
    recoilPitch: 0.048,
    recoilYaw: 0.008,
    baseSpread: 0.003,
    pellets: 1,
    maxScope: 8,
    range: 200,
    colorHex: 0x22c55e,
  },
  katta: {
    id: 'katta',
    name: 'Deshi Katta',
    caliber: '12G',
    damage: 19,
    headshotMult: 1.5,
    fireInterval: 0.62,
    magSize: 6,
    reloadDuration: 1.9,
    recoilPitch: 0.036,
    recoilYaw: 0.022,
    baseSpread: 0.072,
    pellets: 6,
    maxScope: 2,
    range: 34,
    colorHex: 0xef4444,
  },
};

export const ZONE_PHASES: readonly {
  wait: number;
  shrink: number;
  radius: number;
  dps: number;
}[] = [
  { wait: 48, shrink: 28, radius: 64, dps: 1.8 },
  { wait: 18, shrink: 20, radius: 40, dps: 5 },
  { wait: 15, shrink: 18, radius: 22, dps: 9 },
  { wait: 12, shrink: 16, radius: 10, dps: 14 },
  { wait: 10, shrink: 14, radius: 2.5, dps: 20 },
];

export function getOutfitSpec(id: OutfitId): OutfitSpec {
  return OUTFIT_PACK.find((o) => o.id === id) ?? OUTFIT_PACK[0];
}

export function createInitialWeaponState(): WeaponRuntimeState {
  return {
    activeSlot: 0,
    slots: [
      { id: 'akm', magAmmo: WEAPON_SPECS.akm.magSize, reserveAmmo: 150 },
      { id: 'm416', magAmmo: WEAPON_SPECS.m416.magSize, reserveAmmo: 150 },
    ],
    reloading: false,
    reloadTimer: 0,
    reloadDuration: WEAPON_SPECS.akm.reloadDuration,
    fireCooldown: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    heat: 0,
  };
}

export function createInitialArmor(): ArmorState {
  return {
    helmetLevel: 0,
    vestLevel: 0,
    vestDurability: 0,
  };
}

export function createInitialZone(): ZoneState {
  return {
    phase: 0,
    centerX: 0,
    centerZ: 0,
    radius: 88,
    targetCenterX: 0,
    targetCenterZ: -2,
    targetRadius: ZONE_PHASES[0].radius,
    shrinking: false,
    timer: ZONE_PHASES[0].wait,
    damagePerSec: ZONE_PHASES[0].dps,
  };
}

/** Smooth rolling Indian countryside height (flat inside the core village so houses, pump & roads sit flush). */
export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  if (dist < 62) return 0;
  const blend = Math.min(1, (dist - 62) / 44);
  const hills =
    Math.sin(x * 0.036) * Math.cos(z * 0.032) * 2.8 +
    Math.sin((x - z) * 0.02) * 1.9;
  const ridge = dist > 104 ? Math.min(9.5, ((dist - 104) / 56) * 9.5) : 0;
  return Math.max(0, (hills + 1.4) * blend + ridge);
}

export function sampleStairHeight(
  x: number,
  z: number,
  ramps: readonly StairRamp[],
): number | null {
  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      let t = 0;
      if (r.axis === 'x') {
        const span = r.maxX - r.minX;
        t = span > 0 ? (x - r.minX) / span : 0;
      } else {
        const span = r.maxZ - r.minZ;
        t = span > 0 ? (z - r.minZ) / span : 0;
      }
      if (r.direction === -1) t = 1 - t;
      t = Math.max(0, Math.min(1, t));
      return r.startY + (r.endY - r.startY) * t;
    }
  }
  return null;
}

export function isPointOutsideZone(x: number, z: number, zone: ZoneState): boolean {
  return Math.hypot(x - zone.centerX, z - zone.centerZ) > zone.radius;
}

export function distanceToSafeZone(x: number, z: number, zone: ZoneState): number {
  const dist = Math.hypot(x - zone.centerX, z - zone.centerZ);
  return Math.max(0, dist - zone.radius);
}

export function stepZoneState(zone: ZoneState, dt: number): {
  zone: ZoneState;
  phaseChanged: boolean;
  startedShrinking: boolean;
} {
  let phaseChanged = false;
  let startedShrinking = false;
  const next: ZoneState = { ...zone };
  const cfg = ZONE_PHASES[Math.min(next.phase, ZONE_PHASES.length - 1)];
  next.damagePerSec = cfg.dps;

  if (!next.shrinking) {
    next.timer -= dt;
    if (next.timer <= 0) {
      next.shrinking = true;
      next.timer = cfg.shrink;
      startedShrinking = true;
    }
  } else {
    const remaining = Math.max(dt, next.timer);
    const alpha = Math.min(1, dt / remaining);
    next.centerX += (next.targetCenterX - next.centerX) * alpha;
    next.centerZ += (next.targetCenterZ - next.centerZ) * alpha;
    next.radius += (next.targetRadius - next.radius) * alpha;
    next.timer -= dt;
    if (next.timer <= 0) {
      next.centerX = next.targetCenterX;
      next.centerZ = next.targetCenterZ;
      next.radius = next.targetRadius;
      next.shrinking = false;
      if (next.phase < ZONE_PHASES.length - 1) {
        next.phase += 1;
        phaseChanged = true;
        const nextCfg = ZONE_PHASES[next.phase];
        next.targetRadius = nextCfg.radius;
        next.timer = nextCfg.wait;
        const maxShift = Math.max(0, (next.radius - next.targetRadius) * 0.35);
        const angle = (next.phase * 2.17) % (Math.PI * 2);
        next.targetCenterX = next.centerX + Math.cos(angle) * maxShift;
        next.targetCenterZ = next.centerZ + Math.sin(angle) * maxShift;
      } else {
        next.timer = 0;
      }
    }
  }

  return { zone: next, phaseChanged, startedShrinking };
}

export function computeSpreadRadians(
  weaponId: WeaponId,
  crouching: boolean,
  scope: ScopeMode,
  moving: boolean,
  heat: number,
): number {
  let base = WEAPON_SPECS[weaponId].baseSpread;
  if (crouching) base *= 0.65;
  if (scope === 2) base *= 0.42;
  else if (scope === 4) base *= 0.22;
  else if (scope === 8) base *= 0.08;
  if (moving) base *= 1.45;
  return base + Math.min(0.032, heat * 0.005);
}

export function calculateWeaponDamage(
  weaponId: WeaponId,
  distance: number,
  isHeadshot: boolean,
): number {
  const spec = WEAPON_SPECS[weaponId];
  const falloffStart = weaponId === 'katta' ? 10 : weaponId === 'awm' ? 85 : 32;
  const falloffSpan = weaponId === 'katta' ? 26 : 150;
  const minRatio = weaponId === 'katta' ? 0.2 : weaponId === 'awm' ? 0.8 : 0.58;
  const falloff =
    distance <= falloffStart
      ? 1
      : Math.max(minRatio, 1 - (distance - falloffStart) / falloffSpan);
  const mult = isHeadshot ? spec.headshotMult : 1;
  return Math.round(spec.damage * falloff * mult);
}

/** Reduce incoming damage based on equipped Level 1/2/3 Helmet & Bulletproof Vest. */
export function applyArmorMitigation(
  rawDamage: number,
  armor: ArmorState,
  isHeadshot = false,
): { finalDamage: number; nextArmor: ArmorState } {
  const level = isHeadshot ? armor.helmetLevel : armor.vestLevel;
  const reduction = level === 3 ? 0.55 : level === 2 ? 0.4 : level === 1 ? 0.25 : 0;
  const finalDamage = Math.max(1, Math.round(rawDamage * (1 - reduction)));
  const nextArmor: ArmorState = { ...armor };
  if (!isHeadshot && nextArmor.vestLevel > 0) {
    nextArmor.vestDurability = Math.max(0, nextArmor.vestDurability - rawDamage * 0.45);
    if (nextArmor.vestDurability <= 0) {
      nextArmor.vestLevel = 0;
    }
  }
  return { finalDamage, nextArmor };
}

export function applyHealItem(
  kind: HealItemId,
  hp: number,
  maxHp: number,
  boost: number,
): { hp: number; boost: number } {
  if (kind === 'medkit') {
    return { hp: Math.min(maxHp, hp + 65), boost };
  }
  if (kind === 'bandage') {
    return { hp: Math.min(maxHp, hp + 25), boost };
  }
  return { hp: Math.min(maxHp, hp + 10), boost: Math.min(100, boost + 45) };
}

export function tryStartReload(weapon: WeaponRuntimeState): boolean {
  const slot = weapon.slots[weapon.activeSlot];
  const spec = WEAPON_SPECS[slot.id];
  if (weapon.reloading) return false;
  if (slot.magAmmo >= spec.magSize) return false;
  if (slot.reserveAmmo <= 0) return false;
  weapon.reloading = true;
  weapon.reloadDuration = spec.reloadDuration;
  weapon.reloadTimer = spec.reloadDuration;
  return true;
}

export function completeReload(weapon: WeaponRuntimeState): number {
  const slot = weapon.slots[weapon.activeSlot];
  const spec = WEAPON_SPECS[slot.id];
  const needed = spec.magSize - slot.magAmmo;
  const loaded = Math.min(needed, slot.reserveAmmo);
  slot.magAmmo += loaded;
  slot.reserveAmmo -= loaded;
  weapon.reloading = false;
  weapon.reloadTimer = 0;
  return loaded;
}

export function stepWeaponTimers(
  weapon: WeaponRuntimeState,
  dt: number,
): { reloadFinished: boolean } {
  weapon.fireCooldown = Math.max(0, weapon.fireCooldown - dt);
  weapon.heat = Math.max(0, weapon.heat - dt * 5.2);
  const recover = 1 - Math.exp(-11 * dt);
  weapon.recoilPitch += (0 - weapon.recoilPitch) * recover;
  weapon.recoilYaw += (0 - weapon.recoilYaw) * recover;

  let reloadFinished = false;
  if (weapon.reloading) {
    weapon.reloadTimer -= dt;
    if (weapon.reloadTimer <= 0) {
      completeReload(weapon);
      reloadFinished = true;
    }
  }
  return { reloadFinished };
}

export function cycleScopeMode(current: ScopeMode, maxScope: ScopeMode): ScopeMode {
  if (current === 0) return 2;
  if (current === 2) return maxScope >= 4 ? 4 : 0;
  if (current === 4) return maxScope >= 8 ? 8 : 0;
  return 0;
}

export function getBotRoleForIndex(index: number): BotRole {
  const mod = index % 3;
  if (mod === 0) return 'chaser';
  if (mod === 1) return 'flanker';
  return 'marksman';
}

export function acquireAttackToken(
  activeAttackers: Set<number>,
  botId: number,
  maxTokens: number = MAX_CONCURRENT_ATTACKERS,
): boolean {
  if (activeAttackers.has(botId)) return true;
  if (activeAttackers.size >= maxTokens) return false;
  activeAttackers.add(botId);
  return true;
}

export interface BotMemoryInput {
  alertTimer: number;
  lastSeenX: number;
  lastSeenZ: number;
  reactionTimer: number;
  noiseHeardTimer: number;
  distToPlayer: number;
  playerX: number;
  playerZ: number;
  hasLineOfSight: boolean;
  playerFiringRecent: boolean;
  playerProne: boolean;
  role: BotRole;
  dropGraceActive: boolean;
  dt: number;
}

export type BotMemoryIntent = 'patrol' | 'investigate_last_seen' | 'engage_player';

export interface BotMemoryOutput {
  alertTimer: number;
  lastSeenX: number;
  lastSeenZ: number;
  reactionTimer: number;
  noiseHeardTimer: number;
  intent: BotMemoryIntent;
  canFire: boolean;
}

/**
 * Authentic BGMI Bot Perception & Memory:
 * - Drop grace protects freshly landed players from instant spawn-swarming.
 * - Bots only spot players within realistic sight distance WITH clear Line of Sight (shorter when prone).
 * - Gunshots within earshot attract nearby bots to investigate the sound origin.
 * - Losing Line of Sight triggers a 4.5s last-seen memory window before the bot forgets and returns to patrol.
 */
export function stepBotMemory(input: BotMemoryInput): BotMemoryOutput {
  if (input.dropGraceActive) {
    return {
      alertTimer: Math.max(0, input.alertTimer - input.dt * 2),
      lastSeenX: input.lastSeenX,
      lastSeenZ: input.lastSeenZ,
      reactionTimer: 0,
      noiseHeardTimer: 0,
      intent: 'patrol',
      canFire: false,
    };
  }

  let sightRange = input.role === 'marksman' ? 35 : input.role === 'flanker' ? 28 : 25;
  if (input.playerProne) sightRange *= 0.6;
  const hearRange = 38;

  const canSeePlayer = input.hasLineOfSight && input.distToPlayer <= sightRange;
  const heardShot = input.playerFiringRecent && input.distToPlayer <= hearRange;

  let alertTimer = Math.max(0, input.alertTimer - input.dt);
  let noiseHeardTimer = Math.max(0, input.noiseHeardTimer - input.dt);
  let reactionTimer = Math.max(0, input.reactionTimer - input.dt);
  let lastSeenX = input.lastSeenX;
  let lastSeenZ = input.lastSeenZ;

  if (canSeePlayer) {
    if (input.alertTimer <= 0) {
      reactionTimer = input.role === 'marksman' ? 0.65 : 0.52;
    }
    alertTimer = 4.5;
    lastSeenX = input.playerX;
    lastSeenZ = input.playerZ;
    return {
      alertTimer,
      lastSeenX,
      lastSeenZ,
      reactionTimer,
      noiseHeardTimer,
      intent: 'engage_player',
      canFire: reactionTimer <= 0,
    };
  }

  if (heardShot) {
    noiseHeardTimer = 3.2;
    lastSeenX = input.playerX;
    lastSeenZ = input.playerZ;
  }

  if (alertTimer > 0 || noiseHeardTimer > 0) {
    return {
      alertTimer,
      lastSeenX,
      lastSeenZ,
      reactionTimer,
      noiseHeardTimer,
      intent: 'investigate_last_seen',
      canFire: false,
    };
  }

  return {
    alertTimer: 0,
    lastSeenX,
    lastSeenZ,
    reactionTimer: 0,
    noiseHeardTimer: 0,
    intent: 'patrol',
    canFire: false,
  };
}

export function evaluateMatchEnd(params: {
  phase: GamePhase;
  playerHp: number;
  aliveBots: number;
  kills: number;
  damageDealt: number;
  headshots: number;
  survivalSeconds: number;
}): { nextPhase: GamePhase; snapshot: MatchSnapshot | null } {
  if (params.phase !== 'playing') {
    return { nextPhase: params.phase, snapshot: null };
  }
  if (params.playerHp <= 0) {
    return {
      nextPhase: 'gameover',
      snapshot: {
        won: false,
        rank: params.aliveBots + 1,
        totalPlayers: TOTAL_PLAYERS,
        kills: params.kills,
        damageDealt: Math.round(params.damageDealt),
        headshots: params.headshots,
        survivalSeconds: Math.max(0, Math.round(params.survivalSeconds)),
      },
    };
  }
  if (params.aliveBots <= 0) {
    return {
      nextPhase: 'gameover',
      snapshot: {
        won: true,
        rank: 1,
        totalPlayers: TOTAL_PLAYERS,
        kills: params.kills,
        damageDealt: Math.round(params.damageDealt),
        headshots: params.headshots,
        survivalSeconds: Math.max(0, Math.round(params.survivalSeconds)),
      },
    };
  }
  return { nextPhase: 'playing', snapshot: null };
}
