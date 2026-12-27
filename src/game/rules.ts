import type {
  BotRole,
  GamePhase,
  MatchSnapshot,
  ScopeMode,
  StairRamp,
  WeaponState,
  ZoneState,
} from './types';

export const WORLD_PLAY_RADIUS = 72;
export const WORLD_TERRAIN_SIZE = 280;
export const TOTAL_BOTS = 12;
export const TOTAL_PLAYERS = TOTAL_BOTS + 1;
export const MAX_CONCURRENT_ATTACKERS = 3;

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
];

export const ZONE_PHASES: readonly {
  wait: number;
  shrink: number;
  radius: number;
  dps: number;
}[] = [
  { wait: 18, shrink: 22, radius: 52, dps: 2.5 },
  { wait: 16, shrink: 20, radius: 34, dps: 5 },
  { wait: 14, shrink: 18, radius: 19, dps: 9 },
  { wait: 10, shrink: 16, radius: 9, dps: 14 },
  { wait: 8, shrink: 14, radius: 2.5, dps: 20 },
];

export function createInitialWeapon(): WeaponState {
  return {
    magAmmo: 30,
    magSize: 30,
    reserveAmmo: 150,
    reloading: false,
    reloadTimer: 0,
    reloadDuration: 2.05,
    fireCooldown: 0,
    fireInterval: 0.105, // ~570 RPM punchy AKM cadence
    recoilPitch: 0,
    recoilYaw: 0,
    heat: 0,
  };
}

export function createInitialZone(): ZoneState {
  return {
    phase: 0,
    centerX: 0,
    centerZ: 0,
    radius: 76,
    targetCenterX: 0,
    targetCenterZ: -2,
    targetRadius: ZONE_PHASES[0].radius,
    shrinking: false,
    timer: ZONE_PHASES[0].wait,
    damagePerSec: ZONE_PHASES[0].dps,
  };
}

/** Smooth rolling Indian countryside height (flat inside the core village so houses & roads sit flush). */
export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  if (dist < 48) return 0;
  const blend = Math.min(1, (dist - 48) / 42);
  const hills =
    Math.sin(x * 0.04) * Math.cos(z * 0.036) * 2.8 +
    Math.sin((x - z) * 0.022) * 1.9;
  const ridge = dist > 86 ? Math.min(8.5, ((dist - 86) / 54) * 8.5) : 0;
  return Math.max(0, (hills + 1.4) * blend + ridge);
}

/** Compute exact height on a climbable stair ramp if (x, z) is inside its footprint. */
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
        // Shift next center slightly within current zone for dynamic endgames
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
  crouching: boolean,
  scope: ScopeMode,
  moving: boolean,
  heat: number,
): number {
  let base = 0.018;
  if (crouching) base *= 0.65;
  if (scope === 2) base *= 0.38;
  else if (scope === 4) base *= 0.2;
  if (moving) base *= 1.45;
  return base + Math.min(0.032, heat * 0.0055);
}

export function calculateBulletDamage(
  baseDamage: number,
  distance: number,
  isHeadshot: boolean,
): number {
  const falloff =
    distance <= 28 ? 1 : Math.max(0.58, 1 - (distance - 28) / 145);
  const mult = isHeadshot ? 1.85 : 1;
  return Math.round(baseDamage * falloff * mult);
}

export function tryStartReload(weapon: WeaponState): boolean {
  if (weapon.reloading) return false;
  if (weapon.magAmmo >= weapon.magSize) return false;
  if (weapon.reserveAmmo <= 0) return false;
  weapon.reloading = true;
  weapon.reloadTimer = weapon.reloadDuration;
  return true;
}

export function completeReload(weapon: WeaponState): number {
  const needed = weapon.magSize - weapon.magAmmo;
  const loaded = Math.min(needed, weapon.reserveAmmo);
  weapon.magAmmo += loaded;
  weapon.reserveAmmo -= loaded;
  weapon.reloading = false;
  weapon.reloadTimer = 0;
  return loaded;
}

export function stepWeaponTimers(
  weapon: WeaponState,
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

export function cycleScopeMode(current: ScopeMode): ScopeMode {
  if (current === 0) return 2;
  if (current === 2) return 4;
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
