import { ActiveItemType, DailyTaskKey, PreRunBuffType, TrailEffectId } from './types';

/**
 * 全局经济数值中心（Web 端与微信小游戏端唯一权威价格源）
 * 目标节奏：单局闯关产出 ~45-100 金币，形成健康的「转发裂变 + 长线攒币 + 高阶回收」闭环
 */
export const ECONOMY = {
  /** 新号初始金币（不足以直接金币复活，引导前几局熟悉玩法或转发复活） */
  INITIAL_COINS: 100,
  /** 每日分享复活硬上限（防刷屏骚扰好友与平台风控） */
  DAILY_SHARE_REVIVE_LIMIT: 3,
  /** 强力复活金币阶梯价（当日第1/2/3+次分别为 300 / 500 / 800，凸显转发复活超高性价比） */
  REVIVE_COIN_COSTS: [300, 500, 800] as readonly number[],
  /** 强力复活基础金币价（兼容引用） */
  REVIVE_COIN_COST: 300,
  /** 幸运转盘免费次数用完后的金币续抽价（高于单次中奖期望，杜绝印钞机） */
  WHEEL_SPIN_COIN_COST: 200,
  /** 收藏添加到我的小程序奖励 */
  COLLECTION_REWARD_COINS: 150,
  /** 幸运转盘金币奖池 */
  WHEEL_SMALL_COINS: 60,
  WHEEL_BIG_COINS: 180,
  /** 局内单个主动道具金币售价 */
  ITEM_COIN_COST: {
    freeze: 180,
    drill: 220,
    shield: 200
  } as Record<ActiveItemType, number>,
  /** 8 大主题金币提前买断阶梯价（覆盖中期 800 ~ 3200 金币回收） */
  THEME_COIN_COST: {
    candy: 0,
    cyber: 800,
    porcelain: 1400,
    abyss: 1600,
    sakura: 1800,
    magic: 2600,
    volcano: 2200,
    lava: 2200,
    space: 3200
  } as Record<string, number>,
  /** 原广告皮肤在无广告首版的阶梯买断价（1600 ~ 6800 金币） */
  AD_SKIN_COIN_COST: {
    pet_shiba: 1600,
    pet_rabbit: 1800,
    char_mecha: 3200,
    char_astronaut: 6800
  } as Record<string, number>,
  /** 星际盲盒机单抽 / 十连抽金币价 */
  BLIND_BOX_SINGLE_COST: 300,
  BLIND_BOX_TEN_COST: 2700,
  /** 萌宠 1★→5★ 升星阶梯金币价（index=当前星级 1..4） */
  SKIN_STAR_UPGRADE_COSTS: [0, 800, 1800, 3500, 6000] as readonly number[],
  /** 每次升星可消耗星辉碎片数（满足时金币打 5 折） */
  SKIN_STAR_SHARD_DISCOUNT_NEED: 20
} as const;

export interface PreRunBuffSpec {
  id: PreRunBuffType;
  name: string;
  shortLabel: string;
  desc: string;
  cost: number;
}

export const PRE_RUN_BUFFS: readonly PreRunBuffSpec[] = [
  { id: 'startShield', name: '开局护盾', shortLabel: '开局护盾', desc: '开局自带 1 层能量护盾', cost: 150 },
  { id: 'skip5', name: '极速跳5层', shortLabel: '开局跳5层', desc: '开局直接无敌冲穿前 5 层', cost: 250 },
  { id: 'fever50', name: '狂热加速', shortLabel: '狂热+50%', desc: '本局狂热充能速度 +50%', cost: 300 },
  { id: 'score30', name: '冲榜加分', shortLabel: '得分+30%', desc: '本局最终得分永久 +30%', cost: 400 }
];

export interface TrailEffectSpec {
  id: TrailEffectId;
  name: string;
  desc: string;
  cost: number;
}

