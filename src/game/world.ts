import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { WORLD_TERRAIN_SIZE, groundHeightAt } from './rules';
import type {
  AABBCollider,
  BuildingFootprint,
  LootItemData,
  StairRamp,
} from './types';
import type { TextureBundle } from './textures';

export interface DeshiWorldHandle {
  group: THREE.Group;
  physicsWorld: CANNON.World;
  colliders: AABBCollider[];
  stairRamps: StairRamp[];
  raycastObstacles: THREE.Object3D[];
  buildings: BuildingFootprint[];
  lootItems: LootItemData[];
  lootMeshes: THREE.Group[];
  blueZoneMesh: THREE.Mesh;
  blueZoneMaterial: THREE.ShaderMaterial;
  safeZoneRing: THREE.LineLoop;
  tandoorLight: THREE.PointLight;
  updateWorldEffects: (time: number, dt: number) => void;
  updateZoneVisuals: (
    cx: number,
    cz: number,
    r: number,
    tcx: number,
    tcz: number,
    tr: number,
  ) => void;
  dispose: () => void;
}

function addStaticBox(
  parent: THREE.Object3D,
  physicsWorld: CANNON.World,
  colliders: AABBCollider[],
  raycastObstacles: THREE.Object3D[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  options?: { castShadow?: boolean; receiveShadow?: boolean; walkable?: boolean; noPhysics?: boolean },
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = options?.castShadow ?? true;
  mesh.receiveShadow = options?.receiveShadow ?? true;
  parent.add(mesh);
  raycastObstacles.push(mesh);

  colliders.push({
    minX: x - w / 2,
    maxX: x + w / 2,
    minY: y - h / 2,
    maxY: y + h / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
    isWalkableSurface: options?.walkable ?? false,
  });

  if (!options?.noPhysics) {
    const body = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
      position: new CANNON.Vec3(x, y, z),
    });
    physicsWorld.addBody(body);
  }
  return mesh;
}

/** Realistic Sunset / Golden-Hour Indian Sky Dome Shader. */
function createSkyDome(): THREE.Mesh {
  const skyGeo = new THREE.SphereGeometry(210, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1b4c82) },
      midColor: { value: new THREE.Color(0x5c91ba) },
      horizonColor: { value: new THREE.Color(0xe6a15c) },
      sunDir: { value: new THREE.Vector3(0.54, 0.24, -0.81).normalize() },
      sunColor: { value: new THREE.Color(0xffdfa0) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 d = normalize(vWorldPos);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.22, 0.85, h));
        float sunAmt = max(dot(d, sunDir), 0.0);
        col += sunColor * pow(sunAmt, 14.0) * 0.36;
        col += vec3(1.0, 0.96, 0.84) * smoothstep(0.996, 0.9992, sunAmt) * 1.15;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}

