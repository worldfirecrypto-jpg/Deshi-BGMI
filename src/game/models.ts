import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getOutfitSpec } from './rules';
import type { ActionPoseInput, ArmorState, EmoteId, OutfitId, VehicleKind, WeaponId } from './types';
import type { TextureBundle } from './textures';

export interface WeaponMeshHandle {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  gunMeshes: Record<WeaponId, THREE.Group>;
}

export interface CharacterRig {
  root: THREE.Group;
  modelContainer: THREE.Group;
  weapon: WeaponMeshHandle;
  isGlb: boolean;
  mixer: THREE.AnimationMixer | null;
  actions: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
  };
  currentAnim: 'idle' | 'walk' | 'run';
  gaitPhase: number;
  emotePhase: number;
  flashMeshes: THREE.Mesh[];
  originalColors: Map<THREE.Mesh, THREE.Color>;
  outfitGroup: THREE.Group;
  armorGroup: THREE.Group;
  parachuteGroup: THREE.Group;
  uniformMaterials: THREE.MeshStandardMaterial[];
  setAnimState: (state: 'idle' | 'walk' | 'run', speedRatio?: number) => void;
  setCrouchPose: (crouched: boolean, dt: number) => void;
  applyEmotePose: (emote: EmoteId | null, dt: number) => void;
  applyActionOverlay: (state: ActionPoseInput, dt: number) => void;
  applyOutfit: (outfitId: OutfitId) => void;
  applyArmor: (armor: ArmorState) => void;
  setActiveWeapon: (weaponId: WeaponId) => void;
  updateMixer: (dt: number) => void;
  setHitFlash: (active: boolean) => void;
}

export interface VehicleRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  mixer?: THREE.AnimationMixer | null;
  wheelAction?: THREE.AnimationAction | null;
  isGlb?: boolean;
}

export interface GlbSoldierAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface GlbGenericAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const SOLDIER_GLB_URL = 'https://threejs.org/examples/models/gltf/Soldier.glb';
const TRUCK_GLB_URL =
  'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CesiumMilkTruck/glTF-Binary/CesiumMilkTruck.glb';
const PARROT_GLB_URL =
  'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Parrot.glb';
const CRATE_GLB_URL =
  'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/BoxTextured/glTF-Binary/BoxTextured.glb';

/** Build all 4 detailed 3D weapons (AKM, M416, AWM Sniper, Deshi Katta) and switch visibility cleanly. */
export function buildWeaponPack(textures: TextureBundle): WeaponMeshHandle {
  const group = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.015,
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.05,
  });
  const metalDarkMat = new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.32, metalness: 0.88 });
  const metalSteelMat = new THREE.MeshStandardMaterial({ color: 0x414852, roughness: 0.28, metalness: 0.92 });
  const awmGreenMat = new THREE.MeshStandardMaterial({ color: 0x4d6b3c, roughness: 0.52, metalness: 0.2 });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x67e8f9,
    roughness: 0.1,
    metalness: 0.25,
    clearcoat: 1.0,
    emissive: 0x0e7490,
    emissiveIntensity: 0.25,
  });

  // 1. AKM (7.62mm)
  const akm = new THREE.Group();
  akm.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.28), metalDarkMat)));
  const akStock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.095, 0.27), woodMat);
  akStock.position.set(0, -0.025, -0.265);
  akStock.rotation.x = 0.12;
  const akMag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.15, 0.068), metalSteelMat);
  akMag.position.set(0, -0.11, 0.075);
  akMag.rotation.x = -0.32;
  const akHand = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.062, 0.2), woodMat);
  akHand.position.set(0, 0.008, 0.23);
  const akBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.36, 10), metalDarkMat);
  akBarrel.rotation.x = Math.PI / 2;
  akBarrel.position.set(0, 0.012, 0.45);
  const akScope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 12), metalDarkMat);
  akScope.rotation.x = Math.PI / 2;
  akScope.position.set(0, 0.095, 0.02);
  const akLens = new THREE.Mesh(new THREE.CircleGeometry(0.02, 10), lensMat);
  akLens.position.set(0, 0.095, 0.112);
  akm.add(akStock, akMag, akHand, akBarrel, akScope, akLens);

  // 2. M416 (5.56mm)
  const m416 = new THREE.Group();
  m416.add(new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.078, 0.3), metalDarkMat));
  const mStock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.1, 0.22), metalSteelMat);
  mStock.position.set(0, -0.01, -0.24);
  const mRail = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.056, 0.26), metalSteelMat);
  mRail.position.set(0, 0.012, 0.26);
  const mBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.011, 0.26, 8), metalDarkMat);
  mBarrel.rotation.x = Math.PI / 2;
  mBarrel.position.set(0, 0.012, 0.48);
  const mMag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.06), metalDarkMat);
  mMag.position.set(0, -0.1, 0.06);
  const mDot = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.042, 0.09), metalDarkMat);
  mDot.position.set(0, 0.068, 0.02);
  const mGlass = new THREE.Mesh(new THREE.CircleGeometry(0.018, 10), lensMat);
  mGlass.position.set(0, 0.068, 0.068);
  m416.add(mStock, mRail, mBarrel, mMag, mDot, mGlass);

  // 3. AWM Sniper (.300 Magnum + 8x Scope)
  const awm = new THREE.Group();
  awm.add(new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.082, 0.44), awmGreenMat));
  const awStock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.11, 0.3), awmGreenMat);
  awStock.position.set(0, -0.02, -0.34);
  const awBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.62, 10), metalDarkMat);
  awBarrel.rotation.x = Math.PI / 2;
  awBarrel.position.set(0, 0.018, 0.52);
  const awBrake = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.075), metalSteelMat);
  awBrake.position.set(0, 0.018, 0.84);
  const awScope = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.32, 12), metalDarkMat);
  awScope.rotation.x = Math.PI / 2;
  awScope.position.set(0, 0.095, 0.06);
  const awBell = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.09, 12), metalSteelMat);
  awBell.rotation.x = Math.PI / 2;
  awBell.position.set(0, 0.095, 0.24);
  const awLens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), lensMat);
  awLens.position.set(0, 0.095, 0.288);
  awm.add(awStock, awBarrel, awBrake, awScope, awBell, awLens);

  // 4. Deshi Katta / Shotgun
  const katta = new THREE.Group();
  const kGrip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.13, 0.16), woodMat);
  kGrip.position.set(0, -0.06, -0.14);
  kGrip.rotation.x = 0.45;
  const kBody = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.075, 0.2), metalSteelMat);
  const kBarrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.42, 10), metalDarkMat);
  kBarrelL.rotation.x = Math.PI / 2;
  kBarrelL.position.set(-0.02, 0.018, 0.22);
  const kBarrelR = kBarrelL.clone();
  kBarrelR.position.x = 0.02;
  const kPump = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.055, 0.16), woodMat);
  kPump.position.set(0, -0.025, 0.19);
  katta.add(kGrip, kBody, kBarrelL, kBarrelR, kPump);

  m416.visible = false;
  awm.visible = false;
  katta.visible = false;

  group.add(akm, m416, awm, katta);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.015, 0.65);
  group.add(muzzlePoint);

  const flashGeo = new THREE.ConeGeometry(0.11, 0.34, 7);
  flashGeo.rotateX(Math.PI / 2);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.position.set(0, 0.015, 0.78);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  return {
    group,
    muzzlePoint,
    muzzleFlash,
    gunMeshes: { akm, m416, awm, katta },
  };
}

