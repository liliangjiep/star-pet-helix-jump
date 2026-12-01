/**
 * 【CI 白名单文件 #2】Theme Guard 单一真相源（SSOT）与 8 大主题「只改 4 项」定义
 * 严禁手填远景/立柱/圆盘 HEX；所有环境 Albedo 均由 deriveThemeTokens() 在 H∈[210°,240°]、S≤30% 内强制派生。
 */
import { BUTTON_SEMANTIC_TOKENS } from './tokens';

export type PatternId =
  | 'jelly'
  | 'cyber'
  | 'porcelain'
  | 'ocean'
  | 'sakura'
  | 'galaxy'
  | 'lava'
  | 'glacier';

export type ParticleId =
  | 'macaron_orbs'
  | 'cyber_diamonds'
  | 'ink_dust'
  | 'sea_bubbles'
  | 'sakura_petals'
  | 'star_cross'
  | 'lava_sparks'
  | 'ice_crystals';

export interface ThemeSeedSpec {
  id: PatternId;
  name: string;
  tag: string;
  desc: string;
  unlockType: 'free' | 'level' | 'ad' | 'signin' | 'daily';
  unlockTarget: number;
  adFastTrackCount?: number;
  /** ① 环境低饱和主色偏移（相对冷调基准 225°，严格限制在 [-15, +15] 即 [210°, 240°]） */
  hueOffset: number;
  /** 环境饱和度系数（0.13 ~ 0.29，严格 ≤ 0.30） */
  envSaturation: number;
  /** 圆盘 Albedo 固有明度（0.31 ~ 0.39，经右上35°受光后屏幕 L 落在 42%~48%） */
  diskAlbedoL: number;
  /** 是否为晶透糖果半透明暗玻璃材质 */
  transparentSafe?: boolean;
  /** ② 唯一 AccentLightColor（进落点柔光 / 尾迹 / 预览卡 ≤15% 色块） */
  accentLightColor: string;
  /** ③ 低对比结构符号（opacity ≤ 10%, ΔL ≤ 3pt） */
  patternId: PatternId;
  /** ④ 点缀粒子形态 */
  particleId: ParticleId;
  toapiBgPath: string;
  toapiDiskTexPath: string;
}

