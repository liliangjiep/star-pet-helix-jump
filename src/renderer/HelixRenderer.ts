import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getSkinById, getThemeById } from '../core/catalog';
import { HelixGameEngine } from '../core/gameEngine';
import { LAYER_SPACING } from '../core/levelGenerator';
import { PlatformSlice, SkinConfig, TowerLayer } from '../core/types';
import { applyThemeCssVars } from '../theme/applyThemeVars';
import { EFFECT_TOKENS } from '../theme/effects';
import { DerivedThemeTokens, ThemeSeedSpec } from '../theme/theme.config';
import { SOCIAL_PALETTE, VISUAL_CONSTANTS } from '../theme/tokens';
import { create2DCanvas, drawRoundRectPath } from './canvasCompat';
import { buildCharacterModel, CharacterRig } from './characterBuilder';
import {
  createContactShadowTexture,
  createDangerTexture,
  createLandingGlowTexture,
  createThemeDiskTexture
} from './proceduralTextures';

const INNER_RADIUS = 0.85;
const OUTER_RADIUS = 2.35;
const DISK_DEPTH = 0.38;
const BALL_RADIUS = 0.34;
const BALL_Z = 1.62;
const MAX_BOUNCE_HEIGHT = 2.4;
const TRAIL_SEGMENTS = 14;

interface FlyingFragment {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface LandingGlowEffect {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

/**
 * Three.js 真 3D 写实模型螺旋塔渲染器
 * - 真 3D GLB 骨骼模型管线（GLTFLoader + AnimationMixer + Box3 脚底锚点精准对齐）
 * - 真 3D 渐变流光光带拖尾（锚定在角色后下方，彻底告别盖脸白点）
 * - 实心高质感 PBR 圆盘 + 锐利边缘微光线（彻底告别脏乱半透叠底）
 * - 全局唯一右上 35° 主光 + Anchor_Contact 高斯接触阴影 + Additive 落点柔光
 */
export class HelixRenderer {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private towerGroup: THREE.Group;
  private pillarMesh: THREE.Mesh;
  private ambientDustGroup: THREE.Group;

  private ambientLight: THREE.AmbientLight;
  private dirLight: THREE.DirectionalLight;
  private rimLight: THREE.PointLight;

  private ballGroup: THREE.Group;
  private ballVisualGroup: THREE.Group;
  private characterRig!: CharacterRig;
  private gltfLoader = new GLTFLoader();
  private spriteLoader = new THREE.TextureLoader();
  private gltfLoadVersion = 0;
  private activeSprite: THREE.Sprite | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private shieldMesh: THREE.Mesh;
  private fireHaloMesh: THREE.Mesh;
  private contactShadowMesh: THREE.Mesh;

  // 真 3D 丝滑流光光带拖尾（后下方定位，绝不遮挡角色）
  private trailHistory: number[] = new Array(TRAIL_SEGMENTS).fill(1.65);
  private trailMesh: THREE.Mesh;
  private trailGeo: THREE.BufferGeometry;
  private trailMat: THREE.MeshBasicMaterial;

  private layerGroups = new Map<number, THREE.Group>();
  private shieldMeshes = new Map<number, THREE.Mesh>();
  private fragments: FlyingFragment[] = [];
  private particles: Particle[] = [];
  private landingGlows: LandingGlowEffect[] = [];

  private currentThemeSeed: ThemeSeedSpec;
  private currentDerived!: DerivedThemeTokens;
  private currentSkin: SkinConfig;
  private safeMaterial!: THREE.MeshPhysicalMaterial;
  private safeEdgeMaterial!: THREE.LineBasicMaterial;
  private dangerMaterial!: THREE.MeshPhysicalMaterial;
  private springMaterial!: THREE.MeshPhysicalMaterial;
  private fragileMaterial!: THREE.MeshPhysicalMaterial;
  private coinMaterial!: THREE.MeshPhysicalMaterial;
  private boostMaterial!: THREE.MeshPhysicalMaterial;
  private treasureMaterial!: THREE.MeshPhysicalMaterial;
  private finishMaterial!: THREE.MeshPhysicalMaterial;
  private landingGlowTex!: THREE.CanvasTexture;
  private bgTex: THREE.CanvasTexture | null = null;
  private afterRenderHook: ((renderer: THREE.WebGLRenderer) => void) | null = null;

  private cameraTargetY = 5.4;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private clock = 0;

  private sharedParticleGeo = new THREE.SphereGeometry(0.055, 6, 6);
  private sharedGlowGeo = new THREE.PlaneGeometry(1.12, 1.12);