/** Populate visible Deshi Outfit accessories (Pagdi, Lal Gamcha, Kala Chashma, Commando Beret, Tie). */
function populateOutfitGroup(group: THREE.Group, outfitId: OutfitId, isGlb: boolean): void {
  while (group.children.length > 0) {
    const ch = group.children.pop()!;
    if ((ch as THREE.Mesh).geometry) (ch as THREE.Mesh).geometry.dispose();
  }
  const spec = getOutfitSpec(outfitId);
  const yNeck = isGlb ? 1.44 : 1.5;
  const yHead = isGlb ? 1.64 : 1.72;
  const zHead = isGlb ? 0.2 : 0;

  if (spec.hasGamcha) {
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(isGlb ? 0.135 : 0.16, isGlb ? 0.028 : 0.048, 8, 16),
      new THREE.MeshStandardMaterial({ color: spec.accentHex, roughness: 0.88 }),
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, isGlb ? yNeck - 0.02 : yNeck, isGlb ? 0.09 : 0.02);
    group.add(scarf);
    const flap = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.24, 0.028),
      new THREE.MeshStandardMaterial({ color: spec.accentHex, roughness: 0.88 }),
    );
    flap.position.set(0.085, (isGlb ? yNeck - 0.02 : yNeck) - 0.14, isGlb ? 0.145 : 0.17);
    flap.rotation.set(-0.12, 0, -0.1);
    group.add(flap);
  }

  if (spec.hasPagdi) {
    // Snug folded Punjabi/Haryanvi Pagdi seated directly around Soldier.glb skull crown
    const pagdiMat = new THREE.MeshStandardMaterial({ color: spec.accentHex, roughness: 0.82 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.145, 0.11, 14), pagdiMat);
    base.position.set(0, yHead + 0.03, zHead);
    const wrap1 = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.042, 8, 16), pagdiMat);
    wrap1.rotation.x = Math.PI / 2 - 0.22;
    wrap1.position.set(0, yHead + 0.02, zHead);
    const wrap2 = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.04, 8, 16), pagdiMat);
    wrap2.rotation.x = Math.PI / 2 + 0.22;
    wrap2.position.set(0, yHead + 0.055, zHead);
    const jewel = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, metalness: 0.85, roughness: 0.2 }),
    );
    jewel.position.set(0, yHead + 0.06, zHead + 0.148);
    group.add(base, wrap1, wrap2, jewel);
  }

  if (spec.hasBeret) {
    const beret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.175, 0.145, 0.065, 14),
      new THREE.MeshStandardMaterial({ color: 0x263318, roughness: 0.85 }),
    );
    beret.position.set(0.02, yHead + 0.07, zHead);
    beret.rotation.z = -0.2;
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.045, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.2 }),
    );
    badge.position.set(0.01, yHead + 0.06, zHead + 0.145);
    group.add(beret, badge);
  }

  if (spec.hasChashma) {
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x09090b,
      roughness: 0.08,
      metalness: 0.85,
      clearcoat: 1.0,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.2 });
    const leftLens = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.052, 0.025), glassMat);
    leftLens.position.set(-0.05, yHead - 0.04, zHead + 0.14);
    const rightLens = leftLens.clone();
    rightLens.position.x = 0.05;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.014, 0.022), frameMat);
    bridge.position.set(0, yHead - 0.02, zHead + 0.145);
    group.add(leftLens, rightLens, bridge);
  }

  if (spec.hasTie) {
    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.34, 0.03),
      new THREE.MeshStandardMaterial({ color: spec.accentHex, roughness: 0.55 }),
    );
    tie.position.set(0, yNeck - 0.2, isGlb ? 0.21 : 0.165);
    group.add(tie);
  }
}

/** Populate visible Level 1 / 2 / 3 Helmet & Bulletproof Vest gear on the character. */
function populateArmorGroup(group: THREE.Group, armor: ArmorState, isGlb: boolean): void {
  while (group.children.length > 0) {
    const ch = group.children.pop()!;
    if ((ch as THREE.Mesh).geometry) (ch as THREE.Mesh).geometry.dispose();
  }
  const yHead = isGlb ? 1.64 : 1.72;
  const zHead = isGlb ? 0.2 : 0;
  const yChest = isGlb ? 1.24 : 1.27;

  if (armor.helmetLevel > 0) {
    const hColor = armor.helmetLevel === 3 ? 0x18181b : armor.helmetLevel === 2 ? 0x2f435a : 0x5d6448;
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.185, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({ color: hColor, roughness: 0.38, metalness: 0.45 }),
    );
    helm.position.set(0, yHead + 0.04, zHead);
    group.add(helm);
    if (armor.helmetLevel === 3) {
      // Iconic Level 3 Spetsnaz face visor rim!
      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.06, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.3, metalness: 0.78 }),
      );
      visor.position.set(0, yHead + 0.02, zHead + 0.15);
      group.add(visor);
    }
  }

  if (armor.vestLevel > 0) {
    const vColor = armor.vestLevel === 3 ? 0x1c1917 : armor.vestLevel === 2 ? 0x334155 : 0x57534e;
    const vest = new THREE.Mesh(
      new THREE.BoxGeometry(0.49, 0.42, 0.33),
      new THREE.MeshStandardMaterial({ color: vColor, roughness: 0.55, metalness: 0.35 }),
    );
    vest.position.set(0, yChest, 0);
    group.add(vest);
  }
}

/** Build the iconic Deshi Tiranga Parachute (Saffron / White / Green canopy + Ashoka Chakra + suspension cords). */
function buildTirangaParachute(): THREE.Group {
  const g = new THREE.Group();
  g.visible = false;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f97316'; // Saffron
  ctx.fillRect(0, 0, 512, 86);
  ctx.fillStyle = '#f8fafc'; // White
  ctx.fillRect(0, 86, 512, 84);
  ctx.fillStyle = '#16a34a'; // Green
  ctx.fillRect(0, 170, 512, 86);
  // Ashoka Chakra blue emblem in white stripe
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(256, 128, 30, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256, 128);
    ctx.lineTo(256 + Math.cos(a) * 29, 128 + Math.sin(a) * 29);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const radius = 2.65;
  const depth = 2.55;
  const scaleY = 0.62;
  const scaleZ = 0.68;
  const canopyBaseY = 2.62;
  const canopyGeo = new THREE.CylinderGeometry(radius, radius, depth, 20, 1, true, 0, Math.PI);
  canopyGeo.rotateZ(Math.PI / 2);
  canopyGeo.rotateY(Math.PI / 2);
  canopyGeo.scale(1, scaleY, scaleZ);
  canopyGeo.rotateX(0.14);
  const canopy = new THREE.Mesh(
    canopyGeo,
    new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.68 }),
  );
  canopy.position.set(0, canopyBaseY, -0.12);
  canopy.castShadow = true;
  g.add(canopy);

  // Suspension cords computed with exact canopy arc math so zero ends float!
  const cordMat = new THREE.LineBasicMaterial({ color: 0xf1f5f9 });
  const halfZ = depth * 0.5 * scaleZ * 0.88;
  const angles = [0.06, 0.35, Math.PI - 0.35, Math.PI - 0.06];
  for (const ang of angles) {
    const ax = Math.cos(ang) * radius;
    const ay = canopyBaseY + Math.sin(ang) * radius * scaleY;
    const handX = ax < 0 ? -0.34 : 0.34;
    for (const az of [-halfZ, halfZ]) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(handX, 1.48, 0.06),
        new THREE.Vector3(ax, ay, az - 0.12),
      ]);
      g.add(new THREE.Line(geo, cordMat));
    }
  }
  return g;
}

