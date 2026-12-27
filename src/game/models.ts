import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { TextureBundle } from './textures';

export interface AkmRifleHandle {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
}

export interface CharacterRig {
  root: THREE.Group;
  modelContainer: THREE.Group;
  weapon: AkmRifleHandle;
  isGlb: boolean;
  mixer: THREE.AnimationMixer | null;
  actions: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
  };
  currentAnim: 'idle' | 'walk' | 'run';
  // Procedural limb refs for rich fallback animation
  limbs?: {
    torso: THREE.Group;
    head: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
  };
  gaitPhase: number;
  flashMeshes: THREE.Mesh[];
  originalColors: Map<THREE.Mesh, THREE.Color>;
  setAnimState: (state: 'idle' | 'walk' | 'run', speedRatio?: number) => void;
  setCrouchPose: (crouched: boolean, dt: number) => void;
  updateMixer: (dt: number) => void;
  setHitFlash: (active: boolean) => void;
}

export interface GlbSoldierAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const SOLDIER_GLB_URL = 'https://threejs.org/examples/models/gltf/Soldier.glb';

/** Detailed composite 11-part 3D AKM Rifle with wooden stock, curved 7.62mm mag, metal barrel, muzzle brake, and scope. */
export function buildAkmRifle(textures: TextureBundle): AkmRifleHandle {
  const group = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.015,
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.05,
  });

  const metalDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1d2024,
    roughness: 0.32,
    metalness: 0.88,
  });

  const metalSteelMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.28,
    metalness: 0.92,
  });

  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x67e8f9,
    roughness: 0.1,
    metalness: 0.2,
    clearcoat: 1.0,
    emissive: 0x0e7490,
    emissiveIntensity: 0.25,
  });

  // 1. Receiver body
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.28), metalDarkMat);
  receiver.position.set(0, 0, 0);
  receiver.castShadow = true;
  group.add(receiver);

  // 2. Ribbed dust cover top
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.032, 0.24), metalSteelMat);
  cover.position.set(0, 0.042, -0.015);
  group.add(cover);

  // 3. Laminated wooden buttstock (angled downward)
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.095, 0.27), woodMat);
  stock.position.set(0, -0.025, -0.265);
  stock.rotation.x = 0.12;
  stock.castShadow = true;
  group.add(stock);

  // 4. Stock metal buttplate
  const buttplate = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.105, 0.015), metalDarkMat);
  buttplate.position.set(0, -0.042, -0.4);
  buttplate.rotation.x = 0.12;
  group.add(buttplate);

  // 5. Pistol grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.044), woodMat);
  grip.position.set(0, -0.082, -0.075);
  grip.rotation.x = 0.34;
  group.add(grip);

  // 6. Iconic curved AKM 7.62mm magazine
  const magUpper = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.068), metalSteelMat);
  magUpper.position.set(0, -0.085, 0.065);
  magUpper.rotation.x = -0.22;
  group.add(magUpper);
  const magLower = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.064), metalDarkMat);
  magLower.position.set(0, -0.175, 0.105);
  magLower.rotation.x = -0.48;
  group.add(magLower);

  // 7. Wooden lower & upper handguards
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.062, 0.2), woodMat);
  handguard.position.set(0, 0.008, 0.23);
  handguard.castShadow = true;
  group.add(handguard);

  // 8. Long metal barrel + gas tube
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.34, 10), metalDarkMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, 0.44);
  barrel.castShadow = true;
  group.add(barrel);

  const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.26, 8), metalSteelMat);
  gasTube.rotation.x = Math.PI / 2;
  gasTube.position.set(0, 0.044, 0.32);
  group.add(gasTube);

  // 9. Slanted AKM muzzle brake & front sight post
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.05, 8), metalSteelMat);
  brake.rotation.x = Math.PI / 2;
  brake.position.set(0, 0.012, 0.61);
  group.add(brake);

  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.048, 0.022), metalDarkMat);
  frontSight.position.set(0, 0.045, 0.56);
  group.add(frontSight);

  // 10. Optical 2x/4x Tactical Scope on rail mount
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.02, 0.14), metalDarkMat);
  rail.position.set(0, 0.068, 0.01);
  group.add(rail);

  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 12), metalDarkMat);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.098, 0.02);
  group.add(scopeTube);

  const scopeBell = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.022, 0.05, 12), metalSteelMat);
  scopeBell.rotation.x = Math.PI / 2;
  scopeBell.position.set(0, 0.098, 0.11);
  group.add(scopeBell);

  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), lensMat);
  lens.position.set(0, 0.098, 0.136);
  group.add(lens);

  // Muzzle point & fiery muzzle flash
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

  return { group, muzzlePoint, muzzleFlash };
}

/** Loads the official Three.js rigged Soldier.glb with timeout so offline/slow connections never block. */
export function loadGlbSoldierWithTimeout(timeoutMs = 5500): Promise<GlbSoldierAsset | null> {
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
      SOLDIER_GLB_URL,
      (gltf) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve({
          scene: gltf.scene,
          animations: gltf.animations || [],
        });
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
        const std = m.material as THREE.MeshStandardMaterial;
        meshes.push(m);
        colors.set(m, std.color.clone());
      }
    }
  });
  return { meshes, colors };
}

