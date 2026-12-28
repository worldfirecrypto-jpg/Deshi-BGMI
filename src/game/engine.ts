import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DeshiAudioEngine } from './audio';
import { type ArmyCampLobbyHandle, buildArmyCampLobby } from './lobbyScene';
import { type DeshiCargoPlaneHandle, buildDeshiCargoPlane } from './plane';
import { DEFAULT_SETTINGS, type GameModeId, type GameSettings } from './settings';
import {
  type CharacterRig,
  type GlbGenericAsset,
  type GlbSoldierAsset,
  type VehicleRig,
  buildVehicleRig,
  createGlbSoldierRig,
  createProceduralSoldierRig,
  loadGlbCrateWithTimeout,
  loadGlbParrotWithTimeout,
  loadGlbSoldierWithTimeout,
  loadGlbTruckWithTimeout,
} from './models';
import {
  DESHI_BOT_NAMES,
  EMOTE_PACK,
  TOTAL_BOTS,
  TOTAL_PLAYERS,
  WEAPON_SPECS,
  WORLD_PLAY_RADIUS,
  acquireAttackToken,
  applyArmorMitigation,
  applyHealItem,
  calculateWeaponDamage,
  computeSpreadRadians,
  createInitialArmor,
  createInitialWeaponState,
  createInitialZone,
  cycleScopeMode,
  distanceToSafeZone,
  evaluateMatchEnd,
  getBotRoleForIndex,
  getOutfitSpec,
  groundHeightAt,
  isPointOutsideZone,
  sampleStairHeight,
  stepBotMemory,
  stepWeaponTimers,
  stepZoneState,
  tryStartReload,
} from './rules';
import { createProceduralTextures } from './textures';
import type {
  ArmorState,
  BotRole,
  EmoteId,
  GamePhase,
  HealInventory,
  HealItemId,
  HudSnapshot,
  KillFeedEntry,
  MatchSnapshot,
  MinimapData,
  ModelStatus,
  OutfitId,
  ParachutePhase,
  PeekDir,
  ScopeMode,
  VehicleData,
  WeaponId,
  WeaponRuntimeState,
  ZoneState,
} from './types';
import { buildDeshiWorld } from './world';

interface BotActor {
  id: number;
  name: string;
  role: BotRole;
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  koTimer: number;
  flashTimer: number;
  muzzleTimer: number;
  fireCooldown: number;
  waypointX: number;
  waypointZ: number;
  strafeDir: number;
  stateTimer: number;
  firingNow: boolean;
  hitRadius: number;
  inPlane: boolean;
  seatIndex: number;
  jumpProgress: number;
  parachuting: boolean;
  driftX: number;
  driftZ: number;
  alertTimer: number;
  lastSeenX: number;
  lastSeenZ: number;
  reactionTimer: number;
  noiseHeardTimer: number;
}

interface VehicleActor extends VehicleData {
  rig: VehicleRig;
  body: CANNON.Body;
}

interface Tracer {
  mesh: THREE.Mesh;
  life: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface ActiveGrenade {
  mesh: THREE.Group;
  blinkMat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
}

const MAX_PARTICLES = 128;
const MAX_TRACERS = 28;

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _raycaster = new THREE.Raycaster();
const _vaultStart = new THREE.Vector3();
const _vaultEnd = new THREE.Vector3();

export interface DeshiGameCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMinimapUpdate: (data: MinimapData) => void;
  onCrosshairSpread: (px: number) => void;
  onMatchFinished?: (snapshot: MatchSnapshot) => void;
}

export class DeshiGameEngine {
  private container: HTMLElement;
  private callbacks: DeshiGameCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: ReturnType<typeof createProceduralTextures>;
  private world: ReturnType<typeof buildDeshiWorld>;
  private lobbyCamp: ArmyCampLobbyHandle;
  private cargoPlane: DeshiCargoPlaneHandle;
  private audio = new DeshiAudioEngine();
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private mode: GameModeId = 'classic';
  private primaryWeapon: WeaponId = 'akm';
  private glbAsset: GlbSoldierAsset | null = null;
  private glbTruckAsset: GlbGenericAsset | null = null;
  private modelStatus: ModelStatus = 'loading';
  private parrots: Array<{
    root: THREE.Group;
    mixer: THREE.AnimationMixer;
    angle: number;
    radius: number;
    height: number;
    speed: number;
    centerX: number;
    centerZ: number;
  }> = [];
  private glbCrates: THREE.Object3D[] = [];

  private phase: GamePhase = 'title';
  private rafId = 0;
  private timerId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsedTime = 0;
  private survivalTime = 0;
  private hudPushAccum = 0;
  private killFeedId = 1;
  private hitstopTimer = 0;
  private cameraTrauma = 0;

  // Player state
  private playerRig: CharacterRig;
  private px = 0;
  private py = 0;
  private pz = 19.5;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private playerYaw = Math.PI;
  private playerPitch = -0.05;
  private lobbyYaw = 0.25;
  private playerHp = 100;
  private readonly maxHp = 100;
  private damageGhostHp = 100;
  private boost = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private crouching = false;
  private prone = false;
  private peek: PeekDir = 0;
  private parachutePhase: ParachutePhase = 'none';
  private landingTimer = 0;
  private planeProgress = 0;
  private planeCabinTimer = 0;
  private planeRampOpen = 0;
  private planeStartX = -115;
  private planeStartZ = -18;
  private planeEndX = 115;
  private planeEndZ = 20;
  private planeY = 78;
  private planeYaw = Math.PI / 2;
  private planeActive = false;
  private cabinLookYaw = Math.PI;
  private cabinLookPitch = -0.06;
  private grenades = 3;
  private switchTimer = 0;
  private throwTimer = 0;
  private pendingThrow = false;
  private vaultTimer = 0;
  private healTimer = 0;
  private hitFlinch = 0;
  private deathTimer = 0;
  private activeGrenades: ActiveGrenade[] = [];
  private sprinting = false;
  private sprintLock = false;
  private stepAccum = 0;
  private playerFlashTimer = 0;
  private playerMuzzleTimer = 0;
  private scope: ScopeMode = 0;
  private weapon: WeaponRuntimeState = createInitialWeaponState();
  private outfit: OutfitId = 'kurta';
  private activeEmote: EmoteId | null = null;
  private emoteTimer = 0;
  private armor: ArmorState = createInitialArmor();
  private heals: HealInventory = { medkit: 1, bandage: 2, energy: 1 };
  private zone: ZoneState = createInitialZone();
  private kills = 0;
  private damageDealt = 0;
  private headshots = 0;
  private hitMarker: 'none' | 'hit' | 'headshot' | 'kill' = 'none';
  private hitMarkerTimer = 0;
  private hitAngleRad: number | null = null;
  private hitDirectionTimer = 0;
  private damageFlash = 0;
  private noticeText = '';
  private noticeTimer = 0;
  private voiceCaption = '';
  private voiceCaptionTimer = 0;
  private killFeed: KillFeedEntry[] = [];
  private endSnapshot: MatchSnapshot | null = null;
  private botZoneDmgAccum = 0;
  private isFullscreen = false;

  // Bots & Vehicles
  private bots: BotActor[] = [];
  private activeAttackers = new Set<number>();
  private dropGraceTimer = 0;
  private playerFireNoiseTimer = 0;
  private vehicles: VehicleActor[] = [];
  private activeVehicle: VehicleActor | null = null;
  private nearbyVehicle: VehicleActor | null = null;
  private vehThrottle = 0;
  private vehSteer = 0;
  private vehBrake = false;

  // Pooled FX
  private particleMesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private particleCursor = 0;
  private tracers: Tracer[] = [];
  private tracerCursor = 0;

  // Camera state
  private camPosCurrent = new THREE.Vector3(0, 7, 36);
  private camLookCurrent = new THREE.Vector3(0, 2, -10);
  private currentFov = 62;

  // Unified Input state
  private keys = new Set<string>();
  private fireHeld = false;
  private touchFireHeld = false;
  private touchSprint = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private draggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private lookTouchId: number | null = null;
  private pointerLocked = false;

