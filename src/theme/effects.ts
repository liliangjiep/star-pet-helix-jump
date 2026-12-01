/**
 * 【CI 白名单文件 #3】运行时纯光效与平台功能材质色常量（遵循「炫酷只来自光」）
 * 仅允许顶层 export const 常量对象包含色值。
 */

export const EFFECT_TOKENS = {
  /** isHazard = true 危险障碍块唯一允许使用的高饱和警示色与斜向格栅色 */
  hazardBase: '#E11D48',
  hazardEmissive: '#7A0A26',
  hazardStripe: 'rgba(255, 255, 255, 0.28)',

  /** 功能平台色 */
  springBase: '#F59E0B',
  springEmissive: '#78350F',
  fragileBase: '#7DD3FC',
  fragileEmissive: '#0369A1',
  coinBase: '#EAB308',
  coinEmissive: '#713F12',
  boostBase: '#06B6D4',
  boostEmissive: '#164E63',
  treasureBase: '#D97706',
  treasureEmissive: '#92400E',
  finishBase: '#10B981',
  finishEmissive: '#065F46',

  /** 角色光效层（盾牌 / 火球 / 狂热 / 冰冻 / 满星觉醒 / 特效拖尾） */
  shieldShell: '#38BDF8',
  shieldEmissive: '#0284C7',
  fireballHalo: '#F97316',
  feverHalo: '#EC4899',
  awakenHalo: '#FACC15',
  freezeTint: '#38BDF8',
  smashBurst: '#FBBF24',
  trailSakura: '#F472B6',
  trailRainbow: '#A855F7',
  trailThunder: '#38BDF8',

  /** 接触阴影与光源基础色 */
  contactShadowCore: 'rgba(6, 9, 18, 0.92)',
  contactShadowMid: 'rgba(6, 9, 18, 0.35)',
  contactShadowZero: 'rgba(6, 9, 18, 0)',
  mainLightWhite: '#FFFFFF',
  ambientCoolLight: '#CBD5E1',
  patternOverlayLight: 'rgba(255, 255, 255, 0.08)',
  patternOverlayDark: 'rgba(10, 14, 24, 0.10)',
  dustWhite: '#E2E8F0'
} as const;
