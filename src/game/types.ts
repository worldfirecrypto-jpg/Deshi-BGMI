export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type ScopeMode = 0 | 2 | 4;

export type BotRole = 'chaser' | 'flanker' | 'marksman';

export type ModelStatus = 'procedural' | 'loading' | 'glb';

export interface Vec2 {
  x: number;
  z: number;
}

export interface ZoneState {
  phase: number;
  centerX: number;
  centerZ: number;
  radius: number;
  targetCenterX: number;
  targetCenterZ: number;
  targetRadius: number;
  shrinking: boolean;
  timer: number;
  damagePerSec: number;
}

export interface WeaponState {
  magAmmo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
  fireCooldown: number;
  fireInterval: number;
  recoilPitch: number;
  recoilYaw: number;
  heat: number;
}

export interface MatchSnapshot {
  won: boolean;
  rank: number;
  totalPlayers: number;
  kills: number;
  damageDealt: number;
  headshots: number;
  survivalSeconds: number;
}

export interface KillFeedEntry {
  id: number;
  text: string;
  isPlayerKill: boolean;
  isZone: boolean;
  createdAt: number;
}

export interface BuildingFootprint {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  label?: string;
  kind: 'house' | 'dhaba' | 'wall';
}

export interface MinimapBot {
  x: number;
  z: number;
  firing: boolean;
  alive: boolean;
}

export interface MinimapData {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  zone: ZoneState;
  bots: MinimapBot[];
  buildings: BuildingFootprint[];
}

export interface HudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  damageGhostHp: number;
  alive: number;
  totalPlayers: number;
  kills: number;
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  scope: ScopeMode;
  crouching: boolean;
  sprinting: boolean;
  muted: boolean;
  outsideZone: boolean;
  zonePhase: number;
  zoneShrinking: boolean;
  zoneTimer: number;
  zoneDistance: number;
  hitMarker: 'none' | 'hit' | 'headshot' | 'kill';
  damageDirAngle: number | null;
  damageFlash: number;
  pointerLocked: boolean;
  modelStatus: ModelStatus;
  noticeText: string;
  killFeed: KillFeedEntry[];
  endSnapshot: MatchSnapshot | null;
}

export interface AABBCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isWalkableSurface?: boolean;
}

export interface StairRamp {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  startY: number;
  endY: number;
  axis: 'x' | 'z';
  direction: 1 | -1;
}

export interface LootItemData {
  id: number;
  kind: 'medkit' | 'ammo';
  x: number;
  y: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
}
