import * as THREE from 'three';
import { buildVehicleRig } from './models';
import type { TextureBundle } from './textures';

export interface ArmyCampLobbyHandle {
  group: THREE.Group;
  update: (time: number) => void;
  dispose: () => void;
}

function createTirangaFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f97316';
  ctx.fillRect(0, 0, 384, 86);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 86, 384, 84);
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(0, 170, 384, 86);
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(192, 128, 28, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(192, 128);
    ctx.lineTo(192 + Math.cos(a) * 27, 128 + Math.sin(a) * 27);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dedicated 3D Deshi Army Camp Lobby (golden sunset pad, military tent, Thar jeep, waving Tiranga flag, crates, sandbags). */
export function buildArmyCampLobby(textures: TextureBundle): ArmyCampLobbyHandle {
  const group = new THREE.Group();
  // Position lobby pad cleanly on the ground at origin; toggled visible only in phase === 'title'
  group.position.set(0, 0, 0);

  // Dusty packed-earth army parade ground circle + subtle outer grass apron
  const dirtMat = new THREE.MeshStandardMaterial({
    map: textures.dirtMap,
    bumpMap: textures.dirtBump,
    bumpScale: 0.04,
    color: 0xa4855d,
    roughness: 0.92,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.grassMap,
    bumpMap: textures.grassBump,
    bumpScale: 0.04,
    color: 0x7a8a52,
    roughness: 0.96,
  });

  const outerGround = new THREE.Mesh(new THREE.CircleGeometry(64, 48), grassMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.02;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  const pad = new THREE.Mesh(new THREE.CircleGeometry(14.5, 36), dirtMat);
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.01;
  pad.receiveShadow = true;
  group.add(pad);

  // Raised wooden tactical podium right under the hero character
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.03,
    color: 0x8d6e4a,
    roughness: 0.8,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x3b4139,
    roughness: 0.52,
    metalness: 0.65,
  });
  const podium = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.16, 20), woodMat);
  podium.position.set(0, 0.08, 12);
  podium.receiveShadow = true;
  group.add(podium);
  const podiumRim = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.055, 8, 28), new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x78350f,
    emissiveIntensity: 0.45,
    roughness: 0.4,
    metalness: 0.5,
  }));
  podiumRim.rotation.x = Math.PI / 2;
  podiumRim.position.set(0, 0.16, 12);
  group.add(podiumRim);

  // Big Olive Military Tent behind-left of hero
  const tentMat = new THREE.MeshStandardMaterial({
    color: 0x4b5637,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const tentGroup = new THREE.Group();
  tentGroup.position.set(-5.2, 0, 5.2);
  tentGroup.rotation.y = 0.38;
  group.add(tentGroup);

  const tentRoof = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 3.6, 5.4, 4, 1, false, Math.PI / 4), tentMat);
  tentRoof.position.set(0, 2.75, 0);
  tentRoof.scale.set(1.25, 0.56, 1.45);
  tentRoof.castShadow = true;
  tentRoof.receiveShadow = true;
  tentGroup.add(tentRoof);

  const tentBody = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.1, 6.4), tentMat);
  tentBody.position.set(0, 1.05, 0);
  tentBody.castShadow = true;
  tentBody.receiveShadow = true;
  tentGroup.add(tentBody);

  const flapDark = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 1.9),
    new THREE.MeshStandardMaterial({ color: 0x161913, roughness: 0.95 }),
  );
  flapDark.position.set(0, 0.95, 3.22);
  tentGroup.add(flapDark);

  const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.2, 8);
  for (const sx of [-1.2, 1.2]) {
    const p = new THREE.Mesh(poleGeo, metalMat);
    p.position.set(sx, 1.1, 3.3);
    tentGroup.add(p);
  }

  // Secondary canvas shade awning far right
  const shade = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 3.2), tentMat);
  shade.position.set(8.2, 2.65, 5.0);
  shade.rotation.z = -0.06;
  shade.castShadow = true;
  group.add(shade);
  for (const [px, pz] of [[6.4, 3.7], [10.0, 3.7], [6.4, 6.3], [10.0, 6.3]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.65, 6), metalMat);
    pole.position.set(px, 1.32, pz);
    group.add(pole);
  }

  // Hero Deshi Thar Jeep parked right behind-right! (reuses buildVehicleRig — zero duplication!)
  const tharRig = buildVehicleRig('thar');
  tharRig.root.position.set(4.6, 0, 7.6);
  tharRig.root.rotation.y = -0.52;
  group.add(tharRig.root);

  // Tall waving Indian Tiranga Flag on rear center-left pole!
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 4.4, 10), new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    metalness: 0.72,
    roughness: 0.28,
  }));
  pole.position.set(-2.15, 2.2, 7.6);
  pole.castShadow = true;
  group.add(pole);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    metalness: 0.85,
    roughness: 0.22,
  }));
  finial.position.set(-2.15, 4.45, 7.6);
  group.add(finial);

  const flagGeo = new THREE.PlaneGeometry(2.4, 1.5, 16, 6);
  const basePos = flagGeo.attributes.position.array.slice() as Float32Array;
  const flagTex = createTirangaFlagTexture();
  const flagMesh = new THREE.Mesh(
    flagGeo,
    new THREE.MeshStandardMaterial({
      map: flagTex,
      side: THREE.DoubleSide,
      roughness: 0.72,
    }),
  );
  flagMesh.position.set(-0.92, 3.62, 7.6);
  flagMesh.castShadow = true;
  group.add(flagMesh);

  // Military Supply Crates & Sandbags flanking hero
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.03,
    color: 0x5c6943,
    roughness: 0.82,
  });
  const crateSpecs: Array<[number, number, number, number, number, number]> = [
    [-2.5, 0.42, 9.6, 1.15, 0.84, 0.86],
    [-2.2, 1.16, 9.6, 0.82, 0.64, 0.64],
    [2.7, 0.36, 10.6, 0.96, 0.72, 0.76],
    [7.4, 0.45, 5.2, 1.2, 0.9, 0.9],
  ];
  for (const [cx, cy, cz, w, h, d] of crateSpecs) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), crateMat);
    c.position.set(cx, cy, cz);
    c.rotation.y = (cx * 0.23) % 0.6;
    c.castShadow = true;
    c.receiveShadow = true;
    group.add(c);
  }

  // Sandbag semicircle border
  const bagMat = new THREE.MeshStandardMaterial({ color: 0xa8926d, roughness: 0.96 });
  const bagGeo = new THREE.BoxGeometry(0.95, 0.36, 0.48);
  for (let i = 0; i < 6; i++) {
    const a = -0.95 + i * 0.22;
    const bag = new THREE.Mesh(bagGeo, bagMat);
    bag.position.set(-3.2 + Math.sin(a) * 1.4, 0.18, 11.4 + Math.cos(a) * 0.4);
    bag.rotation.y = a * 0.8;
    bag.castShadow = true;
    bag.receiveShadow = true;
    group.add(bag);
    if (i < 4) {
      const top = new THREE.Mesh(bagGeo, bagMat);
      top.position.set(-3.0 + Math.sin(a) * 1.4, 0.5, 11.4 + Math.cos(a) * 0.4);
      top.rotation.y = a * 0.8 + 0.08;
      group.add(top);
    }
  }

  // Drum barrels + warm glowing campfire brazier on left
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5, metalness: 0.45 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.05, 12), barrelMat);
  barrel.position.set(-4.3, 0.52, 8.8);
  barrel.castShadow = true;
  group.add(barrel);

  const heroKeyLight = new THREE.PointLight(0xffd28e, 3.6, 18, 1.4);
  heroKeyLight.position.set(1.6, 3.8, 14.5);
  group.add(heroKeyLight);

  const campGlow = new THREE.PointLight(0xff7a2f, 2.4, 14, 1.6);
  campGlow.position.set(-4.0, 1.8, 9.6);
  group.add(campGlow);

  return {
    group,
    update(time: number) {
      // Smooth realistic wind ripple along the Tiranga flag!
      const pos = flagGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < pos.length; i += 3) {
        const bx = basePos[i];
        const by = basePos[i + 1];
        const factor = (bx + 1.2) / 2.4; // 0 at flagpole, 1 at flying edge
        pos[i + 2] = Math.sin(factor * 4.5 - time * 5.2 + by * 1.1) * 0.22 * factor;
        pos[i + 1] = by + Math.sin(factor * 3.0 - time * 3.6) * 0.04 * factor;
      }
      flagGeo.attributes.position.needsUpdate = true;
      flagGeo.computeVertexNormals();
      campGlow.intensity = 2.0 + Math.sin(time * 9.5) * 0.45;
    },
    dispose() {
      flagTex.dispose();
    },
  };
}