function loadGlbWithTimeout(url: string, timeoutMs = 6000): Promise<GlbGenericAsset | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    const loader = new GLTFLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (gltf) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve({ scene: gltf.scene, animations: gltf.animations || [] });
      },
      undefined,
      () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

export function loadGlbSoldierWithTimeout(timeoutMs = 5500): Promise<GlbSoldierAsset | null> {
  return loadGlbWithTimeout(SOLDIER_GLB_URL, timeoutMs);
}

export function loadGlbTruckWithTimeout(timeoutMs = 6000): Promise<GlbGenericAsset | null> {
  return loadGlbWithTimeout(TRUCK_GLB_URL, timeoutMs);
}

export function loadGlbParrotWithTimeout(timeoutMs = 5500): Promise<GlbGenericAsset | null> {
  return loadGlbWithTimeout(PARROT_GLB_URL, timeoutMs);
}

export function loadGlbCrateWithTimeout(timeoutMs = 4500): Promise<GlbGenericAsset | null> {
  return loadGlbWithTimeout(CRATE_GLB_URL, timeoutMs);
}

function collectFlashableMeshes(root: THREE.Object3D): {
  meshes: THREE.Mesh[];
  colors: Map<THREE.Mesh, THREE.Color>;
} {
  const meshes: THREE.Mesh[] = [];
  const colors = new Map<THREE.Mesh, THREE.Color>();
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      if (m.material && (m.material as THREE.MeshStandardMaterial).color) {
        meshes.push(m);
        colors.set(m, (m.material as THREE.MeshStandardMaterial).color.clone());
      }
    }
  });
  return { meshes, colors };
}

function createBaseEmoteController(
  modelContainer: THREE.Group,
  weaponGroup: THREE.Group,
  limbs?: {
    torso: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
  },
) {
  let emotePhase = 0;
  return (emote: EmoteId | null, dt: number) => {
    if (!emote) {
      modelContainer.rotation.x *= Math.exp(-10 * dt);
      modelContainer.rotation.z *= Math.exp(-10 * dt);
      modelContainer.position.y *= Math.exp(-10 * dt);
      weaponGroup.visible = true;
      return;
    }
    weaponGroup.visible = false;
    emotePhase += dt * 7.5;
    if (emote === 'bhangra') {
      modelContainer.position.y = Math.abs(Math.sin(emotePhase)) * 0.34;
      modelContainer.rotation.z = Math.sin(emotePhase * 0.5) * 0.22;
      modelContainer.rotation.y = Math.sin(emotePhase * 0.45) * 0.32;
      if (limbs) {
        limbs.leftArm.rotation.set(-2.5 + Math.sin(emotePhase) * 0.35, 0, -0.35);
        limbs.rightArm.rotation.set(-2.5 - Math.sin(emotePhase) * 0.35, 0, 0.35);
        limbs.leftLeg.rotation.x = Math.sin(emotePhase) * 0.55;
        limbs.rightLeg.rotation.x = -Math.sin(emotePhase) * 0.55;
      }
    } else if (emote === 'namaste') {
      modelContainer.position.y = 0;
      modelContainer.rotation.x = 0.18 + Math.sin(emotePhase * 0.45) * 0.08;
      if (limbs) {
        limbs.leftArm.rotation.set(-1.1, 0.58, 0.25);
        limbs.rightArm.rotation.set(-1.1, -0.58, -0.25);
        limbs.leftLeg.rotation.x = 0;
        limbs.rightLeg.rotation.x = 0;
      }
    } else if (emote === 'pushups') {
      const pump = (Math.sin(emotePhase * 0.72) + 1) * 0.5;
      modelContainer.rotation.x = 1.28;
      modelContainer.position.y = 0.38 + pump * 0.22;
      if (limbs) {
        limbs.leftArm.rotation.set(-1.35 + pump * 0.4, 0, -0.2);
        limbs.rightArm.rotation.set(-1.35 + pump * 0.4, 0, 0.2);
      }
    } else {
      // Victory Thumka!
      modelContainer.position.y = Math.abs(Math.sin(emotePhase * 1.1)) * 0.15;
      modelContainer.rotation.z = Math.sin(emotePhase) * 0.18;
      modelContainer.rotation.y = Math.sin(emotePhase * 0.5) * 0.25;
      if (limbs) {
        limbs.leftArm.rotation.set(-1.6, 0.2, -0.5);
        limbs.rightArm.rotation.set(-2.3 + Math.sin(emotePhase) * 0.4, 0, 0.45);
      }
    }
  };
}

