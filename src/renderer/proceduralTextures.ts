import * as THREE from 'three';
import { SkinConfig } from '../core/types';
import { EFFECT_TOKENS } from '../theme/effects';
import { DerivedThemeTokens, ThemeSeedSpec } from '../theme/theme.config';
import { FACE_PALETTE, SURFACE_TOKENS } from '../theme/tokens';
import { create2DCanvas, drawRoundRectPath } from './canvasCompat';

/**
 * 程序化纹理与光效贴图生成器（严格遵守 v1.1 + v1.3-final，零裸色值）
 */
const textureLoader = new THREE.TextureLoader();

/** 为主题圆盘生成低对比结构符号纹理（严格限制 ΔL ≤ 3pt，opacity ≤ 10%） */
export function createThemeDiskTexture(
  seed: ThemeSeedSpec,
  derived: DerivedThemeTokens
): THREE.Texture {
  const canvas = create2DCanvas(256, 256);
  const ctx = canvas.getContext('2d')!;

  // 严格使用 Theme Guard 派生的 Albedo 基色
  ctx.fillStyle = derived.diskAlbedo;
  ctx.fillRect(0, 0, 256, 256);

  // 低对比结构符号（ΔL ≤ 3pt）
  ctx.strokeStyle = EFFECT_TOKENS.patternOverlayLight;
  ctx.fillStyle = EFFECT_TOKENS.patternOverlayLight;
  ctx.lineWidth = 2;

  if (derived.patternId === 'cyber') {
    for (let i = 32; i < 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
  } else if (derived.patternId === 'porcelain') {
    for (let y = 40; y < 256; y += 64) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 16) {
        const wy = y + Math.sin((x / 256) * Math.PI * 4) * 7;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  } else if (derived.patternId === 'lava') {
    ctx.strokeStyle = EFFECT_TOKENS.patternOverlayDark;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((i * 47) % 256, 0);
      ctx.lineTo((i * 73) % 256, 128);
      ctx.lineTo((i * 29) % 256, 256);
      ctx.stroke();
    }
  } else if (derived.patternId === 'glacier' || derived.patternId === 'galaxy') {
    for (let i = 32; i < 256; i += 64) {
      ctx.beginPath();
      ctx.arc(128, 128, i * 0.45, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // jelly / sakura / ocean：极淡同心折射环
    ctx.beginPath();
    ctx.arc(128, 128, 86, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;

  tryLoadExternalTexture(seed.toapiDiskTexPath, (loaded) => {
    tex.image = loaded.image;
    tex.needsUpdate = true;
  });

  return tex;
}

/** 仅用于 isHazard=true 危险块的高饱和警示斜向科技格栅纹理 */
export function createDangerTexture(): THREE.CanvasTexture {
  const canvas = create2DCanvas(128, 128);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = EFFECT_TOKENS.hazardBase;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = EFFECT_TOKENS.hazardStripe;
  ctx.lineWidth = 10;
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 全皮肤复用的统一径向高斯接触阴影贴图（由 Anchor_Contact 驱动，严禁抠图） */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = create2DCanvas(128, 128);
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, EFFECT_TOKENS.contactShadowCore);
  grad.addColorStop(0.55, EFFECT_TOKENS.contactShadowMid);
  grad.addColorStop(1, EFFECT_TOKENS.contactShadowZero);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/** 落点柔光径向能量环贴图（Additive 混合，仅取 fxAccent / 皮肤 AccentLightColor） */
export function createLandingGlowTexture(colorHex: string): THREE.CanvasTexture {
  const canvas = create2DCanvas(128, 128);
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, colorHex);
  grad.addColorStop(0.45, colorHex);
  grad.addColorStop(1, EFFECT_TOKENS.contactShadowZero);
  ctx.fillStyle = grad;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();

  // 能量扩散外环
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 生成原创萌宠/人物/神兽角色球面五官贴图（零裸色值，全部引用 FACE_PALETTE） */
export function createSkinBallTexture(skin: SkinConfig): THREE.CanvasTexture {
  const canvas = create2DCanvas(512, 256);
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, skin.primaryColor);
  grad.addColorStop(0.75, skin.primaryColor);
  grad.addColorStop(1, skin.secondaryColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  const cx = 256;
  const cy = 132;
  if (skin.avatarKind === 'cat') {
    ctx.fillStyle = skin.accentColor;
    ctx.globalAlpha = 0.55;
    [-16, 0, 16].forEach((dx, idx) => {
      drawRoundRectPath(ctx, cx + dx - 4, 62, 8, idx === 1 ? 30 : 22, 4);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  if (skin.avatarKind === 'mecha' || skin.avatarKind === 'astronaut') {
    ctx.fillStyle = skin.avatarKind === 'mecha' ? FACE_PALETTE.visorMecha : FACE_PALETTE.visorAstro;
    drawRoundRectPath(ctx, cx - 58, cy - 30, 116, 58, 24);
    ctx.fill();
    ctx.fillStyle = skin.avatarKind === 'mecha' ? FACE_PALETTE.visorMechaGlow : FACE_PALETTE.visorSheen;
    drawRoundRectPath(ctx, cx - 42, cy - 14, 84, 14, 7);
    ctx.fill();
  } else {
    if (skin.avatarKind === 'panda') {
      ctx.fillStyle = FACE_PALETTE.pandaPatch;
      ctx.beginPath();
      ctx.ellipse(cx - 28, cy - 4, 20, 16, -0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + 28, cy - 4, 20, 16, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = FACE_PALETTE.eyeDark;
    ctx.beginPath();
    ctx.arc(cx - 26, cy - 4, 13, 0, Math.PI * 2);
    ctx.arc(cx + 26, cy - 4, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = FACE_PALETTE.eyeHighlight;
    ctx.beginPath();
    ctx.arc(cx - 30, cy - 9, 5, 0, Math.PI * 2);
    ctx.arc(cx + 22, cy - 9, 5, 0, Math.PI * 2);
    ctx.arc(cx - 22, cy + 2, 2.2, 0, Math.PI * 2);
    ctx.arc(cx + 30, cy + 2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = FACE_PALETTE.blushPink;
    ctx.beginPath();
    ctx.ellipse(cx - 46, cy + 12, 13, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 46, cy + 12, 13, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = FACE_PALETTE.mouthStroke;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    if (skin.avatarKind === 'penguin') {
      ctx.fillStyle = FACE_PALETTE.beakOrange;
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy + 7);
      ctx.lineTo(cx + 11, cy + 7);
      ctx.lineTo(cx, cy + 20);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(cx - 6, cy + 11, 6, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 6, cy + 11, 6, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 为商城卡片生成带 4px 深冷柔边（alpha=0.55）的萌宠预览头像 */
export function createSkinPreviewDataUrl(skin: SkinConfig): string {
  const canvas = create2DCanvas(160, 160);
  const ctx = canvas.getContext('2d')!;

  // 右上 35° 统一受光渐变
  const bg = ctx.createRadialGradient(104, 48, 12, 80, 80, 74);
  bg.addColorStop(0, FACE_PALETTE.eyeHighlight);
  bg.addColorStop(0.28, skin.primaryColor);
  bg.addColorStop(1, skin.secondaryColor);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(80, 80, 62, 0, Math.PI * 2);
  ctx.fill();

  // 4px 深冷柔边（alpha=0.55，确保白熊猫/宇航员等浅色角色轮廓 100% 闭合）
  ctx.strokeStyle = SURFACE_TOKENS.outlineSoftDark;
  ctx.lineWidth = 4;
  ctx.stroke();

  if (skin.avatarKind === 'mecha' || skin.avatarKind === 'astronaut') {
    ctx.fillStyle = skin.avatarKind === 'mecha' ? FACE_PALETTE.visorMecha : FACE_PALETTE.visorAstro;
    drawRoundRectPath(ctx, 42, 60, 76, 42, 18);
    ctx.fill();
    ctx.fillStyle = skin.avatarKind === 'mecha' ? FACE_PALETTE.visorMechaGlow : FACE_PALETTE.visorSheen;
    drawRoundRectPath(ctx, 54, 72, 52, 10, 5);
    ctx.fill();
  } else {
    if (skin.avatarKind === 'panda') {
      ctx.fillStyle = FACE_PALETTE.pandaPatch;
      ctx.beginPath();
      ctx.ellipse(60, 76, 13, 10, -0.2, 0, Math.PI * 2);
      ctx.ellipse(100, 76, 13, 10, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = FACE_PALETTE.eyeDark;
    ctx.beginPath();
    ctx.arc(60, 76, 8.5, 0, Math.PI * 2);
    ctx.arc(100, 76, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = FACE_PALETTE.eyeHighlight;
    ctx.beginPath();
    ctx.arc(57, 73, 3.2, 0, Math.PI * 2);
    ctx.arc(97, 73, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = FACE_PALETTE.blushPink;
    ctx.beginPath();
    ctx.ellipse(46, 88, 9, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(114, 88, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = FACE_PALETTE.mouthStroke;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(80, 88, 9, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  return canvas.toDataURL('image/png');
}

function tryLoadExternalTexture(url: string, onLoaded: (tex: THREE.Texture) => void): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  fetch(url, { method: 'HEAD' })
    .then((res) => {
      if (res.ok && res.headers.get('content-type')?.startsWith('image/')) {
        textureLoader.load(url, onLoaded);
      }
    })
    .catch(() => undefined);
}