/** Build the hero DESHI DHABA with tin roof, painted signboard, 3 woven charpais, glowing clay tandoor, tea counter, and lantern. */
function buildDeshiDhaba(
  group: THREE.Group,
  textures: TextureBundle,
  physicsWorld: CANNON.World,
  colliders: AABBCollider[],
  raycastObstacles: THREE.Object3D[],
  buildings: BuildingFootprint[],
  cx: number,
  cz: number,
): THREE.PointLight {
  const dhaba = new THREE.Group();
  dhaba.position.set(cx, 0, cz);
  group.add(dhaba);

  const brickMat = new THREE.MeshStandardMaterial({
    map: textures.brickMap,
    bumpMap: textures.brickBump,
    bumpScale: 0.05,
    roughnessMap: textures.brickRough,
    color: 0xcab09c,
    roughness: 0.9,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.025,
    color: 0xc9b29a,
    roughness: 0.74,
  });
  const tinMat = new THREE.MeshStandardMaterial({
    map: textures.tinRoofMap,
    bumpMap: textures.tinRoofBump,
    bumpScale: 0.05,
    color: 0xbac2c8,
    roughness: 0.44,
    metalness: 0.62,
    side: THREE.DoubleSide,
  });
  const charpaiMat = new THREE.MeshStandardMaterial({
    map: textures.charpaiMap,
    color: 0xd9c7ad,
    roughness: 0.94,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    map: textures.plasterMap,
    bumpMap: textures.plasterBump,
    bumpScale: 0.03,
    color: 0xcbbca5,
    roughness: 0.9,
  });

  // Raised concrete/brick platform (walkable)
  const platW = 13.5;
  const platD = 9.2;
  addStaticBox(
    dhaba,
    physicsWorld,
    colliders,
    raycastObstacles,
    platW,
    0.26,
    platD,
    cx,
    0.13,
    cz,
    brickMat,
    { walkable: true, noPhysics: true },
  );
  // Shift mesh back to local coordinates since addStaticBox added to dhaba
  const platMesh = dhaba.children[dhaba.children.length - 1] as THREE.Mesh;
  platMesh.position.set(0, 0.13, 0);

  // Back wall (plaster + brick half-wainscot)
  addStaticBox(dhaba, physicsWorld, colliders, raycastObstacles, platW, 3.6, 0.45, cx, 2.06, cz - platD / 2 + 0.25, plasterMat);
  (dhaba.children[dhaba.children.length - 1] as THREE.Mesh).position.set(0, 2.06, -platD / 2 + 0.25);

  // Half side walls so players can easily walk in/out & peek
  addStaticBox(dhaba, physicsWorld, colliders, raycastObstacles, 0.45, 3.6, 4.2, cx - platW / 2 + 0.25, 2.06, cz - 2.3, brickMat);
  (dhaba.children[dhaba.children.length - 1] as THREE.Mesh).position.set(-platW / 2 + 0.25, 2.06, -2.3);
  addStaticBox(dhaba, physicsWorld, colliders, raycastObstacles, 0.45, 3.6, 4.2, cx + platW / 2 - 0.25, 2.06, cz - 2.3, brickMat);
  (dhaba.children[dhaba.children.length - 1] as THREE.Mesh).position.set(platW / 2 - 0.25, 2.06, -2.3);

  // Wooden/bamboo front support posts
  const postXs = [-6.2, -2.1, 2.1, 6.2];
  for (const px of postXs) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.25, 8), woodMat);
    post.position.set(px, 1.88, platD / 2 - 0.45);
    post.castShadow = true;
    dhaba.add(post);
  }

  // Sloped corrugated tin roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(platW + 1.2, 0.12, platD + 1.4), tinMat);
  roof.position.set(0, 3.72, 0.1);
  roof.rotation.x = 0.085;
  roof.castShadow = true;
  roof.receiveShadow = true;
  dhaba.add(roof);

  // Hero "DESHI DHABA" painted signboard mounted proudly on front facade
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.3, 0.18), woodMat);
  signFrame.position.set(0, 4.65, platD / 2 + 0.35);
  signFrame.castShadow = true;
  dhaba.add(signFrame);

  const signFace = new THREE.Mesh(
    new THREE.PlaneGeometry(7.35, 2.12),
    new THREE.MeshStandardMaterial({
      map: textures.dhabaSignMap,
      roughness: 0.48,
      metalness: 0.08,
    }),
  );
  signFace.position.set(0, 4.65, platD / 2 + 0.45);
  dhaba.add(signFace);
  // Mirror sign on back side too so visible from both village sides
  const signBack = signFace.clone();
  signBack.rotation.y = Math.PI;
  signBack.position.set(0, 4.65, platD / 2 + 0.25);
  dhaba.add(signBack);

  // 3 Woven Charpais (Indian village cots)
  const makeCharpai = (lx: number, lz: number, rotY: number) => {
    const cot = new THREE.Group();
    cot.position.set(lx, 0.26, lz);
    cot.rotation.y = rotY;
    const matFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 1.05), woodMat);
    matFrame.position.y = 0.5;
    matFrame.castShadow = true;
    cot.add(matFrame);
    const ropeTop = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.05, 0.9), charpaiMat);
    ropeTop.position.y = 0.55;
    cot.add(ropeTop);
    const legOffsets = [
      [-0.95, -0.44],
      [0.95, -0.44],
      [-0.95, 0.44],
      [0.95, 0.44],
    ];
    for (const [ox, oz] of legOffsets) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.52, 8), woodMat);
      leg.position.set(ox, 0.26, oz);
      leg.castShadow = true;
      cot.add(leg);
    }
    dhaba.add(cot);
    colliders.push({
      minX: cx + lx - 1.0,
      maxX: cx + lx + 1.0,
      minY: 0.26,
      maxY: 0.82,
      minZ: cz + lz - 0.55,
      maxZ: cz + lz + 0.55,
      isWalkableSurface: true,
    });
  };
  makeCharpai(-3.9, 1.8, 0.06);
  makeCharpai(0.4, 2.0, -0.05);
  makeCharpai(4.3, 1.5, 0.2);

  // Glowing Clay Tandoor Oven with flickering ember fire
  const tandoorX = -4.2;
  const tandoorZ = -2.2;
  const tandoorGroup = new THREE.Group();
  tandoorGroup.position.set(tandoorX, 0.26, tandoorZ);
  const tandoorBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.05, 1.55), brickMat);
  tandoorBase.position.y = 0.525;
  tandoorBase.castShadow = true;
  tandoorGroup.add(tandoorBase);
  const clayDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.58, 0.92, 16),
    new THREE.MeshStandardMaterial({ color: 0x8b4528, roughness: 0.9 }),
  );
  clayDrum.position.y = 0.68;
  tandoorGroup.add(clayDrum);
  const emberGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 14),
    new THREE.MeshBasicMaterial({ color: 0xff6b1a }),
  );
  emberGlow.rotation.x = -Math.PI / 2;
  emberGlow.position.y = 1.08;
  tandoorGroup.add(emberGlow);
  dhaba.add(tandoorGroup);

  const tandoorLight = new THREE.PointLight(0xff7722, 3.8, 12, 1.6);
  tandoorLight.position.set(cx + tandoorX, 1.9, cz + tandoorZ);
  group.add(tandoorLight);

  colliders.push({
    minX: cx + tandoorX - 0.85,
    maxX: cx + tandoorX + 0.85,
    minY: 0,
    maxY: 1.4,
    minZ: cz + tandoorZ - 0.85,
    maxZ: cz + tandoorZ + 0.85,
  });

  // Tea / Chai counter table + shiny brass kettle
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 0.95), woodMat);
  counter.position.set(2.2, 0.78, -2.5);
  counter.castShadow = true;
  dhaba.add(counter);
  const kettle = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.18, 0),
        new THREE.Vector2(0.22, 0.14),
        new THREE.Vector2(0.14, 0.3),
        new THREE.Vector2(0.16, 0.34),
        new THREE.Vector2(0.01, 0.36),
      ],
      12,
    ),
    new THREE.MeshStandardMaterial({ color: 0xc99c38, roughness: 0.25, metalness: 0.88 }),
  );
  kettle.position.set(1.8, 1.31, -2.5);
  dhaba.add(kettle);

  // Hanging warm lantern bulb
  const lanternCord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.65, 6),
    new THREE.MeshStandardMaterial({ color: 0x222222 }),
  );
  lanternCord.position.set(0, 3.25, 0.5);
  dhaba.add(lanternCord);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd56b }),
  );
  bulb.position.set(0, 2.9, 0.5);
  dhaba.add(bulb);

  buildings.push({ id: 'dhaba', x: cx, z: cz, w: platW, d: platD, label: 'DESHI DHABA', kind: 'dhaba' });
  return tandoorLight;
}

