import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { DeshiAudioEngine } from './audio';
import {
  type CharacterRig,
  type GlbSoldierAsset,
  createGlbSoldierRig,
  createProceduralSoldierRig,
  loadGlbSoldierWithTimeout,
} from './models';
import {
  DESHI_BOT_NAMES,
  TOTAL_BOTS,
  TOTAL_PLAYERS,
  WORLD_PLAY_RADIUS,
  acquireAttackToken,
  calculateBulletDamage,
  computeSpreadRadians,
  createInitialWeapon,
  createInitialZone,
  cycleScopeMode,
  distanceToSafeZone,
  evaluateMatchEnd,
  getBotRoleForIndex,
  groundHeightAt,
  isPointOutsideZone,
  sampleStairHeight,
  stepWeaponTimers,
  stepZoneState,
  tryStartReload,
} from './rules';
import { createProceduralTextures } from './textures';
import type {
  BotRole,
  GamePhase,
  HudSnapshot,
  KillFeedEntry,
  MatchSnapshot,
  MinimapData,
  ModelStatus,
  ScopeMode,
  WeaponState,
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
}

interface Tracer {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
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

const MAX_PARTICLES = 120;
const MAX_TRACERS = 24;

// Pre-allocated scratch math helpers (ZERO GC in animation loop!)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _raycaster = new THREE.Raycaster();

export interface DeshiGameCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMinimapUpdate: (data: MinimapData) => void;
  onCrosshairSpread: (px: number) => void;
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
  private audio = new DeshiAudioEngine();
  private glbAsset: GlbSoldierAsset | null = null;
  private modelStatus: ModelStatus = 'loading';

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
  private playerYaw = Math.PI; // Facing -Z directly toward DESHI DHABA landmark!
  private playerPitch = -0.06;
  private playerHp = 100;
  private readonly maxHp = 100;
  private damageGhostHp = 100;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private crouching = false;
  private sprinting = false;
  private stepAccum = 0;
  private playerFlashTimer = 0;
  private playerMuzzleTimer = 0;
  private scope: ScopeMode = 0;
  private weapon: WeaponState = createInitialWeapon();
  private zone: ZoneState = createInitialZone();
  private kills = 0;
  private damageDealt = 0;
  private headshots = 0;
  private hitMarker: 'none' | 'hit' | 'headshot' | 'kill' = 'none';
  private hitMarkerTimer = 0;
  private damageDirAngle: number | null = null;
  private damageFlash = 0;
  private noticeText = '';
  private noticeTimer = 0;
  private killFeed: KillFeedEntry[] = [];
  private endSnapshot: MatchSnapshot | null = null;
  private botZoneDmgAccum = 0;

  // Bots
  private bots: BotActor[] = [];
  private activeAttackers = new Set<number>();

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
  private flyoverAngle = 0.25;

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

    // Detect software WebGL (SwiftShader/llvmpipe) per Three.js guidelines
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
    this.scene.fog = new THREE.FogExp2(0xd6a069, 0.0052);