/** High-craft 12-part procedural Deshi Tactical Soldier (instant offline/fallback model). */
export function createProceduralSoldierRig(
  textures: TextureBundle,
  isPlayer: boolean,
  variantIndex: number,
  contactShadowTex: THREE.CanvasTexture,
  initialOutfit: OutfitId = 'commando',
): CharacterRig {
  const root = new THREE.Group();
  const modelContainer = new THREE.Group();
  root.add(modelContainer);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 16),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  const spec = getOutfitSpec(initialOutfit);
  const enemyPalette = [
    { uniform: 0x6b5340, vest: 0x2c2520, pants: 0x3f3329 },
    { uniform: 0x3b4856, vest: 0x20262e, pants: 0x27303b },
    { uniform: 0x5c4f3d, vest: 0x27231d, pants: 0x362f25 },
  ][variantIndex % 3];

  const uniformMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? spec.uniformHex : enemyPalette.uniform,
    roughness: 0.85,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? spec.pantsHex : enemyPalette.pants,
    roughness: 0.88,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? spec.vestHex : enemyPalette.vest,
    roughness: 0.65,
    metalness: 0.25,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8f6241, roughness: 0.72 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x1e1d1a, roughness: 0.68 });

  const torso = new THREE.Group();
  torso.position.y = 0.92;
  modelContainer.add(torso);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.24), pantsMat);
  pelvis.position.y = 0.02;
  pelvis.castShadow = true;
  torso.add(pelvis);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.26), uniformMat);
  chest.position.y = 0.34;
  chest.castShadow = true;
  torso.add(chest);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.14), vestMat);
  pack.position.set(0, 0.37, -0.19);
  torso.add(pack);

  const head = new THREE.Group();
  head.position.y = 0.72;
  torso.add(head);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), skinMat);
  skull.castShadow = true;
  head.add(skull);
  const beard = new THREE.Mesh(
    new THREE.BoxGeometry(0.245, 0.095, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x1c1612, roughness: 0.95 }),
  );
  beard.position.set(0, -0.09, 0.045);
  head.add(beard);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.29, 0.52, 0);
  torso.add(leftArm);
  const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 4, 8), uniformMat);
  lUpper.position.y = -0.14;
  const lFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 4, 8), skinMat);
  lFore.position.set(0, -0.37, 0.09);
  lFore.rotation.x = -0.75;
  leftArm.add(lUpper, lFore);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.29, 0.52, 0);
  torso.add(rightArm);
  const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 4, 8), uniformMat);
  rUpper.position.y = -0.14;
  const rFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 4, 8), skinMat);
  rFore.position.set(0, -0.33, 0.14);
  rFore.rotation.x = -1.1;
  rightArm.add(rUpper, rFore);

  const weapon = buildWeaponPack(textures);
  weapon.group.position.set(-0.08, -0.34, 0.36);
  rightArm.add(weapon.group);
  rightArm.rotation.x = -0.32;
  leftArm.rotation.set(-0.62, 0.38, 0);

  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0.88, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.3, 4, 8), pantsMat);
    thigh.position.y = -0.22;
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.28, 4, 8), vestMat);
    shin.position.y = -0.58;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.26), bootMat);
    boot.position.set(0, -0.82, 0.05);
    leg.add(thigh, shin, boot);
    modelContainer.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const outfitGroup = new THREE.Group();
  const armorGroup = new THREE.Group();
  const parachuteGroup = buildTirangaParachute();
  modelContainer.add(outfitGroup, armorGroup);
  root.add(parachuteGroup);
  if (isPlayer) populateOutfitGroup(outfitGroup, initialOutfit, false);

  const { meshes: flashMeshes, colors: originalColors } = collectFlashableMeshes(modelContainer);
  const filteredFlash = flashMeshes.filter((m) => m !== weapon.muzzleFlash);
  const emoteHandler = createBaseEmoteController(modelContainer, weapon.group, {
    torso, leftArm, rightArm, leftLeg, rightLeg,
  });

  let crouchBlend = 0;
  let actionPhase = 0;

  return {
    root,
    modelContainer,
    weapon,
    isGlb: false,
    mixer: null,
    actions: {},
    currentAnim: 'idle',
    gaitPhase: Math.random() * Math.PI * 2,
    emotePhase: 0,
    flashMeshes: filteredFlash,
    originalColors,
    outfitGroup,
    armorGroup,
    parachuteGroup,
    uniformMaterials: [uniformMat],
    setAnimState(state, speedRatio = 1) {
      this.currentAnim = state;
      const freq = state === 'run' ? 11.5 : state === 'walk' ? 7.2 : 1.6;
      this.gaitPhase += freq * 0.016 * Math.max(0.5, speedRatio);
      const s = Math.sin(this.gaitPhase);
      if (state === 'idle') {
        leftLeg.rotation.x *= 0.85;
        rightLeg.rotation.x *= 0.85;
        torso.position.y = 0.92 - crouchBlend * 0.3 + Math.sin(this.gaitPhase) * 0.018;
        torso.rotation.x = 0.02 + crouchBlend * 0.22;
      } else {
        const amp = state === 'run' ? 0.62 : 0.38;
        leftLeg.rotation.x = s * amp;
        rightLeg.rotation.x = -s * amp;
        torso.position.y = 0.92 - crouchBlend * 0.3 + Math.abs(Math.cos(this.gaitPhase)) * (state === 'run' ? 0.06 : 0.03);
        torso.rotation.x = (state === 'run' ? 0.16 : 0.06) + crouchBlend * 0.22;
      }
    },
    setCrouchPose(crouched, dt) {
      const target = crouched ? 1 : 0;
      crouchBlend += (target - crouchBlend) * (1 - Math.exp(-12 * dt));
      modelContainer.scale.y = 1 - crouchBlend * 0.22;
    },
    applyEmotePose(emote, dt) {
      emoteHandler(emote, dt);
    },
    applyActionOverlay(state, dt) {
      actionPhase += dt * 4.5;
      parachuteGroup.visible = state.parachute === 'parachute';
      if (state.deadProgress > 0) {
        modelContainer.rotation.x = -state.deadProgress * 1.48;
        modelContainer.position.y = -state.deadProgress * 0.22;
        weapon.group.visible = false;
      } else if (state.parachute === 'plane_interior' || state.parachute === 'plane_flying') {
        modelContainer.position.y = -0.34;
        modelContainer.rotation.set(0.06, 0, Math.sin(actionPhase * 1.4) * 0.03);
        leftArm.rotation.set(-0.65, 0.25, 0.1);
        rightArm.rotation.set(-0.65, -0.25, -0.1);
        leftLeg.rotation.x = -1.42;
        rightLeg.rotation.x = -1.42;
        weapon.group.visible = false;
      } else if (state.parachute === 'freefall') {
        modelContainer.rotation.set(1.22, 0, Math.sin(actionPhase) * 0.08);
        modelContainer.position.y = 0.3;
        leftArm.rotation.set(-0.4, 0, -1.1);
        rightArm.rotation.set(-0.4, 0, 1.1);
        weapon.group.visible = false;
      } else if (state.parachute === 'parachute') {
        modelContainer.rotation.set(0.06, 0, Math.sin(actionPhase * 0.6) * 0.08);
        modelContainer.position.y = -0.14;
        parachuteGroup.rotation.z = Math.sin(actionPhase * 0.7) * 0.06;
        parachuteGroup.rotation.x = Math.cos(actionPhase * 0.55) * 0.04;
        leftArm.rotation.set(-2.4, 0, -0.25);
        rightArm.rotation.set(-2.4, 0, 0.25);
        weapon.group.visible = false;
      } else if (state.parachute === 'landing') {
        // Tactical forward Roll Landing!
        modelContainer.rotation.x += dt * 11.5;
        modelContainer.position.y = 0.22;
        weapon.group.visible = true;
      } else if (state.driving) {
        modelContainer.position.y = -0.28;
        modelContainer.rotation.set(0.06, 0, 0);
        leftArm.rotation.set(-1.1, 0.2, state.steer * 0.2);
        rightArm.rotation.set(-1.1, -0.2, state.steer * 0.2);
        weapon.group.visible = false;
      } else if (state.prone) {
        modelContainer.rotation.x = 1.45;
        modelContainer.position.y = 0.16;
        weapon.group.visible = true;
        if (state.proneCrawlSpeed > 0.2) {
          leftArm.rotation.x = -1.2 + Math.sin(actionPhase * 2) * 0.45;
          rightArm.rotation.x = -1.2 - Math.sin(actionPhase * 2) * 0.45;
        }
      } else if (state.vaultTimer > 0) {
        const p = Math.sin((state.vaultTimer / 0.48) * Math.PI);
        modelContainer.rotation.x = p * 0.55;
        modelContainer.position.y = p * 0.45;
        weapon.group.visible = true;
      } else {
        const damp = 1 - Math.exp(-12 * dt);
        weapon.group.visible = true;
        parachuteGroup.rotation.set(0, 0, 0);
        modelContainer.rotation.z += (-state.peek * 0.28 - modelContainer.rotation.z) * damp;
        if (state.hitFlinch > 0) {
          modelContainer.rotation.x = -state.hitFlinch * 0.22;
        } else {
          let rx = modelContainer.rotation.x % (Math.PI * 2);
          if (rx > Math.PI) rx -= Math.PI * 2;
          if (rx < -Math.PI) rx += Math.PI * 2;
          modelContainer.rotation.x = rx * Math.exp(-12 * dt);
        }
        modelContainer.position.y *= Math.exp(-10 * dt);
        if (state.throwTimer > 0) {
          leftArm.rotation.set(-0.5, 0, 0);
          rightArm.rotation.set(state.throwTimer > 0.28 ? -2.6 : -0.9, 0, 0.25);
        } else if (state.healTimer > 0) {
          leftArm.rotation.set(-1.1, 0.4, 0);
          rightArm.rotation.set(-1.1, -0.4, 0);
        } else {
          leftArm.rotation.set(-0.45, 0.15, 0);
          rightArm.rotation.set(-0.62, -0.1, 0);
        }
      }
    },
    applyOutfit(outfitId) {
      const o = getOutfitSpec(outfitId);
      uniformMat.color.setHex(o.uniformHex);
      pantsMat.color.setHex(o.pantsHex);
      vestMat.color.setHex(o.vestHex);
      populateOutfitGroup(outfitGroup, outfitId, false);
    },
    applyArmor(armor) {
      populateArmorGroup(armorGroup, armor, false);
    },
    setActiveWeapon(weaponId) {
      (Object.keys(weapon.gunMeshes) as WeaponId[]).forEach((id) => {
        weapon.gunMeshes[id].visible = id === weaponId;
      });
    },
    updateMixer() {},
    setHitFlash(active) {
      for (let i = 0; i < filteredFlash.length; i++) {
        const m = filteredFlash[i];
        const std = m.material as THREE.MeshStandardMaterial;
        if (active) {
          std.color.setHex(0xffffff);
          std.emissive.setHex(0x883311);
        } else {
          const orig = originalColors.get(m);
          if (orig) std.color.copy(orig);
          std.emissive.setHex(0x000000);
        }
      }
    },
  };
}

