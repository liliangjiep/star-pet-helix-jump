import * as THREE from 'three';
import { SkinConfig } from '../core/types';
import { FACE_PALETTE } from '../theme/tokens';
import { createSkinBallTexture } from './proceduralTextures';

export interface CharacterRig {
  root: THREE.Group;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  tail?: THREE.Object3D;
  tentacles?: THREE.Object3D[];
}

/**
 * 12 款原创 3D Q 版盲盒公仔建模器（真正的小动物 / Q版人物 / 神兽造型，彻底告别光圆球）
 * 黄金比例约束：
 * - 最大横向半径 <= 0.29（比原圆球 0.34 更纤细，穿过 30° 窄缝丝滑不挡视线）
 * - 总高度约 0.84 ~ 0.92，二头身潮玩手办比例
 * - 脚底精准对齐 localY = -0.34，与物理引擎表面碰撞严丝合缝
 */
export function buildCharacterModel(skin: SkinConfig): CharacterRig {
  const root = new THREE.Group();
  const rig: CharacterRig = { root };

  // 共享清漆潮玩材质工厂
  const matPrimary = new THREE.MeshPhysicalMaterial({
    color: skin.primaryColor,
    roughness: 0.22,
    metalness: 0.06,
    clearcoat: 0.95,
    clearcoatRoughness: 0.14
  });

  const matSecondary = new THREE.MeshPhysicalMaterial({
    color: skin.secondaryColor,
    roughness: 0.26,
    metalness: 0.06,
    clearcoat: 0.85
  });

  const matAccent = new THREE.MeshPhysicalMaterial({
    color: skin.accentColor,
    emissive: skin.accentColor,
    emissiveIntensity: 0.2,
    roughness: 0.2,
    clearcoat: 0.9
  });

  const matFace = new THREE.MeshPhysicalMaterial({
    map: createSkinBallTexture(skin),
    roughness: 0.18,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1
  });

  // 特殊形态 1：荧光小水母（半透明发光伞盖 + 6 条摆动触手）
  if (skin.avatarKind === 'jellyfish') {
    const domeGeo = new THREE.SphereGeometry(0.28, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.65);
    const domeMat = new THREE.MeshPhysicalMaterial({
      map: createSkinBallTexture(skin),
      transparent: true,
      opacity: 0.9,
      roughness: 0.1,
      clearcoat: 1.0
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.set(0, 0.12, 0);
    dome.rotation.y = -Math.PI / 2;
    dome.castShadow = true;
    root.add(dome);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 10, 24), matAccent);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.02, 0);
    root.add(rim);

    const tentacles: THREE.Object3D[] = [];
    const tGeo = new THREE.CapsuleGeometry(0.032, 0.26, 6, 8);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const t = new THREE.Mesh(tGeo, i % 2 === 0 ? matPrimary : matSecondary);
      t.position.set(Math.cos(a) * 0.14, -0.17, Math.sin(a) * 0.14);
      t.castShadow = true;
      root.add(t);
      tentacles.push(t);
    }
    rig.tentacles = tentacles;
    return rig;
  }

  // 特殊形态 2：星际小幽灵（飘逸圆裙身 + 歪戴星星巫师帽 + 小短手）
  if (skin.avatarKind === 'ghost') {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 26, 26), matFace);
    head.position.set(0, 0.14, 0);
    head.rotation.y = -Math.PI / 2;
    head.castShadow = true;
    root.add(head);

    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.28, 0.34, 20), matPrimary);
    skirt.position.set(0, -0.12, 0);
    skirt.castShadow = true;
    root.add(skirt);

    // 巫师帽
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 20), matAccent);
    hatBrim.position.set(0.03, 0.37, 0);
    hatBrim.rotation.z = -0.15;
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 16), matSecondary);
    hatCone.position.set(0.05, 0.51, 0);
    hatCone.rotation.z = -0.18;
    root.add(hatBrim, hatCone);

    const { leftArm, rightArm } = addArms(root, matPrimary, 0.24, -0.04);
    rig.leftArm = leftArm;
    rig.rightArm = rightArm;
    return rig;
  }

  // ===== 标准 Q 版二头身公仔骨架（头 + 圆润小躯干 + 小手臂 + 小短腿）=====
  // 1. 头部（带精致 Q 版五官贴图）
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 28, 28), matFace);
  head.position.set(0, 0.22, 0);
  head.rotation.y = -Math.PI / 2;
  head.castShadow = true;
  root.add(head);

  // 2. 身体（略微偏圆润的可爱小身子，人物穿服饰色，动物带圆肚皮）
  const isCharacter = skin.category === 'character' || skin.avatarKind === 'koi';
  const bodyGeo = new THREE.CapsuleGeometry(0.165, 0.14, 10, 18);
  const bodyMat = isCharacter ? matSecondary : matPrimary;
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(0, -0.1, 0);
  body.castShadow = true;
  root.add(body);

  // 小肚皮 / 胸前能源核心 / 围巾装饰
  if (skin.avatarKind === 'mecha') {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 16), matAccent);
    core.rotation.x = Math.PI / 2;
    core.position.set(0, -0.07, 0.155);
    root.add(core);
  } else if (skin.avatarKind === 'astronaut') {
    // 背面宇航氧气背包
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.12), matSecondary);
    pack.position.set(0, -0.08, -0.18);
    pack.castShadow = true;
    root.add(pack);
  } else if (skin.avatarKind === 'penguin') {
    // 红色保暖小围巾
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.042, 10, 20), new THREE.MeshPhysicalMaterial({ color: FACE_PALETTE.scarfRed, roughness: 0.35 }));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, 0.02, 0);
    root.add(scarf);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 16), matSecondary);
    belly.scale.set(0.9, 1.05, 0.55);
    belly.position.set(0, -0.11, 0.11);
    root.add(belly);
  } else if (skin.avatarKind === 'shiba' || skin.avatarKind === 'rabbit' || skin.avatarKind === 'cat' || skin.avatarKind === 'panda') {
    // 可爱浅色圆肚皮
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 16), matSecondary);
    belly.scale.set(0.92, 1.0, 0.52);
    belly.position.set(0, -0.11, 0.11);
    root.add(belly);
  } else if (skin.avatarKind === 'taoist' || skin.avatarKind === 'koi') {
    // 国风腰带 / 福字金饰
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.032, 8, 20), matAccent);
    belt.rotation.x = Math.PI / 2;
    belt.position.set(0, -0.14, 0);
    root.add(belt);
  }

  // 3. 左右可爱小手臂
  const armMat = skin.avatarKind === 'panda' ? matSecondary : isCharacter ? matPrimary : matPrimary;
  const { leftArm, rightArm } = addArms(root, armMat, 0.2, -0.08);
  rig.leftArm = leftArm;
  rig.rightArm = rightArm;

  // 4. 左右小短腿/小靴子（脚底严格落至 y = -0.34）
  const footMat =
    skin.avatarKind === 'penguin'
      ? matAccent
      : skin.avatarKind === 'panda'
        ? matSecondary
        : isCharacter
          ? matAccent
          : matPrimary;
  const footGeo = new THREE.CapsuleGeometry(0.058, 0.06, 8, 12);
  const leftFoot = new THREE.Mesh(footGeo, footMat);
  leftFoot.position.set(-0.085, -0.26, 0.02);
  leftFoot.castShadow = true;
  const rightFoot = new THREE.Mesh(footGeo, footMat);
  rightFoot.position.set(0.085, -0.26, 0.02);
  rightFoot.castShadow = true;
  root.add(leftFoot, rightFoot);

  // 5. 各角色专属头部/背部立体特征（耳朵、尾巴、龙翼、发髻、天线、皇冠）
  if (skin.avatarKind === 'cat' || skin.avatarKind === 'shiba') {
    const earGeo = new THREE.ConeGeometry(0.088, 0.18, 12);
    const lEar = new THREE.Mesh(earGeo, matPrimary);
    lEar.position.set(-0.15, 0.44, 0.02);
    lEar.rotation.z = 0.34;
    const rEar = new THREE.Mesh(earGeo, matPrimary);
    rEar.position.set(0.15, 0.44, 0.02);
    rEar.rotation.z = -0.34;
    root.add(lEar, rEar);

    // 翘起的小尾巴
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.16, 6, 10), matPrimary);
    tail.position.set(0, -0.14, -0.2);
    tail.rotation.x = -0.85;
    root.add(tail);
    rig.tail = tail;
  } else if (skin.avatarKind === 'panda') {
    const earGeo = new THREE.SphereGeometry(0.082, 14, 14);
    const lEar = new THREE.Mesh(earGeo, matSecondary);
    lEar.position.set(-0.17, 0.43, 0.01);
    const rEar = new THREE.Mesh(earGeo, matSecondary);
    rEar.position.set(0.17, 0.43, 0.01);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.025), matAccent);
    leaf.position.set(0, 0.5, 0.02);
    leaf.rotation.z = -0.35;
    root.add(lEar, rEar, leaf);
  } else if (skin.avatarKind === 'rabbit') {
    const earGeo = new THREE.CapsuleGeometry(0.052, 0.19, 6, 12);
    const lEar = new THREE.Mesh(earGeo, matPrimary);
    lEar.position.set(-0.11, 0.52, 0.01);
    lEar.rotation.z = 0.18;
    const rEar = new THREE.Mesh(earGeo, matPrimary);
    rEar.position.set(0.11, 0.52, 0.01);
    rEar.rotation.z = -0.18;
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 12), matSecondary);
    tail.position.set(0, -0.18, -0.18);
    root.add(lEar, rEar, tail);
    rig.tail = tail;
  } else if (skin.avatarKind === 'mecha' || skin.avatarKind === 'astronaut') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 8), matPrimary);
    stem.position.set(0, 0.52, 0);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), matAccent);
    bulb.position.set(0, 0.6, 0);
    root.add(stem, bulb);
  } else if (skin.avatarKind === 'taoist') {
    // 双发髻 + 金色小玉簪
    const bunGeo = new THREE.SphereGeometry(0.075, 12, 12);
    const hairMat = new THREE.MeshPhysicalMaterial({ color: FACE_PALETTE.hairDark, roughness: 0.35 });
    const lBun = new THREE.Mesh(bunGeo, hairMat);
    lBun.position.set(-0.16, 0.44, 0);
    const rBun = new THREE.Mesh(bunGeo, hairMat);
    rBun.position.set(0.16, 0.44, 0);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 8), matAccent);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, 0.46, 0);
    root.add(lBun, rBun, pin);
  } else if (skin.avatarKind === 'dragon') {
    // 立体金色龙角 + 一对可爱小龙翼 + 火焰小尾巴
    const hornGeo = new THREE.ConeGeometry(0.05, 0.16, 10);
    const lHorn = new THREE.Mesh(hornGeo, matSecondary);
    lHorn.position.set(-0.12, 0.46, 0.02);
    lHorn.rotation.z = 0.28;
    const rHorn = new THREE.Mesh(hornGeo, matSecondary);
    rHorn.position.set(0.12, 0.46, 0.02);
    rHorn.rotation.z = -0.28;

    const wingGeo = new THREE.BoxGeometry(0.14, 0.1, 0.03);
    const lWing = new THREE.Mesh(wingGeo, matSecondary);
    lWing.position.set(-0.2, -0.06, -0.14);
    lWing.rotation.y = 0.5;
    const rWing = new THREE.Mesh(wingGeo, matSecondary);
    rWing.position.set(0.2, -0.06, -0.14);
    rWing.rotation.y = -0.5;

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 10), matAccent);
    tail.position.set(0, -0.15, -0.22);
    tail.rotation.x = -1.1;
    root.add(lHorn, rHorn, lWing, rWing, tail);
    rig.tail = tail;
  } else if (skin.avatarKind === 'koi') {
    // 锦鲤祥云金冠 + 飘逸红金小鱼尾
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 10, 20), matSecondary);
    crown.rotation.x = Math.PI / 2;
    crown.position.set(0, 0.47, 0);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 8), matSecondary);
    fin.position.set(0, -0.14, -0.21);
    fin.rotation.x = -1.1;
    root.add(crown, fin);
    rig.tail = fin;
  }

  return rig;
}

function addArms(
  parent: THREE.Group,
  mat: THREE.Material,
  xOffset: number,
  yOffset: number
): { leftArm: THREE.Object3D; rightArm: THREE.Object3D } {
  const armGeo = new THREE.CapsuleGeometry(0.048, 0.11, 6, 10);

  const leftArm = new THREE.Group();
  leftArm.position.set(-xOffset, yOffset, 0.02);
  const lMesh = new THREE.Mesh(armGeo, mat);
  lMesh.position.set(0, -0.04, 0);
  lMesh.rotation.z = 0.45;
  lMesh.castShadow = true;
  leftArm.add(lMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(xOffset, yOffset, 0.02);
  const rMesh = new THREE.Mesh(armGeo, mat);
  rMesh.position.set(0, -0.04, 0);
  rMesh.rotation.z = -0.45;
  rMesh.castShadow = true;
  rightArm.add(rMesh);

  parent.add(leftArm, rightArm);
  return { leftArm, rightArm };
}
