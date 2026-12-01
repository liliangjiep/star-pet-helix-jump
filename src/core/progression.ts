import { SIGN_IN_REWARDS, SKINS, THEMES } from './catalog';
import {
  ECONOMY,
  getMonumentCoinCost,
  getMonumentStardustCost,
  getSkinCoinCost,
  getThemeCoinCost
} from './economy';
import { AdScene, PlayerSaveData } from './types';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';

const SAVE_KEY = 'helix_star_jump_save_v1';

/**
 * 微信小游戏 IAA 每日广告限额（兼顾高 IPU、防刷量风控、保护 eCPM 与拉升次日留存）
 */
export const DAILY_AD_LIMITS = {
  /** 单用户每日全局激励视频总上限 */
  total: 18,
  /** 各细分场景每日上限 */
  scenes: {
    revive: 6,
    triple: 5,
    item: 6,
    wheel: 5,
    unlock: 4,
    trial: 3
  } as Record<AdScene, number>
} as const;

export function getTodayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultSave(): PlayerSaveData {
  return {
    currentLevel: 1,
    bestEndlessScore: 0,
    coins: ECONOMY.INITIAL_COINS,
    stardust: 20,
    monumentLevel: 1,
    selectedThemeId: 'jelly',
    selectedSkinId: 'pet_cat',
    unlockedThemeIds: ['jelly'],
    unlockedSkinIds: ['pet_cat'],
    adUnlockProgress: {},
    signInDays: 0,
    lastSignInDate: '',
    dailyCompletedDates: [],
    wheelSpinsToday: 0,
    lastWheelDate: '',
    shareReviveToday: 0,
    lastShareDate: '',
    freeRevivesToday: 0,
    lastFreeReviveDate: '',
    favoriteRewardClaimed: false,
    totalAdsWatched: 0,
    adsWatchedToday: 0,
    dailyAdSceneCounts: {},
    lastAdDate: '',
    totalGamesPlayed: 0,
    items: {
      freeze: 2,
      drill: 2,
      shield: 2
    },
    settings: {
      soundEnabled: true,
      vibrateEnabled: true,
      sensitivity: 1.0
    }
  };
}

/**
 * 玩家成长、留存、皮肤/主题解锁与商业化进度管理器（平台无关）
 */
export class ProgressionManager {
  public data: PlayerSaveData;
  private platform: IPlatformAdapter;

  constructor(platform: IPlatformAdapter) {
    this.platform = platform;
    this.data = this.load();
    this.syncLevelUnlocks();
  }

  private load(): PlayerSaveData {
    const raw = this.platform.getStorage<Partial<PlayerSaveData>>(SAVE_KEY);
    const def = createDefaultSave();
    if (!raw) return def;
    return {
      ...def,
      ...raw,
      items: { ...def.items, ...(raw.items ?? {}) },
      dailyAdSceneCounts: { ...(raw.dailyAdSceneCounts ?? {}) },
      settings: { ...def.settings, ...(raw.settings ?? {}) },
      adUnlockProgress: { ...(raw.adUnlockProgress ?? {}) },
      unlockedThemeIds: Array.from(new Set(['jelly', ...(raw.unlockedThemeIds ?? [])])),
      unlockedSkinIds: Array.from(new Set(['pet_cat', ...(raw.unlockedSkinIds ?? [])])),
      dailyCompletedDates: raw.dailyCompletedDates ?? []
    };
  }

  public save(): void {
    this.platform.setStorage(SAVE_KEY, this.data);
  }

  /** 根据主线关卡与每日挑战进度自动检查免费解锁的主题 */
  public syncLevelUnlocks(): string[] {
    const newlyUnlocked: string[] = [];
    for (const t of THEMES) {
      if (this.data.unlockedThemeIds.includes(t.id)) continue;
      if (t.unlockType === 'level' && this.data.currentLevel >= t.unlockTarget) {
        this.data.unlockedThemeIds.push(t.id);
        newlyUnlocked.push(t.name);
      } else if (t.unlockType === 'daily' && this.data.dailyCompletedDates.length >= t.unlockTarget) {
        this.data.unlockedThemeIds.push(t.id);
        newlyUnlocked.push(t.name);
      }
    }
    if (newlyUnlocked.length > 0) this.save();
    return newlyUnlocked;
  }