  constructor(canvas: HTMLCanvasElement, initialThemeId: string, initialSkinId: string) {
    this.canvas = canvas;
    this.currentThemeSeed = getThemeById(initialThemeId);
    this.currentSkin = getSkinById(initialSkinId);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.5;
      pmrem.dispose();
    } catch {
      // 部分低端移动设备不支持 PMREM 环境贴图时降级为基础光照
    }

    this.camera = new THREE.PerspectiveCamera(40, 9 / 16, 0.1, 140);
    this.camera.position.set(0, 6.2, 12.6);
    this.camera.lookAt(0, -1.8, 0);

    // 全局唯一主光：右上 35°
    this.ambientLight = new THREE.AmbientLight(EFFECT_TOKENS.ambientCoolLight, 0.62);
    this.scene.add(this.ambientLight);

    this.dirLight = new THREE.DirectionalLight(EFFECT_TOKENS.mainLightWhite, 1.25);
    this.dirLight.position.set(
      VISUAL_CONSTANTS.mainLightPos.x,
      VISUAL_CONSTANTS.mainLightPos.y,
      VISUAL_CONSTANTS.mainLightPos.z
    );
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 45;
    const d = 7;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.PointLight(EFFECT_TOKENS.shieldShell, 1.45, 24);
    this.rimLight.position.set(4.2, 5.2, 4.5);
    this.scene.add(this.rimLight);

    this.ambientDustGroup = new THREE.Group();
    this.scene.add(this.ambientDustGroup);
    this.initAmbientDust();

    this.towerGroup = new THREE.Group();
    this.scene.add(this.towerGroup);

    // L2 哑光微磨砂冷金属立柱
    const pillarGeo = new THREE.CylinderGeometry(INNER_RADIUS, INNER_RADIUS, 380, 32);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: EFFECT_TOKENS.ambientCoolLight,
      metalness: 0.35,
      roughness: 0.58
    });
    this.pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
    this.pillarMesh.position.y = -150;
    this.pillarMesh.receiveShadow = true;
    this.towerGroup.add(this.pillarMesh);

    // 真 3D 角色组（Pivot 严格锁定 Anchor_Contact 脚底）
    this.ballGroup = new THREE.Group();
    this.ballGroup.position.set(0, 1.65, BALL_Z);
    this.scene.add(this.ballGroup);

    this.ballVisualGroup = new THREE.Group();
    this.ballVisualGroup.position.set(0, -BALL_RADIUS, 0);
    this.ballGroup.add(this.ballVisualGroup);

