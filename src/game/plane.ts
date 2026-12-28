import * as THREE from 'three';

export interface PlaneSeatDef {
  localX: number;
  localY: number;
  localZ: number;
  facingYaw: number;
}

export interface DeshiCargoPlaneHandle {
  group: THREE.Group;
  seats: PlaneSeatDef[];
  rampPivot: THREE.Group;
  setJumpLight: (green: boolean) => void;
  setRampOpen: (amount01: number) => void;
  update: (time: number, dt: number) => void;
}

/**
 * Deshi Military Cargo Plane (C-130 inspired) with full walkthrough interior cabin:
 * dual side bench rows (16 seats), ribbed metal walls, red/green jump lights, windows showing
 * clouds & map below, hinged Rear Cargo Ramp Door, outer wings, Tiranga tail fin, and spinning propellers!
 */
export function buildDeshiCargoPlane(): DeshiCargoPlaneHandle {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x3b4439,
    roughness: 0.62,
    metalness: 0.48,
    side: THREE.DoubleSide,
  });
  const innerWallMat = new THREE.MeshStandardMaterial({
    color: 0x262c27,
    roughness: 0.78,
    metalness: 0.35,
    side: THREE.DoubleSide,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x1e2226,
    roughness: 0.85,
    metalness: 0.4,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x5d442b,
    roughness: 0.82,
  });
  const metalTrimMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.42,
    metalness: 0.7,
  });

  // Interior Cabin Dimensions: X width = 4.6m, Y height = 3.2m, Z length = 15.6m (+Z = nose, -Z = rear cargo ramp!)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 15.6), floorMat);
  floor.position.set(0, 0, 0);
  group.add(floor);

  // Subtle floor aisle guide stripes
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  for (const sx of [-0.55, 0.55]) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 13.8), stripeMat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(sx, 0.13, 0.2);
    group.add(stripe);
  }

  // Ceiling arch slab
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.26, 15.6), innerWallMat);
  ceiling.position.set(0, 3.2, 0);
  group.add(ceiling);

  // Side walls built with real open window cutouts so you see golden sunset clouds & Deshi village outside!
  for (const side of [-1, 1]) {
    const wx = side * 2.3;
    // Lower solid wall
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.35, 15.6), innerWallMat);
    lower.position.set(wx, 0.75, 0);
    group.add(lower);
    // Upper header above windows
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.95, 15.6), innerWallMat);
    upper.position.set(wx, 2.75, 0);
    group.add(upper);
    // Vertical pillars between windows + structural ribs
    for (let z = -7.2; z <= 7.2; z += 2.4) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.95, 0.72), hullMat);
      pillar.position.set(wx, 1.88, z);
      group.add(pillar);
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.1, 0.16), metalTrimMat);
      rib.position.set(side * 2.15, 1.6, z);
      group.add(rib);
    }
    // Outer green military fuselage flank strip
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 12.6), seatMat);
    benchBack.position.set(side * 2.12, 0.98, 0.4);
    group.add(benchBack);
    // Side bench seat cushion
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.14, 12.6), seatMat);
    bench.position.set(side * 1.78, 0.56, 0.4);
    group.add(bench);
  }

  // Front cockpit bulkhead wall + glass window peek
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.4, 0.35), innerWallMat);
  frontWall.position.set(0, 1.65, 7.8);
  group.add(frontWall);
  const cockpitGlow = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.42, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  cockpitGlow.position.set(0, 1.45, 7.58);
  group.add(cockpitGlow);

  // Exterior Tapered Nose Cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.65, 5.2, 12), hullMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.55, 10.35);
  group.add(nose);

  // Hinged Rear Cargo Ramp Door (opens downward at -Z!)
  const rampPivot = new THREE.Group();
  rampPivot.position.set(0, 0.12, -7.8);
  const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.22, 4.4), hullMat);
  rampMesh.position.set(0, 0, -2.2);
  rampPivot.add(rampMesh);
  group.add(rampPivot);

  // Overhead Red / Green Jump Signal Cabin Lights!
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const lightPositions = [-4.8, -1.6, 1.6, 4.8];
  const cabinPointLights: THREE.PointLight[] = [];
  for (const lz of lightPositions) {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.14, 10), metalTrimMat);
    housing.position.set(0, 3.04, lz);
    group.add(housing);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), bulbMat);
    bulb.position.set(0, 2.94, lz);
    group.add(bulb);
  }
  const mainCabinLight = new THREE.PointLight(0xff4b3a, 5.0, 20, 1.1);
  mainCabinLight.position.set(0, 2.65, 0);
  group.add(mainCabinLight);
  const rearCabinLight = new THREE.PointLight(0xff4b3a, 4.2, 16, 1.2);
  rearCabinLight.position.set(0, 2.55, -5.2);
  group.add(rearCabinLight);
  cabinPointLights.push(mainCabinLight, rearCabinLight);

  // Warm ambient interior fill so seated characters look crisp inside the metal cabin
  const cabinFill = new THREE.HemisphereLight(0xfef3c7, 0x334155, 0.9);
  group.add(cabinFill);

  // Exterior High Wings + Tail Fin (with Deshi Tiranga Stripes!)
  const wings = new THREE.Mesh(new THREE.BoxGeometry(28, 0.36, 4.4), hullMat);
  wings.position.set(0, 3.25, 1.2);
  group.add(wings);

  const tailH = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.28, 2.6), hullMat);
  tailH.position.set(0, 3.25, -9.2);
  group.add(tailH);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.8, 3.6), hullMat);
  tailFin.position.set(0, 5.4, -8.8);
  group.add(tailFin);

  // Tiranga stripe decal on tail fin!
  const saffronBand = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.55, 2.8), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
  saffronBand.position.set(0, 6.2, -8.8);
  const whiteBand = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.52, 2.8), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  whiteBand.position.set(0, 5.66, -8.8);
  const greenBand = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.55, 2.8), new THREE.MeshBasicMaterial({ color: 0x16a34a }));
  greenBand.position.set(0, 5.12, -8.8);
  group.add(saffronBand, whiteBand, greenBand);

  // 4 Spinning Wing Propellers!
  const propellers: THREE.Group[] = [];
  const engineXs = [-10.5, -5.8, 5.8, 10.5];
  const nacelleGeo = new THREE.CylinderGeometry(0.62, 0.55, 3.4, 10);
  nacelleGeo.rotateX(Math.PI / 2);
  const bladeGeo = new THREE.BoxGeometry(3.8, 0.24, 0.08);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.5 });

  for (const ex of engineXs) {
    const nac = new THREE.Mesh(nacelleGeo, hullMat);
    nac.position.set(ex, 2.85, 2.6);
    group.add(nac);

    const prop = new THREE.Group();
    prop.position.set(ex, 2.85, 4.35);
    const b1 = new THREE.Mesh(bladeGeo, bladeMat);
    const b2 = new THREE.Mesh(bladeGeo, bladeMat);
    b2.rotation.z = Math.PI / 2;
    prop.add(b1, b2);
    group.add(prop);
    propellers.push(prop);
  }

  // Fluffy Clouds drifting along outside windows for thrilling speed sensation!
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xfef3dc, transparent: true, opacity: 0.34, depthWrite: false });
  const clouds: Array<{ mesh: THREE.Mesh; baseZ: number; speed: number }> = [];
  for (let i = 0; i < 16; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const cm = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6 + (i % 4) * 1.1, 0), cloudMat);
    const bz = -36 + i * 5.2;
    cm.position.set(side * (24 + (i % 5) * 7.5), -1 + (i % 3) * 3.8, bz);
    cm.scale.set(1.7, 0.5, 1.3);
    group.add(cm);
    clouds.push({ mesh: cm, baseZ: bz, speed: 22 + (i % 3) * 7 });
  }

  // 16 Exact Seat Anchors (8 on Left Bench facing right +X, 8 on Right Bench facing left -X)
  const seats: PlaneSeatDef[] = [];
  for (let row = 0; row < 8; row++) {
    const lz = 5.4 - row * 1.5;
    seats.push({ localX: -1.68, localY: 0.62, localZ: lz, facingYaw: Math.PI / 2 });
    seats.push({ localX: 1.68, localY: 0.62, localZ: lz, facingYaw: -Math.PI / 2 });
  }

  return {
    group,
    seats,
    rampPivot,
    setJumpLight(green: boolean) {
      const hex = green ? 0x22c55e : 0xef4444;
      bulbMat.color.setHex(hex);
      for (const pl of cabinPointLights) {
        pl.color.setHex(green ? 0x34d399 : 0xff4b3a);
      }
    },
    setRampOpen(amount01: number) {
      const clamped = Math.max(0, Math.min(1, amount01));
      // Closed = 0 (rotated upward sealing rear hatch), Open = 1 (swung down as jump ramp!)
      rampPivot.rotation.x = (1 - clamped) * 1.48 - clamped * 0.42;
    },
    update(time: number, dt: number) {
      // Spin all 4 wing propellers fast
      for (let i = 0; i < propellers.length; i++) {
        propellers[i].rotation.z += dt * (26 + (i % 2) * 3);
      }
      // Drift exterior clouds backwards past windows
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.mesh.position.z -= c.speed * dt;
        if (c.mesh.position.z < -42) c.mesh.position.z = 42;
      }
      // Subtle gentle cabin engine vibration
      void time;
    },
  };
}