/** Real rigged GLB Soldier clone using THREE.AnimationMixer with Deshi Outfit + Armor + 4-Gun Pack! */
export function createGlbSoldierRig(
  asset: GlbSoldierAsset,
  textures: TextureBundle,
  isPlayer: boolean,
  variantIndex: number,
  contactShadowTex: THREE.CanvasTexture,
  initialOutfit: OutfitId = 'commando',
): CharacterRig {
  const root = new THREE.Group();
  const modelContainer = new THREE.Group();
  root.add(modelContainer);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 16),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  root.add(shadowDisc);

  const cloned = SkeletonUtils.clone(asset.scene) as THREE.Group;
  cloned.rotation.y = Math.PI;
  modelContainer.add(cloned);

  const outfitSpec = getOutfitSpec(initialOutfit);
  const tintHex = isPlayer
    ? outfitSpec.uniformHex
    : [0xcfa58e, 0xa8bccf, 0xd4be92][variantIndex % 3];

  const flashMeshes: THREE.Mesh[] = [];
  const originalColors = new Map<THREE.Mesh, THREE.Color>();
  const uniformMaterials: THREE.MeshStandardMaterial[] = [];

  cloned.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.material) {
        const clonedMat = (mesh.material as THREE.MeshStandardMaterial).clone();
        if (clonedMat.color) {
          clonedMat.color.setHex(tintHex);
          originalColors.set(mesh, clonedMat.color.clone());
          uniformMaterials.push(clonedMat);
        }
        clonedMat.roughness = Math.max(0.48, clonedMat.roughness ?? 0.65);
        mesh.material = clonedMat;
        flashMeshes.push(mesh);
      }
    }
  });

  const outfitGroup = new THREE.Group();
  const armorGroup = new THREE.Group();
  const parachuteGroup = buildTirangaParachute();
  modelContainer.add(outfitGroup, armorGroup);
  root.add(parachuteGroup);
  if (isPlayer) populateOutfitGroup(outfitGroup, initialOutfit, true);

  const weapon = buildWeaponPack(textures);
  weapon.group.position.set(0.14, 1.12, 0.36);
  weapon.group.rotation.set(0.02, -0.18, 0);
  weapon.group.scale.setScalar(1.12);
  modelContainer.add(weapon.group);

  const mixer = new THREE.AnimationMixer(cloned);
  const actions: CharacterRig['actions'] = {};
  let tPoseAction: THREE.AnimationAction | undefined;
  for (const clip of asset.animations) {
    const lower = clip.name.toLowerCase();
    if (lower.includes('idle')) actions.idle = mixer.clipAction(clip);
    else if (lower.includes('walk')) actions.walk = mixer.clipAction(clip);
    else if (lower.includes('run')) actions.run = mixer.clipAction(clip);
    else if (lower.includes('tpose')) tPoseAction = mixer.clipAction(clip);
  }
  if (!actions.idle && asset.animations[0]) actions.idle = mixer.clipAction(asset.animations[0]);
  if (!actions.walk && asset.animations[1]) actions.walk = mixer.clipAction(asset.animations[1]);
  if (!actions.run && asset.animations[2]) actions.run = mixer.clipAction(asset.animations[2]);
  if (actions.idle) actions.idle.play();
  if (actions.walk) {
    actions.walk.play();
    actions.walk.setEffectiveWeight(0);
  }
  if (actions.run) {
    actions.run.play();
    actions.run.setEffectiveWeight(0);
  }

  // Locate real Mixamo bones so emotes move arms, forearms, spine, head & legs on Soldier.glb!
  const findBone = (target: string): THREE.Object3D | null => {
    let found: THREE.Object3D | null = null;
    cloned.traverse((obj) => {
      if (found) return;
      const norm = obj.name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      if (norm === target.toLowerCase()) found = obj;
    });
    return found;
  };
  const boneMap = {
    spine: findBone('mixamorigspine'),
    spine1: findBone('mixamorigspine1'),
    head: findBone('mixamorighead'),
    leftArm: findBone('mixamorigleftarm'),
    leftForeArm: findBone('mixamorigleftforearm'),
    rightArm: findBone('mixamorigrightarm'),
    rightForeArm: findBone('mixamorigrightforearm'),
    leftUpLeg: findBone('mixamorigleftupleg'),
    rightUpLeg: findBone('mixamorigrightupleg'),
  };
  const restQuats = new Map<THREE.Object3D, THREE.Quaternion>();
  Object.values(boneMap).forEach((b) => {
    if (b) restQuats.set(b, b.quaternion.clone());
  });
  const _yUp = new THREE.Vector3(0, 1, 0);
  const _targetDir = new THREE.Vector3();
  const _parentWorldQ = new THREE.Quaternion();
  const _modelWorldQ = new THREE.Quaternion();
  const _qTmp = new THREE.Quaternion();
  const _eTmp = new THREE.Euler();

  // Aim a Mixamo bone's local +Y axis along a desired direction in modelContainer space.
  // Must use getWorldQuaternion() to strip the Mixamo 0.01 cm-to-m parent scale cleanly!
  const aimBoneDir = (bone: THREE.Object3D | null, tx: number, ty: number, tz: number) => {
    if (!bone || !bone.parent) return;
    modelContainer.updateWorldMatrix(true, false);
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(_parentWorldQ);
    modelContainer.getWorldQuaternion(_modelWorldQ);
    _targetDir
      .set(tx, ty, tz)
      .normalize()
      .applyQuaternion(_modelWorldQ)
      .applyQuaternion(_parentWorldQ.invert())
      .normalize();
    bone.quaternion.setFromUnitVectors(_yUp, _targetDir);
  };

  const applyBoneDelta = (bone: THREE.Object3D | null, rx: number, ry: number, rz: number) => {
    if (!bone) return;
    const base = restQuats.get(bone);
    if (!base) return;
    _eTmp.set(rx, ry, rz, 'XYZ');
    _qTmp.setFromEuler(_eTmp);
    bone.quaternion.copy(base).multiply(_qTmp);
  };

  let emotePhase = 0;
  let actionPhase = 0;
  let wasEmoting = false;
  let boneOverrideActive = false;
  let currentAnim: 'idle' | 'walk' | 'run' = 'idle';
  let crouchBlend = 0;

  return {
    root,
    modelContainer,
    weapon,
    isGlb: true,
    mixer,
    actions,
    currentAnim,
    gaitPhase: 0,
    emotePhase: 0,
    flashMeshes,
    originalColors,
    outfitGroup,
    armorGroup,
    parachuteGroup,
    uniformMaterials,
    setAnimState(state, speedRatio = 1) {
      if (state === currentAnim) {
        const active = actions[state];
        if (active) active.timeScale = Math.max(0.7, Math.min(1.4, speedRatio));
        return;
      }
      const prev = actions[currentAnim];
      const next = actions[state];
      if (next && prev && prev !== next) {
        next.reset().setEffectiveTimeScale(Math.max(0.75, speedRatio)).setEffectiveWeight(1).fadeIn(0.18).play();
        prev.fadeOut(0.18);
      } else if (next) {
        next.reset().setEffectiveWeight(1).play();
      }
      currentAnim = state;
      this.currentAnim = state;
    },
    setCrouchPose(crouched, dt) {
      const target = crouched ? 1 : 0;
      crouchBlend += (target - crouchBlend) * (1 - Math.exp(-12 * dt));
      modelContainer.scale.y = 1 - crouchBlend * 0.24;
    },
    applyEmotePose(emote, dt) {
      if (!emote) {
        modelContainer.rotation.x *= Math.exp(-10 * dt);
        modelContainer.rotation.z *= Math.exp(-10 * dt);
        modelContainer.rotation.y *= Math.exp(-10 * dt);
        modelContainer.position.y *= Math.exp(-10 * dt);
        weapon.group.visible = true;
        if (wasEmoting) {
          wasEmoting = false;
          modelContainer.rotation.set(0, 0, 0);
          modelContainer.position.y = 0;
          if (tPoseAction) tPoseAction.stop();
          Object.values(actions).forEach((a) => {
            if (a) a.paused = false;
          });
          const cur = actions[currentAnim];
          if (cur) {
            cur.reset().setEffectiveWeight(1).play();
          }
          mixer.update(0.016);
        }
        return;
      }
      if (!wasEmoting) {
        wasEmoting = true;
        Object.values(actions).forEach((a) => {
          if (a) a.paused = true;
        });
        // Reset spine/head/legs cleanly from any prior pose before aiming arms
        Object.values(boneMap).forEach((b) => {
          if (b) {
            const base = restQuats.get(b);
            if (base) b.quaternion.copy(base);
          }
        });
      }
      weapon.group.visible = false;
      emotePhase += dt * 7.8;

      if (emote === 'bhangra') {
        // Real symmetrical Punjabi Bhangra: BOTH arms raised high pumping + energetic bounce!
        const bounce = Math.abs(Math.sin(emotePhase));
        const pump = Math.sin(emotePhase);
        modelContainer.position.y = bounce * 0.28;
        modelContainer.rotation.z = Math.sin(emotePhase * 0.5) * 0.14;
        modelContainer.rotation.y = Math.sin(emotePhase * 0.5) * 0.2;
        modelContainer.rotation.x = 0;
        // Aim upper arms OUT & UP (+X = char left, -X = char right) and forearms UP!
        aimBoneDir(boneMap.leftArm, 0.78, 0.58 + pump * 0.16, 0.18);
        aimBoneDir(boneMap.leftForeArm, -0.18 + pump * 0.22, 0.96, 0.2);
        aimBoneDir(boneMap.rightArm, -0.78, 0.58 - pump * 0.16, 0.18);
        aimBoneDir(boneMap.rightForeArm, 0.18 + pump * 0.22, 0.96, 0.2);
        applyBoneDelta(boneMap.spine, 0, Math.sin(emotePhase * 0.5) * 0.14, Math.sin(emotePhase) * 0.08);
        applyBoneDelta(boneMap.head, -0.06, Math.sin(emotePhase * 0.5) * 0.12, 0);
        applyBoneDelta(boneMap.leftUpLeg, Math.max(0, pump) * 0.45, 0, 0);
        applyBoneDelta(boneMap.rightUpLeg, Math.max(0, -pump) * 0.45, 0, 0);
      } else if (emote === 'namaste') {
        // Real respectful Namaste bow: BOTH palms brought together cleanly at center chest!
        modelContainer.position.y = 0;
        modelContainer.rotation.z = 0;
        modelContainer.rotation.y = 0;
        const bow = 0.14 + Math.sin(emotePhase * 0.45) * 0.06;
        modelContainer.rotation.x = bow;
        aimBoneDir(boneMap.leftArm, 0.28, -0.68, 0.68);
        aimBoneDir(boneMap.leftForeArm, -0.78, 0.52, 0.34);
        aimBoneDir(boneMap.rightArm, -0.28, -0.68, 0.68);
        aimBoneDir(boneMap.rightForeArm, 0.78, 0.52, 0.34);
        applyBoneDelta(boneMap.spine, 0.16, 0, 0);
        applyBoneDelta(boneMap.head, 0.2, 0, 0);
      } else if (emote === 'pushups') {
        // Real Dand-Baithak pushups facing ground!
        const push = (Math.sin(emotePhase * 0.72) + 1) * 0.5;
        modelContainer.rotation.x = 1.28;
        modelContainer.rotation.z = 0;
        modelContainer.rotation.y = 0;
        modelContainer.position.y = 0.38 + push * 0.24;
        aimBoneDir(boneMap.leftArm, 0.35, -0.1, 0.92);
        aimBoneDir(boneMap.leftForeArm, -0.2 + push * 0.2, -0.4 + push * 0.3, 0.85);
        aimBoneDir(boneMap.rightArm, -0.35, -0.1, 0.92);
        aimBoneDir(boneMap.rightForeArm, 0.2 - push * 0.2, -0.4 + push * 0.3, 0.85);
        applyBoneDelta(boneMap.head, -0.42, 0, 0);
      } else {
        // Victory Thumka: one hand on hip, one arm waving high in celebration!
        const wave = Math.sin(emotePhase);
        modelContainer.position.y = Math.abs(Math.sin(emotePhase * 1.1)) * 0.18;
        modelContainer.rotation.z = wave * 0.16;
        modelContainer.rotation.y = Math.sin(emotePhase * 0.55) * 0.3;
        modelContainer.rotation.x = 0;
        aimBoneDir(boneMap.leftArm, 0.68, -0.66, 0.22);
        aimBoneDir(boneMap.leftForeArm, -0.78, -0.25, 0.56);
        aimBoneDir(boneMap.rightArm, -0.58, 0.78, 0.22);
        aimBoneDir(boneMap.rightForeArm, wave * 0.35, 0.94, 0.2);
        applyBoneDelta(boneMap.spine, 0, wave * 0.2, wave * 0.12);
        applyBoneDelta(boneMap.head, -0.08, Math.sin(emotePhase * 0.5) * 0.16, 0);
        applyBoneDelta(boneMap.leftUpLeg, wave * 0.28, 0, 0);
        applyBoneDelta(boneMap.rightUpLeg, -wave * 0.28, 0, 0);
      }
    },
    applyActionOverlay(state, dt) {
      actionPhase += dt * 4.6;
      parachuteGroup.visible = state.parachute === 'parachute';

      const needBoneOverride =
        state.deadProgress > 0 ||
        state.parachute === 'plane_interior' ||
        state.parachute === 'plane_flying' ||
        state.parachute === 'freefall' ||
        state.parachute === 'parachute' ||
        state.driving ||
        state.prone ||
        state.throwTimer > 0 ||
        (state.reloadProgress > 0 && state.reloading) ||
        state.switchTimer > 0 ||
        state.healTimer > 0;

      if (wasEmoting && !state.deadProgress) {
        boneOverrideActive = false;
        return;
      }

      if (state.deadProgress > 0) {
        boneOverrideActive = true;
        weapon.group.visible = false;
        modelContainer.rotation.x = -state.deadProgress * 1.48;
        modelContainer.rotation.z = 0;
        modelContainer.position.y = -state.deadProgress * 0.24;
        aimBoneDir(boneMap.leftArm, 0.85, -0.35, 0.15);
        aimBoneDir(boneMap.rightArm, -0.85, -0.35, 0.15);
        return;
      }

      if (state.parachute === 'plane_interior' || state.parachute === 'plane_flying') {
        boneOverrideActive = true;
        weapon.group.visible = false;
        const swayPhase = actionPhase + variantIndex * 0.75;
        modelContainer.position.y = -0.22;
        modelContainer.rotation.set(0.06, 0, Math.sin(swayPhase * 1.25) * 0.032);
        aimBoneDir(boneMap.leftArm, 0.28, -0.62, 0.72);
        aimBoneDir(boneMap.leftForeArm, -0.22, -0.15, 0.94);
        aimBoneDir(boneMap.rightArm, -0.28, -0.62, 0.72);
        aimBoneDir(boneMap.rightForeArm, 0.22, -0.15, 0.94);
        aimBoneDir(boneMap.leftUpLeg, 0.12, -0.12, 0.98);
        aimBoneDir(boneMap.rightUpLeg, -0.12, -0.12, 0.98);
        applyBoneDelta(boneMap.head, 0, Math.sin(swayPhase * 0.32) * 0.18, 0);
        return;
      }

      if (state.parachute === 'freefall') {
        boneOverrideActive = true;
        weapon.group.visible = false;
        modelContainer.rotation.set(1.22, 0, Math.sin(actionPhase * 0.8) * 0.08);
        modelContainer.position.y = 0.25;
        aimBoneDir(boneMap.leftArm, 0.86, 0.34, -0.35);
        aimBoneDir(boneMap.leftForeArm, 0.35, 0.85, -0.35);
        aimBoneDir(boneMap.rightArm, -0.86, 0.34, -0.35);
        aimBoneDir(boneMap.rightForeArm, -0.35, 0.85, -0.35);
        aimBoneDir(boneMap.leftUpLeg, 0.20, -0.95, -0.22);
        aimBoneDir(boneMap.rightUpLeg, -0.20, -0.95, -0.22);
        return;
      }

      if (state.parachute === 'parachute') {
        boneOverrideActive = true;
        weapon.group.visible = false;
        modelContainer.rotation.set(0.08, 0, Math.sin(actionPhase * 0.55) * 0.07);
        modelContainer.position.y = -0.14;
        parachuteGroup.rotation.z = Math.sin(actionPhase * 0.7) * 0.06;
        parachuteGroup.rotation.x = Math.cos(actionPhase * 0.55) * 0.04;
        // Both hands gripping Deshi Tiranga Parachute cords above shoulders!
        aimBoneDir(boneMap.leftArm, 0.38, 0.88, 0.16);
        aimBoneDir(boneMap.leftForeArm, 0.08, 0.98, 0.12);
        aimBoneDir(boneMap.rightArm, -0.38, 0.88, 0.16);
        aimBoneDir(boneMap.rightForeArm, -0.08, 0.98, 0.12);
        aimBoneDir(boneMap.leftUpLeg, 0.10, -0.98, 0.12);
        aimBoneDir(boneMap.rightUpLeg, -0.10, -0.98, -0.06);
        return;
      }

      if (state.driving) {
        boneOverrideActive = true;
        weapon.group.visible = false;
        modelContainer.position.y = -0.34;
        modelContainer.rotation.set(0.08, 0, -state.steer * 0.08);
        // Both hands forward gripping steering wheel and turning smoothly!
        aimBoneDir(boneMap.leftArm, 0.24, -0.18 + state.steer * 0.25, 0.92);
        aimBoneDir(boneMap.leftForeArm, -0.15, 0.12 + state.steer * 0.2, 0.96);
        aimBoneDir(boneMap.rightArm, -0.24, -0.18 - state.steer * 0.25, 0.92);
        aimBoneDir(boneMap.rightForeArm, 0.15, 0.12 - state.steer * 0.2, 0.96);
        aimBoneDir(boneMap.leftUpLeg, 0.12, -0.10, 0.98);
        aimBoneDir(boneMap.rightUpLeg, -0.12, -0.10, 0.98);
        return;
      }

      if (state.prone) {
        boneOverrideActive = true;
        weapon.group.visible = true;
        modelContainer.rotation.set(1.48, 0, -state.peek * 0.18);
        modelContainer.position.y = 0.28;
        const crawl = state.proneCrawlSpeed > 0.2 ? Math.sin(actionPhase * 2.2) : 0;
        aimBoneDir(boneMap.leftArm, 0.38, 0.84 + crawl * 0.14, -0.22);
        aimBoneDir(boneMap.leftForeArm, -0.25, 0.88, -0.32);
        aimBoneDir(boneMap.rightArm, -0.38, 0.84 - crawl * 0.14, -0.22);
        aimBoneDir(boneMap.rightForeArm, 0.25, 0.88, -0.32);
        aimBoneDir(boneMap.leftUpLeg, 0.16, -0.98, crawl * 0.16);
        aimBoneDir(boneMap.rightUpLeg, -0.16, -0.98, -crawl * 0.16);
        return;
      }

      if (state.vaultTimer > 0) {
        const p = Math.sin((state.vaultTimer / 0.48) * Math.PI);
        modelContainer.rotation.x = p * 0.58;
        modelContainer.position.y = p * 0.5;
        weapon.group.visible = true;
      } else if (state.parachute === 'landing') {
        // Crisp tactical Roll / Safe Landing animation!
        modelContainer.position.y = 0.22;
        modelContainer.rotation.x += dt * 11.5;
        weapon.group.visible = true;
      } else {
        weapon.group.visible = true;
        parachuteGroup.rotation.set(0, 0, 0);
        // Peek Left/Right lean + subtle Hit Flinch Jhatka!
        const targetZ = -state.peek * 0.28;
        modelContainer.rotation.z += (targetZ - modelContainer.rotation.z) * (1 - Math.exp(-12 * dt));
        if (state.hitFlinch > 0) {
          modelContainer.rotation.x = -state.hitFlinch * 0.22;
        } else {
          let rx = modelContainer.rotation.x % (Math.PI * 2);
          if (rx > Math.PI) rx -= Math.PI * 2;
          if (rx < -Math.PI) rx += Math.PI * 2;
          modelContainer.rotation.x = rx * Math.exp(-12 * dt);
        }
        modelContainer.position.y *= Math.exp(-10 * dt);
      }

      if (state.throwTimer > 0) {
        boneOverrideActive = true;
        weapon.group.visible = false;
        const wind = state.throwTimer > 0.28 ? 1 : -1;
        aimBoneDir(boneMap.rightArm, -0.35, wind > 0 ? 0.55 : 0.25, wind > 0 ? -0.75 : 0.92);
        aimBoneDir(boneMap.rightForeArm, -0.1, wind > 0 ? 0.85 : 0.1, wind > 0 ? -0.35 : 0.98);
        aimBoneDir(boneMap.leftArm, 0.28, -0.25, 0.88);
        return;
      }

      if (state.healTimer > 0) {
        boneOverrideActive = true;
        weapon.group.visible = false;
        const wrap = Math.sin(actionPhase * 2.5) * 0.18;
        aimBoneDir(boneMap.leftArm, 0.25, -0.58, 0.72);
        aimBoneDir(boneMap.leftForeArm, -0.68, 0.25 + wrap, 0.68);
        aimBoneDir(boneMap.rightArm, -0.25, -0.58, 0.72);
        aimBoneDir(boneMap.rightForeArm, 0.68, 0.25 - wrap, 0.68);
        return;
      }

      if (state.reloading) {
        boneOverrideActive = true;
        weapon.group.visible = true;
        const dip = Math.sin(state.reloadProgress * Math.PI);
        aimBoneDir(boneMap.leftArm, 0.22, -0.65 * dip, 0.74);
        aimBoneDir(boneMap.leftForeArm, -0.55, 0.35 - 0.55 * dip, 0.72);
        return;
      }

      if (state.switchTimer > 0) {
        boneOverrideActive = true;
        weapon.group.visible = true;
        const s = state.switchTimer / 0.38;
        aimBoneDir(boneMap.rightArm, -0.45 * s, 0.45 * s, 0.65);
        return;
      }

      if (boneOverrideActive && !needBoneOverride) {
        boneOverrideActive = false;
        const cur = actions[currentAnim];
        if (cur) cur.reset().setEffectiveWeight(1).play();
        mixer.update(0.016);
      }

      // Subtle breathing/head look-around when standing Idle
      if (currentAnim === 'idle' && !wasEmoting && !state.ads) {
        applyBoneDelta(boneMap.head, 0, Math.sin(actionPhase * 0.22) * 0.14, 0);
      }
    },
    applyOutfit(outfitId) {
      const o = getOutfitSpec(outfitId);
      uniformMaterials.forEach((mat, i) => {
        mat.color.setHex(i === 0 ? o.uniformHex : o.vestHex);
        mat.color.lerp(new THREE.Color(0xffffff), 0.12);
      });
      populateOutfitGroup(outfitGroup, outfitId, true);
    },
    applyArmor(armor) {
      populateArmorGroup(armorGroup, armor, true);
    },
    setActiveWeapon(weaponId) {
      (Object.keys(weapon.gunMeshes) as WeaponId[]).forEach((id) => {
        weapon.gunMeshes[id].visible = id === weaponId;
      });
    },
    updateMixer(dt) {
      if (!wasEmoting && !boneOverrideActive) mixer.update(dt);
    },
    setHitFlash(active) {
      for (let i = 0; i < flashMeshes.length; i++) {
        const m = flashMeshes[i];
        const std = m.material as THREE.MeshStandardMaterial;
        if (active) {
          std.color.setHex(0xffffff);
          std.emissive.setHex(0x993311);
        } else {
          const orig = originalColors.get(m);
          if (orig) std.color.copy(orig);
          std.emissive.setHex(0x000000);
        }
      }
    },
  };
}