  constructor(container: HTMLElement, callbacks: DeshiGameCallbacks, autostart = false) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'deshi-bgmi-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc99259);
    this.scene.fog = new THREE.FogExp2(0xd6a069, 0.0046);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.15,
      540,
    );

    const hemi = new THREE.HemisphereLight(0x8ec2eb, 0x56412a, 0.48);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffd28e, 1.55);
    sun.position.set(56, 36, -62);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 180;
      const d = 72;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.025;
    }
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x6fa1d6, 0.36);
    rim.position.set(-40, 22, 48);
    this.scene.add(rim);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.world = buildDeshiWorld(this.textures);
    this.world.group.visible = false;
    this.scene.add(this.world.group);

    this.lobbyCamp = buildArmyCampLobby(this.textures);
    this.lobbyCamp.group.visible = true;
    this.scene.add(this.lobbyCamp.group);

    this.cargoPlane = buildDeshiCargoPlane();
    this.cargoPlane.group.visible = false;
    this.scene.add(this.cargoPlane.group);

    // Pooled particles
    const pGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0, y: -50, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1, size: 1,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.scene.add(this.particleMesh);

    // Pooled bullet tracers
    const tGeo = new THREE.BoxGeometry(0.055, 0.055, 1);
    const tMat = new THREE.MeshBasicMaterial({
      color: 0xffe08a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < MAX_TRACERS; i++) {
      const m = new THREE.Mesh(tGeo, tMat);
      m.visible = false;
      this.scene.add(m);
      this.tracers.push({ mesh: m, life: 0 });
    }

    // Create player rig with Deshi Kurta-Pajama outfit by default
    this.playerRig = createProceduralSoldierRig(
      this.textures,
      true,
      0,
      this.textures.contactShadowMap,
      this.outfit,
    );
    this.playerRig.setActiveWeapon(this.getActiveWeaponId());
    this.playerRig.applyArmor(this.armor);
    this.playerRig.root.position.set(0, 0, 12);
    this.playerRig.root.rotation.y = this.lobbyYaw;
    this.scene.add(this.playerRig.root);

    this.spawnVehicles();
    this.spawnBots();

    void loadGlbSoldierWithTimeout(5500).then((asset) => {
      if (this.disposed) return;
      if (asset) {
        this.glbAsset = asset;
        this.modelStatus = 'glb';
        this.upgradeAllRigsToGlb(asset);
      } else {
        this.modelStatus = 'procedural';
      }
      this.pushHudSnapshot();
    });

    void loadGlbTruckWithTimeout(6000).then((asset) => {
      if (this.disposed || !asset) return;
      this.glbTruckAsset = asset;
      this.upgradeTruckRigsToGlb(asset);
    });

    void loadGlbParrotWithTimeout(5500).then((asset) => {
      if (this.disposed || !asset) return;
      this.spawnParrots(asset);
    });

    void loadGlbCrateWithTimeout(4500).then((asset) => {
      if (this.disposed || !asset) return;
      this.upgradeCratesToGlb(asset);
    });

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    if (autostart) {
      this.startMatch();
    } else {
      this.setPhase('title');
      this.syncDomTelemetry();
    }

    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private getActiveSlot() {
    return this.weapon.slots[this.weapon.activeSlot];
  }

  private getActiveWeaponId(): WeaponId {
    return this.weapon.slots[this.weapon.activeSlot].id;
  }

  private upgradeAllRigsToGlb(asset: GlbSoldierAsset): void {
    this.scene.remove(this.playerRig.root);
    const newPlayer = createGlbSoldierRig(
      asset,
      this.textures,
      true,
      0,
      this.textures.contactShadowMap,
      this.outfit,
    );
    newPlayer.applyOutfit(this.outfit);
    newPlayer.applyArmor(this.armor);
    newPlayer.setActiveWeapon(this.getActiveWeaponId());
    if (this.phase === 'title') {
      newPlayer.root.position.set(0, 0.16, 12);
      newPlayer.root.rotation.y = this.lobbyYaw;
      newPlayer.root.visible = true;
    } else {
      newPlayer.root.position.set(this.px, this.py, this.pz);
      newPlayer.root.rotation.y = this.playerYaw;
      newPlayer.root.visible = this.scope === 0 && !this.activeVehicle;
    }
    this.playerRig = newPlayer;
    this.scene.add(this.playerRig.root);

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive) continue;
      this.scene.remove(bot.rig.root);
      const newRig = createGlbSoldierRig(
        asset,
        this.textures,
        false,
        i,
        this.textures.contactShadowMap,
      );
      newRig.root.position.set(bot.x, bot.y, bot.z);
      newRig.root.rotation.y = bot.yaw;
      newRig.root.visible = this.phase !== 'title';
      bot.rig = newRig;
      this.scene.add(bot.rig.root);
    }
  }

  private upgradeTruckRigsToGlb(asset: GlbGenericAsset): void {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (v.kind !== 'truck') continue;
      this.scene.remove(v.rig.root);
      const rig = buildVehicleRig('truck', asset);
      rig.root.position.set(v.x, v.y, v.z);
      rig.root.rotation.y = v.yaw;
      rig.root.visible = this.phase !== 'title';
      v.rig = rig;
      this.scene.add(rig.root);
    }
  }

  private spawnParrots(asset: GlbGenericAsset): void {
    const orbits = [
      { cx: 0, cz: -12, radius: 14, height: 14, speed: 0.42, angle: 0.4 },
      { cx: 28, cz: -2, radius: 12, height: 16.5, speed: -0.36, angle: 2.1 },
      { cx: -30, cz: -4, radius: 15, height: 18.5, speed: 0.31, angle: 4.0 },
    ];
    for (const o of orbits) {
      const bird = asset.scene.clone(true);
      bird.scale.setScalar(0.032);
      const root = new THREE.Group();
      root.add(bird);
      root.position.set(o.cx + Math.cos(o.angle) * o.radius, o.height, o.cz + Math.sin(o.angle) * o.radius);
      this.scene.add(root);
      const mixer = new THREE.AnimationMixer(bird);
      if (asset.animations.length > 0) {
        const flap = mixer.clipAction(asset.animations[0]);
        flap.timeScale = 1.0 + Math.random() * 0.25;
        flap.play();
      }
      this.parrots.push({
        root,
        mixer,
        angle: o.angle,
        radius: o.radius,
        height: o.height,
        speed: o.speed,
        centerX: o.cx,
        centerZ: o.cz,
      });
    }
  }

  private upgradeCratesToGlb(asset: GlbGenericAsset): void {
    for (const old of this.glbCrates) {
      this.scene.remove(old);
    }
    this.glbCrates = [];
    const deshiCrateMat = new THREE.MeshStandardMaterial({
      map: this.textures.woodMap,
      bumpMap: this.textures.woodBump,
      bumpScale: 0.035,
      color: 0xd0ae84,
      roughness: 0.82,
    });
    for (const mesh of this.world.crateMeshes) {
      const crate = asset.scene.clone(true);
      crate.scale.setScalar(1.3);
      crate.position.copy(mesh.position);
      crate.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.material = deshiCrateMat;
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      mesh.visible = false;
      this.scene.add(crate);
      this.glbCrates.push(crate);
    }
  }

  private makeRig(isPlayer: boolean, index: number): CharacterRig {
    if (this.glbAsset) {
      return createGlbSoldierRig(
        this.glbAsset,
        this.textures,
        isPlayer,
        index,
        this.textures.contactShadowMap,
        isPlayer ? this.outfit : 'commando',
      );
    }
    return createProceduralSoldierRig(
      this.textures,
      isPlayer,
      index,
      this.textures.contactShadowMap,
      isPlayer ? this.outfit : 'commando',
    );
  }

  private spawnVehicles(): void {
    for (const v of this.vehicles) {
      this.scene.remove(v.rig.root);
      this.world.physicsWorld.removeBody(v.body);
    }
    this.vehicles = [];
    this.activeVehicle = null;
    this.nearbyVehicle = null;

    this.world.vehicleSpawns.forEach((sp, idx) => {
      const rig = buildVehicleRig(sp.kind, sp.kind === 'truck' ? this.glbTruckAsset : undefined);
      const y = groundHeightAt(sp.x, sp.z);
      rig.root.position.set(sp.x, y, sp.z);
      rig.root.rotation.y = sp.yaw;
      this.scene.add(rig.root);

      const isThar = sp.kind === 'thar';
      const isTruck = sp.kind === 'truck';
      const halfW = isTruck ? 1.45 : isThar ? 1.1 : 0.78;
      const halfL = isTruck ? 2.5 : isThar ? 2.1 : 1.35;
      const body = new CANNON.Body({
        type: CANNON.Body.KINEMATIC,
        shape: new CANNON.Box(new CANNON.Vec3(halfW, 0.9, halfL)),
        position: new CANNON.Vec3(sp.x, y + 0.9, sp.z),
      });
      body.quaternion.setFromEuler(0, sp.yaw, 0);
      this.world.physicsWorld.addBody(body);

      this.vehicles.push({
        id: idx + 1,
        kind: sp.kind,
        rig,
        body,
        x: sp.x,
        y,
        z: sp.z,
        yaw: sp.yaw,
        speed: 0,
        maxSpeed: isTruck ? 21 : isThar ? 24 : 18,
        accel: isTruck ? 12 : isThar ? 18 : 15,
        turnRate: isTruck ? 1.75 : isThar ? 2.15 : 2.65,
        halfW,
        halfL,
      });
    });
  }

  private spawnBots(): void {
    for (const b of this.bots) {
      this.scene.remove(b.rig.root);
    }
    this.bots = [];
    this.activeAttackers.clear();

    const spawnRing = [
      [-12, -28], [13, -27], [-32, -10], [38, -12],
      [-28, 12], [32, 16], [-10, 38], [14, 37],
      [-46, -24], [46, -22], [-40, 32], [40, 28],
      [-52, 6], [52, 6], [0, -48],
    ];

    const count = this.mode === 'tdm' ? 4 : TOTAL_BOTS;
    for (let i = 0; i < count; i++) {
      const [sx, sz] = spawnRing[i % spawnRing.length];
      const sy = groundHeightAt(sx, sz);
      const rig = this.makeRig(false, i);
      rig.root.position.set(sx, sy, sz);
      const yaw = Math.atan2(-sx, -sz);
      rig.root.rotation.y = yaw;
      this.scene.add(rig.root);

      const driftAng = i * 2.39996;
      const driftSpd = 6.5 + (i % 4) * 2.2;
      this.bots.push({
        id: i + 1,
        name: DESHI_BOT_NAMES[i % DESHI_BOT_NAMES.length],
        role: getBotRoleForIndex(i),
        rig,
        x: sx,
        y: sy,
        z: sz,
        yaw,
        hp: 100,
        maxHp: 100,
        alive: true,
        koTimer: 0,
        flashTimer: 0,
        muzzleTimer: 0,
        fireCooldown: 0.8 + Math.random() * 1.4,
        waypointX: sx * 0.55,
        waypointZ: sz * 0.55,
        strafeDir: i % 2 === 0 ? 1 : -1,
        stateTimer: 1.5 + Math.random() * 2.5,
        firingNow: false,
        hitRadius: 0.62,
        inPlane: this.mode === 'classic',
        seatIndex: i + 1,
        jumpProgress: 0.08 + (i / count) * 0.78,
        parachuting: false,
        driftX: Math.cos(driftAng) * driftSpd,
        driftZ: Math.sin(driftAng) * driftSpd,
        alertTimer: 0,
        lastSeenX: sx,
        lastSeenZ: sz,
        reactionTimer: 0,
        noiseHeardTimer: 0,
      });
    }
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase === 'title') {
      this.lobbyCamp.group.visible = true;
      this.world.group.visible = false;
      this.cargoPlane.group.visible = false;
      this.planeActive = false;
      this.audio.stopPlaneEngine();
      this.playerRig.root.position.set(0, 0.16, 12);
      this.playerRig.root.rotation.set(0, this.lobbyYaw, 0);
      this.playerRig.root.visible = true;
      this.playerRig.setActiveWeapon(this.primaryWeapon);
      this.activeVehicle = null;
      for (const b of this.bots) b.rig.root.visible = false;
      for (const v of this.vehicles) v.rig.root.visible = false;
    } else {
      this.lobbyCamp.group.visible = false;
      this.world.group.visible = true;
      for (const v of this.vehicles) v.rig.root.visible = true;
    }
    if (phase === 'paused') {
      this.audio.setPlaneEngineVolume(0);
    }
    if (phase !== 'playing') {
      document.exitPointerLock?.();
      this.keys.clear();
      this.fireHeld = false;
      this.touchFireHeld = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.draggingLook = false;
      this.vehThrottle = 0;
      this.vehSteer = 0;
      this.vehBrake = false;
    }
    this.pushHudSnapshot();
  }

  public startMatch(): void {
    this.audio.unlock();
    this.audio.stopDholBeat();
    this.activeEmote = null;
    this.emoteTimer = 0;

    // Auto-attempt landscape fullscreen safely on mobile/web user gesture
    try {
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
      if (!document.fullscreenElement && (el.requestFullscreen || el.webkitRequestFullscreen)) {
        const req = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.();
        if (req && typeof req.then === 'function') {
          req
            .then(() => {
              const scr = screen as Screen & { orientation?: { lock?: (o: string) => Promise<void> } };
              scr.orientation?.lock?.('landscape')?.catch(() => {});
            })
            .catch(() => {});
        }
      }
    } catch {
      // ignore if unsupported
    }

    this.clearGrenades();
    this.px = 0;
    this.pz = 22;
    this.py = this.mode === 'classic' ? this.planeY : 0;
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.playerYaw = Math.PI;
    this.playerPitch = -0.18;
    this.cabinLookYaw = 0;
    this.cabinLookPitch = -0.08;
    this.playerHp = this.maxHp;
    this.damageGhostHp = this.maxHp;
    this.boost = 0;
    this.grounded = this.mode === 'tdm';
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.crouching = false;
    this.prone = false;
    this.peek = 0;
    this.landingTimer = 0;
    this.grenades = 3;
    this.switchTimer = 0;
    this.throwTimer = 0;
    this.pendingThrow = false;
    this.vaultTimer = 0;
    this.healTimer = 0;
    this.hitFlinch = 0;
    this.deathTimer = 0;
    this.sprinting = false;
    this.sprintLock = false;
    this.scope = 0;
    this.weapon = createInitialWeaponState();
    // Apply chosen Lobby Primary Weapon to Slot 0!
    const pSpec = WEAPON_SPECS[this.primaryWeapon];
    this.weapon.slots[0] = {
      id: this.primaryWeapon,
      magAmmo: pSpec.magSize,
      reserveAmmo: pSpec.magSize * 5,
    };
    this.armor = createInitialArmor();
    this.heals = { medkit: 1, bandage: 2, energy: 1 };
    this.zone = createInitialZone();
    this.kills = 0;
    this.damageDealt = 0;
    this.headshots = 0;
    this.survivalTime = 0;
    this.hitMarker = 'none';
    this.hitMarkerTimer = 0;
    this.hitAngleRad = null;
    this.hitDirectionTimer = 0;
    this.damageFlash = 0;
    this.killFeed = [];
    this.endSnapshot = null;
    this.cameraTrauma = 0;
    this.hitstopTimer = 0;
    this.dropGraceTimer = this.mode === 'classic' ? 4.5 : 3.5;
    this.playerFireNoiseTimer = 0;

    this.playerRig.applyOutfit(this.outfit);
    this.playerRig.applyArmor(this.armor);
    this.playerRig.applyEmotePose(null, 0.016);
    this.playerRig.setActiveWeapon(this.getActiveWeaponId());
    this.playerRig.root.visible = true;

    for (const item of this.world.lootItems) {
      item.collected = false;
      item.respawnTimer = 0;
    }
    this.world.lootMeshes.forEach((m) => (m.visible = true));

    this.spawnVehicles();
    this.spawnBots();

    if (this.mode === 'classic') {
      // Phase 1: Start seated inside the Deshi Military Cargo Plane Interior Lobby!
      this.planeActive = true;
      this.planeProgress = 0.02;
      this.planeCabinTimer = 3.2;
      this.planeRampOpen = 0;
      this.planeYaw = Math.atan2(this.planeEndX - this.planeStartX, this.planeEndZ - this.planeStartZ);
      this.parachutePhase = 'plane_interior';
      this.cabinLookYaw = 0;
      this.cabinLookPitch = -0.06;
      this.cargoPlane.group.visible = true;
      this.cargoPlane.setJumpLight(false);
      this.cargoPlane.setRampOpen(0);
      this.syncPlanePosition();
      this.updatePlaneFlight(0.016);
      const cabinFwdX = Math.sin(this.planeYaw) * 3.6;
      const cabinFwdZ = Math.cos(this.planeYaw) * 3.6;
      this.camPosCurrent.set(
        this.cargoPlane.group.position.x + cabinFwdX,
        this.cargoPlane.group.position.y + 1.85,
        this.cargoPlane.group.position.z + cabinFwdZ,
      );
      this.camLookCurrent.set(
        this.cargoPlane.group.position.x - Math.sin(this.planeYaw) * 7,
        this.cargoPlane.group.position.y + 1.25,
        this.cargoPlane.group.position.z - Math.cos(this.planeYaw) * 7,
      );
      this.audio.startPlaneEngine();
      this.audio.setPlaneEngineVolume(0.95);
      this.noticeText = 'Deshi Cargo Plane Taiyar! Seat Belt Baandho!';
      this.noticeTimer = 3.2;
      this.speakQuickChat('Chalo! Plane se koodne ke liye taiyar ho jao!');
    } else {
      // TDM 4v4 fast arena match right in Deshi village!
      this.planeActive = false;
      this.cargoPlane.group.visible = false;
      this.parachutePhase = 'none';
      this.px = 0;
      this.pz = 22;
      this.py = groundHeightAt(0, 22);
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.noticeText = 'TDM 4v4 Shuru! Sabse Pehle 4 Bots Harao!';
      this.noticeTimer = 2.8;
      this.speakQuickChat('Chalo maidan me!');
    }

    this.setPhase('playing');
    this.syncDomTelemetry();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  public togglePause(): void {
    if (this.phase === 'playing') this.setPhase('paused');
    else if (this.phase === 'paused') this.setPhase('playing');
  }

  public returnToTitle(): void {
    this.scope = 0;
    this.prone = false;
    this.peek = 0;
    this.parachutePhase = 'none';
    this.deathTimer = 0;
    this.activeVehicle = null;
    this.clearGrenades();
    this.audio.stopDholBeat();
    this.activeEmote = null;
    this.playerRig.parachuteGroup.visible = false;
    this.playerRig.root.visible = true;
    this.setPhase('title');
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.pushHudSnapshot();
  }

  public toggleFullscreen(): void {
    try {
      const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> };
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
      if (!document.fullscreenElement) {
        const req = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.();
        req
          ?.then(() => {
            const scr = screen as Screen & { orientation?: { lock?: (o: string) => Promise<void> } };
            scr.orientation?.lock?.('landscape')?.catch(() => {});
          })
          .catch(() => {});
      } else {
        if (document.exitFullscreen) void document.exitFullscreen().catch(() => {});
        else void doc.webkitExitFullscreen?.().catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  public setOutfit(outfitId: OutfitId): void {
    this.audio.unlock();
    this.outfit = outfitId;
    this.playerRig.applyOutfit(outfitId);
    const spec = getOutfitSpec(outfitId);
    this.noticeText = `${spec.name} Pehn Liya!`;
    this.noticeTimer = 2.0;
    this.audio.playPickup();
    this.pushHudSnapshot();
  }

  public setPrimaryWeapon(weaponId: WeaponId): void {
    this.primaryWeapon = weaponId;
    const spec = WEAPON_SPECS[weaponId];
    this.weapon.slots[0] = { id: weaponId, magAmmo: spec.magSize, reserveAmmo: spec.magSize * 5 };
    this.playerRig.setActiveWeapon(weaponId);
    this.audio.unlock();
    this.audio.playScopeToggle();
    this.pushHudSnapshot();
  }

  public setMode(mode: GameModeId): void {
    this.mode = mode;
    this.pushHudSnapshot();
  }

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.audio.applySettings(next.masterVolume, next.sfxVolume, next.hindiVoice);
    if (!this.isSoftwareGl) {
      const targetPr =
        next.quality === 'smooth'
          ? 1
          : next.quality === 'hd'
            ? Math.min(window.devicePixelRatio || 1, 1.5)
            : Math.min(window.devicePixelRatio || 1, 2);
      this.renderer.setPixelRatio(targetPr);
      this.renderer.shadowMap.enabled = next.quality !== 'smooth';
      this.renderer.toneMappingExposure = next.quality === 'ultra' ? 0.98 : next.quality === 'hd' ? 0.92 : 1.0;
    }
    this.pushHudSnapshot();
  }

  public jumpFromPlane(): void {
    if (this.phase !== 'playing' || (this.parachutePhase !== 'plane_flying' && this.parachutePhase !== 'plane_interior')) {
      return;
    }
    this.audio.unlock();
    this.cargoPlane.setRampOpen(1);
    this.cargoPlane.setJumpLight(true);
    // Drop player cleanly out of the open rear cargo ramp!
    const backX = -Math.sin(this.planeYaw) * 11.5;
    const backZ = -Math.cos(this.planeYaw) * 11.5;
    this.px = Math.max(-72, Math.min(72, this.cargoPlane.group.position.x + backX));
    this.pz = Math.max(-72, Math.min(72, this.cargoPlane.group.position.z + backZ));
    this.py = this.planeY - 1.5;
    this.playerYaw = this.planeYaw;
    this.playerPitch = -0.32;
    this.parachutePhase = 'freefall';
    this.grounded = false;
    this.playerRig.root.visible = true;
    this.audio.setPlaneEngineVolume(0.32);
    this.audio.playFootstep(true);
    this.noticeText = 'Freefall Shuru! 120m Par Tiranga Chute Khulega!';
    this.noticeTimer = 2.6;
    this.speakQuickChat('Kood gaye! Neeche utro!');
    this.pushHudSnapshot();
  }

  public openParachute(): void {
    if (this.phase !== 'playing' || this.parachutePhase !== 'freefall') return;
    this.audio.unlock();
    this.parachutePhase = 'parachute';
    this.audio.playParachuteOpen();
    this.audio.setPlaneEngineVolume(0.1);
    this.noticeText = 'Tiranga Parachute Khul Gaya!';
    this.noticeTimer = 2.6;
    this.pushHudSnapshot();
  }

  private getPlaneSeatedCount(): number {
    if (!this.planeActive) return 0;
    let count = this.parachutePhase === 'plane_interior' || this.parachutePhase === 'plane_flying' ? 1 : 0;
    for (const b of this.bots) {
      if (b.alive && b.inPlane) count++;
    }
    return count;
  }

  private syncPlanePosition(): void {
    const t = Math.max(0, Math.min(1, this.planeProgress));
    const px = this.planeStartX + (this.planeEndX - this.planeStartX) * t;
    const pz = this.planeStartZ + (this.planeEndZ - this.planeStartZ) * t;
    this.cargoPlane.group.position.set(px, this.planeY + Math.sin(this.elapsedTime * 1.9) * 0.45, pz);
    this.cargoPlane.group.rotation.set(
      Math.sin(this.elapsedTime * 1.6) * 0.014,
      this.planeYaw,
      Math.cos(this.elapsedTime * 1.3) * 0.018,
    );
  }

  private updatePlaneFlight(dt: number): void {
    if (!this.planeActive) return;
    this.cargoPlane.update(this.elapsedTime, dt);
    this.planeProgress += dt * 0.042;
    this.syncPlanePosition();

    // Seat bots inside the plane & periodically drop them out the rear cargo ramp!
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive) continue;
      if (bot.inPlane) {
        const seat = this.cargoPlane.seats[bot.seatIndex % this.cargoPlane.seats.length];
        _v1.set(seat.localX, seat.localY, seat.localZ).applyMatrix4(this.cargoPlane.group.matrixWorld);
        bot.rig.root.visible = true;
        bot.rig.root.position.copy(_v1);
        bot.rig.root.rotation.set(0, this.planeYaw + seat.facingYaw, 0);
        bot.rig.applyActionOverlay(
          {
            parachute: 'plane_flying',
            prone: false,
            proneCrawlSpeed: 0,
            peek: 0,
            driving: false,
            steer: 0,
            reloading: false,
            reloadProgress: 0,
            switchTimer: 0,
            throwTimer: 0,
            vaultTimer: 0,
            healTimer: 0,
            hitFlinch: 0,
            deadProgress: 0,
            ads: false,
          },
          dt,
        );
        if (this.parachutePhase !== 'plane_interior' && this.planeProgress >= bot.jumpProgress) {
          bot.inPlane = false;
          bot.parachuting = true;
          bot.x = Math.max(-68, Math.min(68, this.cargoPlane.group.position.x + (Math.random() - 0.5) * 18));
          bot.z = Math.max(-68, Math.min(68, this.cargoPlane.group.position.z + (Math.random() - 0.5) * 18));
          bot.y = this.planeY - 2;
        }
      } else if (bot.parachuting) {
        bot.y -= 13.5 * dt;
        bot.x = Math.max(-68, Math.min(68, bot.x + bot.driftX * dt));
        bot.z = Math.max(-68, Math.min(68, bot.z + bot.driftZ * dt));
        const gy = groundHeightAt(bot.x, bot.z);
        bot.rig.root.position.set(bot.x, Math.max(gy, bot.y), bot.z);
        bot.rig.applyActionOverlay(
          {
            parachute: bot.y - gy < 28 ? 'parachute' : 'freefall',
            prone: false,
            proneCrawlSpeed: 0,
            peek: 0,
            driving: false,
            steer: 0,
            reloading: false,
            reloadProgress: 0,
            switchTimer: 0,
            throwTimer: 0,
            vaultTimer: 0,
            healTimer: 0,
            hitFlinch: 0,
            deadProgress: 0,
            ads: false,
          },
          dt,
        );
        if (bot.y <= gy) {
          bot.y = gy;
          bot.parachuting = false;
          bot.rig.parachuteGroup.visible = false;
          bot.rig.applyActionOverlay(
            {
              parachute: 'none',
              prone: false,
              proneCrawlSpeed: 0,
              peek: 0,
              driving: false,
              steer: 0,
              reloading: false,
              reloadProgress: 0,
              switchTimer: 0,
              throwTimer: 0,
              vaultTimer: 0,
              healTimer: 0,
              hitFlinch: 0,
              deadProgress: 0,
              ads: false,
            },
            dt,
          );
        }
      }
    }

    if (this.planeProgress >= 1.0) {
      if (this.parachutePhase === 'plane_interior' || this.parachutePhase === 'plane_flying') {
        this.jumpFromPlane();
      }
      if (this.planeProgress >= 1.18) {
        this.planeActive = false;
        this.cargoPlane.group.visible = false;
        this.audio.stopPlaneEngine();
      }
    }
  }

  public rotateLobbyCharacter(deltaRad: number): void {
    this.lobbyYaw += deltaRad;
    if (this.phase === 'title') {
      this.playerRig.root.rotation.y = this.lobbyYaw;
    }
  }

  public triggerEmote(emoteId: EmoteId): void {
    this.audio.unlock();
    if (this.activeVehicle) {
      this.noticeText = 'Gaadi se utar kar dance karo!';
      this.noticeTimer = 1.6;
      this.pushHudSnapshot();
      return;
    }
    const spec = EMOTE_PACK.find((e) => e.id === emoteId);
    if (!spec) return;
    this.activeEmote = emoteId;
    this.emoteTimer = spec.duration;
    this.scope = 0;
    this.playerRig.root.visible = true;
    this.audio.playDholBeat(spec.duration);
    this.noticeText = `${spec.name}!`;
    this.noticeTimer = 2.0;
    this.pushHudSnapshot();
  }

  public switchWeaponSlot(slotIndex: 0 | 1): void {
    if (this.phase !== 'playing' || this.weapon.activeSlot === slotIndex) return;
    this.audio.unlock();
    this.weapon.activeSlot = slotIndex;
    this.weapon.reloading = false;
    this.weapon.reloadTimer = 0;
    const id = this.getActiveWeaponId();
    const spec = WEAPON_SPECS[id];
    if (this.scope > spec.maxScope) {
      this.scope = 0;
      this.playerRig.root.visible = !this.activeVehicle;
    }
    this.playerRig.setActiveWeapon(id);
    this.switchTimer = 0.38;
    this.audio.playScopeToggle();
    this.noticeText = `${spec.name} Nikali!`;
    this.noticeTimer = 1.4;
    this.pushHudSnapshot();
  }

  public useHealItem(kind?: HealItemId): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    let chosen: HealItemId | null = kind ?? null;
    if (!chosen) {
      if (this.playerHp < 70 && this.heals.medkit > 0) chosen = 'medkit';
      else if (this.playerHp < 100 && this.heals.bandage > 0) chosen = 'bandage';
      else if (this.heals.energy > 0) chosen = 'energy';
      else if (this.heals.medkit > 0) chosen = 'medkit';
    }
    if (!chosen || this.heals[chosen] <= 0) {
      this.noticeText = 'Koi Dawai / Drink Nahi Hai!';
      this.noticeTimer = 1.5;
      this.pushHudSnapshot();
      return;
    }
    if ((chosen === 'medkit' || chosen === 'bandage') && this.playerHp >= this.maxHp) {
      this.noticeText = 'HP Pehle Se Full Hai!';
      this.noticeTimer = 1.3;
      this.pushHudSnapshot();
      return;
    }
    this.heals[chosen] -= 1;
    const res = applyHealItem(chosen, this.playerHp, this.maxHp, this.boost);
    this.playerHp = res.hp;
    this.boost = res.boost;
    this.healTimer = 1.6;
    this.audio.playPickup();
    this.noticeText =
      chosen === 'medkit'
        ? 'Medkit Laga Li! +65 HP'
        : chosen === 'bandage'
          ? 'Bandage Lagai! +25 HP'
          : 'Energy Drink Pi Li! Boost +45';
    this.noticeTimer = 2.0;
    this.pushHudSnapshot();
  }

  public enterExitVehicle(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (this.activeVehicle) {
      // Exit beside vehicle cleanly
      const v = this.activeVehicle;
      const sideX = Math.cos(v.yaw) * (v.halfW + 1.15);
      const sideZ = -Math.sin(v.yaw) * (v.halfW + 1.15);
      this.px = v.x + sideX;
      this.pz = v.z + sideZ;
      this.py = groundHeightAt(this.px, this.pz);
      this.activeVehicle = null;
      this.vehThrottle = 0;
      this.vehSteer = 0;
      this.vehBrake = false;
      this.playerRig.root.visible = this.scope === 0;
      this.noticeText = 'Gaadi Se Utar Gaye';
      this.noticeTimer = 1.4;
      this.pushHudSnapshot();
      return;
    }
    if (this.nearbyVehicle && this.parachutePhase === 'none') {
      this.activeVehicle = this.nearbyVehicle;
      this.scope = 0;
      this.peek = 0;
      this.prone = false;
      this.crouching = false;
      this.activeEmote = null;
      this.audio.stopDholBeat();
      // Keep visible seated driver inside open-top Thar & Auto-Rickshaw!
      this.playerRig.root.visible = this.activeVehicle.kind !== 'truck';
      this.audio.playVehicleHorn();
      this.noticeText =
        this.activeVehicle.kind === 'thar'
          ? 'Deshi Thar Start! Full Race!'
          : this.activeVehicle.kind === 'truck'
            ? 'Deshi Truck Start! Full Horn Baja!'
            : 'Auto-Rickshaw Start! Meter Chalu!';
      this.noticeTimer = 2.0;
      this.pushHudSnapshot();
    }
  }

  public setVehicleControls(ctrl: { throttle?: number; steer?: number; brake?: boolean }): void {
    if (ctrl.throttle !== undefined) this.vehThrottle = ctrl.throttle;
    if (ctrl.steer !== undefined) this.vehSteer = ctrl.steer;
    if (ctrl.brake !== undefined) this.vehBrake = ctrl.brake;
  }

  public triggerHorn(): void {
    this.audio.unlock();
    this.audio.playVehicleHorn();
  }

  public speakQuickChat(line: string): void {
    this.audio.unlock();
    this.audio.speakLine(line);
    this.voiceCaption = line;
    this.voiceCaptionTimer = 2.8;
    this.pushHudSnapshot();
  }

  public triggerReload(): void {
    if (this.phase !== 'playing' || this.activeVehicle) return;
    this.audio.unlock();
    if (tryStartReload(this.weapon)) {
      this.audio.playReloadSequence();
      const name = WEAPON_SPECS[this.getActiveWeaponId()].name;
      this.noticeText = `${name} Reload Ho Rahi Hai...`;
      this.noticeTimer = 1.6;
      this.pushHudSnapshot();
    }
  }

  public cycleScope(): void {
    if (this.phase !== 'playing' || this.activeVehicle || this.parachutePhase !== 'none') return;
    this.audio.unlock();
    const spec = WEAPON_SPECS[this.getActiveWeaponId()];
    this.scope = cycleScopeMode(this.scope, spec.maxScope);
    if (this.scope === 0) this.peek = 0;
    this.audio.playScopeToggle();
    this.playerRig.root.visible = this.scope === 0;
    this.pushHudSnapshot();
  }

  public toggleCrouch(): void {
    if (this.phase !== 'playing' || this.activeVehicle || this.parachutePhase !== 'none') return;
    this.crouching = !this.crouching;
    if (this.crouching) {
      this.prone = false;
      this.sprinting = false;
      this.sprintLock = false;
    }
    this.pushHudSnapshot();
  }

  public toggleProne(): void {
    if (this.phase !== 'playing' || this.activeVehicle || this.parachutePhase !== 'none' || this.deathTimer > 0) return;
    this.prone = !this.prone;
    if (this.prone) {
      this.crouching = false;
      this.sprinting = false;
      this.sprintLock = false;
      this.activeEmote = null;
      this.audio.stopDholBeat();
      this.noticeText = 'Zameen Par Let Gaye (Prone)';
      this.noticeTimer = 1.2;
    } else {
      this.noticeText = 'Khade Ho Gaye';
      this.noticeTimer = 1.0;
    }
    this.pushHudSnapshot();
  }

  public setPeek(dir: PeekDir): void {
    if (this.phase !== 'playing' || this.activeVehicle || this.parachutePhase !== 'none') return;
    this.peek = dir;
    this.pushHudSnapshot();
  }

  public throwGrenade(): void {
    if (
      this.phase !== 'playing' ||
      this.activeVehicle ||
      this.parachutePhase !== 'none' ||
      this.deathTimer > 0 ||
      this.grenades <= 0 ||
      this.throwTimer > 0
    ) {
      return;
    }
    this.audio.unlock();
    this.grenades -= 1;
    this.throwTimer = 0.52;
    this.pendingThrow = true;
    this.scope = 0;
    this.peek = 0;
    this.healTimer = 0;
    this.activeEmote = null;
    this.audio.stopDholBeat();
    this.playerRig.root.visible = true;
    this.audio.playGrenadePin();
    this.playerFireNoiseTimer = 2.6;
    this.noticeText = `Bam Fek Rahe Hain! (${this.grenades} bache)`;
    this.noticeTimer = 1.4;
    this.pushHudSnapshot();
  }

  private clearGrenades(): void {
    for (const g of this.activeGrenades) {
      this.scene.remove(g.mesh);
    }
    this.activeGrenades = [];
  }

  private spawnGrenadeProjectile(): void {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b4d2b, roughness: 0.55, metalness: 0.35 }),
    );
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.06, 0.09, 8),
      new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.7, roughness: 0.3 }),
    );
    cap.position.y = 0.14;
    const blinkMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), blinkMat);
    led.position.set(0, 0.19, 0);
    group.add(body, cap, led);

    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    const sx = this.px + sinY * 0.55;
    const sy = this.py + (this.prone ? 0.6 : this.crouching ? 1.15 : 1.52);
    const sz = this.pz + cosY * 0.55;
    group.position.set(sx, sy, sz);
    this.scene.add(group);

    const pitch = Math.max(-0.3, Math.min(0.65, this.playerPitch + 0.15));
    const speed = 17.5;
    this.activeGrenades.push({
      mesh: group,
      blinkMat,
      x: sx,
      y: sy,
      z: sz,
      vx: sinY * Math.cos(pitch) * speed,
      vy: Math.sin(pitch) * speed + 6.0,
      vz: cosY * Math.cos(pitch) * speed,
      fuse: 3.0,
    });
  }

  private updateGrenades(dt: number): void {
    for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
      const g = this.activeGrenades[i];
      g.fuse -= dt;
      g.vy -= 22 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      const gy = groundHeightAt(g.x, g.z) + 0.14;
      if (g.y < gy) {
        g.y = gy;
        g.vy = -g.vy * 0.42;
        g.vx *= 0.72;
        g.vz *= 0.72;
      }
      g.mesh.position.set(g.x, g.y, g.z);
      g.mesh.rotation.x += dt * 7;
      g.mesh.rotation.z += dt * 5;
      const blinkRate = g.fuse < 1 ? 26 : 10;
      g.blinkMat.color.setHex(Math.sin(this.elapsedTime * blinkRate) > 0 ? 0xff2b2b : 0x3b0a0a);

      if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        this.activeGrenades.splice(i, 1);
        this.audio.playExplosion();
        this.spawnParticles(g.x, g.y + 0.3, g.z, 28, 0xff7722, 9.5, 0.28);
        this.spawnParticles(g.x, g.y + 0.5, g.z, 18, 0xfef08a, 6.2, 0.22);
        this.cameraTrauma = Math.min(0.88, this.cameraTrauma + 0.72);
        this.noticeText = 'Dhamaka! Bam Phat Gaya!';
        this.noticeTimer = 1.6;

        for (const bot of this.bots) {
          if (!bot.alive) continue;
          const dist = Math.hypot(bot.x - g.x, bot.z - g.z);
          if (dist < 8.5) {
            const dmg = Math.round(115 * (1 - dist / 8.5));
            bot.hp -= dmg;
            this.damageDealt += dmg;
            if (bot.hp <= 0) {
              bot.hp = 0;
              bot.alive = false;
              bot.koTimer = 0.55;
              this.activeAttackers.delete(bot.id);
              this.kills += 1;
              this.hitMarker = 'kill';
              this.hitMarkerTimer = 0.26;
              this.pushKillFeed(`Aapne ${bot.name} ko Bam se uda diya!`, true);
              this.speakQuickChat('Banda khatam!');
            }
          }
        }
        const playerDist = Math.hypot(this.px - g.x, this.pz - g.z);
        if (playerDist < 7.2 && this.deathTimer <= 0) {
          const selfDmg = Math.round(52 * (1 - playerDist / 7.2));
          if (selfDmg > 2) this.damagePlayer(selfDmg, 'Apna Bam', false);
        }
        this.checkMatchEnd();
      }
    }
  }

  public toggleSprintLock(): void {
    if (this.phase !== 'playing' || this.activeVehicle || this.parachutePhase !== 'none') return;
    this.sprintLock = !this.sprintLock;
    if (this.sprintLock) {
      this.crouching = false;
      this.prone = false;
    }
    this.pushHudSnapshot();
  }

  private findVaultDestination(): THREE.Vector3 | null {
    if (
      this.phase !== 'playing' ||
      this.activeVehicle ||
      this.parachutePhase !== 'none' ||
      this.deathTimer > 0 ||
      this.prone ||
      !this.grounded ||
      this.vaultTimer > 0
    ) {
      return null;
    }
    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    const probeX = this.px + sinY * 1.15;
    const probeZ = this.pz + cosY * 1.15;
    for (let i = 0; i < this.world.colliders.length; i++) {
      const c = this.world.colliders[i];
      const height = c.maxY - this.py;
      if (height > 0.55 && height <= 1.72 && !c.isWalkableSurface) {
        const closestX = Math.max(c.minX, Math.min(probeX, c.maxX));
        const closestZ = Math.max(c.minZ, Math.min(probeZ, c.maxZ));
        if (Math.hypot(probeX - closestX, probeZ - closestZ) < 0.72) {
          const destX = this.px + sinY * 2.5;
          const destZ = this.pz + cosY * 2.5;
          return new THREE.Vector3(destX, Math.max(groundHeightAt(destX, destZ), this.py), destZ);
        }
      }
    }
    return null;
  }

  public triggerJump(): void {
    if (this.phase !== 'playing' || this.activeVehicle || this.parachutePhase !== 'none' || this.deathTimer > 0) return;
    if (this.prone) {
      this.prone = false;
      this.pushHudSnapshot();
      return;
    }
    // Check for low brick wall in front to trigger smooth BGMI Vault dive!
    const dest = this.findVaultDestination();
    if (dest) {
      this.vaultTimer = 0.48;
      _vaultStart.set(this.px, this.py, this.pz);
      _vaultEnd.copy(dest);
      this.crouching = false;
      this.audio.playFootstep(true);
      this.noticeText = 'Deewar Par Chhalang (Vault)!';
      this.noticeTimer = 1.1;
      return;
    }
    this.jumpBufferTimer = 0.14;
  }

  public setTouchJoystick(nx: number, ny: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, nx));
    this.touchMoveY = Math.max(-1, Math.min(1, ny));
  }

  public setTouchSprint(active: boolean): void {
    this.touchSprint = active;
    if (active) this.crouching = false;
  }

  public setTouchFire(active: boolean): void {
    this.audio.unlock();
    this.touchFireHeld = active;
  }

  public rotateCameraDelta(dx: number, dy: number): void {
    if (this.phase !== 'playing' || this.activeVehicle) return;
    if (dx === 0 && dy === 0) return;
    const baseSens =
      this.scope === 8 ? 0.0009 : this.scope === 4 ? 0.0018 : this.scope === 2 ? 0.0028 : 0.0046;
    const sens = baseSens * (this.scope > 0 ? this.settings.scopeSensitivity : this.settings.camSensitivity);
    if (this.parachutePhase === 'plane_interior') {
      this.cabinLookYaw -= dx * sens * 1.4;
      this.cabinLookPitch = Math.max(-0.55, Math.min(0.45, this.cabinLookPitch - dy * sens * 1.1));
    } else {
      this.playerYaw -= dx * sens;
      this.playerPitch = Math.max(-0.92, Math.min(0.75, this.playerPitch - dy * sens));
    }
  }

  private pushKillFeed(text: string, isPlayerKill: boolean, isZone = false): void {
    this.killFeed.unshift({
      id: this.killFeedId++,
      text,
      isPlayerKill,
      isZone,
      createdAt: this.elapsedTime,
    });
    if (this.killFeed.length > 4) this.killFeed.length = 4;
  }

  private getAliveBotsCount(): number {
    let c = 0;
    for (let i = 0; i < this.bots.length; i++) {
      if (this.bots[i].alive) c++;
    }
    return c;
  }

  private syncDomTelemetry(): void {
    const slot = this.getActiveSlot();
    document.body.dataset.alive = String(this.getAliveBotsCount() + (this.playerHp > 0 ? 1 : 0));
    document.body.dataset.hp = String(Math.round(this.playerHp));
    document.body.dataset.kills = String(this.kills);
    document.body.dataset.ammo = `${slot.magAmmo}/${slot.reserveAmmo}`;
    document.body.dataset.scope = String(this.scope);
    document.body.dataset.zone = String(this.zone.phase + 1);
    document.body.dataset.weapon = slot.id;
    document.body.dataset.outfit = this.outfit;
    document.body.dataset.inVehicle = this.activeVehicle ? this.activeVehicle.kind : 'none';
  }

  private pushHudSnapshot(): void {
    const aliveBots = this.getAliveBotsCount();
    const out = this.parachutePhase === 'none' && isPointOutsideZone(this.px, this.pz, this.zone);
    const activeId = this.getActiveWeaponId();
    const spec = WEAPON_SPECS[activeId];
    this.syncDomTelemetry();
    this.callbacks.onHudUpdate({
      phase: this.phase,
      hp: Math.round(this.playerHp),
      maxHp: this.maxHp,
      damageGhostHp: Math.round(this.damageGhostHp),
      boost: Math.round(this.boost),
      alive: aliveBots + (this.playerHp > 0 ? 1 : 0),
      totalPlayers: TOTAL_PLAYERS,
      kills: this.kills,
      activeSlot: this.weapon.activeSlot,
      slots: [
        { ...this.weapon.slots[0] },
        { ...this.weapon.slots[1] },
      ],
      activeWeaponId: activeId,
      activeWeaponName: spec.name,
      reloading: this.weapon.reloading,
      reloadProgress: this.weapon.reloading
        ? 1 - Math.max(0, this.weapon.reloadTimer / this.weapon.reloadDuration)
        : 0,
      scope: this.scope,
      maxScope: spec.maxScope,
      crouching: this.crouching,
      prone: this.prone,
      peek: this.peek,
      parachutePhase: this.parachutePhase,
      altitude:
        this.parachutePhase === 'plane_interior' || this.parachutePhase === 'plane_flying'
          ? 400
          : Math.max(0, Math.round((this.py - groundHeightAt(this.px, this.pz)) * (400 / this.planeY))),
      planeSeated: this.getPlaneSeatedCount(),
      planeCabinTimer: Math.max(0, Math.round(this.planeCabinTimer * 10) / 10),
      canOpenParachute: this.parachutePhase === 'freefall',
      mode: this.mode,
      grenades: this.grenades,
      healing: this.healTimer > 0,
      sprinting: this.sprinting,
      sprintLock: this.sprintLock,
      muted: this.audio.isMuted(),
      isFullscreen: this.isFullscreen,
      outfit: this.outfit,
      activeEmote: this.activeEmote,
      armor: { ...this.armor },
      heals: { ...this.heals },
      inVehicle: this.activeVehicle ? this.activeVehicle.kind : null,
      vehicleSpeed: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0,
      nearbyVehicle: !this.activeVehicle && this.nearbyVehicle ? this.nearbyVehicle.kind : null,
      outsideZone: out,
      zonePhase: this.zone.phase + 1,
      zoneShrinking: this.zone.shrinking,
      zoneTimer: Math.max(0, Math.ceil(this.zone.timer)),
      zoneDistance: Math.round(distanceToSafeZone(this.px, this.pz, this.zone)),
      hitMarker: this.hitMarker,
      hitAngleRad: this.hitAngleRad,
      canVault: this.findVaultDestination() !== null,
      damageFlash: this.damageFlash,
      modelStatus: this.modelStatus,
      noticeText: this.noticeTimer > 0 ? this.noticeText : '',
      voiceCaption: this.voiceCaptionTimer > 0 ? this.voiceCaption : '',
      killFeed: [...this.killFeed],
      endSnapshot: this.endSnapshot,
    });
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    hex: number,
    speed: number,
    size = 0.14,
    upBias = 1.6,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = (Math.random() - 0.5) * speed;
      p.vy = Math.random() * speed * 0.7 + upBias;
      p.vz = (Math.random() - 0.5) * speed;
      p.life = 0.25 + Math.random() * 0.3;
      p.maxLife = p.life;
      p.size = size * (0.7 + Math.random() * 0.65);
      p.color.setHex(hex);
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3): void {
    const tr = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % MAX_TRACERS;
    const dist = start.distanceTo(end);
    if (dist < 0.5) return;
    tr.mesh.position.copy(start).lerp(end, 0.5);
    tr.mesh.lookAt(end);
    tr.mesh.scale.set(1, 1, Math.min(dist, 26));
    tr.mesh.visible = true;
    tr.life = 0.085;
  }

  private getSupportHeight(x: number, z: number, currentY: number): number {
    let best = groundHeightAt(x, z);
    const stairH = sampleStairHeight(x, z, this.world.stairRamps);
    if (stairH !== null && stairH <= currentY + 1.05 && stairH > best) best = stairH;
    const cols = this.world.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c.isWalkableSurface) continue;
      if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) {
        if (c.maxY <= currentY + 0.85 && c.maxY > best) best = c.maxY;
      }
    }
    return best;
  }

  private resolveHorizontalCollisions(x: number, y: number, z: number, radius: number): [number, number] {
    let nx = x;
    let nz = z;
    const d = Math.hypot(nx, nz);
    const maxR = WORLD_PLAY_RADIUS + 20;
    if (d > maxR) {
      const s = maxR / d;
      nx *= s;
      nz *= s;
    }
    const cols = this.world.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.maxY <= y + 0.55) continue;
      if (c.minY >= y + 1.72) continue;

      const closestX = Math.max(c.minX, Math.min(nx, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(nz, c.maxZ));
      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          nx += (dx / dist) * push;
          nz += (dz / dist) * push;
        } else {
          const penX = Math.min(Math.abs(nx - c.minX), Math.abs(c.maxX - nx));
          const penZ = Math.min(Math.abs(nz - c.minZ), Math.abs(c.maxZ - nz));
          if (penX < penZ) {
            nx = Math.abs(nx - c.minX) < Math.abs(c.maxX - nx) ? c.minX - radius : c.maxX + radius;
          } else {
            nz = Math.abs(nz - c.minZ) < Math.abs(c.maxZ - nz) ? c.minZ - radius : c.maxZ + radius;
          }
        }
      }
    }
    return [nx, nz];
  }

  private firePlayerWeapon(): void {
    if (this.activeVehicle || this.parachutePhase !== 'none' || this.throwTimer > 0 || this.deathTimer > 0) return;
    this.healTimer = 0;
    const w = this.weapon;
    const slot = this.getActiveSlot();
    const spec = WEAPON_SPECS[slot.id];
    if (w.reloading || w.fireCooldown > 0) return;
    if (slot.magAmmo <= 0) {
      this.triggerReload();
      return;
    }

    if (this.activeEmote) {
      this.activeEmote = null;
      this.audio.stopDholBeat();
    }

    slot.magAmmo -= 1;
    w.fireCooldown = spec.fireInterval;
    w.heat = Math.min(8, w.heat + (slot.id === 'awm' ? 2.4 : 1.15));

    const recoilScale = this.crouching ? 0.62 : this.scope > 0 ? 0.72 : 1.0;
    w.recoilPitch += (spec.recoilPitch + Math.random() * 0.007) * recoilScale;
    w.recoilYaw += (Math.random() - 0.5) * spec.recoilYaw * recoilScale;
    this.cameraTrauma = Math.min(0.7, this.cameraTrauma + (slot.id === 'awm' ? 0.28 : 0.14));
    this.playerMuzzleTimer = 0.055;
    this.playerRig.weapon.muzzleFlash.visible = true;
    this.playerRig.weapon.muzzleFlash.rotation.z = Math.random() * Math.PI;
    this.playerRig.weapon.group.position.z += -0.075;

    this.audio.playWeaponShot(slot.id, 0.96, false);
    this.playerFireNoiseTimer = 2.6;

    const moving = Math.hypot(this.pvx, this.pvz) > 0.6;
    const spread = computeSpreadRadians(slot.id, this.crouching, this.scope, moving, w.heat);
    this.playerRig.weapon.muzzlePoint.getWorldPosition(_v1);

    let anyKill = false;
    let anyHeadshot = false;
    let anyHit = false;

    for (let pellet = 0; pellet < spec.pellets; pellet++) {
      _rayOrigin.copy(this.camera.position);
      this.camera.getWorldDirection(_rayDir);
      // Gentle Aim Assist pull toward close-to-center live enemy when enabled in Settings
      if (this.settings.aimAssist && pellet === 0) {
        let bestDot = 0.992;
        let bestTarget: THREE.Vector3 | null = null;
        for (let bi = 0; bi < this.bots.length; bi++) {
          const b = this.bots[bi];
          if (!b.alive || b.inPlane) continue;
          _v3.set(b.x - _rayOrigin.x, b.y + 1.15 - _rayOrigin.y, b.z - _rayOrigin.z).normalize();
          const d = _v3.dot(_rayDir);
          if (d > bestDot) {
            bestDot = d;
            bestTarget = _v3.clone();
          }
        }
        if (bestTarget) _rayDir.lerp(bestTarget, 0.52).normalize();
      }
      _rayDir.x += (Math.random() - 0.5) * spread;
      _rayDir.y += (Math.random() - 0.5) * spread;
      _rayDir.z += (Math.random() - 0.5) * spread;
      _rayDir.normalize();

      _raycaster.set(_rayOrigin, _rayDir);
      _raycaster.near = 0.5;
      _raycaster.far = spec.range;
      const wallHits = _raycaster.intersectObjects(this.world.raycastObstacles, false);
      const maxDist = wallHits.length > 0 ? wallHits[0].distance : spec.range;
      const hitPoint = _v2.copy(_rayOrigin).addScaledVector(_rayDir, maxDist);

      let hitBot: BotActor | null = null;
      let isHeadshot = false;
      let bestT = maxDist;

      for (let i = 0; i < this.bots.length; i++) {
        const bot = this.bots[i];
        if (!bot.alive) continue;
        _v3.set(bot.x, bot.y + 1.54, bot.z);
        const tHead = raySphereIntersect(_rayOrigin, _rayDir, _v3, 0.31);
        if (tHead !== null && tHead > 1.0 && tHead < bestT) {
          bestT = tHead;
          hitBot = bot;
          isHeadshot = true;
          continue;
        }
        _v3.set(bot.x, bot.y + 1.08, bot.z);
        const tChest = raySphereIntersect(_rayOrigin, _rayDir, _v3, bot.hitRadius);
        if (tChest !== null && tChest > 1.0 && tChest < bestT) {
          bestT = tChest;
          hitBot = bot;
          isHeadshot = false;
          continue;
        }
        _v3.set(bot.x, bot.y + 0.52, bot.z);
        const tLegs = raySphereIntersect(_rayOrigin, _rayDir, _v3, bot.hitRadius * 0.9);
        if (tLegs !== null && tLegs > 1.0 && tLegs < bestT) {
          bestT = tLegs;
          hitBot = bot;
          isHeadshot = false;
        }
      }

      if (hitBot) {
        anyHit = true;
        if (isHeadshot) anyHeadshot = true;
        hitPoint.copy(_rayOrigin).addScaledVector(_rayDir, bestT);
        const dmg = calculateWeaponDamage(slot.id, bestT, isHeadshot);
        hitBot.hp -= dmg;
        hitBot.flashTimer = 0.08;
        hitBot.rig.setHitFlash(true);
        this.damageDealt += dmg;
        this.spawnParticles(hitPoint.x, hitPoint.y, hitPoint.z, isHeadshot ? 10 : 5, isHeadshot ? 0xff4500 : 0xdc2626, 4.8, 0.13);

        if (hitBot.hp <= 0) {
          hitBot.alive = false;
          hitBot.hp = 0;
          hitBot.koTimer = 0.5;
          this.activeAttackers.delete(hitBot.id);
          this.kills += 1;
          if (isHeadshot) this.headshots += 1;
          anyKill = true;
          this.pushKillFeed(
            isHeadshot
              ? `Aapne ${hitBot.name} ko Headshot mara (${spec.name})`
              : `Aapne ${hitBot.name} ko mara (${spec.name})`,
            true,
          );
          this.speakQuickChat('Banda khatam!');
          this.checkMatchEnd();
        } else if (isHeadshot) {
          this.headshots += 1;
        }
      } else if (wallHits.length > 0 && pellet === 0) {
        this.spawnParticles(hitPoint.x, hitPoint.y, hitPoint.z, 5, 0xc2a178, 3.6, 0.12);
      }

      if (pellet < 3) this.spawnTracer(_v1, hitPoint);
    }

    if (anyKill) {
      this.hitMarker = 'kill';
      this.hitMarkerTimer = 0.34;
      this.hitstopTimer = 0.04;
      this.audio.playHitMarker(true, true);
    } else if (anyHit) {
      this.hitMarker = anyHeadshot ? 'headshot' : 'hit';
      this.hitMarkerTimer = 0.18;
      this.audio.playHitMarker(anyHeadshot, false);
    }

    this.spawnParticles(_v1.x, _v1.y, _v1.z, 3, 0xffd166, 2.4, 0.09, 0.6);

    if (slot.magAmmo === 0 && slot.reserveAmmo > 0) {
      this.triggerReload();
    }
    this.pushHudSnapshot();
  }

  private damagePlayer(
    amount: number,
    sourceLabel = 'Dushman',
    isHeadshot = false,
    attackerX?: number,
    attackerZ?: number,
  ): void {
    if (this.phase !== 'playing' || this.playerHp <= 0 || this.parachutePhase === 'freefall' || this.parachutePhase === 'parachute') return;
    const { finalDamage, nextArmor } = applyArmorMitigation(amount, this.armor, isHeadshot);
    const lostVest = this.armor.vestLevel > 0 && nextArmor.vestLevel === 0;
    this.armor = nextArmor;
    if (lostVest) {
      this.playerRig.applyArmor(this.armor);
      this.noticeText = 'Bulletproof Vest Toot Gayi!';
      this.noticeTimer = 2.0;
    }

    this.playerHp = Math.max(0, this.playerHp - finalDamage);
    this.damageFlash = Math.min(0.85, this.damageFlash + 0.42);
    if (attackerX !== undefined && attackerZ !== undefined) {
      const dx = attackerX - this.px;
      const dz = attackerZ - this.pz;
      const fwdDot = dx * Math.sin(this.playerYaw) + dz * Math.cos(this.playerYaw);
      const rightDot = dx * -Math.cos(this.playerYaw) + dz * Math.sin(this.playerYaw);
      this.hitAngleRad = Math.atan2(rightDot, fwdDot);
      this.hitDirectionTimer = 1.4;
    }
    this.cameraTrauma = Math.min(0.75, this.cameraTrauma + 0.2);
    this.hitFlinch = 1.0;
    this.playerFlashTimer = 0.08;
    this.playerRig.setHitFlash(true);
    this.audio.playPlayerHurt();

    if (this.playerHp <= 0 && this.deathTimer <= 0) {
      this.scope = 0;
      this.peek = 0;
      this.activeEmote = null;
      this.playerRig.root.visible = true;
      this.deathTimer = 0.65;
      this.pushKillFeed(`${sourceLabel} ne aapko maar diya!`, false);
    }
    this.pushHudSnapshot();
  }

  private checkMatchEnd(): void {
    const res = evaluateMatchEnd({
      phase: this.phase,
      playerHp: this.playerHp,
      aliveBots: this.getAliveBotsCount(),
      kills: this.kills,
      damageDealt: this.damageDealt,
      headshots: this.headshots,
      survivalSeconds: this.survivalTime,
    });
    if (res.nextPhase === 'gameover' && res.snapshot) {
      this.endSnapshot = res.snapshot;
      this.audio.stopPlaneEngine();
      if (res.snapshot.won) {
        this.audio.playVictory();
        this.speakQuickChat('Balle Balle! Winner Winner Deshi Dinner!');
      } else {
        this.audio.playDefeat();
      }
      this.callbacks.onMatchFinished?.(res.snapshot);
      this.setPhase('gameover');
    }
  }

  private updateVehicleDriving(dt: number): void {
    const v = this.activeVehicle;
    if (!v) return;

    let throttle = this.vehThrottle;
    let steer = this.vehSteer;
    let brake = this.vehBrake;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle = 1;
    else if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle = -1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer = 1;
    else if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer = -1;
    if (this.keys.has('Space')) brake = true;

    if (brake) {
      v.speed *= Math.exp(-7 * dt);
    } else if (throttle !== 0) {
      v.speed += throttle * v.accel * dt;
    } else {
      v.speed *= Math.exp(-2.6 * dt);
    }
    v.speed = Math.max(-v.maxSpeed * 0.45, Math.min(v.maxSpeed, v.speed));

    if (Math.abs(v.speed) > 0.35 && steer !== 0) {
      const dirSign = v.speed >= 0 ? 1 : -1;
      v.yaw += steer * v.turnRate * dirSign * Math.min(1, Math.abs(v.speed) / 6) * dt;
    }

    const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
    const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
    const [rx, rz] = this.resolveHorizontalCollisions(nx, v.y, nz, v.halfW + 0.35);
    if (Math.hypot(rx - nx, rz - nz) > 0.08) {
      v.speed *= -0.2;
      this.cameraTrauma = Math.min(0.45, this.cameraTrauma + 0.12);
    }
    v.x = rx;
    v.z = rz;
    v.y = groundHeightAt(v.x, v.z);
    v.rig.root.position.set(v.x, v.y, v.z);
    v.rig.root.rotation.y = v.yaw;
    v.body.position.set(v.x, v.y + 0.9, v.z);
    v.body.quaternion.setFromEuler(0, v.yaw, 0);
    v.body.velocity.set(Math.sin(v.yaw) * v.speed, 0, Math.cos(v.yaw) * v.speed);

    // Spin wheels proportionally to velocity (supports procedural cylinders + GLB wheel animation!)
    const wheelSpin = v.speed * dt * 2.1;
    for (const w of v.rig.wheels) w.rotation.x += wheelSpin;
    if (v.rig.mixer && v.rig.wheelAction) {
      v.rig.wheelAction.timeScale = v.speed * 0.45;
      v.rig.mixer.update(dt);
    }

    // Player rides visibly inside open-top Thar / Auto holding steering wheel!
    this.px = v.x;
    this.py = v.y;
    this.pz = v.z;
    this.playerYaw = v.yaw;
    if (v.kind !== 'truck') {
      const seatOffsetSide = v.kind === 'thar' ? -0.34 : 0;
      const seatOffsetBack = v.kind === 'thar' ? -0.15 : -0.32;
      this.playerRig.root.visible = true;
      this.playerRig.root.position.set(
        v.x + Math.cos(v.yaw) * seatOffsetSide + Math.sin(v.yaw) * seatOffsetBack,
        v.y + (v.kind === 'thar' ? 0.62 : 0.45),
        v.z - Math.sin(v.yaw) * seatOffsetSide + Math.cos(v.yaw) * seatOffsetBack,
      );
      this.playerRig.root.rotation.set(0, v.yaw, 0);
      this.playerRig.applyActionOverlay(
        {
          parachute: 'none',
          prone: false,
          proneCrawlSpeed: 0,
          peek: 0,
          driving: true,
          steer: this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : this.keys.has('KeyD') || this.keys.has('ArrowRight') ? -1 : steer,
          reloading: false,
          reloadProgress: 0,
          switchTimer: 0,
          throwTimer: 0,
          vaultTimer: 0,
          healTimer: 0,
          hitFlinch: 0,
          deadProgress: 0,
          ads: false,
        },
        dt,
      );
    }

    // Run over enemy bots at high speed!
    if (Math.abs(v.speed) > 6.0) {
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        if (Math.hypot(bot.x - v.x, bot.z - v.z) < v.halfW + 1.15) {
          bot.hp = 0;
          bot.alive = false;
          bot.koTimer = 0.5;
          this.activeAttackers.delete(bot.id);
          this.kills += 1;
          this.cameraTrauma = Math.min(0.65, this.cameraTrauma + 0.25);
          this.hitstopTimer = 0.04;
          this.audio.playHitMarker(true, true);
          this.spawnParticles(bot.x, bot.y + 1.0, bot.z, 12, 0xfbbf24, 6.2, 0.16);
          this.pushKillFeed(
            `Aapne ${bot.name} ko ${v.kind === 'thar' ? 'Thar' : v.kind === 'truck' ? 'Truck' : 'Auto'} se uda diya!`,
            true,
          );
          this.speakQuickChat('Banda khatam!');
          this.checkMatchEnd();
        }
      }
    }
  }

  private updatePlayer(dt: number): void {
    // Energy Drink boost regen & slow decay
    if (this.boost > 0) {
      this.boost = Math.max(0, this.boost - dt * 1.4);
      if (this.playerHp < this.maxHp) {
        this.playerHp = Math.min(this.maxHp, this.playerHp + dt * 2.4);
      }
    }

    if (this.activeVehicle) {
      this.updateVehicleDriving(dt);
      return;
    }

    // Update action timers cleanly every frame
    if (this.switchTimer > 0) this.switchTimer = Math.max(0, this.switchTimer - dt);
    if (this.hitFlinch > 0) this.hitFlinch = Math.max(0, this.hitFlinch - dt * 5.5);
    if (this.healTimer > 0) this.healTimer = Math.max(0, this.healTimer - dt);
    if (this.throwTimer > 0) {
      this.throwTimer = Math.max(0, this.throwTimer - dt);
      if (this.pendingThrow && this.throwTimer <= 0.24) {
        this.pendingThrow = false;
        this.spawnGrenadeProjectile();
      }
    }

    // Play Player Knockdown/Death collapse animation before Game Over modal!
    if (this.deathTimer > 0) {
      this.deathTimer = Math.max(0, this.deathTimer - dt);
      const dp = 1 - this.deathTimer / 0.65;
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.applyActionOverlay(
        {
          parachute: 'none',
          prone: false,
          proneCrawlSpeed: 0,
          peek: 0,
          driving: false,
          steer: 0,
          reloading: false,
          reloadProgress: 0,
          switchTimer: 0,
          throwTimer: 0,
          vaultTimer: 0,
          healTimer: 0,
          hitFlinch: 0,
          deadProgress: dp,
          ads: false,
        },
        dt,
      );
      if (this.deathTimer <= 0) this.checkMatchEnd();
      return;
    }

    // Phase 1 & 2: Inside Deshi Cargo Plane Interior Lobby -> Flying Plane with open ramp!
    if (this.parachutePhase === 'plane_interior' || this.parachutePhase === 'plane_flying') {
      const seat = this.cargoPlane.seats[0];
      this.cargoPlane.group.updateMatrixWorld(true);
      _v1.set(seat.localX, seat.localY, seat.localZ).applyMatrix4(this.cargoPlane.group.matrixWorld);
      this.px = _v1.x;
      this.py = _v1.y;
      this.pz = _v1.z;
      this.playerRig.root.visible = true;
      this.playerRig.root.position.copy(_v1);
      this.playerRig.root.rotation.set(0, this.planeYaw + seat.facingYaw, 0);
      this.playerRig.applyActionOverlay(
        {
          parachute: this.parachutePhase,
          prone: false,
          proneCrawlSpeed: 0,
          peek: 0,
          driving: false,
          steer: 0,
          reloading: false,
          reloadProgress: 0,
          switchTimer: 0,
          throwTimer: 0,
          vaultTimer: 0,
          healTimer: 0,
          hitFlinch: 0,
          deadProgress: 0,
          ads: false,
        },
        dt,
      );

      if (this.parachutePhase === 'plane_interior') {
        this.planeCabinTimer -= this.isSoftwareGl ? Math.max(dt, 0.22) : dt;
        if (this.planeCabinTimer <= 2.0) {
          this.planeRampOpen = Math.min(1, this.planeRampOpen + dt * 0.85);
          this.cargoPlane.setRampOpen(this.planeRampOpen);
        }
        if (this.planeCabinTimer <= 0) {
          this.parachutePhase = 'plane_flying';
          this.cargoPlane.setRampOpen(1);
          this.cargoPlane.setJumpLight(true);
          // Snap exterior chase camera cleanly behind & above the plane so it never clips through cabin walls!
          const p = this.cargoPlane.group.position;
          const sinY = Math.sin(this.planeYaw);
          const cosY = Math.cos(this.planeYaw);
          this.camPosCurrent.set(p.x - sinY * 26 - cosY * 5, p.y + 11.5, p.z - cosY * 26 + sinY * 5);
          this.camLookCurrent.set(p.x + sinY * 6, p.y - 4.5, p.z + cosY * 6);
          this.noticeText = 'Green Light! "Jump (Koodo)" Dabao!';
          this.noticeTimer = 3.0;
          this.speakQuickChat('Darwaza khul gaya! Ab koodo!');
        }
      }
      return;
    }

    // Phase 3: Freefall -> Tiranga Parachute (120m auto OR button) -> Tactical Roll Landing!
    if (this.parachutePhase === 'freefall' || this.parachutePhase === 'parachute' || this.parachutePhase === 'landing') {
      let fwd = 0;
      let right = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
      fwd += -this.touchMoveY;
      right += this.touchMoveX;
      const len = Math.hypot(fwd, right);
      if (len > 1) {
        fwd /= len;
        right /= len;
      }

      if (this.parachutePhase === 'freefall' || this.parachutePhase === 'parachute') {
        const horizSpeed = this.parachutePhase === 'freefall' ? 14.5 : 10.5;
        const dropSpeed = this.parachutePhase === 'freefall' ? (fwd > 0.2 ? 24.0 : 17.5) : 9.2;
        const sinY = Math.sin(this.playerYaw);
        const cosY = Math.cos(this.playerYaw);
        this.px = Math.max(-74, Math.min(74, this.px + (sinY * fwd - cosY * right) * horizSpeed * dt));
        this.pz = Math.max(-74, Math.min(74, this.pz + (cosY * fwd + sinY * right) * horizSpeed * dt));
        this.py -= dropSpeed * dt;
        const groundY = this.getSupportHeight(this.px, this.pz, this.py);

        // Auto-open Deshi Tiranga Parachute at 120m HUD altitude (~23.4m world height)!
        const altHud = (this.py - groundY) * (400 / this.planeY);
        if (this.parachutePhase === 'freefall' && altHud <= 120) {
          this.parachutePhase = 'parachute';
          this.audio.playParachuteOpen();
          this.audio.setPlaneEngineVolume(0.08);
          this.noticeText = 'Tiranga Parachute Khul Gaya!';
          this.noticeTimer = 2.6;
        }
        if (this.py <= groundY) {
          this.py = groundY;
          this.grounded = true;
          this.parachutePhase = 'landing';
          this.landingTimer = 0.52;
          this.dropGraceTimer = 4.5;
          this.playerRig.setActiveWeapon(this.getActiveWeaponId());
          this.audio.playFootstep(true);
          this.audio.stopPlaneEngine();
          this.noticeText = 'Roll Landing! Ab Ladai Shuru!';
          this.noticeTimer = 2.4;
        }
      } else {
        this.landingTimer -= dt;
        this.playerPitch += (-0.08 - this.playerPitch) * (1 - Math.exp(-8 * dt));
        if (this.landingTimer <= 0) {
          this.parachutePhase = 'none';
          this.playerRig.parachuteGroup.visible = false;
          this.playerRig.weapon.group.visible = true;
        }
      }

      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.applyActionOverlay(
        {
          parachute: this.parachutePhase,
          prone: false,
          proneCrawlSpeed: 0,
          peek: 0,
          driving: false,
          steer: 0,
          reloading: false,
          reloadProgress: 0,
          switchTimer: 0,
          throwTimer: 0,
          vaultTimer: 0,
          healTimer: 0,
          hitFlinch: 0,
          deadProgress: 0,
          ads: false,
        },
        dt,
      );
      return;
    }

    // Handle Low Brick Wall Vault Dive!
    if (this.vaultTimer > 0) {
      this.vaultTimer = Math.max(0, this.vaultTimer - dt);
      const t = 1 - this.vaultTimer / 0.48;
      this.px = _vaultStart.x + (_vaultEnd.x - _vaultStart.x) * t;
      this.pz = _vaultStart.z + (_vaultEnd.z - _vaultStart.z) * t;
      this.py = _vaultStart.y + (_vaultEnd.y - _vaultStart.y) * t + Math.sin(t * Math.PI) * 1.1;
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.playerRig.root.rotation.y = this.playerYaw;
      this.playerRig.applyActionOverlay(
        {
          parachute: 'none',
          prone: false,
          proneCrawlSpeed: 0,
          peek: 0,
          driving: false,
          steer: 0,
          reloading: false,
          reloadProgress: 0,
          switchTimer: 0,
          throwTimer: 0,
          vaultTimer: this.vaultTimer,
          healTimer: 0,
          hitFlinch: 0,
          deadProgress: 0,
          ads: false,
        },
        dt,
      );
      return;
    }

    // Track nearest parked vehicle for Drive prompt
    let closestV: VehicleActor | null = null;
    let bestVD = 4.2;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.px, v.z - this.pz);
      if (d < bestVD) {
        bestVD = d;
        closestV = v;
      }
    }
    this.nearbyVehicle = closestV;

    // Movement vector relative to camera yaw
    let fwd = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;

    fwd += -this.touchMoveY;
    right += this.touchMoveX;
    if (this.sprintLock && fwd === 0 && right === 0) fwd = 1;

    const len = Math.hypot(fwd, right);
    if (len > 1) {
      fwd /= len;
      right /= len;
    }

    if (len > 0.12 && this.activeEmote) {
      this.activeEmote = null;
      this.audio.stopDholBeat();
    }

    const boostMult = this.boost > 0 ? 1.12 : 1;
    const joyAutoSprint = -this.touchMoveY > 0.82 && Math.abs(this.touchMoveX) < 0.55;
    const wantSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint || this.sprintLock || joyAutoSprint) &&
      fwd > 0.25 &&
      !this.crouching &&
      !this.prone &&
      this.scope === 0;
    this.sprinting = wantSprint;
    if (this.sprinting) this.healTimer = 0;

    const maxSpeed = (this.prone ? 2.2 : this.crouching ? 3.8 : this.scope > 0 ? 4.4 : this.sprinting ? 10.6 : 6.9) * boostMult;
    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    const targetVx = (sinY * fwd - cosY * right) * maxSpeed;
    const targetVz = (cosY * fwd + sinY * right) * maxSpeed;

    const accel = 1 - Math.exp(-(this.grounded ? 14 : 6) * dt);
    this.pvx += (targetVx - this.pvx) * accel;
    this.pvz += (targetVz - this.pvz) * accel;

    if (this.grounded) this.coyoteTimer = 0.11;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.coyoteTimer > 0) {
        this.pvy = 9.2;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.crouching = false;
        this.prone = false;
        this.audio.playFootstep(true);
      }
    }

    this.pvy -= 23.5 * dt;
    this.py += this.pvy * dt;

    const [rx, rz] = this.resolveHorizontalCollisions(this.px + this.pvx * dt, this.py, this.pz + this.pvz * dt, 0.5);
    this.px = rx;
    this.pz = rz;

    const supportY = this.getSupportHeight(this.px, this.pz, this.py);
    if (this.py <= supportY || (this.py - supportY < 0.25 && this.pvy <= 0)) {
      if (!this.grounded && this.pvy < -4) this.audio.playFootstep(true);
      this.py = supportY;
      this.pvy = 0;
      this.grounded = true;
    }

    const hSpeed = Math.hypot(this.pvx, this.pvz);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.setCrouchPose(this.crouching && !this.prone, dt);
    if (this.activeEmote) {
      this.emoteTimer -= dt;
      this.playerRig.applyEmotePose(this.activeEmote, dt);
      if (this.emoteTimer <= 0) {
        this.activeEmote = null;
        this.playerRig.applyEmotePose(null, dt);
      }
    } else {
      this.playerRig.applyEmotePose(null, dt);
      if (hSpeed > 5.8) this.playerRig.setAnimState('run', hSpeed / 9.2);
      else if (hSpeed > 0.55) this.playerRig.setAnimState('walk', hSpeed / 5.2);
      else this.playerRig.setAnimState('idle', 1);
    }
    this.playerRig.applyActionOverlay(
      {
        parachute: 'none',
        prone: this.prone,
        proneCrawlSpeed: this.prone ? hSpeed : 0,
        peek: this.peek,
        driving: false,
        steer: 0,
        reloading: this.weapon.reloading,
        reloadProgress: this.weapon.reloading
          ? 1 - Math.max(0, this.weapon.reloadTimer / this.weapon.reloadDuration)
          : 0,
        switchTimer: this.switchTimer,
        throwTimer: this.throwTimer,
        vaultTimer: 0,
        healTimer: this.healTimer,
        hitFlinch: this.hitFlinch,
        deadProgress: 0,
        ads: this.scope > 0,
      },
      dt,
    );
    this.playerRig.updateMixer(dt);

    if (this.grounded && hSpeed > 1.2) {
      this.stepAccum += hSpeed * dt;
      if (this.stepAccum >= (this.sprinting ? 2.55 : this.prone ? 1.85 : 2.15)) {
        this.stepAccum = 0;
        this.audio.playFootstep(this.sprinting);
      }
    }

    const { reloadFinished } = stepWeaponTimers(this.weapon, dt);
    if (reloadFinished) {
      this.noticeText = 'Reload Poora Hua!';
      this.noticeTimer = 1.2;
    }
    if ((this.fireHeld || this.touchFireHeld || this.keys.has('KeyF')) && !this.weapon.reloading) {
      this.firePlayerWeapon();
    }

    const restZ = 0.36;
    this.playerRig.weapon.group.position.z += (restZ - this.playerRig.weapon.group.position.z) * (1 - Math.exp(-16 * dt));

    if (this.playerMuzzleTimer > 0) {
      this.playerMuzzleTimer -= dt;
      if (this.playerMuzzleTimer <= 0) this.playerRig.weapon.muzzleFlash.visible = false;
    }
    if (this.playerFlashTimer > 0) {
      this.playerFlashTimer -= dt;
      if (this.playerFlashTimer <= 0) this.playerRig.setHitFlash(false);
    }

    // Loot pickups (honors Auto-Pickup setting)
    if (this.settings.autoPickup)
    for (let i = 0; i < this.world.lootItems.length; i++) {
      const item = this.world.lootItems[i];
      if (item.collected) continue;
      if (Math.hypot(this.px - item.x, this.pz - item.z) < 2.0 && Math.abs(this.py - item.y) < 1.8) {
        let picked = false;
        let msg = '';
        if (item.kind === 'medkit') {
          this.heals.medkit += 1;
          picked = true;
          msg = 'Medkit Utha Li! (+1)';
        } else if (item.kind === 'bandage') {
          this.heals.bandage += 2;
          picked = true;
          msg = 'Bandage Utha Li! (+2)';
        } else if (item.kind === 'energy') {
          this.heals.energy += 1;
          picked = true;
          msg = 'Energy Drink Mil Gayi! (+1)';
        } else if (item.kind === 'ammo') {
          const s = this.getActiveSlot();
          s.reserveAmmo = Math.min(270, s.reserveAmmo + 60);
          picked = true;
          msg = `+60 ${WEAPON_SPECS[s.id].caliber} Goliyan!`;
        } else if (item.kind === 'helmet1' || item.kind === 'helmet2' || item.kind === 'helmet3') {
          const lv = Number(item.kind.slice(-1)) as 1 | 2 | 3;
          if (lv > this.armor.helmetLevel) {
            this.armor.helmetLevel = lv;
            this.playerRig.applyArmor(this.armor);
            picked = true;
            msg = `Level ${lv} Helmet Mil Gaya!`;
          }
        } else if (item.kind === 'vest1' || item.kind === 'vest2' || item.kind === 'vest3') {
          const lv = Number(item.kind.slice(-1)) as 1 | 2 | 3;
          if (lv > this.armor.vestLevel || this.armor.vestDurability < lv * 35) {
            this.armor.vestLevel = lv;
            this.armor.vestDurability = lv * 50;
            this.playerRig.applyArmor(this.armor);
            picked = true;
            msg = `Level ${lv} Bulletproof Vest!`;
          }
        } else if (item.kind === 'awm' || item.kind === 'katta' || item.kind === 'm416') {
          const existingIdx = this.weapon.slots.findIndex((s) => s.id === item.kind);
          const spec = WEAPON_SPECS[item.kind];
          if (existingIdx !== -1) {
            this.weapon.slots[existingIdx].reserveAmmo = Math.min(270, this.weapon.slots[existingIdx].reserveAmmo + spec.magSize * 2);
            msg = `${spec.name} Ammo Mil Gayi!`;
          } else {
            const targetIdx = this.weapon.activeSlot;
            this.weapon.slots[targetIdx] = {
              id: item.kind,
              magAmmo: spec.magSize,
              reserveAmmo: spec.magSize * 4,
            };
            this.scope = 0;
            this.playerRig.root.visible = true;
            this.playerRig.setActiveWeapon(item.kind);
            msg = `${spec.name} Utha Li!`;
          }
          picked = true;
        }
        if (picked) {
          item.collected = true;
          item.respawnTimer = 32;
          this.audio.playPickup();
          this.noticeText = msg;
          this.noticeTimer = 2.1;
          this.pushHudSnapshot();
        }
      }
    }
  }

  private updateBots(dt: number): void {
    this.botZoneDmgAccum += dt;
    const applyBotZone = this.botZoneDmgAccum >= 1;
    if (applyBotZone) this.botZoneDmgAccum = 0;

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      bot.firingNow = false;

      if (!bot.alive) {
        if (bot.koTimer > 0) {
          bot.koTimer = Math.max(0, bot.koTimer - dt);
          const p = 1 - bot.koTimer / 0.5;
          bot.rig.root.rotation.x = p * (Math.PI / 2);
          bot.rig.root.position.y = bot.y - p * 0.25;
        }
        continue;
      }

      if (bot.inPlane || bot.parachuting) continue;

      if (bot.flashTimer > 0) {
        bot.flashTimer -= dt;
        if (bot.flashTimer <= 0) bot.rig.setHitFlash(false);
      }
      if (bot.muzzleTimer > 0) {
        bot.muzzleTimer -= dt;
        if (bot.muzzleTimer <= 0) bot.rig.weapon.muzzleFlash.visible = false;
      }
      bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
      bot.stateTimer -= dt;

      if (applyBotZone && isPointOutsideZone(bot.x, bot.z, this.zone)) {
        bot.hp -= this.zone.damagePerSec * 1.15;
        if (bot.hp <= 0) {
          bot.alive = false;
          bot.koTimer = 0.5;
          this.activeAttackers.delete(bot.id);
          this.pushKillFeed(`${bot.name} Blue Zone me maara gaya`, false, true);
          this.checkMatchEnd();
          continue;
        }
      }

      const dxP = this.px - bot.x;
      const dzP = this.pz - bot.z;
      const distP = Math.hypot(dxP, dzP);
      const outZone = isPointOutsideZone(bot.x, bot.z, this.zone);
      const dropGraceActive =
        this.phase !== 'playing' ||
        this.playerHp <= 0 ||
        this.parachutePhase !== 'none' ||
        this.dropGraceTimer > 0;

      const hasLosToPlayer =
        !dropGraceActive &&
        distP < 42 &&
        this.hasLineOfSight(bot.x, bot.y + 1.4, bot.z, this.px, this.py + 1.25, this.pz);

      const mem = stepBotMemory({
        alertTimer: bot.alertTimer,
        lastSeenX: bot.lastSeenX,
        lastSeenZ: bot.lastSeenZ,
        reactionTimer: bot.reactionTimer,
        noiseHeardTimer: bot.noiseHeardTimer,
        distToPlayer: distP,
        playerX: this.px,
        playerZ: this.pz,
        hasLineOfSight: hasLosToPlayer,
        playerFiringRecent: this.playerFireNoiseTimer > 0,
        playerProne: this.prone,
        role: bot.role,
        dropGraceActive,
        dt,
      });
      bot.alertTimer = mem.alertTimer;
      bot.lastSeenX = mem.lastSeenX;
      bot.lastSeenZ = mem.lastSeenZ;
      bot.reactionTimer = mem.reactionTimer;
      bot.noiseHeardTimer = mem.noiseHeardTimer;

      // Scan nearest rival bot within 30m with clear Line of Sight for natural bot-vs-bot battle!
      let enemyBot: BotActor | null = null;
      let enemyBotDist = 30;
      for (let j = 0; j < this.bots.length; j++) {
        if (j === i) continue;
        const other = this.bots[j];
        if (!other.alive || other.inPlane || other.parachuting) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < enemyBotDist && this.hasLineOfSight(bot.x, bot.y + 1.4, bot.z, other.x, other.y + 1.25, other.z)) {
          enemyBotDist = d;
          enemyBot = other;
        }
      }

      let moveX = 0;
      let moveZ = 0;
      let wantShootPlayer = false;
      let engageEnemyBot: BotActor | null = null;
      let lookTargetX = bot.x + Math.sin(bot.yaw);
      let lookTargetZ = bot.z + Math.cos(bot.yaw);

      const canAcquirePlayer =
        mem.intent === 'engage_player' && acquireAttackToken(this.activeAttackers, bot.id);

      // Prefer enemy bots if drop grace active, rival bot is closer, or max concurrent attackers cap (2) reached!
      const fightRival =
        enemyBot !== null &&
        (dropGraceActive ||
          mem.intent !== 'engage_player' ||
          !canAcquirePlayer ||
          enemyBotDist < distP * 0.92);

      if (outZone) {
        this.activeAttackers.delete(bot.id);
        const cx = this.zone.targetCenterX - bot.x;
        const cz = this.zone.targetCenterZ - bot.z;
        const cl = Math.hypot(cx, cz) || 1;
        moveX = cx / cl;
        moveZ = cz / cl;
        lookTargetX = bot.x + moveX;
        lookTargetZ = bot.z + moveZ;
      } else if (fightRival && enemyBot) {
        this.activeAttackers.delete(bot.id);
        engageEnemyBot = enemyBot;
        const ex = enemyBot.x - bot.x;
        const ez = enemyBot.z - bot.z;
        const el = Math.hypot(ex, ez) || 1;
        if (el > 14) {
          moveX = ex / el;
          moveZ = ez / el;
        } else {
          moveX = -(ez / el) * bot.strafeDir * 0.75;
          moveZ = (ex / el) * bot.strafeDir * 0.75;
        }
        lookTargetX = enemyBot.x;
        lookTargetZ = enemyBot.z;
      } else if (mem.intent === 'engage_player' && canAcquirePlayer) {
        const dirX = dxP / (distP || 1);
        const dirZ = dzP / (distP || 1);
        if (bot.role === 'chaser') {
          if (distP > 11) {
            moveX = dirX;
            moveZ = dirZ;
          } else {
            moveX = -dirZ * bot.strafeDir * 0.7;
            moveZ = dirX * bot.strafeDir * 0.7;
          }
          wantShootPlayer = mem.canFire && distP < 30;
        } else if (bot.role === 'flanker') {
          if (bot.stateTimer <= 0) {
            bot.strafeDir *= -1;
            bot.stateTimer = 2.4 + Math.random() * 1.8;
          }
          const pull = distP > 21 ? 0.55 : distP < 12 ? -0.35 : 0.05;
          moveX = dirX * pull - dirZ * bot.strafeDir * 0.9;
          moveZ = dirZ * pull + dirX * bot.strafeDir * 0.9;
          wantShootPlayer = mem.canFire && distP < 32;
        } else {
          const pull = distP > 34 ? 0.4 : distP < 18 ? -0.6 : 0;
          moveX = dirX * pull - dirZ * bot.strafeDir * 0.45;
          moveZ = dirZ * pull + dirX * bot.strafeDir * 0.45;
          wantShootPlayer = mem.canFire && distP < 38;
        }
        lookTargetX = this.px;
        lookTargetZ = this.pz;
      } else if (mem.intent === 'investigate_last_seen') {
        this.activeAttackers.delete(bot.id);
        const lx = bot.lastSeenX - bot.x;
        const lz = bot.lastSeenZ - bot.z;
        const ll = Math.hypot(lx, lz) || 1;
        if (ll > 2.2) {
          moveX = lx / ll;
          moveZ = lz / ll;
        } else {
          // Sweep side-to-side around last-seen spot before forgetting
          moveX = -bot.strafeDir * 0.55;
          moveZ = bot.strafeDir * 0.55;
        }
        lookTargetX = bot.lastSeenX;
        lookTargetZ = bot.lastSeenZ;
      } else {
        this.activeAttackers.delete(bot.id);
        if (bot.stateTimer <= 0 || Math.hypot(bot.waypointX - bot.x, bot.waypointZ - bot.z) < 2.2) {
          const ang = Math.random() * Math.PI * 2;
          const r = 10 + Math.random() * Math.max(10, this.zone.targetRadius * 0.82);
          bot.waypointX = this.zone.targetCenterX + Math.cos(ang) * r;
          bot.waypointZ = this.zone.targetCenterZ + Math.sin(ang) * r;
          bot.stateTimer = 3.5 + Math.random() * 3;
        }
        const wx = bot.waypointX - bot.x;
        const wz = bot.waypointZ - bot.z;
        const wl = Math.hypot(wx, wz) || 1;
        moveX = wx / wl;
        moveZ = wz / wl;
        lookTargetX = bot.waypointX;
        lookTargetZ = bot.waypointZ;
      }

      const speed = outZone ? 5.6 : bot.role === 'chaser' ? 4.2 : bot.role === 'flanker' ? 4.6 : 3.2;
      const [rx, rz] = this.resolveHorizontalCollisions(bot.x + moveX * speed * dt, bot.y, bot.z + moveZ * speed * dt, 0.52);
      const movedDist = Math.hypot(rx - bot.x, rz - bot.z);
      if (movedDist < 0.01 && Math.hypot(moveX, moveZ) > 0.2) {
        bot.strafeDir *= -1;
        bot.waypointX = -bot.waypointX * 0.4;
        bot.waypointZ = -bot.waypointZ * 0.4;
      }
      bot.x = rx;
      bot.z = rz;
      bot.y = this.getSupportHeight(bot.x, bot.z, bot.y);

      const targetYaw = Math.atan2(lookTargetX - bot.x, lookTargetZ - bot.z);
      if (Math.hypot(moveX, moveZ) > 0.1 || wantShootPlayer || engageEnemyBot !== null) {
        let diff = targetYaw - bot.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        bot.yaw += diff * (1 - Math.exp(-8 * dt));
      }

      bot.rig.root.position.set(bot.x, bot.y, bot.z);
      bot.rig.root.rotation.y = bot.yaw;
      const bSpeed = movedDist / Math.max(0.001, dt);
      if (bSpeed > 4.2) bot.rig.setAnimState('run', bSpeed / 6.5);
      else if (bSpeed > 0.4) bot.rig.setAnimState('walk', bSpeed / 3.8);
      else bot.rig.setAnimState('idle', 1);
      bot.rig.updateMixer(dt);

      if (wantShootPlayer && bot.fireCooldown <= 0 && hasLosToPlayer) {
        bot.fireCooldown = bot.role === 'marksman' ? 1.25 + Math.random() * 0.55 : 0.78 + Math.random() * 0.48;
        bot.muzzleTimer = 0.06;
        bot.firingNow = true;
        bot.rig.weapon.muzzleFlash.visible = true;
        bot.rig.weapon.muzzlePoint.getWorldPosition(_v1);
        _v2.set(
          this.px + (Math.random() - 0.5) * 1.4,
          this.py + 1.2 + (Math.random() - 0.5) * 0.6,
          this.pz + (Math.random() - 0.5) * 1.4,
        );
        this.spawnTracer(_v1, _v2);
        const distVol = Math.max(0.08, 0.55 - distP / 88);
        this.audio.playWeaponShot(bot.role === 'marksman' ? 'awm' : 'akm', distVol, true);
        const accuracy = bot.role === 'marksman' ? 0.48 : 0.34;
        if (Math.random() < accuracy * Math.max(0.32, 1 - distP / 60)) {
          this.damagePlayer(bot.role === 'marksman' ? 10 : 6, bot.name, Math.random() < 0.12, bot.x, bot.z);
        }
      } else if (engageEnemyBot && bot.fireCooldown <= 0 && this.phase === 'playing') {
        bot.fireCooldown = 1.2 + Math.random() * 0.9;
        bot.muzzleTimer = 0.06;
        bot.firingNow = true;
        bot.rig.weapon.muzzleFlash.visible = true;
        engageEnemyBot.hp -= 18;
        engageEnemyBot.flashTimer = 0.07;
        engageEnemyBot.rig.setHitFlash(true);
        bot.rig.weapon.muzzlePoint.getWorldPosition(_v1);
        _v2.set(engageEnemyBot.x, engageEnemyBot.y + 1.2, engageEnemyBot.z);
        this.spawnTracer(_v1, _v2);
        if (engageEnemyBot.hp <= 0) {
          engageEnemyBot.alive = false;
          engageEnemyBot.koTimer = 0.5;
          this.activeAttackers.delete(engageEnemyBot.id);
          this.pushKillFeed(`${bot.name} ne ${engageEnemyBot.name} ko mara`, false);
          this.checkMatchEnd();
        }
      }
    }
  }

  private hasLineOfSight(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
    _rayOrigin.set(x1, y1, z1);
    _rayDir.set(x2 - x1, y2 - y1, z2 - z1);
    const dist = _rayDir.length();
    if (dist < 0.5) return true;
    _rayDir.divideScalar(dist);
    _raycaster.set(_rayOrigin, _rayDir);
    _raycaster.near = 0.5;
    _raycaster.far = dist - 0.5;
    return _raycaster.intersectObjects(this.world.raycastObstacles, false).length === 0;
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      // Heroic 3D Deshi Army Camp Lobby Camera framing Hero, Military Tent, Thar & Tiranga Flag!
      this.camera.position.set(0.25, 1.88, 16.4);
      this.camera.lookAt(0, 1.25, 11.4);
      this.camera.fov += (52 - this.camera.fov) * (1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.parachutePhase === 'plane_interior') {
      // Smooth 360-degree interior cabin look seated inside Deshi Military Cargo Plane!
      const posWorld = this.cargoPlane.group.position;
      const forward = new THREE.Vector3(0, 1.85, 3.6);
      forward.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.planeYaw);
      const camX = posWorld.x + forward.x;
      const camY = posWorld.y + 1.85;
      const camZ = posWorld.z + forward.z;
      const lookYaw = this.planeYaw + Math.PI + this.cabinLookYaw;
      _camGoal.set(camX, camY, camZ);
      _lookGoal.set(
        camX + Math.sin(lookYaw) * Math.cos(this.cabinLookPitch) * 10,
        camY + Math.sin(this.cabinLookPitch) * 10,
        camZ + Math.cos(lookYaw) * Math.cos(this.cabinLookPitch) * 10,
      );
      this.camPosCurrent.lerp(_camGoal, 1 - Math.exp(-10 * dt));
      this.camLookCurrent.lerp(_lookGoal, 1 - Math.exp(-12 * dt));
      this.camera.position.copy(this.camPosCurrent);
      this.camera.lookAt(this.camLookCurrent);
      this.camera.fov += (68 - this.camera.fov) * (1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.parachutePhase === 'plane_flying') {
      // Thrilling exterior chase camera framed above-behind the open cargo ramp + Tiranga tail over Deshi village!
      const posWorld = this.cargoPlane.group.position;
      const sinY = Math.sin(this.planeYaw);
      const cosY = Math.cos(this.planeYaw);
      const back = 26;
      const up = 11.5;
      const side = 5;
      _camGoal.set(posWorld.x - sinY * back - cosY * side, posWorld.y + up, posWorld.z - cosY * back + sinY * side);
      _lookGoal.set(posWorld.x + sinY * 6, posWorld.y - 4.5, posWorld.z + cosY * 6);
      const damp = 1 - Math.exp(-9 * dt);
      this.camPosCurrent.lerp(_camGoal, damp);
      this.camLookCurrent.lerp(_lookGoal, damp);
      this.camera.position.copy(this.camPosCurrent);
      this.camera.lookAt(this.camLookCurrent);
      this.camera.fov += (65 - this.camera.fov) * (1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.activeVehicle) {
      const v = this.activeVehicle;
      const back = v.kind === 'truck' ? 9.2 : v.kind === 'thar' ? 7.8 : 6.4;
      const up = v.kind === 'truck' ? 4.6 : v.kind === 'thar' ? 3.8 : 3.2;
      _camGoal.set(v.x - Math.sin(v.yaw) * back, v.y + up, v.z - Math.cos(v.yaw) * back);
      _lookGoal.set(v.x + Math.sin(v.yaw) * 4, v.y + 1.4, v.z + Math.cos(v.yaw) * 4);
      const damp = 1 - Math.exp(-10 * dt);
      this.camPosCurrent.lerp(_camGoal, damp);
      this.camLookCurrent.lerp(_lookGoal, damp);
      this.camera.position.copy(this.camPosCurrent);
      this.camera.lookAt(this.camLookCurrent);
      this.camera.fov += (66 - this.camera.fov) * (1 - Math.exp(-8 * dt));
      this.camera.updateProjectionMatrix();
      return;
    }

    const targetFov =
      this.scope === 8 ? 10 : this.scope === 4 ? 19 : this.scope === 2 ? 32 : this.sprinting ? 69 : 62;
    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-14 * dt));
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    const pitch = Math.max(-1.05, Math.min(0.85, this.playerPitch + this.weapon.recoilPitch));
    const yaw = this.playerYaw + this.weapon.recoilYaw;
    const isSky = this.parachutePhase === 'freefall' || this.parachutePhase === 'parachute';
    const shoulderY = this.prone ? 0.52 : this.crouching ? 1.25 : 1.78;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const peekSide = this.peek * 0.62;

    if (this.scope > 0) {
      const scopeX = this.px - cosY * peekSide + sinY * 0.35;
      const scopeZ = this.pz + sinY * peekSide + cosY * 0.35;
      _camGoal.set(scopeX, this.py + shoulderY - 0.06, scopeZ);
      _lookGoal.set(
        _camGoal.x + sinY * Math.cos(pitch) * 40,
        _camGoal.y + Math.sin(pitch) * 40,
        _camGoal.z + cosY * Math.cos(pitch) * 40,
      );
      this.camPosCurrent.copy(_camGoal);
      this.camLookCurrent.copy(_lookGoal);
    } else {
      const backDist = isSky ? 6.6 : this.activeEmote ? 5.2 : 4.55;
      const rightOffset = isSky || this.activeEmote ? 0 : 0.88 + peekSide;
      const anchorX = this.px - cosY * rightOffset;
      const anchorY = this.py + (isSky ? 2.5 : shoulderY);
      const anchorZ = this.pz + sinY * rightOffset;

      const offsetX = -sinY * Math.cos(pitch) * backDist;
      const offsetY = isSky ? 1.85 : -Math.sin(pitch) * backDist * 0.72 + 0.45;
      const offsetZ = -cosY * Math.cos(pitch) * backDist;

      _rayOrigin.set(anchorX, anchorY, anchorZ);
      _rayDir.set(offsetX, offsetY, offsetZ);
      const desiredLen = _rayDir.length();
      _rayDir.divideScalar(desiredLen || 1);

      let actualDist = desiredLen;
      _raycaster.set(_rayOrigin, _rayDir);
      _raycaster.near = 0.25;
      _raycaster.far = desiredLen;
      const hits = _raycaster.intersectObjects(this.world.raycastObstacles, false);
      if (hits.length > 0) actualDist = Math.max(0.85, hits[0].distance - 0.35);

      _camGoal.copy(_rayOrigin).addScaledVector(_rayDir, actualDist);
      const groundAtCam = groundHeightAt(_camGoal.x, _camGoal.z) + 0.45;
      if (_camGoal.y < groundAtCam) _camGoal.y = groundAtCam;

      _lookGoal.set(
        anchorX + sinY * Math.cos(pitch) * 32,
        anchorY + Math.sin(pitch) * 32 - (isSky ? 2.5 : 0),
        anchorZ + cosY * Math.cos(pitch) * 32,
      );

      const damp = 1 - Math.exp(-16 * dt);
      this.camPosCurrent.lerp(_camGoal, damp);
      this.camLookCurrent.lerp(_lookGoal, damp);
    }

    this.camera.position.copy(this.camPosCurrent);
    this.camera.lookAt(this.camLookCurrent);
    if (this.peek !== 0 && this.scope > 0) {
      this.camera.rotation.z -= this.peek * 0.08;
    }

    if (this.cameraTrauma > 0.001) {
      const shake = this.cameraTrauma * this.cameraTrauma;
      this.camera.rotation.z += (Math.random() - 0.5) * shake * 0.06;
      this.camera.rotation.x += (Math.random() - 0.5) * shake * 0.04;
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.1);
    }
  }

  private updateFx(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 12 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.scale.setScalar(p.size * ratio);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < MAX_TRACERS; i++) {
      const tr = this.tracers[i];
      if (tr.life > 0) {
        tr.life -= dt;
        if (tr.life <= 0) tr.mesh.visible = false;
      }
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedTime += dt;

    this.world.updateWorldEffects(this.elapsedTime, dt);
    this.world.updateZoneVisuals(
      this.zone.centerX,
      this.zone.centerZ,
      this.zone.radius,
      this.zone.targetCenterX,
      this.zone.targetCenterZ,
      this.zone.targetRadius,
    );

    if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.survivalTime += dt;
        if (this.parachutePhase === 'none') {
          if (this.dropGraceTimer > 0) this.dropGraceTimer = Math.max(0, this.dropGraceTimer - dt);
        }
        if (this.playerFireNoiseTimer > 0) {
          this.playerFireNoiseTimer = Math.max(0, this.playerFireNoiseTimer - dt);
        }
        if (this.parachutePhase !== 'plane_interior' && this.parachutePhase !== 'plane_flying') {
          const zRes = stepZoneState(this.zone, dt);
          this.zone = zRes.zone;
          if (zRes.startedShrinking) {
            this.noticeText = 'Blue Zone Chota Ho Raha Hai!';
            this.noticeTimer = 3.2;
          }
        }
        if (this.parachutePhase === 'none' && isPointOutsideZone(this.px, this.pz, this.zone)) {
          this.playerHp = Math.max(0, this.playerHp - this.zone.damagePerSec * dt);
          this.damageFlash = Math.min(0.45, this.damageFlash + dt * 0.4);
          if (this.playerHp <= 0) {
            this.pushKillFeed('Blue Zone me maare gaye!', false, true);
            this.checkMatchEnd();
          }
        }
        this.updatePlaneFlight(dt);
        this.updatePlayer(dt);
        this.updateGrenades(dt);
        this.updateBots(dt);
        if (this.parachutePhase === 'none') {
          this.world.physicsWorld.step(1 / 60, dt, 2);
        }
      }

      if (this.damageGhostHp > this.playerHp) {
        this.damageGhostHp += (this.playerHp - this.damageGhostHp) * (1 - Math.exp(-3.2 * dt));
      } else {
        this.damageGhostHp = this.playerHp;
      }
      if (this.hitMarkerTimer > 0) {
        this.hitMarkerTimer -= dt;
        if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
      }
      if (this.hitDirectionTimer > 0) {
        this.hitDirectionTimer -= dt;
        if (this.hitDirectionTimer <= 0) this.hitAngleRad = null;
      }
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.15);
      if (this.noticeTimer > 0) this.noticeTimer -= dt;
      if (this.voiceCaptionTimer > 0) this.voiceCaptionTimer -= dt;

      const moving = Math.hypot(this.pvx, this.pvz) > 0.6;
      const spreadPx =
        10 + (this.prone ? -5 : this.crouching ? -3 : 0) + (moving ? 7 : 0) + this.weapon.heat * 2.6;
      this.callbacks.onCrosshairSpread(Math.max(5, Math.min(34, spreadPx)));

      this.callbacks.onMinimapUpdate({
        playerX: this.px,
        playerZ: this.pz,
        playerYaw: this.playerYaw,
        zone: this.zone,
        bots: this.bots.filter((b) => !b.inPlane).map((b) => ({ x: b.x, z: b.z, firing: b.firingNow, alive: b.alive })),
        vehicles: this.vehicles.map((v) => ({ x: v.x, z: v.z, kind: v.kind })),
        buildings: this.world.buildings,
        plane: this.planeActive
          ? {
              x: this.cargoPlane.group.position.x,
              z: this.cargoPlane.group.position.z,
              yaw: this.planeYaw,
              startX: this.planeStartX,
              startZ: this.planeStartZ,
              endX: this.planeEndX,
              endZ: this.planeEndZ,
            }
          : null,
      });

      this.hudPushAccum += dt;
      if (this.hudPushAccum >= 0.125) {
        this.hudPushAccum = 0;
        this.pushHudSnapshot();
      }
    } else if (this.phase === 'title') {
      // Animate Army Camp waving Tiranga Flag + Hero Idle / Weapon Check / Emote!
      this.lobbyCamp.update(this.elapsedTime);
      this.playerRig.root.position.set(0, 0.16, 12);
      this.playerRig.root.rotation.y = this.lobbyYaw;
      if (this.activeEmote) {
        this.emoteTimer -= dt;
        this.playerRig.applyEmotePose(this.activeEmote, dt);
        if (this.emoteTimer <= 0) {
          this.activeEmote = null;
          this.playerRig.applyEmotePose(null, dt);
          this.pushHudSnapshot();
        }
      } else {
        this.playerRig.applyEmotePose(null, dt);
        this.playerRig.setAnimState('idle', 1);
      }
      this.playerRig.updateMixer(dt);
    }

    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (fog) {
      const targetDensity =
        this.phase === 'playing' && this.parachutePhase !== 'none' && this.parachutePhase !== 'plane_interior'
          ? 0.0022
          : 0.0046;
      fog.density += (targetDensity - fog.density) * Math.min(1, dt * 4);
    }

    this.updateParrots(dt);
    this.updateFx(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private updateParrots(dt: number): void {
    for (let i = 0; i < this.parrots.length; i++) {
      const p = this.parrots[i];
      p.angle += p.speed * dt;
      const nx = p.centerX + Math.cos(p.angle) * p.radius;
      const nz = p.centerZ + Math.sin(p.angle) * p.radius;
      const dx = -Math.sin(p.angle) * p.speed;
      const dz = Math.cos(p.angle) * p.speed;
      p.root.position.set(nx, p.height + Math.sin(this.elapsedTime * 1.4 + i * 2) * 0.65, nz);
      p.root.rotation.y = Math.atan2(dx, dz);
      p.mixer.update(dt);
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.timerId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.timerId = window.setTimeout(this.tick, 80);
          }
        };
        this.timerId = window.setTimeout(poll, 5);
      } else {
        this.timerId = window.setTimeout(this.tick, 90);
      }
    } else {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleFullscreenChange = (): void => {
    this.isFullscreen = Boolean(document.fullscreenElement);
    this.pushHudSnapshot();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startMatch();
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        e.preventDefault();
        this.togglePause();
        return;
      }
    }
    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }
    if (this.phase !== 'playing') return;

    this.keys.add(e.code);
    if (e.code === 'Space' && !this.activeVehicle) {
      e.preventDefault();
      if (this.parachutePhase === 'plane_flying' || this.parachutePhase === 'plane_interior') {
        this.jumpFromPlane();
      } else if (this.parachutePhase === 'freefall') {
        this.openParachute();
      } else {
        this.triggerJump();
      }
    } else if (e.code === 'KeyF' && this.parachutePhase === 'freefall') {
      this.openParachute();
    } else if (e.code === 'KeyC') {
      this.toggleCrouch();
    } else if (e.code === 'KeyZ') {
      this.toggleProne();
    } else if (e.code === 'KeyG') {
      this.throwGrenade();
    } else if (e.code === 'BracketLeft') {
      this.setPeek(-1);
    } else if (e.code === 'BracketRight') {
      this.setPeek(1);
    } else if (e.code === 'KeyR') {
      this.triggerReload();
    } else if (e.code === 'KeyQ') {
      this.cycleScope();
    } else if (e.code === 'Digit1') {
      this.switchWeaponSlot(0);
    } else if (e.code === 'Digit2') {
      this.switchWeaponSlot(1);
    } else if (e.code === 'KeyE') {
      this.enterExitVehicle();
    } else if (e.code === 'KeyH') {
      if (this.activeVehicle) this.triggerHorn();
      else this.useHealItem();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'BracketLeft' && this.peek === -1) this.setPeek(0);
    if (e.code === 'BracketRight' && this.peek === 1) this.setPeek(0);
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.fireHeld = false;
    this.touchFireHeld = false;
    this.draggingLook = false;
    this.vehThrottle = 0;
    this.vehSteer = 0;
    this.vehBrake = false;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if ((e.target as HTMLElement)?.closest('[data-ui="true"]')) return;
    this.audio.unlock();
    if (e.button === 2) {
      this.cycleScope();
      return;
    }
    this.fireHeld = !this.activeVehicle;
    this.draggingLook = true;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.activeVehicle) return;
    const baseSens =
      this.scope === 8 ? 0.0007 : this.scope === 4 ? 0.0014 : this.scope === 2 ? 0.0022 : 0.0038;
    const sens = baseSens * (this.scope > 0 ? this.settings.scopeSensitivity : this.settings.camSensitivity);
    const dx = this.pointerLocked ? e.movementX : this.draggingLook ? e.clientX - this.lastDragX : 0;
    const dy = this.pointerLocked ? e.movementY : this.draggingLook ? e.clientY - this.lastDragY : 0;
    if (!this.pointerLocked && this.draggingLook) {
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    }
    if (dx === 0 && dy === 0) return;
    if (this.parachutePhase === 'plane_interior') {
      this.cabinLookYaw -= dx * sens * 1.4;
      this.cabinLookPitch = Math.max(-0.55, Math.min(0.45, this.cabinLookPitch - dy * sens * 1.1));
    } else {
      this.playerYaw -= dx * sens * (this.pointerLocked ? 1 : 1.1);
      this.playerPitch = Math.max(-0.92, Math.min(0.75, this.playerPitch - dy * sens * (this.pointerLocked ? 1 : 1.1)));
    }
  };

  private handleMouseUp = (): void => {
    this.fireHeld = false;
    this.draggingLook = false;
  };

  private handleTouchStart = (e: TouchEvent): void => {
    if (this.phase !== 'playing') return;
    if ((e.target as HTMLElement)?.closest('[data-ui="true"]')) return;
    this.audio.unlock();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (this.lookTouchId === null) {
        this.lookTouchId = t.identifier;
        this.lastDragX = t.clientX;
        this.lastDragY = t.clientY;
      }
    }
  };

  private handleTouchMove = (e: TouchEvent): void => {
    if (this.phase !== 'playing' || this.lookTouchId === null || this.activeVehicle) return;
    const baseSens =
      this.scope === 8 ? 0.0009 : this.scope === 4 ? 0.0018 : this.scope === 2 ? 0.0028 : 0.0046;
    const sens = baseSens * (this.scope > 0 ? this.settings.scopeSensitivity : this.settings.camSensitivity);
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.lookTouchId) {
        const dx = t.clientX - this.lastDragX;
        const dy = t.clientY - this.lastDragY;
        this.lastDragX = t.clientX;
        this.lastDragY = t.clientY;
        if (this.parachutePhase === 'plane_interior') {
          this.cabinLookYaw -= dx * sens * 1.4;
          this.cabinLookPitch = Math.max(-0.55, Math.min(0.45, this.cabinLookPitch - dy * sens * 1.1));
        } else {
          this.playerYaw -= dx * sens;
          this.playerPitch = Math.max(-0.92, Math.min(0.75, this.playerPitch - dy * sens));
        }
      }
    }
  };

  private handleTouchEnd = (e: TouchEvent): void => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.lookTouchId) this.lookTouchId = null;
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    dom.addEventListener('mousedown', this.handleMouseDown);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('touchstart', this.handleTouchStart, { passive: true });
    dom.addEventListener('touchmove', this.handleTouchMove, { passive: true });
    dom.addEventListener('touchend', this.handleTouchEnd, { passive: true });
    dom.addEventListener('touchcancel', this.handleTouchEnd, { passive: true });
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  public dispose(): void {
    this.disposed = true;
    this.audio.stopDholBeat();
    this.audio.stopPlaneEngine();
    window.cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timerId);
    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    dom.removeEventListener('mousedown', this.handleMouseDown);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('touchstart', this.handleTouchStart);
    dom.removeEventListener('touchmove', this.handleTouchMove);
    dom.removeEventListener('touchend', this.handleTouchEnd);
    dom.removeEventListener('touchcancel', this.handleTouchEnd);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.lobbyCamp.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}

function raySphereIntersect(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  center: THREE.Vector3,
  radius: number,
): number | null {
  const ocX = origin.x - center.x;
  const ocY = origin.y - center.y;
  const ocZ = origin.z - center.z;
  const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}