    // 初始化丝滑 3D 流光光带拖尾（位于角色后方 z = BALL_Z - 0.16，绝不遮挡正面！）
    this.trailGeo = new THREE.BufferGeometry();
    const posArr = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const dIdx = a + 3;
      indices.push(a, b, c, b, dIdx, c);
    }
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    this.trailGeo.setIndex(indices);
    this.trailMat = new THREE.MeshBasicMaterial({
      color: EFFECT_TOKENS.shieldShell,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.scene.add(this.trailMesh);

    this.rebuildCharacterRig();

    // 统一径向高斯接触阴影（Anchor_Contact 驱动 + shadowWidthScale）
    const shadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });
    this.contactShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), shadowMat);
    this.contactShadowMesh.rotation.x = -Math.PI / 2;
    this.scene.add(this.contactShadowMesh);

    // 护盾发光椭球壳
    const shieldGeo = new THREE.SphereGeometry(BALL_RADIUS + 0.18, 22, 22);
    const shieldMat = new THREE.MeshPhysicalMaterial({
      color: EFFECT_TOKENS.shieldShell,
      emissive: EFFECT_TOKENS.shieldEmissive,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.28,
      roughness: 0.1
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldMesh.scale.set(1.0, 1.32, 1.0);
    this.shieldMesh.position.set(0, 0.16, 0);
    this.shieldMesh.visible = false;
    this.ballGroup.add(this.shieldMesh);

    // 火球 / 狂热光晕
    const haloGeo = new THREE.SphereGeometry(BALL_RADIUS + 0.15, 18, 18);
    const haloMat = new THREE.MeshBasicMaterial({
      color: EFFECT_TOKENS.fireballHalo,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.fireHaloMesh = new THREE.Mesh(haloGeo, haloMat);
    this.fireHaloMesh.scale.set(1.0, 1.32, 1.0);
    this.fireHaloMesh.position.set(0, 0.16, 0);
    this.fireHaloMesh.visible = false;
    this.ballGroup.add(this.fireHaloMesh);

    this.applyTheme(initialThemeId);
    this.resize();
  }

  private initAmbientDust(): void {
    const dustGeo = new THREE.OctahedronGeometry(0.048, 0);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: EFFECT_TOKENS.dustWhite,
        transparent: true,
        opacity: 0.2 + Math.random() * 0.25
      });
      const m = new THREE.Mesh(dustGeo, mat);
      const angle = Math.random() * Math.PI * 2;
      const radius = 3.6 + Math.random() * 4.0;
      m.position.set(
        Math.cos(angle) * radius,
        (Math.random() - 0.5) * 18,
        Math.sin(angle) * radius - 2.5
      );
      this.ambientDustGroup.add(m);
    }
  }

  /** 优先加载高萌盲盒透明精灵（支持俏皮歪头与脚底挤压），未生图皮肤自动展示 3D Q 版公仔 */
  private rebuildCharacterRig(): void {
    this.gltfLoadVersion += 1;
    const reqVersion = this.gltfLoadVersion;
    const targetSkin = this.currentSkin;
    this.mixer = null;
    this.activeSprite = null;

    while (this.ballVisualGroup.children.length > 0) {
      this.ballVisualGroup.remove(this.ballVisualGroup.children[0]);
    }

    // 即时兜底 3D Q 版公仔
    this.characterRig = buildCharacterModel(targetSkin);
    this.characterRig.root.position.set(0, BALL_RADIUS, 0);
    this.ballVisualGroup.add(this.characterRig.root);

    // 1. 优先检测高萌 Pop Mart 盲盒透明锚点精灵（仅在支持 fetch 的 Web 环境加载外部资源）
    if (typeof window !== 'undefined' && typeof fetch === 'function' && targetSkin.toapiAvatarPath) {
      fetch(targetSkin.toapiAvatarPath, { method: 'HEAD' })
        .then((res) => {
          if (reqVersion !== this.gltfLoadVersion) return;
          if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) return;
          this.spriteLoader.load(targetSkin.toapiAvatarPath, (tex) => {
            if (reqVersion !== this.gltfLoadVersion) {
              tex.dispose();
              return;
            }
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.minFilter = THREE.LinearMipmapLinearFilter;
            tex.magFilter = THREE.LinearFilter;

            while (this.ballVisualGroup.children.length > 0) {
              this.ballVisualGroup.remove(this.ballVisualGroup.children[0]);
            }
            const spriteMat = new THREE.SpriteMaterial({
              map: tex,
              transparent: true,
              alphaTest: 0.02
            });
            const sprite = new THREE.Sprite(spriteMat);
            // 饱满萌感尺寸 1.44，脚底精准切齐 Anchor_Contact (localY = 0)
            const spriteSize = 1.44;
            sprite.scale.set(spriteSize, spriteSize, 1);
            sprite.position.set(0, (0.5 - 80 / 512) * spriteSize, 0);
            this.ballVisualGroup.add(sprite);
            this.activeSprite = sprite;
            this.characterRig = { root: this.ballVisualGroup };
          });
        })
        .catch(() => undefined);
      return;
    }

    if (typeof window !== 'undefined' && typeof fetch === 'function' && targetSkin.glbModelPath) {
      this.gltfLoader.load(
        targetSkin.glbModelPath,
        (gltf) => {
          if (reqVersion !== this.gltfLoadVersion) return;
          const model = gltf.scene;
          model.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });

          // 应用正面朝向偏航角校准
          if (targetSkin.modelYawOffset) {
            model.rotation.y = targetSkin.modelYawOffset;
          }

          // 自动测量真实 3D 包围盒：统一缩放至高度 0.96（且横向宽度 <= 0.68 绝不卡 30° 窄缝）
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          const scaleByH = 0.96 / Math.max(0.01, size.y);
          const scaleByW = 0.68 / Math.max(0.01, Math.max(size.x, size.z));
          const finalScale = Math.min(scaleByH, scaleByW);
          model.scale.setScalar(finalScale);

          // 脚底精准归零至 Anchor_Contact (localY = 0)，水平中心归零
          const normBox = new THREE.Box3().setFromObject(model);
          const normCenter = new THREE.Vector3();
          normBox.getCenter(normCenter);
          model.position.x -= normCenter.x;
          model.position.z -= normCenter.z;
          model.position.y -= normBox.min.y;

          while (this.ballVisualGroup.children.length > 0) {
            this.ballVisualGroup.remove(this.ballVisualGroup.children[0]);
          }
          this.ballVisualGroup.add(model);
          this.characterRig = { root: model };

          // 启动模型自带真实骨骼动画（优先选 Jump / Run / Walk / 第一个动作）
          if (gltf.animations && gltf.animations.length > 0) {
            this.mixer = new THREE.AnimationMixer(model);
            const preferred =
              gltf.animations.find((a) => /run|walk|jump|survey/i.test(a.name)) ??
              gltf.animations[0];
            const action = this.mixer.clipAction(preferred);
            action.play();
          }
        },
        undefined,
        () => {
          // 加载失败时静默保留 3D 兜底模型
        }
      );
    }
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    const g = globalThis as unknown as { innerWidth?: number; innerHeight?: number };
    const width = Math.max(1, parent ? parent.clientWidth : (this.canvas.clientWidth || g.innerWidth || 375));
    const height = Math.max(1, parent ? parent.clientHeight : (this.canvas.clientHeight || g.innerHeight || 667));
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    this.camera.aspect = aspect;
    // 长屏手机（如 9:19.5）横向比例更窄，自适应放大垂直 FOV 保持横向安全边距不裁切圆盘
    const baseAspect = 9 / 16;
    if (aspect < baseAspect) {
      const tanHalfH = Math.tan(THREE.MathUtils.degToRad(40) / 2) * baseAspect;
      this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tanHalfH / aspect));
    } else {
      this.camera.fov = 40;
    }
    this.camera.updateProjectionMatrix();
  }

  public applyTheme(themeId: string): void {
    this.currentThemeSeed = getThemeById(themeId);
    this.currentDerived = applyThemeCssVars(themeId);
    const d = this.currentDerived;

    this.scene.fog = new THREE.Fog(d.fogColor, 18, 46);
    this.rimLight.color.set(d.envRimColor);
    (this.pillarMesh.material as THREE.MeshStandardMaterial).color.set(d.pillarAlbedo);

    this.ambientDustGroup.children.forEach((c, idx) => {
      if (c instanceof THREE.Mesh) {
        (c.material as THREE.MeshBasicMaterial).color.set(
          idx % 2 === 0 ? d.fxAccent : EFFECT_TOKENS.dustWhite
        );
      }
    });

    if (this.safeMaterial) {
      this.safeMaterial.map?.dispose();
      this.safeMaterial.dispose();
    }
    if (this.safeEdgeMaterial) this.safeEdgeMaterial.dispose();
    if (this.dangerMaterial) {
      this.dangerMaterial.map?.dispose();
      this.dangerMaterial.dispose();
    }
    if (this.springMaterial) this.springMaterial.dispose();
    if (this.fragileMaterial) this.fragileMaterial.dispose();
    if (this.coinMaterial) this.coinMaterial.dispose();
    if (this.boostMaterial) this.boostMaterial.dispose();
    if (this.treasureMaterial) this.treasureMaterial.dispose();
    if (this.finishMaterial) this.finishMaterial.dispose();

    const diskTex = createThemeDiskTexture(this.currentThemeSeed, d);
    const dangerTex = createDangerTexture();

    // 实心高质感 PBR 圆盘（彻底去掉脏乱半透叠底重影，配合外缘微光线）
    this.safeMaterial = new THREE.MeshPhysicalMaterial({
      color: d.diskAlbedo,
      map: diskTex,
      metalness: 0.32,
      roughness: 0.34,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22
    });

    this.safeEdgeMaterial = new THREE.LineBasicMaterial({
      color: d.fxAccent,
      transparent: true,
      opacity: 0.38
    });

    this.dangerMaterial = new THREE.MeshPhysicalMaterial({
      color: EFFECT_TOKENS.hazardBase,
      map: dangerTex,
      emissive: EFFECT_TOKENS.hazardEmissive,
      emissiveIntensity: 0.62,
      metalness: 0.22,
      roughness: 0.28
    });

    this.springMaterial = new THREE.MeshPhysicalMaterial({
      color: EFFECT_TOKENS.springBase,
      emissive: EFFECT_TOKENS.springEmissive,
      emissiveIntensity: 0.5,
      metalness: 0.3,
      roughness: 0.22
    });

    this.fragileMaterial = new THREE.MeshPhysicalMaterial({
      color: EFFECT_TOKENS.fragileBase,
      emissive: EFFECT_TOKENS.fragileEmissive,
      emissiveIntensity: 0.36,
      metalness: 0.2,
      roughness: 0.18
    });

    this.coinMaterial = new THREE.MeshPhysicalMaterial({
      color: EFFECT_TOKENS.coinBase,
      emissive: EFFECT_TOKENS.coinEmissive,
      emissiveIntensity: 0.52,
      metalness: 0.55,
      roughness: 0.22
    });

    this.boostMaterial = new THREE.MeshPhysicalMaterial({
      color: EFFECT_TOKENS.boostBase,
      emissive: EFFECT_TOKENS.boostEmissive,
      emissiveIntensity: 0.6,
      metalness: 0.35,
      roughness: 0.16
    });

    this.treasureMaterial = new THREE.MeshPhysicalMaterial({
      color: EFFECT_TOKENS.treasureBase,
      emissive: EFFECT_TOKENS.treasureEmissive,
      emissiveIntensity: 0.58,
      metalness: 0.65,
      roughness: 0.18
    });

    this.finishMaterial = new THREE.MeshPhysicalMaterial({
      color: EFFECT_TOKENS.finishBase,
      emissive: EFFECT_TOKENS.finishEmissive,
      emissiveIntensity: 0.48,
      metalness: 0.35,
      roughness: 0.22
    });

    if (this.landingGlowTex) this.landingGlowTex.dispose();
    this.landingGlowTex = createLandingGlowTexture(d.fxAccent);
    this.trailMat.color.set(d.fxAccent);

    const shell = this.canvas.parentElement;
    if (shell) {
      shell.style.background = `linear-gradient(180deg, ${d.bgTop} 0%, ${d.bgBottom} 100%)`;
    } else {
      // 无 DOM 容器环境（如微信小游戏）：由 Three.js 场景背景直接绘制主题渐变
      const bgCanvas = create2DCanvas(4, 256);
      const bgCtx = bgCanvas.getContext('2d')!;
      const grad = bgCtx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, d.bgTop);
      grad.addColorStop(1, d.bgBottom);
      bgCtx.fillStyle = grad;
      bgCtx.fillRect(0, 0, 4, 256);
      if (this.bgTex) this.bgTex.dispose();
      this.bgTex = new THREE.CanvasTexture(bgCanvas);
      this.bgTex.colorSpace = THREE.SRGBColorSpace;
      this.scene.background = this.bgTex;
    }
  }

  public applySkin(skinId: string): void {
    this.currentSkin = getSkinById(skinId);
    this.rebuildCharacterRig();
  }

  public syncTowerFromEngine(engine: HelixGameEngine): void {
    for (const group of this.layerGroups.values()) {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
        }
      });
      this.towerGroup.remove(group);
    }
    this.layerGroups.clear();
    this.shieldMeshes.clear();

    for (const layer of engine.layers) {
      if (!layer.shattered) {
        this.createLayerMesh(layer);
      }
    }

    this.trailHistory.fill(engine.ballY);
    this.cameraTargetY = engine.ballY + 4.8;
    this.camera.position.y = this.cameraTargetY;
  }

  public ensureLayersRendered(engine: HelixGameEngine): void {
    for (const layer of engine.layers) {
      if (!layer.shattered && !this.layerGroups.has(layer.index)) {
        this.createLayerMesh(layer);
      }
    }
  }

  private createLayerMesh(layer: TowerLayer): void {
    const group = new THREE.Group();
    group.position.y = layer.y;

    for (const slice of layer.slices) {
      const mesh = this.createSliceMesh(slice);
      group.add(mesh);
    }

    if (layer.hasShieldPickup && !layer.shieldCollected) {
      const shieldPickupGeo = new THREE.OctahedronGeometry(0.26, 0);
      const shieldPickupMat = new THREE.MeshPhysicalMaterial({
        color: EFFECT_TOKENS.shieldShell,
        emissive: EFFECT_TOKENS.shieldEmissive,
        emissiveIntensity: 0.85,
        roughness: 0.12
      });
      const pickup = new THREE.Mesh(shieldPickupGeo, shieldPickupMat);
      pickup.position.set(
        Math.cos(layer.shieldAngle) * BALL_Z,
        0.72,
        Math.sin(layer.shieldAngle) * BALL_Z
      );
      group.add(pickup);
      this.shieldMeshes.set(layer.index, pickup);
    }

    if (layer.friendMarker) {
      const sprite = this.createFriendMarkerSprite(
        layer.friendMarker.name,
        layer.friendMarker.avatarColor
      );
      sprite.position.set(OUTER_RADIUS + 0.95, 0.3, 0.4);
      group.add(sprite);
    }

    this.towerGroup.add(group);
    this.layerGroups.set(layer.index, group);
  }

  private createSliceMesh(slice: PlatformSlice): THREE.Mesh {
    const shape = new THREE.Shape();
    const start = slice.startAngle;
    const end = slice.startAngle + slice.arcAngle;
    const isFull = slice.arcAngle >= Math.PI * 1.99;

    if (isFull) {
      shape.absarc(0, 0, OUTER_RADIUS, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, INNER_RADIUS, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    } else {
      shape.absarc(0, 0, OUTER_RADIUS, start, end, false);
      shape.absarc(0, 0, INNER_RADIUS, end, start, true);
      shape.closePath();
    }

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: DISK_DEPTH,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.038,
      bevelSegments: 2,
      curveSegments: 24
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, DISK_DEPTH / 2, 0);

    const mat = slice.isHazard
      ? this.dangerMaterial
      : slice.kind === 'spring'
        ? this.springMaterial
        : slice.kind === 'fragile'
          ? this.fragileMaterial
          : slice.kind === 'coin'
            ? this.coinMaterial
            : slice.kind === 'boost'
              ? this.boostMaterial
              : slice.kind === 'treasure'
                ? this.treasureMaterial
                : slice.kind === 'finish'
            ? this.finishMaterial
            : this.safeMaterial;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // 为安全圆盘添加 1px 锐利微光轮廓边（高级精密科技质感）
    if (!slice.isHazard && slice.kind === 'safe') {
      const edges = new THREE.EdgesGeometry(geo, 38);
      const line = new THREE.LineSegments(edges, this.safeEdgeMaterial);
      mesh.add(line);
    }

    return mesh;
  }

  private createFriendMarkerSprite(name: string, bgColor: string): THREE.Sprite {
    const canvas = create2DCanvas(256, 68);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = SOCIAL_PALETTE.markerBg;
    drawRoundRectPath(ctx, 4, 6, 248, 56, 14);
    ctx.fill();
    ctx.strokeStyle = bgColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.arc(34, 34, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = SOCIAL_PALETTE.markerText;
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(`超越 ${name}`, 60, 41);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.1, 0.56, 1);
    return sprite;
  }

  public addBounceSplatter(layerIndex: number, engine: HelixGameEngine, colorOverride?: string): void {
    const layer = engine.layers.find((l) => l.index === layerIndex);
    if (!layer) return;

    const tex = colorOverride ? createLandingGlowTexture(colorOverride) : this.landingGlowTex;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const glow = new THREE.Mesh(this.sharedGlowGeo, mat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, layer.y + DISK_DEPTH / 2 + 0.055, BALL_Z);
    glow.scale.setScalar(0.6);
    this.scene.add(glow);

    this.landingGlows.push({
      mesh: glow,
      life: 0.28,
      maxLife: 0.28
    });

    // 落点星尘粒子严格生成在脚底下方四周，不遮挡角色正面
    this.spawnBurstParticles(
      new THREE.Vector3(0, layer.y + DISK_DEPTH / 2 + 0.08, BALL_Z),
      8,
      colorOverride ?? this.currentDerived.fxAccent
    );
  }

  public shatterLayer(layer: TowerLayer, smash: boolean): void {
    const group = this.layerGroups.get(layer.index);
    if (!group) return;
    this.layerGroups.delete(layer.index);
    this.shieldMeshes.delete(layer.index);

    const children = [...group.children];
    for (const child of children) {
      if (!(child instanceof THREE.Mesh)) continue;
      const worldPos = new THREE.Vector3();
      const worldQuat = new THREE.Quaternion();
      child.getWorldPosition(worldPos);
      child.getWorldQuaternion(worldQuat);

      group.remove(child);
      child.position.copy(worldPos);
      child.quaternion.copy(worldQuat);
      this.scene.add(child);

      const angle = Math.random() * Math.PI * 2;
      const speed = smash ? 7.2 + Math.random() * 4.5 : 4.0 + Math.random() * 2.5;
      this.fragments.push({
        mesh: child,
        vx: Math.cos(angle) * speed,
        vy: smash ? 3.0 + Math.random() * 2.2 : 1.4,
        vz: Math.sin(angle) * speed,
        rx: (Math.random() - 0.5) * 8,
        ry: (Math.random() - 0.5) * 8,
        life: 0.68
      });
    }

    this.towerGroup.remove(group);

    this.spawnBurstParticles(
      new THREE.Vector3(0, layer.y + 0.15, BALL_Z),
      smash ? 14 : 8,
      smash ? EFFECT_TOKENS.smashBurst : this.currentDerived.fxAccent
    );

    if (smash) {
      this.triggerCameraShake(0.16, 0.22);
    }
  }

  public removeShieldPickup(layerIndex: number): void {
    const mesh = this.shieldMeshes.get(layerIndex);
    if (mesh && mesh.parent) {
      mesh.parent.remove(mesh);
      this.shieldMeshes.delete(layerIndex);
    }
    this.spawnBurstParticles(
      new THREE.Vector3(0, this.ballGroup.position.y - 0.2, BALL_Z),
      10,
      EFFECT_TOKENS.shieldShell
    );
  }

  public triggerCameraShake(duration: number, intensity: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private spawnBurstParticles(origin: THREE.Vector3, count: number, color: string): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sharedParticleGeo, mat.clone());
      m.position.copy(origin);
      this.scene.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 3.6;
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 0.8 + Math.random() * 2.4,
        vz: Math.sin(ang) * spd,
        life: 0.36,
        maxLife: 0.36
      });
    }
  }

  /** 更新 3D 流光光带顶点（仅在火球/狂热高速下坠时显示，普通弹跳隐藏避免出现奇怪三角帽） */
  private updateRibbonTrail(engine: HelixGameEngine, isPlaying: boolean, isFireball: boolean, isFever: boolean): void {
    const showTrail = isPlaying && (isFireball || isFever) && engine.ballVy < -2;
    this.trailMesh.visible = showTrail;
    if (!showTrail) {
      this.trailHistory.fill(engine.ballY);
      return;
    }

    this.trailMat.color.set(isFever ? EFFECT_TOKENS.feverHalo : EFFECT_TOKENS.fireballHalo);
    this.trailMat.opacity = isFever ? 0.58 : 0.45;

    const headY = engine.ballY - 0.1;
    for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
      this.trailHistory[i] = this.trailHistory[i - 1];
    }
    this.trailHistory[0] = headY;

    const pos = this.trailGeo.attributes.position as THREE.BufferAttribute;
    const baseHalfWidth = isFever ? 0.22 : 0.16;
    const trailZ = BALL_Z - 0.22;

    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const ratio = 1 - i / (TRAIL_SEGMENTS - 1);
      const halfW = baseHalfWidth * ratio * ratio;
      const y = this.trailHistory[i];
      pos.setXYZ(i * 2, -halfW, y, trailZ);
      pos.setXYZ(i * 2 + 1, halfW, y, trailZ);
    }
    pos.needsUpdate = true;
  }

  private updateContactShadow(engine: HelixGameEngine): void {
    const footY = engine.ballY - BALL_RADIUS;
    let nearestSurfaceY: number | null = null;

    for (const layer of engine.layers) {
      if (layer.shattered) continue;
      const surfY = layer.y + DISK_DEPTH / 2 + 0.04;
      if (surfY <= footY + 0.15) {
        nearestSurfaceY = surfY;
        break;
      }
    }

    if (nearestSurfaceY === null) {
      this.contactShadowMesh.visible = false;
      return;
    }

    const h = Math.max(0, footY - nearestSurfaceY);
    const t = Math.min(1, h / MAX_BOUNCE_HEIGHT);
    const alpha = 0.55 * Math.pow(1 - t, 1.6);
    const baseScale = 1.0 + 0.45 * t;
    const widthScale = Math.max(0.85, Math.min(1.25, this.currentSkin.shadowWidthScale));

    this.contactShadowMesh.visible = alpha > 0.02;
    this.contactShadowMesh.position.set(0, nearestSurfaceY + 0.015, BALL_Z);
    this.contactShadowMesh.scale.set(baseScale * widthScale, baseScale, 1);
    (this.contactShadowMesh.material as THREE.MeshBasicMaterial).opacity = alpha;
  }

  public render(engine: HelixGameEngine, dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.clock += clampedDt;
    const snap = engine.getSnapshot();

    // 驱动真 3D GLB 模型骨骼动画
    if (this.mixer) {
      this.mixer.update(clampedDt * (snap.isFeverActive ? 1.6 : 1.15));
    }

    this.towerGroup.rotation.y = engine.towerRotation;
    for (const layer of engine.layers) {
      const g = this.layerGroups.get(layer.index);
      if (g) g.rotation.y = layer.spinOffset;
      const sp = this.shieldMeshes.get(layer.index);
      if (sp) {
        sp.rotation.y = this.clock * 2.5;
        sp.position.y = 0.72 + Math.sin(this.clock * 4 + layer.index) * 0.12;
      }
    }

    this.ambientDustGroup.rotation.y = this.clock * 0.07;
    this.ambientDustGroup.position.y = this.cameraTargetY - 4.5;

    // 同步 3D 角色位置、脚底弹性挤压与高萌精灵俏皮微歪头动画
    this.ballGroup.position.y = engine.ballY;
    const feverScale = snap.isFeverActive ? 1.24 : snap.isFireball ? 1.08 : 1.0;
    const sy = engine.squashFactor * feverScale;
    const sxz = (1 / Math.sqrt(Math.max(0.58, engine.squashFactor))) * feverScale;
    this.ballVisualGroup.scale.set(sxz, sy, sxz);

    if (this.activeSprite) {
      // 起跳时随速度微微俏皮歪头，灵动不僵硬
      const tilt = Math.sin(this.clock * 6.5) * 0.065 + THREE.MathUtils.clamp(engine.ballVy * 0.004, -0.05, 0.05);
      (this.activeSprite.material as THREE.SpriteMaterial).rotation = tilt;
    }

    if (this.characterRig && !this.mixer) {
      const armLift = THREE.MathUtils.clamp(engine.ballVy * 0.075, -0.55, 0.95);
      if (this.characterRig.leftArm) this.characterRig.leftArm.rotation.z = -armLift;
      if (this.characterRig.rightArm) this.characterRig.rightArm.rotation.z = armLift;
      if (this.characterRig.tail) this.characterRig.tail.rotation.z = Math.sin(this.clock * 9) * 0.28;
      if (this.characterRig.tentacles) {
        this.characterRig.tentacles.forEach((t, idx) => {
          t.rotation.x = Math.sin(this.clock * 7 + idx) * 0.25;
        });
      }
    }

    this.updateContactShadow(engine);
    this.updateRibbonTrail(engine, snap.status === 'playing', snap.isFireball, snap.isFeverActive);

    this.shieldMesh.visible = snap.hasShield;
    if (snap.hasShield) this.shieldMesh.rotation.y = this.clock * 1.8;

    const showHalo = snap.isFireball || snap.isFeverActive;
    this.fireHaloMesh.visible = showHalo;
    if (showHalo) {
      const haloMat = this.fireHaloMesh.material as THREE.MeshBasicMaterial;
      haloMat.color.set(snap.isFeverActive ? EFFECT_TOKENS.feverHalo : EFFECT_TOKENS.fireballHalo);
      const pulse = 1.04 + Math.sin(this.clock * 18) * 0.1;
      this.fireHaloMesh.scale.setScalar(pulse * feverScale);
    }

    const desiredCamY = engine.ballY + 4.8;
    if (snap.status === 'menu') {
      this.towerGroup.rotation.y += 0.25 * clampedDt;
      this.cameraTargetY = 5.6;
    } else if (desiredCamY < this.cameraTargetY || desiredCamY > this.cameraTargetY + 4.2) {
      this.cameraTargetY += (desiredCamY - this.cameraTargetY) * Math.min(1, clampedDt * 6.5);
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - clampedDt);
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
    }

    this.camera.position.set(shakeX, this.cameraTargetY + shakeY, 12.6);
    this.camera.lookAt(0, this.cameraTargetY - 5.2, 0);
    this.dirLight.position.set(
      VISUAL_CONSTANTS.mainLightPos.x,
      this.cameraTargetY + VISUAL_CONSTANTS.mainLightPos.y - 4.8,
      VISUAL_CONSTANTS.mainLightPos.z
    );
    this.rimLight.position.set(4.2, this.cameraTargetY + 1.2, 4.5);

    this.updateEffects(clampedDt);
    if (this.afterRenderHook) {
      this.renderer.autoClear = false;
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      this.renderer.clearDepth();
      this.afterRenderHook(this.renderer);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** 注册后处理叠层渲染回调（供微信小游戏叠加 2D UI 画布） */
  public setAfterRenderHook(hook: ((renderer: THREE.WebGLRenderer) => void) | null): void {
    this.afterRenderHook = hook;
  }

  private updateEffects(dt: number): void {
    for (let i = this.landingGlows.length - 1; i >= 0; i--) {
      const g = this.landingGlows[i];
      g.life -= dt;
      const progress = 1 - Math.max(0, g.life / g.maxLife);
      const scale = 0.6 + progress * 0.85;
      const alpha = Math.pow(1 - progress, 2);
      g.mesh.scale.setScalar(scale);
      (g.mesh.material as THREE.MeshBasicMaterial).opacity = alpha;
      if (g.life <= 0) {
        this.scene.remove(g.mesh);
        const mat = g.mesh.material as THREE.MeshBasicMaterial;
        if (mat.map && mat.map !== this.landingGlowTex) {
          mat.map.dispose();
        }
        mat.dispose();
        this.landingGlows.splice(i, 1);
      }
    }

    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const f = this.fragments[i];
      f.life -= dt;
      f.vy -= 24 * dt;
      f.mesh.position.x += f.vx * dt;
      f.mesh.position.y += f.vy * dt;
      f.mesh.position.z += f.vz * dt;
      f.mesh.rotation.x += f.rx * dt;
      f.mesh.rotation.y += f.ry * dt;
      f.mesh.scale.setScalar(Math.max(0.01, f.life / 0.68));
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        f.mesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
            obj.geometry.dispose();
          }
        });
        this.fragments.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy -= 8 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const ratio = Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.setScalar(ratio);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  public getLayerSpacing(): number {
    return LAYER_SPACING;
  }
}
