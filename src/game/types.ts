export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type ScopeMode = 0 | 2 | 4 | 8;

export type BotRole = 'chaser' | 'flanker' | 'marksman';

export type ModelStatus = 'procedural' | 'loading' | 'glb';

export type OutfitId = 'kurta' | 'punjabi' | 'commando' | 'rajababu';

export type EmoteId = 'bhangra' | 'namaste' | 'pushups' | 'thumka';

export type WeaponId = 'akm' | 'm416' | 'awm' | 'katta';

export type HealItemId = 'medkit' | 'bandage' | 'energy';

export type VehicleKind = 'thar' | 'auto' | 'truck';

export interface OutfitSpec {
  id: OutfitId;
  name: string;
  tag: string;
  uniformHex: number;
  pantsHex: number;
  accentHex: number;
  vestHex: number;
  hasPagdi?: boolean;
  hasGamcha?: boolean;
  hasChashma?: boolean;
  hasBeret?: boolean;
  hasTie?: boolean;
}

export interface EmoteSpec {
  id: EmoteId;
  name: string;
  duration: number;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  caliber: string;
  damage: number;
  headshotMult: number;
  fireInterval: number;
  magSize: number;
  reloadDuration: number;
  recoilPitch: number;
  recoilYaw: number;
  baseSpread: number;
  pellets: number;
  maxScope: ScopeMode;
  range: number;
  colorHex: number;
}

export interface WeaponSlotState {
  id: WeaponId;
  magAmmo: number;
  reserveAmmo: number;
}

export interface WeaponRuntimeState {
  activeSlot: 0 | 1;
  slots: [WeaponSlotState, WeaponSlotState];
  reloading: boolean;
  reloadTimer: number;
  reloadDuration: number;
  fireCooldown: number;
  recoilPitch: number;
  recoilYaw: number;
  heat: number;
}

export interface ArmorState {
  helmetLevel: 0 | 1 | 2 | 3;
  vestLevel: 0 | 1 | 2 | 3;
  vestDurability: number;
}

export interface HealInventory {
  medkit: number;
  bandage: number;
  energy: number;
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
  kind: 'house' | 'dhaba' | 'wall' | 'pump' | 'tank' | 'farm';
}

export interface MinimapVehicle {
  x: number;
  z: number;
  kind: VehicleKind;
}

export interface MinimapBot {
  x: number;
  z: number;
  firing: boolean;
  alive: boolean;
}

export interface MinimapPlane {
  x: number;
  z: number;
  yaw: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
}

export interface MinimapData {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  zone: ZoneState;
  bots: MinimapBot[];
  vehicles: MinimapVehicle[];
  buildings: BuildingFootprint[];
  plane?: MinimapPlane | null;
}

export type ParachutePhase =
  | 'none'
  | 'plane_interior'
  | 'plane_flying'
  | 'freefall'
  | 'parachute'
  | 'landing';

export type PeekDir = -1 | 0 | 1;

export interface ActionPoseInput {
  parachute: ParachutePhase;
  prone: boolean;
  proneCrawlSpeed: number;
  peek: PeekDir;
  ads: boolean;
  reloading: boolean;
  reloadProgress: number;
  switchTimer: number;
  throwTimer: number;
  vaultTimer: number;
  healTimer: number;
  driving: boolean;
  steer: number;
  hitFlinch: number;
  deadProgress: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  hp: number;
  maxHp: number;
  damageGhostHp: number;
  boost: number;
  alive: number;
  totalPlayers: number;
  kills: number;
  activeSlot: 0 | 1;
  slots: [WeaponSlotState, WeaponSlotState];
  activeWeaponId: WeaponId;
  activeWeaponName: string;
  reloading: boolean;
  reloadProgress: number;
  scope: ScopeMode;
  maxScope: ScopeMode;
  crouching: boolean;
  prone: boolean;
  peek: PeekDir;
  parachutePhase: ParachutePhase;
  altitude: number;
  planeSeated: number;
  planeCabinTimer: number;
  canOpenParachute: boolean;
  mode: 'classic' | 'tdm';
  grenades: number;
  healing: boolean;
  sprinting: boolean;
  sprintLock: boolean;
  muted: boolean;
  isFullscreen: boolean;
  outfit: OutfitId;
  activeEmote: EmoteId | null;
  armor: ArmorState;
  heals: HealInventory;
  inVehicle: VehicleKind | null;
  vehicleSpeed: number;
  nearbyVehicle: VehicleKind | null;
  outsideZone: boolean;
  zonePhase: number;
  zoneShrinking: boolean;
  zoneTimer: number;
  zoneDistance: number;
  hitMarker: 'none' | 'hit' | 'headshot' | 'kill';
  hitAngleRad: number | null;
  canVault: boolean;
  damageFlash: number;
  modelStatus: ModelStatus;
  noticeText: string;
  voiceCaption: string;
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

export type LootKind =
  | 'medkit'
  | 'bandage'
  | 'energy'
  | 'ammo'
  | 'helmet1'
  | 'helmet2'
  | 'helmet3'
  | 'vest1'
  | 'vest2'
  | 'vest3'
  | 'awm'
  | 'katta'
  | 'm416';

export interface LootItemData {
  id: number;
  kind: LootKind;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  respawnTimer: number;
}

export interface VehicleData {
  id: number;
  kind: VehicleKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  halfW: number;
  halfL: number;
}
