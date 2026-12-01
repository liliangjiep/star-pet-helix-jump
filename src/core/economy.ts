import { ActiveItemType } from './types';

/**
 * 全局经济数值中心（Web 端与微信小游戏端唯一权威价格源）
 * 目标节奏：单局闯关产出 ~45-100 金币，形成健康的「转发裂变 + 长线攒币 + 高阶回收」闭环
 */
export const ECONOMY = {
  /** 新号初始金币（不足以直接金币复活，引导前几局熟悉玩法或转发复活） */
  INITIAL_COINS: 100,
  /** 强力复活金币价（相当于 4-5 局产出，凸显转发复活高价值） */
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
  } as Record<string, number>
} as const;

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