  public isThemeUnlocked(id: string): boolean {
    return this.data.unlockedThemeIds.includes(id);
  }

  public isSkinUnlocked(id: string): boolean {
    return this.data.unlockedSkinIds.includes(id);
  }

  public getAdProgress(key: string): number {
    return this.data.adUnlockProgress[key] ?? 0;
  }

  /** 看激励广告推进主题解锁进度 */
  public advanceThemeAdUnlock(themeId: string): { unlocked: boolean; current: number; target: number } {
    const theme = THEMES.find((t) => t.id === themeId);
    if (!theme) return { unlocked: false, current: 0, target: 1 };
    const target = theme.adFastTrackCount ?? theme.unlockTarget;
    if (this.data.unlockedThemeIds.includes(themeId)) {
      return { unlocked: true, current: target, target };
    }
    const key = `theme_${themeId}`;
    const next = (this.data.adUnlockProgress[key] ?? 0) + 1;
    this.data.adUnlockProgress[key] = next;
    this.recordAdWatched('unlock');
    let unlocked = false;
    if (next >= target) {
      this.data.unlockedThemeIds.push(themeId);
      this.data.selectedThemeId = themeId;
      unlocked = true;
    }
    this.save();
    return { unlocked, current: Math.min(next, target), target };
  }

  /** 看激励广告推进皮肤解锁进度 */
  public advanceSkinAdUnlock(skinId: string): { unlocked: boolean; current: number; target: number } {
    const skin = SKINS.find((s) => s.id === skinId);
    if (!skin) return { unlocked: false, current: 0, target: 1 };
    const target = skin.unlockType === 'ad' ? skin.unlockTarget : 3;
    if (this.data.unlockedSkinIds.includes(skinId)) {
      return { unlocked: true, current: target, target };
    }
    const key = `skin_${skinId}`;
    const next = (this.data.adUnlockProgress[key] ?? 0) + 1;
    this.data.adUnlockProgress[key] = next;
    this.recordAdWatched('unlock');
    let unlocked = false;
    if (next >= target) {
      this.data.unlockedSkinIds.push(skinId);
      this.data.selectedSkinId = skinId;
      unlocked = true;
    }
    this.save();
    return { unlocked, current: Math.min(next, target), target };
  }

  /** 第一版无广告模式：金币购买任意未解锁主题 */
  public buyThemeWithCoins(themeId: string): boolean {
    const theme = THEMES.find((t) => t.id === themeId);
    if (!theme) return false;
    if (this.data.unlockedThemeIds.includes(themeId)) return true;
    const cost = getThemeCoinCost(theme.id, theme.adFastTrackCount ?? theme.unlockTarget);
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.unlockedThemeIds.push(themeId);
    this.data.selectedThemeId = themeId;
    this.save();
    return true;
  }

  /** 金币购买皮肤（支持常规金币皮肤；无广告模式下也支持买断原广告皮肤） */
  public buySkinWithCoins(skinId: string, allowAdSkinFallback = false): boolean {
    const skin = SKINS.find((s) => s.id === skinId);
    if (!skin) return false;
    if (this.data.unlockedSkinIds.includes(skinId)) return true;
    if (skin.unlockType !== 'coins' && !(allowAdSkinFallback && skin.unlockType === 'ad')) {
      return false;
    }
    const cost = getSkinCoinCost(skin.id, skin.unlockType, skin.unlockTarget);
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.unlockedSkinIds.push(skinId);
    this.data.selectedSkinId = skinId;
    this.save();
    return true;
  }

  /** 第一版无广告模式：每日免费复活剩余次数（每日 3 次） */
  public getFreeRevivesRemaining(): number {
    const today = getTodayString();
    if (this.data.lastFreeReviveDate !== today) {
      this.data.freeRevivesToday = 0;
      this.data.lastFreeReviveDate = today;
    }
    return Math.max(0, 3 - this.data.freeRevivesToday);
  }