    // Zero-dependency Studio Environment Reflection (RoomEnvironment via PMREM)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.15,
      260,
    );

    // Warm/cool 3-point outdoor golden-hour lighting rig (1 shadow caster!)
    const hemi = new THREE.HemisphereLight(0x8ec2eb, 0x56412a, 0.48);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffd28e, 1.55);
    sun.position.set(52, 34, -58);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 10;
      sun.shadow.camera.far = 160;
      const d = 64;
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

    // Procedural PBR textures & Deshi Village world
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.world = buildDeshiWorld(this.textures);
    this.scene.add(this.world.group);

    // Pooled particle system (InstancedMesh, zero GC!)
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
      this.tracers.push({ mesh: m, life: 0, maxLife: 0.09 });
    }

    // Create player immediately with high-craft procedural Deshi Soldier fallback
    this.playerRig = createProceduralSoldierRig(
      this.textures,
      true,
      0,
      this.textures.contactShadowMap,
    );
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.scene.add(this.playerRig.root);

    // Spawn 12 smart AI bots immediately
    this.spawnBots();

    // Load official Three.js rigged Soldier.glb asynchronously & upgrade seamlessly when ready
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

  private upgradeAllRigsToGlb(asset: GlbSoldierAsset): void {
    // Upgrade player
    this.scene.remove(this.playerRig.root);
    const newPlayer = createGlbSoldierRig(
      asset,
      this.textures,
      true,
      0,
      this.textures.contactShadowMap,
    );
    newPlayer.root.position.set(this.px, this.py, this.pz);
    newPlayer.root.rotation.y = this.playerYaw;
    newPlayer.root.visible = this.scope === 0;
    this.playerRig = newPlayer;
    this.scene.add(this.playerRig.root);

    // Upgrade living bots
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
      bot.rig = newRig;
      this.scene.add(bot.rig.root);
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
      );
    }
    return createProceduralSoldierRig(
      this.textures,
      isPlayer,
      index,
      this.textures.contactShadowMap,
    );
  }

  private spawnBots(): void {
    for (const b of this.bots) {
      this.scene.remove(b.rig.root);
    }
    this.bots = [];
    this.activeAttackers.clear();

    const spawnRing = [
      [-12, -26], [13, -25], [-31, -8], [32, -8],
      [-28, 12], [30, 14], [-10, 36], [12, 35],
      [-40, -24], [40, -22], [-34, 30], [36, 28],
    ];

    for (let i = 0; i < TOTAL_BOTS; i++) {
      const [sx, sz] = spawnRing[i % spawnRing.length];
      const sy = groundHeightAt(sx, sz);
      const rig = this.makeRig(false, i);
      rig.root.position.set(sx, sy, sz);
      const yaw = Math.atan2(-sx, -sz);
      rig.root.rotation.y = yaw;
      this.scene.add(rig.root);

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
        fireCooldown: 0.7 + Math.random() * 1.4,
        waypointX: sx * 0.55,
        waypointZ: sz * 0.55,
        strafeDir: i % 2 === 0 ? 1 : -1,
        stateTimer: 1.5 + Math.random() * 2.5,
        firingNow: false,
        hitRadius: 0.62,
      });
    }
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase !== 'playing') {
      document.exitPointerLock?.();
      this.keys.clear();
      this.fireHeld = false;
      this.touchFireHeld = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.draggingLook = false;
    }
    this.pushHudSnapshot();
  }

  public startMatch(): void {
    this.audio.unlock();
    this.px = 0;
    this.pz = 19.5;
    this.py = groundHeightAt(this.px, this.pz);
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.playerYaw = Math.PI; // Looking toward DESHI DHABA landmark!
    this.playerPitch = -0.05;
    this.playerHp = this.maxHp;
    this.damageGhostHp = this.maxHp;
    this.grounded = true;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.crouching = false;
    this.sprinting = false;
    this.scope = 0;
    this.weapon = createInitialWeapon();
    this.zone = createInitialZone();
    this.kills = 0;
    this.damageDealt = 0;
    this.headshots = 0;
    this.survivalTime = 0;
    this.hitMarker = 'none';
    this.hitMarkerTimer = 0;
    this.damageDirAngle = null;
    this.damageFlash = 0;
    this.killFeed = [];
    this.endSnapshot = null;
    this.noticeText = 'Match Shuru! Sabko Harao!';
    this.noticeTimer = 2.8;
    this.cameraTrauma = 0;
    this.hitstopTimer = 0;

    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    this.playerRig.root.visible = true;

    // Reset loot
    for (const item of this.world.lootItems) {
      item.collected = false;
      item.respawnTimer = 0;
    }
    this.world.lootMeshes.forEach((m) => (m.visible = true));

    this.spawnBots();
    this.setPhase('playing');
    this.syncDomTelemetry();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  public returnToTitle(): void {
    this.scope = 0;
    this.playerRig.root.visible = true;
    this.setPhase('title');
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.pushHudSnapshot();
  }

  public triggerReload(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (tryStartReload(this.weapon)) {
      this.audio.playReloadSequence();
      this.noticeText = 'AKM Reload Ho Rahi Hai...';
      this.noticeTimer = 1.6;
      this.pushHudSnapshot();
    }
  }

  public cycleScope(): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.scope = cycleScopeMode(this.scope);
    this.audio.playScopeToggle();
    this.playerRig.root.visible = this.scope === 0;
    this.pushHudSnapshot();
  }

  public toggleCrouch(): void {
    if (this.phase !== 'playing') return;
    this.crouching = !this.crouching;
    if (this.crouching) this.sprinting = false;
    this.pushHudSnapshot();
  }

  public triggerJump(): void {
    if (this.phase !== 'playing') return;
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
    document.body.dataset.alive = String(this.getAliveBotsCount() + (this.playerHp > 0 ? 1 : 0));
    document.body.dataset.hp = String(Math.round(this.playerHp));
    document.body.dataset.kills = String(this.kills);
    document.body.dataset.ammo = `${this.weapon.magAmmo}/${this.weapon.reserveAmmo}`;
    document.body.dataset.scope = String(this.scope);
    document.body.dataset.zone = String(this.zone.phase + 1);
  }

  private pushHudSnapshot(): void {
    const aliveBots = this.getAliveBotsCount();
    const out = isPointOutsideZone(this.px, this.pz, this.zone);
    this.syncDomTelemetry();
    this.callbacks.onHudUpdate({
      phase: this.phase,
      hp: Math.round(this.playerHp),
      maxHp: this.maxHp,
      damageGhostHp: Math.round(this.damageGhostHp),
      alive: aliveBots + (this.playerHp > 0 ? 1 : 0),
      totalPlayers: TOTAL_PLAYERS,
      kills: this.kills,
      ammo: this.weapon.magAmmo,
      magSize: this.weapon.magSize,
      reserveAmmo: this.weapon.reserveAmmo,
      reloading: this.weapon.reloading,
      reloadProgress: this.weapon.reloading
        ? 1 - Math.max(0, this.weapon.reloadTimer / this.weapon.reloadDuration)
        : 0,
      scope: this.scope,
      crouching: this.crouching,
      sprinting: this.sprinting,
      muted: this.audio.isMuted(),
      outsideZone: out,
      zonePhase: this.zone.phase + 1,
      zoneShrinking: this.zone.shrinking,
      zoneTimer: Math.max(0, Math.ceil(this.zone.timer)),
      zoneDistance: Math.round(distanceToSafeZone(this.px, this.pz, this.zone)),
      hitMarker: this.hitMarker,
      damageDirAngle: this.damageDirAngle,
      damageFlash: this.damageFlash,
      pointerLocked: this.pointerLocked,
      modelStatus: this.modelStatus,
      noticeText: this.noticeTimer > 0 ? this.noticeText : '',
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
    tr.mesh.scale.set(1, 1, Math.min(dist, 24));
    tr.mesh.visible = true;
    tr.life = 0.085;
    tr.maxLife = 0.085;
  }

  /** Compute ground + rooftop + climbable stair height beneath (x, z) given current actor Y. */
  private getSupportHeight(x: number, z: number, currentY: number): number {
    let best = groundHeightAt(x, z);
    const stairH = sampleStairHeight(x, z, this.world.stairRamps);
    if (stairH !== null && stairH <= currentY + 1.05 && stairH > best) {
      best = stairH;
    }
    const cols = this.world.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c.isWalkableSurface) continue;
      if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) {
        if (c.maxY <= currentY + 0.85 && c.maxY > best) {
          best = c.maxY;
        }
      }
    }
    return best;
  }

  /** Resolve horizontal circle-vs-AABB collisions while allowing walking onto stairs & roofs. */
  private resolveHorizontalCollisions(x: number, y: number, z: number, radius: number): [number, number] {
    let nx = x;
    let nz = z;
    // Soft outer terrain perimeter
    const d = Math.hypot(nx, nz);
    const maxR = WORLD_PLAY_RADIUS + 18;
    if (d > maxR) {
      const s = maxR / d;
      nx *= s;
      nz *= s;
    }
    const cols = this.world.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      // Ignore surfaces at or below feet (walkable tops) or high overhead (roof slabs when inside house!)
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
          // Inside box edge: push out along shallowest axis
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
    const w = this.weapon;
    if (w.reloading || w.fireCooldown > 0) return;
    if (w.magAmmo <= 0) {
      this.triggerReload();
      return;
    }

    w.magAmmo -= 1;
    w.fireCooldown = w.fireInterval;
    w.heat = Math.min(8, w.heat + 1.2);

    // Punchy AKM recoil kick
    const recoilScale = this.crouching ? 0.65 : this.scope > 0 ? 0.72 : 1.0;
    w.recoilPitch += (0.017 + Math.random() * 0.009) * recoilScale;
    w.recoilYaw += (Math.random() - 0.5) * 0.012 * recoilScale;
    this.cameraTrauma = Math.min(0.65, this.cameraTrauma + 0.14);
    this.playerMuzzleTimer = 0.055;
    this.playerRig.weapon.muzzleFlash.visible = true;
    this.playerRig.weapon.muzzleFlash.rotation.z = Math.random() * Math.PI;
    this.playerRig.weapon.group.position.z += -0.07;

    this.audio.playAkmShot(0.95, false);

    // Raycast from center camera crosshair with spread
    const moving = Math.hypot(this.pvx, this.pvz) > 0.6;
    const spread = computeSpreadRadians(this.crouching, this.scope, moving, w.heat);
    _rayOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(_rayDir);
    _rayDir.x += (Math.random() - 0.5) * spread;
    _rayDir.y += (Math.random() - 0.5) * spread;
    _rayDir.z += (Math.random() - 0.5) * spread;
    _rayDir.normalize();

    // Check world obstacle hit distance first
    _raycaster.set(_rayOrigin, _rayDir);
    _raycaster.near = 0.5;
    _raycaster.far = 140;
    const wallHits = _raycaster.intersectObjects(this.world.raycastObstacles, false);
    let maxDist = wallHits.length > 0 ? wallHits[0].distance : 130;
    const hitPoint = _v2.copy(_rayOrigin).addScaledVector(_rayDir, maxDist);

    // Check hits against living AI bots (sphere/cylinder test for silky hit registration!)
    let hitBot: BotActor | null = null;
    let isHeadshot = false;
    let bestT = maxDist;

    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive) continue;
      // Check headshot sphere (top of head)
      _v3.set(bot.x, bot.y + 1.54, bot.z);
      const tHead = raySphereIntersect(_rayOrigin, _rayDir, _v3, 0.3);
      if (tHead !== null && tHead > 1.0 && tHead < bestT) {
        bestT = tHead;
        hitBot = bot;
        isHeadshot = true;
        continue;
      }
      // Body hit cylinder approximation (2 spheres stacked)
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
      hitPoint.copy(_rayOrigin).addScaledVector(_rayDir, bestT);
      const dmg = calculateBulletDamage(32, bestT, isHeadshot);
      hitBot.hp -= dmg;
      hitBot.flashTimer = 0.08;
      hitBot.rig.setHitFlash(true);
      this.damageDealt += dmg;
      this.spawnParticles(hitPoint.x, hitPoint.y, hitPoint.z, isHeadshot ? 12 : 7, isHeadshot ? 0xff4500 : 0xdc2626, 5.2, 0.14);

      if (hitBot.hp <= 0) {
        hitBot.alive = false;
        hitBot.hp = 0;
        hitBot.koTimer = 0.5;
        this.activeAttackers.delete(hitBot.id);
        this.kills += 1;
        if (isHeadshot) this.headshots += 1;
        this.hitMarker = 'kill';
        this.hitMarkerTimer = 0.34;
        this.hitstopTimer = 0.04;
        this.audio.playHitMarker(true, true);
        this.pushKillFeed(
          isHeadshot
            ? `Aapne ${hitBot.name} ko Headshot mara!`
            : `Aapne ${hitBot.name} ko mara (AKM)`,
          true,
        );
        this.checkMatchEnd();
      } else {
        this.hitMarker = isHeadshot ? 'headshot' : 'hit';
        this.hitMarkerTimer = 0.18;
        if (isHeadshot) this.headshots += 1;
        this.audio.playHitMarker(isHeadshot, false);
      }
    } else if (wallHits.length > 0) {
      this.spawnParticles(hitPoint.x, hitPoint.y, hitPoint.z, 6, 0xc2a178, 3.8, 0.12);
    }

    // Muzzle tracer
    this.playerRig.weapon.muzzlePoint.getWorldPosition(_v1);
    this.spawnTracer(_v1, hitPoint);
    this.spawnParticles(_v1.x, _v1.y, _v1.z, 3, 0xffd166, 2.4, 0.09, 0.6);

    if (w.magAmmo === 0 && w.reserveAmmo > 0) {
      this.triggerReload();
    }
    this.pushHudSnapshot();
  }

  private damagePlayer(amount: number, sourceX: number, sourceZ: number, label = 'Dushman'): void {
    if (this.phase !== 'playing' || this.playerHp <= 0) return;
    this.playerHp = Math.max(0, this.playerHp - amount);
    this.damageFlash = Math.min(0.85, this.damageFlash + 0.45);
    this.cameraTrauma = Math.min(0.75, this.cameraTrauma + 0.22);
    this.playerFlashTimer = 0.08;
    this.playerRig.setHitFlash(true);

    // Direction indicator relative to player facing
    const dx = sourceX - this.px;
    const dz = sourceZ - this.pz;
    const worldAngle = Math.atan2(dx, dz);
    this.damageDirAngle = worldAngle - this.playerYaw;
    this.audio.playPlayerHurt();

    if (this.playerHp <= 0) {
      this.pushKillFeed(`${label} ne aapko maar diya!`, false);
      this.checkMatchEnd();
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
      if (res.snapshot.won) {
        this.audio.playVictory();
      } else {
        this.audio.playDefeat();
      }
      this.setPhase('gameover');
    }
  }

  private updatePlayer(dt: number): void {
    // Movement input vector relative to camera yaw
    let fwd = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;

    // Combine touch joystick
    fwd += -this.touchMoveY;
    right += this.touchMoveX;

    const len = Math.hypot(fwd, right);
    if (len > 1) {
      fwd /= len;
      right /= len;
    }

    const wantSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint) &&
      fwd > 0.25 &&
      !this.crouching &&
      this.scope === 0;
    this.sprinting = wantSprint;

    const maxSpeed = this.crouching ? 3.8 : this.scope > 0 ? 4.4 : this.sprinting ? 10.6 : 6.9;
    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    // Forward direction is (+sinY, +cosY) when player faces yaw
    const targetVx = (sinY * fwd - cosY * right) * maxSpeed;
    const targetVz = (cosY * fwd + sinY * right) * maxSpeed;

    const accel = 1 - Math.exp(-(this.grounded ? 14 : 6) * dt);
    this.pvx += (targetVx - this.pvx) * accel;
    this.pvz += (targetVz - this.pvz) * accel;

    // Jump buffering & coyote time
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
        this.audio.playFootstep(true);
      }
    }

    // Gravity
    this.pvy -= 23.5 * dt;
    this.py += this.pvy * dt;

    // Integrate horizontal & resolve collisions
    const nextX = this.px + this.pvx * dt;
    const nextZ = this.pz + this.pvz * dt;
    const [rx, rz] = this.resolveHorizontalCollisions(nextX, this.py, nextZ, 0.5);
    this.px = rx;
    this.pz = rz;

    const supportY = this.getSupportHeight(this.px, this.pz, this.py);
    if (this.py <= supportY) {
      if (!this.grounded && this.pvy < -4) {
        this.audio.playFootstep(true);
      }
      this.py = supportY;
      this.pvy = 0;
      this.grounded = true;
    } else if (this.py - supportY < 0.25 && this.pvy <= 0) {
      this.py = supportY;
      this.pvy = 0;
      this.grounded = true;
    }

    // Update character rig transform & animation state
    const hSpeed = Math.hypot(this.pvx, this.pvz);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.setCrouchPose(this.crouching, dt);
    if (hSpeed > 5.8) this.playerRig.setAnimState('run', hSpeed / 9.2);
    else if (hSpeed > 0.55) this.playerRig.setAnimState('walk', hSpeed / 5.2);
    else this.playerRig.setAnimState('idle', 1);
    this.playerRig.updateMixer(dt);

    // Distance-synced footsteps
    if (this.grounded && hSpeed > 1.2) {
      this.stepAccum += hSpeed * dt;
      const stride = this.sprinting ? 2.55 : 2.15;
      if (this.stepAccum >= stride) {
        this.stepAccum = 0;
        this.audio.playFootstep(this.sprinting);
      }
    }

    // Weapon timers & firing
    const { reloadFinished } = stepWeaponTimers(this.weapon, dt);
    if (reloadFinished) {
      this.noticeText = 'Reload Poora Hua!';
      this.noticeTimer = 1.2;
    }
    if ((this.fireHeld || this.touchFireHeld || this.keys.has('KeyF')) && !this.weapon.reloading) {
      this.firePlayerWeapon();
    }

    // Smooth weapon kick recovery
    const restZ = this.playerRig.isGlb ? 0.34 : 0.36;
    this.playerRig.weapon.group.position.z += (restZ - this.playerRig.weapon.group.position.z) * (1 - Math.exp(-16 * dt));

    if (this.playerMuzzleTimer > 0) {
      this.playerMuzzleTimer -= dt;
      if (this.playerMuzzleTimer <= 0) this.playerRig.weapon.muzzleFlash.visible = false;
    }
    if (this.playerFlashTimer > 0) {
      this.playerFlashTimer -= dt;
      if (this.playerFlashTimer <= 0) this.playerRig.setHitFlash(false);
    }

    // Loot pickups
    for (let i = 0; i < this.world.lootItems.length; i++) {
      const item = this.world.lootItems[i];
      if (item.collected) continue;
      if (Math.hypot(this.px - item.x, this.pz - item.z) < 1.9 && Math.abs(this.py - item.y) < 1.6) {
        if (item.kind === 'medkit' && this.playerHp < this.maxHp) {
          this.playerHp = Math.min(this.maxHp, this.playerHp + 40);
          item.collected = true;
          item.respawnTimer = 28;
          this.audio.playPickup();
          this.noticeText = '+40 HP Medkit Mil Gaya!';
          this.noticeTimer = 2.0;
          this.pushHudSnapshot();
        } else if (item.kind === 'ammo') {
          this.weapon.reserveAmmo = Math.min(240, this.weapon.reserveAmmo + 60);
          item.collected = true;
          item.respawnTimer = 24;
          this.audio.playPickup();
          this.noticeText = '+60 AKM Goliyan Mil Gayi!';
          this.noticeTimer = 2.0;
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

      // Zone damage for bots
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

      // Compute distance & line-of-sight to player
      const dxP = this.px - bot.x;
      const dzP = this.pz - bot.z;
      const distP = Math.hypot(dxP, dzP);
      const outZone = isPointOutsideZone(bot.x, bot.z, this.zone);
      let moveX = 0;
      let moveZ = 0;
      let wantShootPlayer = false;

      if (outZone) {
        // Priority 1: Run safely back into the circle
        const cx = this.zone.targetCenterX - bot.x;
        const cz = this.zone.targetCenterZ - bot.z;
        const cl = Math.hypot(cx, cz) || 1;
        moveX = cx / cl;
        moveZ = cz / cl;
      } else if (distP < 44 && this.phase === 'playing' && this.playerHp > 0) {
        // Distinct 3-role AI policies!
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
          wantShootPlayer = distP < 30;
        } else if (bot.role === 'flanker') {
          if (bot.stateTimer <= 0) {
            bot.strafeDir *= -1;
            bot.stateTimer = 2.4 + Math.random() * 1.8;
          }
          const pull = distP > 22 ? 0.55 : distP < 12 ? -0.35 : 0.05;
          moveX = dirX * pull - dirZ * bot.strafeDir * 0.9;
          moveZ = dirZ * pull + dirX * bot.strafeDir * 0.9;
          wantShootPlayer = distP < 34;
        } else {
          // marksman keeps medium-long distance and strafes gently
          const pull = distP > 34 ? 0.4 : distP < 19 ? -0.6 : 0;
          moveX = dirX * pull - dirZ * bot.strafeDir * 0.45;
          moveZ = dirZ * pull + dirX * bot.strafeDir * 0.45;
          wantShootPlayer = distP < 42;
        }
      } else {
        // Patrol toward village landmarks/safe center
        if (bot.stateTimer <= 0 || Math.hypot(bot.waypointX - bot.x, bot.waypointZ - bot.z) < 2.2) {
          const ang = Math.random() * Math.PI * 2;
          const r = 8 + Math.random() * Math.max(8, this.zone.targetRadius * 0.78);
          bot.waypointX = this.zone.targetCenterX + Math.cos(ang) * r;
          bot.waypointZ = this.zone.targetCenterZ + Math.sin(ang) * r;
          bot.stateTimer = 3.5 + Math.random() * 3;
        }
        const wx = bot.waypointX - bot.x;
        const wz = bot.waypointZ - bot.z;
        const wl = Math.hypot(wx, wz) || 1;
        moveX = wx / wl;
        moveZ = wz / wl;
      }

      const speed = outZone ? 5.6 : bot.role === 'chaser' ? 4.4 : bot.role === 'flanker' ? 4.9 : 3.3;
      const nx = bot.x + moveX * speed * dt;
      const nz = bot.z + moveZ * speed * dt;
      const [rx, rz] = this.resolveHorizontalCollisions(nx, bot.y, nz, 0.52);
      const movedDist = Math.hypot(rx - bot.x, rz - bot.z);
      // Unstick gently if blocked by brick wall
      if (movedDist < 0.01 && Math.hypot(moveX, moveZ) > 0.2) {
        bot.strafeDir *= -1;
        bot.waypointX = -bot.waypointX * 0.4;
        bot.waypointZ = -bot.waypointZ * 0.4;
      }
      bot.x = rx;
      bot.z = rz;
      bot.y = this.getSupportHeight(bot.x, bot.z, bot.y);

      // Rotate toward player when engaged, else movement direction
      const targetYaw = wantShootPlayer ? Math.atan2(dxP, dzP) : Math.atan2(moveX, moveZ);
      if (Math.hypot(moveX, moveZ) > 0.1 || wantShootPlayer) {
        let diff = targetYaw - bot.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        bot.yaw += diff * (1 - Math.exp(-8 * dt));
      }

      // Sync bot rig & animation
      bot.rig.root.position.set(bot.x, bot.y, bot.z);
      bot.rig.root.rotation.y = bot.yaw;
      const bSpeed = movedDist / Math.max(0.001, dt);
      if (bSpeed > 4.2) bot.rig.setAnimState('run', bSpeed / 6.5);
      else if (bSpeed > 0.4) bot.rig.setAnimState('walk', bSpeed / 3.8);
      else bot.rig.setAnimState('idle', 1);
      bot.rig.updateMixer(dt);

      // Fair attack token pool shooting at player
      if (wantShootPlayer && bot.fireCooldown <= 0 && this.hasLineOfSight(bot.x, bot.y + 1.4, bot.z, this.px, this.py + 1.25, this.pz)) {
        if (acquireAttackToken(this.activeAttackers, bot.id)) {
          bot.fireCooldown = bot.role === 'marksman' ? 1.15 + Math.random() * 0.55 : 0.72 + Math.random() * 0.45;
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
          const distVol = Math.max(0.08, 0.55 - distP / 85);
          this.audio.playAkmShot(distVol, true);
          // Fair hit chance scaled by distance
          const accuracy = bot.role === 'marksman' ? 0.52 : 0.36;
          if (Math.random() < accuracy * Math.max(0.35, 1 - distP / 58)) {
            const dmg = bot.role === 'marksman' ? 10 : 6;
            this.damagePlayer(dmg, bot.x, bot.z, bot.name);
          }
        }
      } else if (!wantShootPlayer) {
        this.activeAttackers.delete(bot.id);
      }

      // Light bot-vs-bot combat so the lobby naturally thins like a real BR match!
      if (!wantShootPlayer && bot.fireCooldown <= 0 && this.phase === 'playing') {
        for (let j = i + 1; j < this.bots.length; j++) {
          const other = this.bots[j];
          if (!other.alive) continue;
          const dd = Math.hypot(other.x - bot.x, other.z - bot.z);
          if (dd < 26) {
            bot.fireCooldown = 1.6 + Math.random() * 1.2;
            other.hp -= 16;
            other.flashTimer = 0.07;
            other.rig.setHitFlash(true);
            bot.rig.weapon.muzzlePoint.getWorldPosition(_v1);
            _v2.set(other.x, other.y + 1.2, other.z);
            this.spawnTracer(_v1, _v2);
            if (other.hp <= 0) {
              other.alive = false;
              other.koTimer = 0.5;
              this.activeAttackers.delete(other.id);
              this.pushKillFeed(`${bot.name} ne ${other.name} ko mara`, false);
              this.checkMatchEnd();
            }
            break;
          }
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
    const hits = _raycaster.intersectObjects(this.world.raycastObstacles, false);
    return hits.length === 0;
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'title') {
      // Smooth live world camera flyover orbiting the DESHI DHABA landmark!
      this.flyoverAngle += dt * 0.14;
      const rad = 28;
      const cx = Math.sin(this.flyoverAngle) * rad;
      const cz = -4 + Math.cos(this.flyoverAngle) * rad;
      const cy = 9.5 + Math.sin(this.flyoverAngle * 1.7) * 2.2;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(0, 2.6, -12);
      this.camera.fov += (58 - this.camera.fov) * (1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
      return;
    }

    // Smooth FOV interpolation (scope 2x/4x + sprint kick!)
    const targetFov = this.scope === 4 ? 19 : this.scope === 2 ? 32 : this.sprinting ? 69 : 62;
    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-14 * dt));
    this.camera.fov = this.currentFov;
    this.camera.updateProjectionMatrix();

    const pitch = Math.max(-1.05, Math.min(0.85, this.playerPitch + this.weapon.recoilPitch));
    const yaw = this.playerYaw + this.weapon.recoilYaw;
    const shoulderY = this.crouching ? 1.25 : 1.78;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    if (this.scope > 0) {
      // Crisp scoped eye-level aiming
      _camGoal.set(this.px + sinY * 0.35, this.py + shoulderY - 0.06, this.pz + cosY * 0.35);
      _lookGoal.set(
        _camGoal.x + sinY * Math.cos(pitch) * 40,
        _camGoal.y + Math.sin(pitch) * 40,
        _camGoal.z + cosY * Math.cos(pitch) * 40,
      );
      this.camPosCurrent.copy(_camGoal);
      this.camLookCurrent.copy(_lookGoal);
    } else {
      // Over-the-right-shoulder TPP camera with wall pull-in raycast!
      const backDist = 4.55;
      const rightOffset = 0.88;
      const anchorX = this.px - cosY * rightOffset;
      const anchorY = this.py + shoulderY;
      const anchorZ = this.pz + sinY * rightOffset;

      const offsetX = -sinY * Math.cos(pitch) * backDist;
      const offsetY = -Math.sin(pitch) * backDist * 0.72 + 0.45;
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
      if (hits.length > 0) {
        actualDist = Math.max(0.85, hits[0].distance - 0.35);
      }

      _camGoal.copy(_rayOrigin).addScaledVector(_rayDir, actualDist);
      const groundAtCam = groundHeightAt(_camGoal.x, _camGoal.z) + 0.45;
      if (_camGoal.y < groundAtCam) _camGoal.y = groundAtCam;

      _lookGoal.set(
        anchorX + sinY * Math.cos(pitch) * 32,
        anchorY + Math.sin(pitch) * 32,
        anchorZ + cosY * Math.cos(pitch) * 32,
      );

      const damp = 1 - Math.exp(-16 * dt);
      this.camPosCurrent.lerp(_camGoal, damp);
      this.camLookCurrent.lerp(_lookGoal, damp);
    }

    this.camera.position.copy(this.camPosCurrent);
    this.camera.lookAt(this.camLookCurrent);

    // Decaying trauma^2 screen shake
    if (this.cameraTrauma > 0.001) {
      const shake = this.cameraTrauma * this.cameraTrauma;
      this.camera.rotation.z += (Math.random() - 0.5) * shake * 0.06;
      this.camera.rotation.x += (Math.random() - 0.5) * shake * 0.04;
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.1);
    }
  }

  private updateFx(dt: number): void {
    // Update particles ring buffer in-place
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

    // Update tracers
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

    // Always animate world ambient visuals (sky, blue zone energy, tandoor flicker)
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
      // Sim-level hitstop (freezes sim physics briefly on kills while camera & FX keep ticking!)
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.survivalTime += dt;
        // Zone progression & player outside-zone damage
        const zRes = stepZoneState(this.zone, dt);
        this.zone = zRes.zone;
        if (zRes.startedShrinking) {
          this.noticeText = 'Blue Zone Chota Ho Raha Hai!';
          this.noticeTimer = 3.2;
        }
        if (isPointOutsideZone(this.px, this.pz, this.zone)) {
          this.playerHp = Math.max(0, this.playerHp - this.zone.damagePerSec * dt);
          this.damageFlash = Math.min(0.45, this.damageFlash + dt * 0.4);
          if (this.playerHp <= 0) {
            this.pushKillFeed('Blue Zone me maare gaye!', false, true);
            this.checkMatchEnd();
          }
        }

        this.updatePlayer(dt);
        this.updateBots(dt);
        this.world.physicsWorld.step(1 / 60, dt, 2);
      }

      // Smooth trailing damage ghost HP bar
      if (this.damageGhostHp > this.playerHp) {
        this.damageGhostHp += (this.playerHp - this.damageGhostHp) * (1 - Math.exp(-3.2 * dt));
      } else {
        this.damageGhostHp = this.playerHp;
      }
      if (this.hitMarkerTimer > 0) {
        this.hitMarkerTimer -= dt;
        if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
      }
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.15);
      if (this.noticeTimer > 0) this.noticeTimer -= dt;

      // Crosshair dynamic spread pushed via direct ref callback (no React re-render!)
      const moving = Math.hypot(this.pvx, this.pvz) > 0.6;
      const spreadPx =
        10 +
        (this.crouching ? -3 : 0) +
        (moving ? 7 : 0) +
        this.weapon.heat * 2.6;
      this.callbacks.onCrosshairSpread(Math.max(5, Math.min(34, spreadPx)));

      // Minimap push (smooth 12Hz canvas update)
      this.callbacks.onMinimapUpdate({
        playerX: this.px,
        playerZ: this.pz,
        playerYaw: this.playerYaw,
        zone: this.zone,
        bots: this.bots.map((b) => ({
          x: b.x,
          z: b.z,
          firing: b.firingNow,
          alive: b.alive,
        })),
        buildings: this.world.buildings,
      });

      // Throttled HUD snapshot push (<= 8Hz)
      this.hudPushAccum += dt;
      if (this.hudPushAccum >= 0.125) {
        this.hudPushAccum = 0;
        this.pushHudSnapshot();
      }
    } else if (this.phase === 'title') {
      // Idle animated soldiers in live village during title flyover
      for (const b of this.bots) {
        if (b.alive) {
          b.rig.setAnimState('idle', 1);
          b.rig.updateMixer(dt);
        }
      }
      this.playerRig.setAnimState('idle', 1);
      this.playerRig.updateMixer(dt);
    }

    this.updateFx(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      // Mandatory software-WebGL pacing using WebGL2 fenceSync + 80ms rest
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
    if (e.code === 'Space') {
      e.preventDefault();
      this.triggerJump();
    } else if (e.code === 'KeyC') {
      this.toggleCrouch();
    } else if (e.code === 'KeyR') {
      this.triggerReload();
    } else if (e.code === 'KeyQ' || e.code === 'Digit2') {
      this.cycleScope();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.fireHeld = false;
    this.touchFireHeld = false;
    this.draggingLook = false;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if ((e.target as HTMLElement)?.closest('[data-ui="true"]')) return;
    this.audio.unlock();
    if (e.button === 2) {
      this.cycleScope();
      return;
    }
    this.fireHeld = true;
    this.draggingLook = true;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    const sens = this.scope === 4 ? 0.0014 : this.scope === 2 ? 0.0022 : 0.0038;
    if (this.pointerLocked) {
      this.playerYaw -= e.movementX * sens;
      this.playerPitch = Math.max(-0.92, Math.min(0.75, this.playerPitch - e.movementY * sens));
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.playerYaw -= dx * sens * 1.1;
      this.playerPitch = Math.max(-0.92, Math.min(0.75, this.playerPitch - dy * sens * 1.1));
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
    if (this.phase !== 'playing' || this.lookTouchId === null) return;
    const sens = this.scope === 4 ? 0.0018 : this.scope === 2 ? 0.0028 : 0.0046;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.lookTouchId) {
        const dx = t.clientX - this.lastDragX;
        const dy = t.clientY - this.lastDragY;
        this.lastDragX = t.clientX;
        this.lastDragY = t.clientY;
        this.playerYaw -= dx * sens;
        this.playerPitch = Math.max(-0.92, Math.min(0.75, this.playerPitch - dy * sens));
      }
    }
  };

  private handleTouchEnd = (e: TouchEvent): void => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.lookTouchId) {
        this.lookTouchId = null;
      }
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
    window.cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timerId);
    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    dom.removeEventListener('mousedown', this.handleMouseDown);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('touchstart', this.handleTouchStart);
    dom.removeEventListener('touchmove', this.handleTouchMove);
    dom.removeEventListener('touchend', this.handleTouchEnd);
    dom.removeEventListener('touchcancel', this.handleTouchEnd);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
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