export const TRAIL_EFFECTS: readonly TrailEffectSpec[] = [
  { id: 'starlight', name: '星光尾迹', desc: '经典冷调星光粒子与碎盘波纹', cost: 0 },
  { id: 'sakura', name: '樱花花瓣', desc: '粉樱流光粒子与柔和落点花纹', cost: 1200 },
  { id: 'rainbow', name: '星云彩虹', desc: '紫金星云拖尾与高光连击迸裂', cost: 1800 },
  { id: 'thunder', name: '雷电风暴', desc: '电光青高压雷霆拖尾与碎盘闪爆', cost: 2600 }
];

export interface DailyTaskDef {
  key: DailyTaskKey;
  title: string;
  target: number;
  rewardCoins: number;
  rewardStardust: number;
}

export const DAILY_TASK_DEFS: readonly DailyTaskDef[] = [
  { key: 'play_2', title: '完成 2 局挑战', target: 2, rewardCoins: 100, rewardStardust: 20 },
  { key: 'fireball_2', title: '触发 2 次火球/狂热破板', target: 2, rewardCoins: 120, rewardStardust: 25 },
  { key: 'use_item_1', title: '使用 1 次局内主动道具', target: 1, rewardCoins: 90, rewardStardust: 20 },
  { key: 'score_800', title: '单局得分达到 800 分', target: 800, rewardCoins: 160, rewardStardust: 35 }
];

/** 获取萌宠升星所需费用（支持 20 星辉碎片享 5 折金币优惠） */
export function getSkinStarUpgradeCost(currentStar: number, starShards: number): {
  coins: number;
  shardsUsed: number;
  canDiscount: boolean;
} {
  if (currentStar >= 5) return { coins: 0, shardsUsed: 0, canDiscount: false };
  const baseCoins = ECONOMY.SKIN_STAR_UPGRADE_COSTS[currentStar] ?? 6000;
  const canDiscount = starShards >= ECONOMY.SKIN_STAR_SHARD_DISCOUNT_NEED;
  return {
    coins: canDiscount ? Math.round(baseCoins * 0.5) : baseCoins,
    shardsUsed: canDiscount ? ECONOMY.SKIN_STAR_SHARD_DISCOUNT_NEED : 0,
    canDiscount
  };
}

/** 萌宠星级带来的全局增益（1星为基础0加成，满级5星：金币+24%、得分+20%、狂热+20%） */
export function getSkinStarBonus(star: number): {
  coinBonusRate: number;
  scoreBonusRate: number;
  feverBonusRate: number;
} {
  const extra = Math.max(0, Math.min(4, star - 1));
  return {
    coinBonusRate: extra * 0.06,
    scoreBonusRate: extra * 0.05,
    feverBonusRate: extra * 0.05
  };
}

/** 获取指定皮肤的金币买断价 */
export function getSkinCoinCost(skinId: string, unlockType: string, unlockTarget: number): number {
  if (unlockType === 'coins') return unlockTarget;
  if (skinId in ECONOMY.AD_SKIN_COIN_COST) return ECONOMY.AD_SKIN_COIN_COST[skinId];
  return Math.max(800, unlockTarget * 800);
}

/** 计算星际纪念塔升至下一级所需星尘 */
export function getMonumentStardustCost(currentLevel: number): number {
  return 30 + currentLevel * 20;
}

/** 计算星际纪念塔升至下一级所需金币（高阶长线金币大坑） */
export function getMonumentCoinCost(currentLevel: number): number {
  return 150 + currentLevel * 120;
}

/** 纪念塔提供的永久全局分数加成比例（每级 +3%，满级 20 级 +60%） */
export function getMonumentScoreBonusRate(currentLevel: number): number {
  return Math.max(0, currentLevel - 1) * 0.03;
}

/** 获取指定主题的金币买断价 */
export function getThemeCoinCost(themeId: string, fallbackSteps = 3): number {
  if (themeId in ECONOMY.THEME_COIN_COST) {
    return ECONOMY.THEME_COIN_COST[themeId];
  }
  return Math.max(600, fallbackSteps * 600);
}