/** Build a rich 12-part procedural Deshi Tactical Soldier (instant fallback or offline model). */
export function createProceduralSoldierRig(
  textures: TextureBundle,
  isPlayer: boolean,
  variantIndex: number,
  contactShadowTex: THREE.CanvasTexture,
): CharacterRig {
  const root = new THREE.Group();
  const modelContainer = new THREE.Group();
  root.add(modelContainer);

  // Soft radial contact shadow under feet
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

  // Deshi tactical color themes (player wears distinct olive/saffron-accent tactical rig)
  const palette = isPlayer
    ? { uniform: 0x4b5539, vest: 0x2b2d26, scarf: 0xd97706, skin: 0x8f6241, helmet: 0x39422b }
    : [
        { uniform: 0x6b5340, vest: 0x2c2520, scarf: 0xb91c1c, skin: 0x8a5b3c, helmet: 0x44352a },
        { uniform: 0x3b4856, vest: 0x20262e, scarf: 0x991b1b, skin: 0x926444, helmet: 0x2a333d },
        { uniform: 0x5c4f3d, vest: 0x27231d, scarf: 0xca8a04, skin: 0x845538, helmet: 0x3a3228 },
      ][variantIndex % 3];

  const uniformMat = new THREE.MeshStandardMaterial({ color: palette.uniform, roughness: 0.85, metalness: 0.05 });
  const vestMat = new THREE.MeshStandardMaterial({ color: palette.vest, roughness: 0.65, metalness: 0.25 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: palette.scarf, roughness: 0.9, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.72, metalness: 0.02 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: palette.helmet, roughness: 0.42, metalness: 0.35 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x1e1d1a, roughness: 0.68, metalness: 0.15 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.18, metalness: 0.85 });

  // Torso group pivoted near hips (y = 0.92)
  const torso = new THREE.Group();
  torso.position.y = 0.92;
  modelContainer.add(torso);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.24), uniformMat);
  pelvis.position.y = 0.02;
  pelvis.castShadow = true;
  torso.add(pelvis);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.26), uniformMat);
  chest.position.y = 0.34;
  chest.castShadow = true;
  torso.add(chest);

  // Tactical plate-carrier vest + mag pouches
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.31), vestMat);
  vest.position.y = 0.35;
  vest.castShadow = true;
  torso.add(vest);

  for (let i = -1; i <= 1; i++) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.05), vestMat);
    pouch.position.set(i * 0.115, 0.24, 0.17);
    torso.add(pouch);
  }

  // Backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.16), vestMat);
  pack.position.set(0, 0.37, -0.2);
  pack.castShadow = true;
  torso.add(pack);

  // Deshi tactical gamcha / scarf around neck
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.042, 8, 16), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 0.59;
  torso.add(scarf);

  // Head + tactical helmet + visor goggles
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

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.165, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmetMat,
  );
  helmet.position.set(0, 0.055, -0.01);
  helmet.scale.set(1.02, 1.0, 1.12);
  helmet.castShadow = true;
  head.add(helmet);

  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.068, 0.06), visorMat);
  goggles.position.set(0, 0.065, 0.125);
  head.add(goggles);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.29, 0.52, 0);
  torso.add(leftArm);
  const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 4, 8), uniformMat);
  lUpper.position.y = -0.14;
  lUpper.castShadow = true;
  leftArm.add(lUpper);
  const lFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 4, 8), skinMat);
  lFore.position.set(0, -0.37, 0.09);
  lFore.rotation.x = -0.75;
  leftArm.add(lFore);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.29, 0.52, 0);
  torso.add(rightArm);
  const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 4, 8), uniformMat);
  rUpper.position.y = -0.14;
  rUpper.castShadow = true;
  rightArm.add(rUpper);
  const rFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 4, 8), skinMat);
  rFore.position.set(0, -0.33, 0.14);
  rFore.rotation.x = -1.1;
  rightArm.add(rFore);

  // Attach AKM rifle to right arm in forward aiming grip
  const weapon = buildAkmRifle(textures);
  weapon.group.position.set(-0.08, -0.34, 0.36);
  weapon.group.rotation.set(0, 0.06, 0);
  rightArm.add(weapon.group);

  // Hold rifle pose
  rightArm.rotation.x = -0.32;
  leftArm.rotation.set(-0.62, 0.38, 0);

  // Legs
  const makeLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0.88, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.3, 4, 8), uniformMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    leg.add(thigh);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.28, 4, 8), vestMat);
    shin.position.y = -0.58;
    shin.castShadow = true;
    leg.add(shin);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.26), bootMat);
    boot.position.set(0, -0.82, 0.05);
    boot.castShadow = true;
    leg.add(boot);
    modelContainer.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const { meshes: flashMeshes, colors: originalColors } = collectFlashableMeshes(modelContainer);
  // Don't flash the muzzle flash
  const filteredFlash = flashMeshes.filter((m) => m !== weapon.muzzleFlash);

  let currentAnim: 'idle' | 'walk' | 'run' = 'idle';
  let crouchBlend = 0;

  const rig: CharacterRig = {
    root,
    modelContainer,
    weapon,
    isGlb: false,
    mixer: null,
    actions: {},
    currentAnim,
    limbs: { torso, head, leftArm, rightArm, leftLeg, rightLeg },
    gaitPhase: Math.random() * Math.PI * 2,
    flashMeshes: filteredFlash,
    originalColors,
    setAnimState(state, speedRatio = 1) {
      currentAnim = state;
      this.currentAnim = state;
      const freq = state === 'run' ? 11.5 : state === 'walk' ? 7.2 : 1.6;
      const dtStep = 0.016 * Math.max(0.5, speedRatio);
      this.gaitPhase += freq * dtStep;
      const s = Math.sin(this.gaitPhase);
      if (state === 'idle') {
        leftLeg.rotation.x *= 0.85;
        rightLeg.rotation.x *= 0.85;
        torso.position.y = (0.92 - crouchBlend * 0.3) + Math.sin(this.gaitPhase) * 0.018;
        torso.rotation.x = 0.02 + crouchBlend * 0.22;
      } else {
        const amp = state === 'run' ? 0.62 : 0.38;
        leftLeg.rotation.x = s * amp;
        rightLeg.rotation.x = -s * amp;
        torso.position.y = (0.92 - crouchBlend * 0.3) + Math.abs(Math.cos(this.gaitPhase)) * (state === 'run' ? 0.06 : 0.03);
        torso.rotation.x = (state === 'run' ? 0.16 : 0.06) + crouchBlend * 0.22;
      }
    },
    setCrouchPose(crouched, dt) {
      const target = crouched ? 1 : 0;
      crouchBlend += (target - crouchBlend) * (1 - Math.exp(-12 * dt));
      modelContainer.scale.y = 1 - crouchBlend * 0.22;
    },
    updateMixer() {
      // Procedural animation runs in setAnimState
    },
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

  return rig;
}