/** 8 大主题唯一配置源（物理禁止手填背景/立柱/圆盘色） */
export const THEME_SEEDS: readonly ThemeSeedSpec[] = [
  {
    id: 'jelly',
    name: '晶透糖果',
    tag: '初始免费',
    desc: '冷调暗玻璃半透明果冻盘 + 薄荷青边缘光',
    unlockType: 'free',
    unlockTarget: 0,
    hueOffset: -6,
    envSaturation: 0.24,
    diskAlbedoL: 0.39,
    transparentSafe: true,
    accentLightColor: '#45F0DF',
    patternId: 'jelly',
    particleId: 'macaron_orbs',
    toapiBgPath: '/assets/toapi/theme_jelly_bg.png',
    toapiDiskTexPath: '/assets/toapi/theme_jelly_disk.png'
  },
  {
    id: 'cyber',
    name: '赛博霓虹',
    tag: '第5关解锁',
    desc: '暗钛蓝精密结构盘 + 电光青边缘光',
    unlockType: 'level',
    unlockTarget: 5,
    hueOffset: -5,
    envSaturation: 0.26,
    diskAlbedoL: 0.35,
    accentLightColor: '#00F0FF',
    patternId: 'cyber',
    particleId: 'cyber_diamonds',
    toapiBgPath: '/assets/toapi/theme_cyber_bg.png',
    toapiDiskTexPath: '/assets/toapi/theme_cyber_disk.png'
  },
  {
    id: 'porcelain',
    name: '国风青花玉石',
    tag: '第10关解锁',
    desc: '冷釉青灰缠枝暗纹盘 + 天青瓷边缘光',
    unlockType: 'level',
    unlockTarget: 10,
    hueOffset: -11,
    envSaturation: 0.25,
    diskAlbedoL: 0.37,
    accentLightColor: '#60C5FF',
    patternId: 'porcelain',
    particleId: 'ink_dust',
    toapiBgPath: '/assets/toapi/theme_porcelain_bg.png',
    toapiDiskTexPath: '/assets/toapi/theme_porcelain_disk.png'
  },
  {
    id: 'ocean',
    name: '深海发光水母',
    tag: '第15关解锁',
    desc: '深海岩青结构盘 + 35°海底光栅与冷光气泡',
    unlockType: 'level',
    unlockTarget: 15,
    hueOffset: -11,
    envSaturation: 0.26,
    diskAlbedoL: 0.34,
    accentLightColor: '#2CE6FF',
    patternId: 'ocean',
    particleId: 'sea_bubbles',
    toapiBgPath: '/assets/toapi/theme_ocean_bg.png',
    toapiDiskTexPath: '/assets/toapi/theme_ocean_disk.png'
  },
  {
    id: 'sakura',
    name: '樱花温泉',
    tag: '看2次广告解锁',
    desc: '冷墨夜底 + 暖粉樱边缘光与稀疏飘落花瓣',
    unlockType: 'ad',
    unlockTarget: 2,
    hueOffset: 10,
    envSaturation: 0.2,
    diskAlbedoL: 0.37,
    accentLightColor: '#FF7EB3',
    patternId: 'sakura',
    particleId: 'sakura_petals',
    toapiBgPath: '/assets/toapi/theme_sakura_bg.png',
    toapiDiskTexPath: '/assets/toapi/theme_sakura_disk.png'
  },
  {
    id: 'galaxy',
    name: '魔法星空',
    tag: '看3次广告解锁',
    desc: '星渊蓝紫刻度盘 + 紫罗兰星云光与十字星尘',
    unlockType: 'ad',
    unlockTarget: 3,
    hueOffset: 11,
    envSaturation: 0.23,
    diskAlbedoL: 0.37,
    accentLightColor: '#B07CFF',
    patternId: 'galaxy',
    particleId: 'star_cross',
    toapiBgPath: '/assets/toapi/theme_galaxy_bg.png',
    toapiDiskTexPath: '/assets/toapi/theme_galaxy_disk.png'
  },
  {
    id: 'lava',
    name: '熔岩火山',
    tag: '签到4天/3广告',
    desc: '冷黑曜石裂纹盘 + 炽橙边缘光与稀疏上升火星',
    unlockType: 'signin',
    unlockTarget: 4,
    adFastTrackCount: 3,
    hueOffset: -1,
    envSaturation: 0.16,
    diskAlbedoL: 0.31,
    accentLightColor: '#FF7A1A',
    patternId: 'lava',
    particleId: 'lava_sparks',
    toapiBgPath: '/assets/toapi/theme_lava_bg.png',
    toapiDiskTexPath: '/assets/toapi/theme_lava_disk.png'
  },
  {
    id: 'glacier',
    name: '极地冰川',
    tag: '每日挑战3天/4广告',
    desc: '寒冰灰蓝六边折面盘 + 极光翡翠边缘光',
    unlockType: 'daily',
    unlockTarget: 3,
    adFastTrackCount: 4,
    hueOffset: -11,
    envSaturation: 0.25,
    diskAlbedoL: 0.36,
    accentLightColor: '#3CFFB5',
    patternId: 'glacier',
    particleId: 'ice_crystals',
    toapiBgPath: '/assets/toapi/theme_glacier_bg.png',
    toapiDiskTexPath: '/assets/toapi/theme_glacier_disk.png'
  }
] as const;

export interface DerivedThemeTokens {
  id: PatternId;
  hue: number;
  /** L1 远景 Albedo（L 10%~16%） */
  bgTop: string;
  bgBottom: string;
  fogColor: string;
  /** L2 中心立柱 Albedo（哑光冷金属，L 26%~30%，受光高光带封顶 ≤48%） */
  pillarAlbedo: string;
  /** L3 安全圆盘 Albedo（L 31%~39%，受光后屏幕值 42%~48%） */
  diskAlbedo: string;
  /** 环境科技主光色（唯一进入 Rim Light 通道，不与 Accent 混色） */
  envRimColor: string;
  /** 特效表现通道（落点柔光 / 尾迹 / 预览卡 ≤15% 色块，始终取原始 AccentLightColor） */
  fxAccent: string;
  /** UI 语义通道（进度条 / 选中态描边；受环形色相护栏管控） */
  uiAccent: string;
  uiAccentRgb: string;
  /** 是否触发了环形色相护栏降级 */
  guardrailTriggered: boolean;
  /** 3D 材质物理参数 */
  transparentSafe: boolean;
  patternId: PatternId;
  particleId: ParticleId;
}

const BASE_COLD_HUE = 225;

/** 将 HSL (h:0-360, s:0-1, l:0-1) 转换为标准 #RRGGBB */
function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** 计算 #RRGGBB 的色相 H (0~360) 与 RGB 字符串 */
function hexToHueAndRgb(hex: string): { hue: number; rgb: string } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { hue: h, rgb: `${r}, ${g}, ${b}` };
}

/** 环形最短色相距离（修复跨 0°/360° 边界问题） */
export function circularHueDistance(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2) % 360;
  return Math.min(diff, 360 - diff);
}

/**
 * Theme Guard 核心派生引擎（全产品唯一色彩真相源）
 * 自动执行：
 * 1) 钳制色相 H ∈ [210°, 240°]、环境饱和度 S ≤ 30%
 * 2) 严格保证远景 / 立柱 / 圆盘三层明度阶梯
 * 3) 环形色相护栏：d_H(accent, reward) < 25° 时仅将 UI 语义通道降级为 Primary，
 *    保持 fxAccent 与 envRimColor 三通道完全独立！
 */