  public consumeFreeRevive(): boolean {
    if (this.getFreeRevivesRemaining() <= 0) return false;
    this.data.freeRevivesToday += 1;
    this.save();
    return true;
  }

  /** 消耗金币执行复活 / 道具补充 / 转盘抽奖 */
  public spendCoins(cost: number): boolean {
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.save();
    return true;
  }

  /** 7 日签到 */
  public canSignInToday(): boolean {
    return this.data.signInDays < 7 && this.data.lastSignInDate !== getTodayString();
  }

  public claimSignIn(): { ok: boolean; rewardLabel: string } {
    if (!this.canSignInToday()) return { ok: false, rewardLabel: '' };
    const nextDay = this.data.signInDays + 1;
    const reward = SIGN_IN_REWARDS[nextDay - 1];
    this.data.signInDays = nextDay;
    this.data.lastSignInDate = getTodayString();

    if (reward.type === 'coins') {
      this.data.coins += reward.amount;
    } else if (reward.type === 'stardust') {
      this.data.stardust += reward.amount;
    } else if (reward.type === 'theme' && !this.data.unlockedThemeIds.includes(reward.refId)) {
      this.data.unlockedThemeIds.push(reward.refId);
    } else if (reward.type === 'skin' && !this.data.unlockedSkinIds.includes(reward.refId)) {
      this.data.unlockedSkinIds.push(reward.refId);
    }
    this.save();
    return { ok: true, rewardLabel: reward.label };
  }

  /** 幸运转盘（每日1次免费 + 5次广告） */
  public getWheelSpinsToday(): number {
    if (this.data.lastWheelDate !== getTodayString()) {
      this.data.wheelSpinsToday = 0;
      this.data.lastWheelDate = getTodayString();
    }
    return this.data.wheelSpinsToday;
  }

  public spinWheel(viaAd: boolean): { ok: boolean; rewardLabel: string; isJackpot: boolean } {
    const today = getTodayString();
    if (this.data.lastWheelDate !== today) {
      this.data.wheelSpinsToday = 0;
      this.data.lastWheelDate = today;
    }
    if (this.data.wheelSpinsToday >= 6) {
      return { ok: false, rewardLabel: '今日转盘次数已达上限', isJackpot: false };
    }
    this.data.wheelSpinsToday += 1;
    if (viaAd) this.recordAdWatched('wheel');

    const r = Math.random();
    if (r < 0.14 && !this.data.unlockedSkinIds.includes('myth_dragon')) {
      this.data.unlockedSkinIds.push('myth_dragon');
      this.save();
      return { ok: true, rewardLabel: 'SSR 炽焰小龙蛋皮肤！', isJackpot: true };
    }
    if (r < 0.45) {
      this.data.coins += ECONOMY.WHEEL_SMALL_COINS;
      this.save();
      return { ok: true, rewardLabel: `${ECONOMY.WHEEL_SMALL_COINS} 金币`, isJackpot: false };
    }
    if (r < 0.78) {
      this.data.stardust += 40;
      this.save();
      return { ok: true, rewardLabel: '40 星尘', isJackpot: false };
    }
    this.data.coins += ECONOMY.WHEEL_BIG_COINS;
    this.save();
    return { ok: true, rewardLabel: `${ECONOMY.WHEEL_BIG_COINS} 金币大奖！`, isJackpot: true };
  }

  /** 局外纪念塔建造升级（星尘 + 金币双消耗，提供永久全局得分加成） */
  public getMonumentUpgradeCost(): number {
    return getMonumentStardustCost(this.data.monumentLevel);
  }

  public getMonumentUpgradeCoinCost(): number {
    return getMonumentCoinCost(this.data.monumentLevel);
  }

  public upgradeMonument(): boolean {
    if (this.data.monumentLevel >= 20) return false;
    const starCost = this.getMonumentUpgradeCost();
    const coinCost = this.getMonumentUpgradeCoinCost();
    if (this.data.stardust < starCost || this.data.coins < coinCost) return false;
    this.data.stardust -= starCost;
    this.data.coins -= coinCost;
    this.data.monumentLevel += 1;
    this.save();
    return true;
  }