/** Build a walkable Indian Brick House (Pakka Eent ka Ghar) with framed doorways & climbable exterior stairs to rooftop. */
function buildDeshiHouse(
  id: string,
  group: THREE.Group,
  textures: TextureBundle,
  physicsWorld: CANNON.World,
  colliders: AABBCollider[],
  stairRamps: StairRamp[],
  raycastObstacles: THREE.Object3D[],
  buildings: BuildingFootprint[],
  cx: number,
  cz: number,
  w: number,
  d: number,
  usePlaster: boolean,
  stairSide: 'east' | 'west',
): void {
  const wallH = 3.85;
  const thick = 0.42;
  const roofY = wallH;
  const doorW = 2.4;
  const doorH = 2.55;

  const wallMat = new THREE.MeshStandardMaterial({
    map: usePlaster ? textures.plasterMap : textures.brickMap,
    bumpMap: usePlaster ? textures.plasterBump : textures.brickBump,
    bumpScale: 0.05,
    roughnessMap: textures.brickRough,
    color: usePlaster ? 0xcabaa3 : 0xc6a994,
    roughness: 0.9,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    map: textures.brickMap,
    bumpMap: textures.brickBump,
    bumpScale: 0.045,
    color: 0xbda18c,
    roughness: 0.88,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.03,
    color: 0xb3afa6,
    roughness: 0.85,
  });

  // Ground floor slab slightly raised so zero Z-fighting
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), concreteMat);
  floor.position.set(cx, 0.06, cz);
  floor.receiveShadow = true;
  group.add(floor);

  // Front & Back walls with centered framed doorways (walk right through!)
  const sideSegW = (w - doorW) / 2;
  for (const sign of [-1, 1]) {
    const wz = cz + sign * (d / 2 - thick / 2);
    addStaticBox(group, physicsWorld, colliders, raycastObstacles, sideSegW, wallH, thick, cx - w / 2 + sideSegW / 2, wallH / 2, wz, wallMat);
    addStaticBox(group, physicsWorld, colliders, raycastObstacles, sideSegW, wallH, thick, cx + w / 2 - sideSegW / 2, wallH / 2, wz, wallMat);
    // Lintel above doorway
    addStaticBox(group, physicsWorld, colliders, raycastObstacles, doorW, wallH - doorH, thick, cx, doorH + (wallH - doorH) / 2, wz, trimMat);
    // Solid doorway jamb trim accents
    const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.18, doorH, thick + 0.08), trimMat);
    jambL.position.set(cx - doorW / 2 + 0.05, doorH / 2, wz);
    group.add(jambL);
    const jambR = jambL.clone();
    jambR.position.x = cx + doorW / 2 - 0.05;
    group.add(jambR);
  }

  // Left & Right solid walls with recessed dark window frame accent
  addStaticBox(group, physicsWorld, colliders, raycastObstacles, thick, wallH, d - thick * 2, cx - w / 2 + thick / 2, wallH / 2, cz, wallMat);
  addStaticBox(group, physicsWorld, colliders, raycastObstacles, thick, wallH, d - thick * 2, cx + w / 2 - thick / 2, wallH / 2, cz, wallMat);

  // Concrete rooftop slab (walkable!)
  addStaticBox(group, physicsWorld, colliders, raycastObstacles, w + 0.35, 0.28, d + 0.35, cx, roofY + 0.14, cz, concreteMat, {
    walkable: true,
  });

  // Rooftop parapet walls (with gap on stair side so player can climb onto roof cleanly!)
  const paraH = 1.05;
  const paraY = roofY + 0.28 + paraH / 2;
  // Front & back parapets
  addStaticBox(group, physicsWorld, colliders, raycastObstacles, w, paraH, 0.3, cx, paraY, cz + d / 2 - 0.15, trimMat);
  addStaticBox(group, physicsWorld, colliders, raycastObstacles, w, paraH, 0.3, cx, paraY, cz - d / 2 + 0.15, trimMat);
  // Opposite parapet closed; stair-side parapet half-open for entry
  const closedSign = stairSide === 'east' ? -1 : 1;
  addStaticBox(group, physicsWorld, colliders, raycastObstacles, 0.3, paraH, d - 0.6, cx + closedSign * (w / 2 - 0.15), paraY, cz, trimMat);
  addStaticBox(group, physicsWorld, colliders, raycastObstacles, 0.3, paraH, d * 0.45, cx - closedSign * (w / 2 - 0.15), paraY, cz - d * 0.22, trimMat);

  // Climbable Exterior Stairs (Seedhiyan) leading up to rooftop!
  const stairW = 1.95;
  const stairLen = 6.4;
  const sx = stairSide === 'east' ? cx + w / 2 + stairW / 2 + 0.05 : cx - w / 2 - stairW / 2 - 0.05;
  const szStart = cz - d / 2 + 0.2;
  const szEnd = szStart + stairLen;
  const steps = 12;
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / steps;
    const stepH = (roofY + 0.28) * t;
    const stepD = stairLen / steps;
    const zPos = szStart + (i + 0.5) * stepD;
    const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(stairW, stepH, stepD + 0.02), concreteMat);
    stepMesh.position.set(sx, stepH / 2, zPos);
    stepMesh.castShadow = true;
    stepMesh.receiveShadow = true;
    group.add(stepMesh);
    raycastObstacles.push(stepMesh);
  }
  // Stair landing platform at top connecting seamlessly onto roof
  addStaticBox(group, physicsWorld, colliders, raycastObstacles, stairW + 0.1, 0.28, 2.4, sx, roofY + 0.14, szEnd + 1.1, concreteMat, {
    walkable: true,
  });

  // Register smooth ramp height for player & bots walking up/down the seedhiyan!
  stairRamps.push({
    minX: sx - stairW / 2 - 0.25,
    maxX: sx + stairW / 2 + 0.25,
    minZ: szStart - 0.2,
    maxZ: szEnd + 0.3,
    startY: 0,
    endY: roofY + 0.28,
    axis: 'z',
    direction: 1,
  });

  buildings.push({ id, x: cx, z: cz, w, d, kind: 'house' });
}