export function deriveThemeTokens(themeId: string): DerivedThemeTokens {
  const seed = THEME_SEEDS.find((t) => t.id === themeId) ?? THEME_SEEDS[0];
  // 强制钳制在 [211°, 239°] 与 S ≤ 0.29，彻底防止越界
  const clampedHue = Math.max(211, Math.min(239, BASE_COLD_HUE + seed.hueOffset));
  const clampedSat = Math.max(0.08, Math.min(0.29, seed.envSaturation));
  const diskL = Math.max(0.31, Math.min(0.39, seed.diskAlbedoL));

  const bgTop = hslToHex(clampedHue, Math.min(0.29, clampedSat + 0.03), 0.105);
  const bgBottom = hslToHex(clampedHue, clampedSat, 0.165);
  const fogColor = hslToHex(clampedHue, clampedSat, 0.13);
  const pillarAlbedo = hslToHex(clampedHue, Math.max(0.1, clampedSat - 0.06), 0.27);
  const diskAlbedo = hslToHex(clampedHue, Math.max(0.12, clampedSat - 0.02), diskL);
  // 环境科技主光色：始终沿用当前主题冷调科技色相，专供 Rim Light 通道
  const envRimColor = hslToHex(clampedHue - 10, 0.65, 0.72);

  // 环形色相护栏判定（仅作用于 UI 语义层）
  const { hue: accentHue, rgb: accentRgb } = hexToHueAndRgb(seed.accentLightColor);
  const distToReward = circularHueDistance(accentHue, BUTTON_SEMANTIC_TOKENS.reward.hue);
  const guardrailTriggered = distToReward < 25;

  const uiAccent = guardrailTriggered
    ? BUTTON_SEMANTIC_TOKENS.primary.accentFallback
    : seed.accentLightColor;
  const uiAccentRgb = guardrailTriggered
    ? BUTTON_SEMANTIC_TOKENS.primary.accentFallbackRgb
    : accentRgb;

  return {
    id: seed.id,
    hue: clampedHue,
    bgTop,
    bgBottom,
    fogColor,
    pillarAlbedo,
    diskAlbedo,
    envRimColor,
    fxAccent: seed.accentLightColor,
    uiAccent,
    uiAccentRgb,
    guardrailTriggered,
    transparentSafe: Boolean(seed.transparentSafe),
    patternId: seed.patternId,
    particleId: seed.particleId
  };
}

/** 12 款原创皮肤色板与接触阴影宽度系数（集中收口于白名单，严禁散落业务文件） */
export const SKIN_PALETTES = {
  pet_cat: { primary: '#FFAA4C', secondary: '#FFF0D6', accent: '#FF6B4A', trail: '#FFD280', shadowWidthScale: 1.0 },
  pet_jellyfish: { primary: '#4BE8FF', secondary: '#D9FBFF', accent: '#7A5CFF', trail: '#66F2FF', shadowWidthScale: 0.9 },
  pet_panda: { primary: '#F7F7FA', secondary: '#222229', accent: '#5AD66F', trail: '#A6F2B2', shadowWidthScale: 1.05 },
  pet_shiba: { primary: '#E89D4C', secondary: '#FFF5E0', accent: '#FF5959', trail: '#FFCB7D', shadowWidthScale: 1.0 },
  pet_penguin: { primary: '#3F8CFF', secondary: '#F8FAFC', accent: '#FFAA00', trail: '#8CC4FF', shadowWidthScale: 1.05 },
  pet_rabbit: { primary: '#FF9EC4', secondary: '#FFF2F7', accent: '#FF4F8B', trail: '#FFC2DC', shadowWidthScale: 0.95 },
  char_mecha: { primary: '#3B4C7A', secondary: '#00F0FF', accent: '#FF2B8A', trail: '#00F0FF', shadowWidthScale: 1.15 },
  char_taoist: { primary: '#FFE3C4', secondary: '#2C5CA8', accent: '#FFD447', trail: '#FFE07D', shadowWidthScale: 1.05 },
  char_astronaut: { primary: '#F0F4FF', secondary: '#FFB700', accent: '#4C8DFF', trail: '#9EC5FF', shadowWidthScale: 1.15 },
  myth_dragon: { primary: '#FF5B2E', secondary: '#FFD94A', accent: '#FF1E00', trail: '#FF7B38', shadowWidthScale: 1.1 },
  myth_ghost: { primary: '#A77DFF', secondary: '#EFE6FF', accent: '#FFE45E', trail: '#C4A6FF', shadowWidthScale: 0.9 },
  myth_koi: { primary: '#FF4238', secondary: '#FFE066', accent: '#FFF5CC', trail: '#FF9C40', shadowWidthScale: 1.0 }
} as const;