  /** 今日是否还能免费分享复活（每日限 2 次） */
  public canShareReviveToday(): boolean {
    if (this.data.lastShareDate !== getTodayString()) return true;
    return this.data.shareReviveToday < 2;
  }

  public recordShareRevive(): void {
    const today = getTodayString();
    if (this.data.lastShareDate !== today) {
      this.data.shareReviveToday = 0;
      this.data.lastShareDate = today;
    }
    this.data.shareReviveToday += 1;
    this.save();
  }

  /** 领取“添加到我的小程序”收藏激励 */
  public claimFavoriteReward(): boolean {
    if (this.data.favoriteRewardClaimed) return false;
    this.data.favoriteRewardClaimed = true;
    this.data.coins += ECONOMY.COLLECTION_REWARD_COINS;
    this.data.stardust += 40;
    this.save();
    return true;
  }

  /** 同步每日广告计数（跨天自动归零） */
  private syncDailyAdCounter(): void {
    const today = getTodayString();
    if (this.data.lastAdDate !== today) {
      this.data.lastAdDate = today;
      this.data.adsWatchedToday = 0;
      this.data.dailyAdSceneCounts = {};
    }
  }

  /** 检查当前场景今日是否还能观看激励视频 */
  public canWatchAd(scene: AdScene): { allowed: boolean; reason?: string; remainingTotal: number; remainingScene: number } {
    this.syncDailyAdCounter();
    const totalUsed = this.data.adsWatchedToday;
    const sceneUsed = this.data.dailyAdSceneCounts[scene] ?? 0;
    const totalLimit = DAILY_AD_LIMITS.total;
    const sceneLimit = DAILY_AD_LIMITS.scenes[scene];

    const remainingTotal = Math.max(0, totalLimit - totalUsed);
    const remainingScene = Math.max(0, sceneLimit - sceneUsed);

    if (remainingTotal <= 0) {
      return {
        allowed: false,
        reason: `今日激励次数已达上限（${totalLimit}次），明天再来领取`,
        remainingTotal: 0,
        remainingScene
      };
    }
    if (remainingScene <= 0) {
      return {
        allowed: false,
        reason: `该项今日激励次数已用完（${sceneLimit}次），明天刷新`,
        remainingTotal,
        remainingScene: 0
      };
    }
    return { allowed: true, remainingTotal, remainingScene };
  }

  public getDailyAdUsage(): { used: number; limit: number } {
    this.syncDailyAdCounter();
    return { used: this.data.adsWatchedToday, limit: DAILY_AD_LIMITS.total };
  }

  public recordAdWatched(scene: AdScene = 'revive'): void {
    this.syncDailyAdCounter();
    this.data.totalAdsWatched += 1;
    this.data.adsWatchedToday += 1;
    this.data.dailyAdSceneCounts[scene] = (this.data.dailyAdSceneCounts[scene] ?? 0) + 1;
    this.save();
  }

  /** 消耗 1 个局内主动道具 */
  public consumeItem(type: 'freeze' | 'drill' | 'shield'): boolean {
    if (this.data.items[type] <= 0) return false;
    this.data.items[type] -= 1;
    this.save();
    return true;
  }

  /** 补充局内主动道具（看广告免费领或金币购买） */
  public grantItem(type: 'freeze' | 'drill' | 'shield', count: number, viaAd: boolean): void {
    this.data.items[type] += count;
    if (viaAd) this.recordAdWatched('item');
    else this.save();
  }

  /** 完成每日挑战 */
  public markDailyCompleted(): boolean {
    const today = getTodayString();
    if (!this.data.dailyCompletedDates.includes(today)) {
      this.data.dailyCompletedDates.push(today);
      this.syncLevelUnlocks();
      this.save();
      return true;
    }
    return false;
  }

  public isDailyCompletedToday(): boolean {
    return this.data.dailyCompletedDates.includes(getTodayString());
  }
}