/** Create a real rigged GLB Soldier clone using THREE.AnimationMixer with Deshi tint & attached AKM. */
export function createGlbSoldierRig(
  asset: GlbSoldierAsset,
  textures: TextureBundle,
  isPlayer: boolean,
  variantIndex: number,
  contactShadowTex: THREE.CanvasTexture,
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
  // Soldier.glb faces -Z by default in Three.js examples; rotate PI so forward matches +Z
  cloned.rotation.y = Math.PI;
  cloned.scale.setScalar(1.0);

  const tintHex = isPlayer
    ? 0xd6d1b8 // warm olive-khaki Deshi player accent
    : [0xcfa58e, 0xa8bccf, 0xd4be92][variantIndex % 3];

  const flashMeshes: THREE.Mesh[] = [];
  const originalColors = new Map<THREE.Mesh, THREE.Color>();

  cloned.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.material) {
        const clonedMat = (mesh.material as THREE.MeshStandardMaterial).clone();
        if (clonedMat.color) {
          clonedMat.color.multiply(new THREE.Color(tintHex));
          originalColors.set(mesh, clonedMat.color.clone());
        }
        clonedMat.roughness = Math.max(0.45, clonedMat.roughness ?? 0.65);
        mesh.material = clonedMat;
        flashMeshes.push(mesh);
      }
    }
  });

  modelContainer.add(cloned);

  // Add Deshi tactical gamcha accent collar
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.036, 8, 14),
    new THREE.MeshStandardMaterial({
      color: isPlayer ? 0xe07a16 : 0x991b1b,
      roughness: 0.88,
    }),
  );
  scarf.rotation.x = Math.PI / 2;
  scarf.position.set(0, 1.44, 0.02);
  modelContainer.add(scarf);

  // Mount detailed AKM rifle in crisp forward aiming ready stance (barrel pointing straight +Z toward crosshair)
  const weapon = buildAkmRifle(textures);
  weapon.group.position.set(0.32, 1.18, 0.34);
  weapon.group.rotation.set(0.02, 0.04, 0);
  weapon.group.scale.setScalar(1.08);
  modelContainer.add(weapon.group);

  // Setup THREE.AnimationMixer with Idle / Walk / Run skeletal clips
  const mixer = new THREE.AnimationMixer(cloned);
  const actions: CharacterRig['actions'] = {};
  for (const clip of asset.animations) {
    const lower = clip.name.toLowerCase();
    if (lower.includes('idle')) actions.idle = mixer.clipAction(clip);
    else if (lower.includes('walk')) actions.walk = mixer.clipAction(clip);
    else if (lower.includes('run')) actions.run = mixer.clipAction(clip);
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
    flashMeshes,
    originalColors,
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
    updateMixer(dt) {
      mixer.update(dt);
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