/** Build detailed 3D Deshi Thar, Auto-Rickshaw, or Khronos CesiumMilkTruck GLB Deshi Truck (with procedural fallback). */
export function buildVehicleRig(kind: VehicleKind, glbTruckAsset?: GlbGenericAsset | null): VehicleRig {
  const root = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.25, metalness: 0.85 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    roughness: 0.12,
    metalness: 0.2,
    transparent: true,
    opacity: 0.58,
  });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  const makeWheel = (x: number, y: number, z: number, radius: number, width: number) => {
    const w = new THREE.Group();
    w.position.set(x, y, z);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 14), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width + 0.02, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    w.add(tire, rim);
    root.add(w);
    wheels.push(w);
  };

  if (kind === 'truck') {
    if (glbTruckAsset) {
      const cloned = glbTruckAsset.scene.clone(true);
      cloned.rotation.y = Math.PI / 2; // Align Khronos +X forward axis to engine +Z forward
      cloned.scale.setScalar(0.95);
      cloned.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cloned);
      cloned.position.y -= box.min.y;
      cloned.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      root.add(cloned);
      const mixer = new THREE.AnimationMixer(cloned);
      let wheelAction: THREE.AnimationAction | null = null;
      if (glbTruckAsset.animations.length > 0) {
        wheelAction = mixer.clipAction(glbTruckAsset.animations[0]);
        wheelAction.play();
        wheelAction.timeScale = 0;
      }
      return { root, wheels, mixer, wheelAction, isGlb: true };
    }
    // Crisp procedural Deshi Painted Supply Truck fallback if offline
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42, metalness: 0.3 });
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.55, metalness: 0.25 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.85, 1.8), cabMat);
    cab.position.set(0, 1.5, 1.65);
    cab.castShadow = true;
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.2, 3.4), bodyMat);
    cargo.position.set(0, 1.72, -1.0);
    cargo.castShadow = true;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 5.1), tireMat);
    chassis.position.set(0, 0.65, -0.15);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.68, 0.08), glassMat);
    ws.position.set(0, 1.9, 2.55);
    root.add(cab, cargo, chassis, ws);
    makeWheel(-1.12, 0.48, 1.55, 0.48, 0.36);
    makeWheel(1.12, 0.48, 1.55, 0.48, 0.36);
    makeWheel(-1.12, 0.48, -1.65, 0.48, 0.36);
    makeWheel(1.12, 0.48, -1.65, 0.48, 0.36);
    return { root, wheels, isGlb: false };
  }

  if (kind === 'thar') {
    const bodyRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.34, metalness: 0.45 });
    const matteBlack = new THREE.MeshStandardMaterial({ color: 0x1f2226, roughness: 0.72, metalness: 0.2 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.78, 4.15), bodyRed);
    chassis.position.set(0, 0.82, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    root.add(chassis);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 1.38), bodyRed);
    hood.position.set(0, 1.28, 1.25);
    root.add(hood);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.14, 2.35), matteBlack);
    roof.position.set(0, 2.02, -0.58);
    roof.castShadow = true;
    root.add(roof);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.72, 0.08), glassMat);
    ws.position.set(0, 1.62, 0.56);
    ws.rotation.x = -0.22;
    root.add(ws);
    for (const sx of [-0.88, 0.88]) {
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), matteBlack);
      p1.position.set(sx, 1.6, 0.56);
      const p2 = p1.clone();
      p2.position.z = -1.72;
      root.add(p1, p2);
    }

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.26, 0.3), matteBlack);
    bumper.position.set(0, 0.52, 2.1);
    root.add(bumper);
    for (const hx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), headMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(hx, 0.96, 2.08);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.06), tailMat);
      tl.position.set(hx, 0.96, -2.08);
      root.add(tl);
    }

    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14), tireMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, 1.05, -2.18);
    root.add(spare);

    makeWheel(-1.02, 0.45, 1.32, 0.45, 0.34);
    makeWheel(1.02, 0.45, 1.32, 0.45, 0.34);
    makeWheel(-1.02, 0.45, -1.32, 0.45, 0.34);
    makeWheel(1.02, 0.45, -1.32, 0.45, 0.34);
  } else {
    const autoGreen = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.42, metalness: 0.25 });
    const autoYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.18 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.56, 2.55), autoGreen);
    floor.position.set(0, 0.52, -0.1);
    floor.castShadow = true;
    root.add(floor);

    const frontNose = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.65, 0.85), autoYellow);
    frontNose.position.set(0, 0.68, 0.95);
    frontNose.castShadow = true;
    root.add(frontNose);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.68, 0.08), glassMat);
    ws.position.set(0, 1.32, 0.92);
    ws.rotation.x = -0.15;
    root.add(ws);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.18, 2.45), canopyMat);
    roof.position.set(0, 1.72, -0.12);
    roof.castShadow = true;
    root.add(roof);

    for (const sx of [-0.64, 0.64]) {
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.96, 6), autoYellow);
      p1.position.set(sx, 1.24, 0.86);
      const p2 = p1.clone();
      p2.position.z = -1.2;
      root.add(p1, p2);
    }

    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.78, 1.39);
    root.add(hl);

    makeWheel(0, 0.28, 1.12, 0.28, 0.18);
    makeWheel(-0.74, 0.28, -0.88, 0.28, 0.18);
    makeWheel(0.74, 0.28, -0.88, 0.28, 0.18);
  }

  return { root, wheels, isGlb: false };
}