export function buildDeshiWorld(textures: TextureBundle): DeshiWorldHandle {
  const group = new THREE.Group();
  const physicsWorld = new CANNON.World({
    gravity: new CANNON.Vec3(0, -24, 0),
  });
  const colliders: AABBCollider[] = [];
  const stairRamps: StairRamp[] = [];
  const raycastObstacles: THREE.Object3D[] = [];
  const buildings: BuildingFootprint[] = [];

  // Ground physics plane
  const groundBody = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Plane(),
  });
  groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  physicsWorld.addBody(groundBody);

  // 1. Sunset/Golden-Hour Sky Dome
  group.add(createSkyDome());

  // 2. Extended Rolling Terrain (280x280m, zero void wall!)
  const terrainGeo = new THREE.PlaneGeometry(WORLD_TERRAIN_SIZE, WORLD_TERRAIN_SIZE, 64, 64);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.grassMap,
    bumpMap: textures.grassBump,
    bumpScale: 0.11,
    roughnessMap: textures.grassRough,
    color: 0xaab093,
    roughness: 0.96,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 3. Kacchi Mitti ki Sadak (offset >= 0.03 above grass to prevent Z-fighting)
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.dirtMap,
    bumpMap: textures.dirtBump,
    bumpScale: 0.065,
    color: 0xb99e7b,
    roughness: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 108), roadMat);
  roadNS.rotation.x = -Math.PI / 2;
  roadNS.position.set(0, 0.04, 0);
  roadNS.receiveShadow = true;
  group.add(roadNS);

  const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(108, 6.8), roadMat);
  roadEW.rotation.x = -Math.PI / 2;
  roadEW.rotation.z = 0;
  roadEW.position.set(0, 0.045, 4);
  roadEW.receiveShadow = true;
  group.add(roadEW);

  // 4. Hero DESHI DHABA (facing player spawn along the main kacchi sadak!)
  const tandoorLight = buildDeshiDhaba(
    group,
    textures,
    physicsWorld,
    colliders,
    raycastObstacles,
    buildings,
    0,
    -15,
  );

  // 5. Four Pakke Eent ke Ghar with walkable interiors & rooftop seedhiyan
  buildDeshiHouse('house-nw', group, textures, physicsWorld, colliders, stairRamps, raycastObstacles, buildings, -24, -14, 11, 9, false, 'east');
  buildDeshiHouse('house-ne', group, textures, physicsWorld, colliders, stairRamps, raycastObstacles, buildings, 24, -16, 10.5, 8.8, true, 'west');
  buildDeshiHouse('house-sw', group, textures, physicsWorld, colliders, stairRamps, raycastObstacles, buildings, -22, 22, 10.2, 8.5, true, 'east');
  buildDeshiHouse('house-se', group, textures, physicsWorld, colliders, stairRamps, raycastObstacles, buildings, 23, 21, 11.2, 9.2, false, 'west');

  // 6. Village Boundary Walls, Supply Crates, Hay Bales & Oil Drums (cover every 8-12m)
  const brickMat = new THREE.MeshStandardMaterial({
    map: textures.brickMap,
    bumpMap: textures.brickBump,
    bumpScale: 0.04,
    color: 0xffffff,
    roughness: 0.88,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.02,
    color: 0xffffff,
    roughness: 0.78,
  });
  const drumMat = new THREE.MeshStandardMaterial({
    color: 0x9e3422,
    roughness: 0.42,
    metalness: 0.65,
  });
  const hayMat = new THREE.MeshStandardMaterial({
    color: 0xc29e4c,
    roughness: 0.96,
  });

  // Low tactical brick cover walls
  const walls: [number, number, number, number][] = [
    [-11, -2, 5.2, 0.45],
    [11, -2, 5.2, 0.45],
    [-10, 14, 0.45, 5.0],
    [10, 14, 0.45, 5.0],
    [0, 32, 8.4, 0.5],
    [-2, -33, 7.6, 0.5],
    [-34, 4, 0.5, 6.2],
    [34, 4, 0.5, 6.2],
  ];
  for (let i = 0; i < walls.length; i++) {
    const [wx, wz, ww, wd] = walls[i];
    addStaticBox(group, physicsWorld, colliders, raycastObstacles, ww, 1.45, wd, wx, 0.725, wz, brickMat);
    buildings.push({ id: `wall-${i}`, x: wx, z: wz, w: ww, d: wd, kind: 'wall' });
  }

  // Wooden supply crates & hay bale clusters
  const cratePositions: [number, number, number][] = [
    [-7.5, 0.65, -7.2],
    [7.8, 0.65, -6.5],
    [-12.5, 0.65, 9.2],
    [12.8, 0.65, 10.5],
    [-16.2, 0.65, -26.5],
    [16.5, 0.65, -25.2],
    [5.4, 0.65, 22.8],
    [-6.2, 0.65, 26.2],
  ];
  for (const [cx, cy, cz] of cratePositions) {
    addStaticBox(group, physicsWorld, colliders, raycastObstacles, 1.3, 1.3, 1.3, cx, cy, cz, crateMat);
    // Oil drum beside some crates
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 12), drumMat);
    drum.position.set(cx + 1.05, 0.525, cz + 0.3);
    drum.castShadow = true;
    drum.receiveShadow = true;
    group.add(drum);
  }

  // Stacked hay bales near outer farms
  const haySpots: [number, number][] = [
    [-33, -24],
    [33, -26],
    [-32, 32],
    [32, 30],
    [-14, 34],
    [14, -34],
  ];
  for (const [hx, hz] of haySpots) {
    const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 12), hayMat);
    bale.rotation.z = Math.PI / 2;
    bale.position.set(hx, 0.9, hz);
    bale.castShadow = true;
    bale.receiveShadow = true;
    group.add(bale);
  }

  // 7. Dense 3D Neem/Banyan Trees via InstancedMesh (high detail, zero draw-call bloat!)
  const treeCoords: [number, number, number][] = [];
  for (let i = 0; i < 64; i++) {
    const angle = (i / 64) * Math.PI * 2 + (i % 3) * 0.08;
    const ring = i < 20 ? 41 + (i % 4) * 5 : i < 42 ? 58 + (i % 5) * 4 : 74 + (i % 6) * 5;
    const tx = Math.cos(angle) * ring;
    const tz = Math.sin(angle) * ring;
    // Keep north/south road corridors open
    if (Math.abs(tx) < 5.5 && Math.abs(tz) < 52) continue;
    if (Math.abs(tz - 4) < 5.5 && Math.abs(tx) < 52) continue;
    const scale = 0.85 + ((i * 37) % 100) / 260;
    treeCoords.push([tx, tz, scale]);
  }
  // Inner village shade trees
  treeCoords.push([-14, -26, 1.15], [14, -27, 1.1], [-15, 3, 0.95], [15, 5, 1.0], [-36, -6, 1.2], [36, -5, 1.1]);

  const count = treeCoords.length;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.48, 4.6, 8);
  trunkGeo.translate(0, 2.3, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: textures.barkMap,
    bumpMap: textures.barkBump,
    bumpScale: 0.05,
    color: 0xffffff,
    roughness: 0.94,
  });
  const trunksInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  trunksInst.castShadow = true;
  trunksInst.receiveShadow = true;

  const crownGeo = new THREE.IcosahedronGeometry(2.55, 1);
  crownGeo.translate(0, 5.2, 0);
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.01,
    flatShading: true,
  });
  const crownsInst = new THREE.InstancedMesh(crownGeo, crownMat, count);
  crownsInst.castShadow = true;
  crownsInst.receiveShadow = true;

  const upperCrownGeo = new THREE.IcosahedronGeometry(1.85, 1);
  upperCrownGeo.translate(0.65, 6.9, -0.35);
  const upperInst = new THREE.InstancedMesh(upperCrownGeo, crownMat, count);

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  const leafColors = [0x263f1a, 0x2f4d20, 0x1f3615, 0x385725, 0x334c1f];

  for (let i = 0; i < count; i++) {
    const [tx, tz, sc] = treeCoords[i];
    const ty = groundHeightAt(tx, tz);
    dummy.position.set(tx, ty - 0.15, tz);
    dummy.rotation.set(0, i * 1.1, 0);
    dummy.scale.set(sc, sc * (0.94 + (i % 5) * 0.04), sc);
    dummy.updateMatrix();
    trunksInst.setMatrixAt(i, dummy.matrix);
    crownsInst.setMatrixAt(i, dummy.matrix);
    upperInst.setMatrixAt(i, dummy.matrix);

    colorTmp.setHex(leafColors[i % leafColors.length]);
    crownsInst.setColorAt(i, colorTmp);
    colorTmp.offsetHSL(0.01, 0.02, 0.04);
    upperInst.setColorAt(i, colorTmp);

    if (ringCheck(tx, tz)) {
      colliders.push({
        minX: tx - 0.55,
        maxX: tx + 0.55,
        minY: ty,
        maxY: ty + 4.2,
        minZ: tz - 0.55,
        maxZ: tz + 0.55,
      });
    }
  }
  trunksInst.instanceMatrix.needsUpdate = true;
  crownsInst.instanceMatrix.needsUpdate = true;
  upperInst.instanceMatrix.needsUpdate = true;
  if (crownsInst.instanceColor) crownsInst.instanceColor.needsUpdate = true;
  if (upperInst.instanceColor) upperInst.instanceColor.needsUpdate = true;
  trunksInst.computeBoundingSphere();
  crownsInst.computeBoundingSphere();
  upperInst.computeBoundingSphere();
  group.add(trunksInst, crownsInst, upperInst);

  // 8. Natural perimeter rock boulders so horizon has grounded framing
  const rockGeo = new THREE.DodecahedronGeometry(2.2, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x73695e, roughness: 0.94 });
  const rocksInst = new THREE.InstancedMesh(rockGeo, rockMat, 26);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + 0.14;
    const rad = 76 + (i % 3) * 8;
    const rx = Math.cos(a) * rad;
    const rz = Math.sin(a) * rad;
    const ry = groundHeightAt(rx, rz);
    dummy.position.set(rx, ry + 0.5, rz);
    dummy.rotation.set(i * 0.4, i * 0.9, i * 0.2);
    dummy.scale.set(1.2 + (i % 4) * 0.4, 0.8 + (i % 3) * 0.35, 1.1 + (i % 3) * 0.3);
    dummy.updateMatrix();
    rocksInst.setMatrixAt(i, dummy.matrix);
  }
  rocksInst.instanceMatrix.needsUpdate = true;
  rocksInst.computeBoundingSphere();
  group.add(rocksInst);

  // 9. Loot Pickups (Medkit +40 HP & 7.62mm Ammo +60)
  const lootDefs: [number, number, 'medkit' | 'ammo'][] = [
    [0, -10.2, 'medkit'],
    [-24, -14, 'ammo'],
    [24, -16, 'medkit'],
    [-22, 22, 'medkit'],
    [23, 21, 'ammo'],
    [8.2, 6.2, 'ammo'],
    [-8.5, 18.2, 'medkit'],
    [0, 26.5, 'ammo'],
  ];
  const lootItems: LootItemData[] = [];
  const lootMeshes: THREE.Group[] = [];

  lootDefs.forEach(([lx, lz, kind], id) => {
    const y = groundHeightAt(lx, lz);
    lootItems.push({ id, kind, x: lx, y, z: lz, collected: false, respawnTimer: 0 });
    const lGroup = new THREE.Group();
    lGroup.position.set(lx, y + 0.35, lz);
    if (kind === 'medkit') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.36, 0.46),
        new THREE.MeshStandardMaterial({ color: 0xecfdf5, roughness: 0.4, emissive: 0x059669, emissiveIntensity: 0.25 }),
      );
      lGroup.add(box);
      const cross1 = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.08, 0.48),
        new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
      );
      const cross2 = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.28, 0.48),
        new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
      );
      lGroup.add(cross1, cross2);
    } else {
      const ammoBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.32, 0.38),
        new THREE.MeshStandardMaterial({ color: 0x3f4f2f, roughness: 0.45, metalness: 0.4, emissive: 0xb45309, emissiveIntensity: 0.22 }),
      );
      lGroup.add(ammoBox);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 0.07, 0.4),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
      );
      lGroup.add(band);
    }
    group.add(lGroup);
    lootMeshes.push(lGroup);
  });

  // 10. Glowing Realistic Blue Zone Wall (custom animated energy shader)
  const blueZoneMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x1da1ff) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        float groundFade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
        float scan = 0.5 + 0.5 * sin(vWorldPos.y * 2.2 - uTime * 3.8);
        float wave = 0.5 + 0.5 * sin(vUv.x * 90.0 + uTime * 1.6);
        float baseEdge = (1.0 - smoothstep(0.0, 0.09, vUv.y)) * 0.68;
        float alpha = clamp(baseEdge + groundFade * (0.18 + 0.12 * scan + 0.06 * wave), 0.0, 0.72);
        vec3 col = mix(uColor, vec3(0.7, 0.94, 1.0), baseEdge * 0.85 + scan * 0.25);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const blueZoneMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 34, 64, 1, true),
    blueZoneMaterial,
  );
  blueZoneMesh.position.y = 17;
  blueZoneMesh.renderOrder = 5;
  group.add(blueZoneMesh);

  // Next Safe Zone dashed white ground ring
  const ringPoints: THREE.Vector3[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    ringPoints.push(new THREE.Vector3(Math.cos(a), 0.22, Math.sin(a)));
  }
  const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPoints);
  const safeZoneRing = new THREE.LineLoop(
    ringGeo,
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 }),
  );
  group.add(safeZoneRing);

  return {
    group,
    physicsWorld,
    colliders,
    stairRamps,
    raycastObstacles,
    buildings,
    lootItems,
    lootMeshes,
    blueZoneMesh,
    blueZoneMaterial,
    safeZoneRing,
    tandoorLight,
    updateWorldEffects(time, dt) {
      blueZoneMaterial.uniforms.uTime.value = time;
      // Subtle realistic tandoor fire flicker
      tandoorLight.intensity = 3.6 + Math.sin(time * 9.5) * 0.45 + Math.cos(time * 15.2) * 0.25;
      // Rotate pickups & respawn
      for (let i = 0; i < lootItems.length; i++) {
        const item = lootItems[i];
        const m = lootMeshes[i];
        if (item.collected) {
          m.visible = false;
          item.respawnTimer -= dt;
          if (item.respawnTimer <= 0) {
            item.collected = false;
            m.visible = true;
          }
        } else {
          m.rotation.y += dt * 1.45;
          m.position.y = item.y + 0.38 + Math.sin(time * 2.8 + i) * 0.08;
        }
      }
    },
    updateZoneVisuals(cx, cz, r, tcx, tcz, tr) {
      blueZoneMesh.position.set(cx, 17, cz);
      blueZoneMesh.scale.set(Math.max(1.5, r), 1, Math.max(1.5, r));
      safeZoneRing.position.set(tcx, 0, tcz);
      safeZoneRing.scale.set(Math.max(1.5, tr), 1, Math.max(1.5, tr));
    },
    dispose() {
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat.dispose());
        }
      });
    },
  };
}

function ringCheck(x: number, z: number): boolean {
  return Math.hypot(x, z) < 70;
}
