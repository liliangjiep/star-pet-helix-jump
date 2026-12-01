import { deriveThemeTokens, SKIN_PALETTES, THEME_SEEDS, ThemeSeedSpec } from '../theme/theme.config';
import { SkinConfig } from './types';

export type { ThemeSeedSpec };

/**
 * 8 套精品主题直接引用 Theme Guard 单一真相源（物理禁止手填背景/柱子/圆盘色）
 */
export const THEMES: readonly ThemeSeedSpec[] = THEME_SEEDS;

export function getThemeById(id: string): ThemeSeedSpec {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function getDerivedThemeById(id: string) {
  return deriveThemeTokens(id);
}

/**
 * 12 款原创不侵权萌宠 / Q 版人物 / 神兽皮肤（色板统一从 SKIN_PALETTES 读取）
 */
export const SKINS: SkinConfig[] = [
  {
    id: 'pet_cat',
    name: '软萌小橘猫',
    category: 'pet',
    rarity: 'R',
    desc: '圆滚滚的奶油橘猫公仔，落地自带软萌弹跳与摆尾动画',
    passiveText: '初始免费 · 经典手感',
    passive: {},
    unlockType: 'free',
    unlockTarget: 0,
    primaryColor: SKIN_PALETTES.pet_cat.primary,
    secondaryColor: SKIN_PALETTES.pet_cat.secondary,
    accentColor: SKIN_PALETTES.pet_cat.accent,
    trailColor: SKIN_PALETTES.pet_cat.trail,
    shadowWidthScale: SKIN_PALETTES.pet_cat.shadowWidthScale,
    avatarKind: 'cat',
    toapiAvatarPath: '/assets/toapi/skin_pet_cat.png'
  },
  {
    id: 'pet_jellyfish',
    name: '荧光小水母',
    category: 'pet',
    rarity: 'R',
    desc: '通体透亮的深海小水母，伴随柔光气泡尾迹',
    passiveText: '金币收益 +10%',
    passive: { coinBonusRate: 0.1 },
    unlockType: 'coins',
    unlockTarget: 300,
    primaryColor: SKIN_PALETTES.pet_jellyfish.primary,
    secondaryColor: SKIN_PALETTES.pet_jellyfish.secondary,
    accentColor: SKIN_PALETTES.pet_jellyfish.accent,
    trailColor: SKIN_PALETTES.pet_jellyfish.trail,
    shadowWidthScale: SKIN_PALETTES.pet_jellyfish.shadowWidthScale,
    avatarKind: 'jellyfish',
    toapiAvatarPath: '/assets/toapi/skin_pet_jellyfish.png'
  },
  {
    id: 'pet_panda',
    name: '国风小滚滚',
    category: 'pet',
    rarity: 'SR',
    desc: '呆萌白熊猫公仔，头顶嫩绿小竹叶',
    passiveText: '狂热充能 +15%',
    passive: { feverChargeBonus: 0.15 },
    unlockType: 'coins',
    unlockTarget: 600,
    primaryColor: SKIN_PALETTES.pet_panda.primary,
    secondaryColor: SKIN_PALETTES.pet_panda.secondary,
    accentColor: SKIN_PALETTES.pet_panda.accent,
    trailColor: SKIN_PALETTES.pet_panda.trail,
    shadowWidthScale: SKIN_PALETTES.pet_panda.shadowWidthScale,
    avatarKind: 'panda',
    toapiAvatarPath: '/assets/toapi/skin_pet_panda.png'
  },
  {
    id: 'pet_shiba',
    name: '元气小柴犬',
    category: 'pet',
    rarity: 'SR',
    desc: '永远笑眯眯的微笑柴犬公仔，治愈解压',
    passiveText: '金币收益 +15%',
    passive: { coinBonusRate: 0.15 },
    unlockType: 'ad',
    unlockTarget: 2,
    primaryColor: SKIN_PALETTES.pet_shiba.primary,
    secondaryColor: SKIN_PALETTES.pet_shiba.secondary,
    accentColor: SKIN_PALETTES.pet_shiba.accent,
    trailColor: SKIN_PALETTES.pet_shiba.trail,
    shadowWidthScale: SKIN_PALETTES.pet_shiba.shadowWidthScale,
    avatarKind: 'shiba',
    toapiAvatarPath: '/assets/toapi/skin_pet_shiba.png'
  },
  {
    id: 'pet_penguin',
    name: '极地小企鹅',
    category: 'pet',
    rarity: 'R',
    desc: '戴着红色小围巾的蓝白企鹅仔',
    passiveText: '狂热充能 +10%',
    passive: { feverChargeBonus: 0.1 },
    unlockType: 'coins',
    unlockTarget: 450,
    primaryColor: SKIN_PALETTES.pet_penguin.primary,
    secondaryColor: SKIN_PALETTES.pet_penguin.secondary,
    accentColor: SKIN_PALETTES.pet_penguin.accent,
    trailColor: SKIN_PALETTES.pet_penguin.trail,
    shadowWidthScale: SKIN_PALETTES.pet_penguin.shadowWidthScale,
    avatarKind: 'penguin',
    toapiAvatarPath: '/assets/toapi/skin_pet_penguin.png'
  },
  {
    id: 'pet_rabbit',
    name: '草莓小兔团',
    category: 'pet',
    rarity: 'SR',
    desc: '粉嫩立耳兔糯米团，柔光尾迹伴随下落',
    passiveText: '金币收益 +20%',
    passive: { coinBonusRate: 0.2 },
    unlockType: 'ad',
    unlockTarget: 2,
    primaryColor: SKIN_PALETTES.pet_rabbit.primary,
    secondaryColor: SKIN_PALETTES.pet_rabbit.secondary,
    accentColor: SKIN_PALETTES.pet_rabbit.accent,
    trailColor: SKIN_PALETTES.pet_rabbit.trail,
    shadowWidthScale: SKIN_PALETTES.pet_rabbit.shadowWidthScale,
    avatarKind: 'rabbit',
    toapiAvatarPath: '/assets/toapi/skin_pet_rabbit.png'
  },
  {
    id: 'char_mecha',
    name: '赛博小机甲',
    category: 'character',
    rarity: 'SR',
    desc: '圆润Q版机甲公仔，自带能量护盾被动',
    passiveText: '开局自带 1 层护盾',
    passive: { startShield: true },
    unlockType: 'ad',
    unlockTarget: 3,
    primaryColor: SKIN_PALETTES.char_mecha.primary,
    secondaryColor: SKIN_PALETTES.char_mecha.secondary,
    accentColor: SKIN_PALETTES.char_mecha.accent,
    trailColor: SKIN_PALETTES.char_mecha.trail,
    shadowWidthScale: SKIN_PALETTES.char_mecha.shadowWidthScale,
    avatarKind: 'mecha',
    toapiAvatarPath: ''
  },
  {
    id: 'char_taoist',
    name: '国风小道童',
    category: 'character',
    rarity: 'SR',
    desc: '头系玉簪的Q版仙家小道童',
    passiveText: '狂热充能 +25%',
    passive: { feverChargeBonus: 0.25 },
    unlockType: 'coins',
    unlockTarget: 1000,
    primaryColor: SKIN_PALETTES.char_taoist.primary,
    secondaryColor: SKIN_PALETTES.char_taoist.secondary,
    accentColor: SKIN_PALETTES.char_taoist.accent,
    trailColor: SKIN_PALETTES.char_taoist.trail,
    shadowWidthScale: SKIN_PALETTES.char_taoist.shadowWidthScale,
    avatarKind: 'taoist',
    toapiAvatarPath: '/assets/toapi/skin_char_taoist.png'
  },
  {
    id: 'char_astronaut',
    name: '宇航员小星宝',
    category: 'character',
    rarity: 'SSR',
    desc: '镀金面罩星际宇航员公仔，自带银河尾迹',
    passiveText: '开局护盾 + 金币+20%',
    passive: { startShield: true, coinBonusRate: 0.2 },
    unlockType: 'ad',
    unlockTarget: 4,
    primaryColor: SKIN_PALETTES.char_astronaut.primary,
    secondaryColor: SKIN_PALETTES.char_astronaut.secondary,
    accentColor: SKIN_PALETTES.char_astronaut.accent,
    trailColor: SKIN_PALETTES.char_astronaut.trail,
    shadowWidthScale: SKIN_PALETTES.char_astronaut.shadowWidthScale,
    avatarKind: 'astronaut',
    toapiAvatarPath: ''
  },
  {
    id: 'myth_dragon',
    name: '炽焰小龙蛋',
    category: 'myth',
    rarity: 'SSR',
    desc: '破壳而出的Q萌带尾小火龙',
    passiveText: '狂热充能 +30% · 金币+15%',
    passive: { feverChargeBonus: 0.3, coinBonusRate: 0.15 },
    unlockType: 'wheel',
    unlockTarget: 1,
    primaryColor: SKIN_PALETTES.myth_dragon.primary,
    secondaryColor: SKIN_PALETTES.myth_dragon.secondary,
    accentColor: SKIN_PALETTES.myth_dragon.accent,
    trailColor: SKIN_PALETTES.myth_dragon.trail,
    shadowWidthScale: SKIN_PALETTES.myth_dragon.shadowWidthScale,
    avatarKind: 'dragon',
    toapiAvatarPath: '/assets/toapi/skin_myth_dragon.png'
  },
  {
    id: 'myth_ghost',
    name: '星际小幽灵',
    category: 'myth',
    rarity: 'SR',
    desc: '戴着星星帽的紫色小幽灵，搞怪又软萌',
    passiveText: '狂热充能 +20%',
    passive: { feverChargeBonus: 0.2 },
    unlockType: 'coins',
    unlockTarget: 800,
    primaryColor: SKIN_PALETTES.myth_ghost.primary,
    secondaryColor: SKIN_PALETTES.myth_ghost.secondary,
    accentColor: SKIN_PALETTES.myth_ghost.accent,
    trailColor: SKIN_PALETTES.myth_ghost.trail,
    shadowWidthScale: SKIN_PALETTES.myth_ghost.shadowWidthScale,
    avatarKind: 'ghost',
    toapiAvatarPath: '/assets/toapi/skin_myth_ghost.png'
  },
  {
    id: 'myth_koi',
    name: '锦鲤小福娃',
    category: 'myth',
    rarity: 'SSR',
    desc: '7日签到限定传说角色，红金锦鲤尾迹',
    passiveText: '开局护盾 + 金币+30% + 狂热+20%',
    passive: { startShield: true, coinBonusRate: 0.3, feverChargeBonus: 0.2 },
    unlockType: 'signin',
    unlockTarget: 7,
    primaryColor: SKIN_PALETTES.myth_koi.primary,
    secondaryColor: SKIN_PALETTES.myth_koi.secondary,
    accentColor: SKIN_PALETTES.myth_koi.accent,
    trailColor: SKIN_PALETTES.myth_koi.trail,
    shadowWidthScale: SKIN_PALETTES.myth_koi.shadowWidthScale,
    avatarKind: 'koi',
    toapiAvatarPath: '/assets/toapi/skin_myth_koi.png'
  }
];

export function getSkinById(id: string): SkinConfig {
  return SKINS.find((s) => s.id === id) ?? SKINS[0];
}

/** 7 日签到奖励配置 */
export const SIGN_IN_REWARDS = [
  { day: 1, label: '200 金币', type: 'coins' as const, amount: 200 },
  { day: 2, label: '350 金币', type: 'coins' as const, amount: 350 },
  { day: 3, label: '80 星尘', type: 'stardust' as const, amount: 80 },
  { day: 4, label: '火山秘境主题', type: 'theme' as const, refId: 'lava' },
  { day: 5, label: '500 金币', type: 'coins' as const, amount: 500 },
  { day: 6, label: '150 星尘', type: 'stardust' as const, amount: 150 },
  { day: 7, label: '传说·锦鲤福娃', type: 'skin' as const, refId: 'myth_koi' }
];
