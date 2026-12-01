import { SIGN_IN_REWARDS, SKINS, THEMES } from './catalog';
import {
  DAILY_TASK_DEFS,
  ECONOMY,
  getMonumentCoinCost,
  getMonumentStardustCost,
  getSkinCoinCost,
  getSkinStarUpgradeCost,
  getThemeCoinCost,
  PRE_RUN_BUFFS,
  TRAIL_EFFECTS
} from './economy';
import {
  AdScene,
  BlindBoxPullEntry,
  DailyTaskItemState,
  DailyTaskKey,
  PlayerSaveData,
  PreRunBuffType,
  TrailEffectId
} from './types';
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
    coinReviveToday: 0,
    lastCoinReviveDate: '',
    winStreak: 0,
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
    skinStars: { pet_cat: 1 },
    starShards: 0,
    totalBlindBoxPulls: 0,
    unlockedTrailIds: ['starlight'],
    selectedTrailId: 'starlight',
    dailyTaskDate: getTodayString(),
    dailyTasks: {
      play_2: { progress: 0, claimed: false },
      fireball_2: { progress: 0, claimed: false },
      use_item_1: { progress: 0, claimed: false },
      score_800: { progress: 0, claimed: false }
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
      skinStars: { ...def.skinStars, ...(raw.skinStars ?? {}) },
      unlockedTrailIds: Array.from(new Set<TrailEffectId>(['starlight', ...(raw.unlockedTrailIds ?? [])])),
      selectedTrailId: raw.selectedTrailId ?? 'starlight',
      dailyTasks: { ...def.dailyTasks, ...(raw.dailyTasks ?? {}) },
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

  /** 今日剩余分享复活次数（每日硬上限 3 次，防刷屏骚扰好友） */
  public getShareRevivesRemaining(): number {
    const today = getTodayString();
    if (this.data.lastShareDate !== today) {
      this.data.shareReviveToday = 0;
      this.data.lastShareDate = today;
    }
    return Math.max(0, ECONOMY.DAILY_SHARE_REVIVE_LIMIT - this.data.shareReviveToday);
  }

  /** 今日是否还能分享复活（每日限 3 次） */
  public canShareReviveToday(): boolean {
    return this.getShareRevivesRemaining() > 0;
  }

  public recordShareRevive(): boolean {
    if (!this.canShareReviveToday()) return false;
    this.data.shareReviveToday += 1;
    this.save();
    return true;
  }

  /** 获取当日下一次金币复活的阶梯价格（300 -> 500 -> 800） */
  public getNextCoinReviveCost(): number {
    const today = getTodayString();
    if (this.data.lastCoinReviveDate !== today) {
      this.data.coinReviveToday = 0;
      this.data.lastCoinReviveDate = today;
    }
    const idx = Math.min(ECONOMY.REVIVE_COIN_COSTS.length - 1, this.data.coinReviveToday);
    return ECONOMY.REVIVE_COIN_COSTS[idx];
  }

  /** 消耗阶梯金币执行复活 */
  public payCoinRevive(): { ok: boolean; cost: number } {
    const cost = this.getNextCoinReviveCost();
    if (this.data.coins < cost) return { ok: false, cost };
    this.data.coins -= cost;
    this.data.coinReviveToday += 1;
    this.save();
    return { ok: true, cost };
  }

  /** 连胜火焰金币加成（连胜 3/5/10 关分别提供 +20%/+40%/+80% 结算金币倍率） */
  public getWinStreakCoinBonusRate(): number {
    const s = this.data.winStreak ?? 0;
    if (s >= 10) return 0.8;
    if (s >= 5) return 0.4;
    if (s >= 3) return 0.2;
    return 0;
  }

  public incrementWinStreak(): number {
    this.data.winStreak = (this.data.winStreak ?? 0) + 1;
    this.save();
    return this.data.winStreak;
  }

  public resetWinStreak(): void {
    if ((this.data.winStreak ?? 0) > 0) {
      this.data.winStreak = 0;
      this.save();
    }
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

  /** ==================== 萌宠 1★→5★ 升星觉醒系统 ==================== */
  public getSkinStar(skinId: string): number {
    if (!this.data.unlockedSkinIds.includes(skinId)) return 0;
    return Math.max(1, Math.min(5, this.data.skinStars[skinId] ?? 1));
  }

  public upgradeSkinStar(skinId: string): { ok: boolean; newStar: number; message: string } {
    if (!this.data.unlockedSkinIds.includes(skinId)) {
      return { ok: false, newStar: 0, message: '请先解锁该角色' };
    }
    const cur = this.getSkinStar(skinId);
    if (cur >= 5) {
      return { ok: false, newStar: 5, message: '已达满星觉醒 (5★)' };
    }
    const req = getSkinStarUpgradeCost(cur, this.data.starShards);
    if (this.data.coins < req.coins) {
      return { ok: false, newStar: cur, message: `金币不足（需 ${req.coins} 金币）` };
    }
    this.data.coins -= req.coins;
    this.data.starShards = Math.max(0, this.data.starShards - req.shardsUsed);
    const next = cur + 1;
    this.data.skinStars[skinId] = next;
    this.save();
    return {
      ok: true,
      newStar: next,
      message: next === 5 ? '满星觉醒成功！解锁金色光环与满级加成' : `升星成功！当前 ${next}★`
    };
  }

  /** ==================== 星际盲盒机（单抽 300 / 十连 2700 保底） ==================== */
  public pullBlindBox(count: 1 | 10): {
    ok: boolean;
    message: string;
    results: BlindBoxPullEntry[];
    shardsGained: number;
  } {
    const cost = count === 10 ? ECONOMY.BLIND_BOX_TEN_COST : ECONOMY.BLIND_BOX_SINGLE_COST;
    if (this.data.coins < cost) {
      return { ok: false, message: `金币不足 ${cost}`, results: [], shardsGained: 0 };
    }
    this.data.coins -= cost;
    this.data.totalBlindBoxPulls += count;

    const poolSkins = SKINS.filter((s) => s.id !== 'pet_cat' && s.unlockType !== 'signin');
    const highRaritySkins = poolSkins.filter((s) => s.rarity === 'SR' || s.rarity === 'SSR');
    const results: BlindBoxPullEntry[] = [];
    let shardsGained = 0;
    let gotHigh = false;

    for (let i = 0; i < count; i++) {
      const forceHigh = count === 10 && i === 9 && !gotHigh;
      const r = Math.random();
      if (forceHigh || r < 0.34) {
        const list = forceHigh ? highRaritySkins : poolSkins;
        const pick = list[Math.floor(Math.random() * list.length)];
        if (pick.rarity === 'SR' || pick.rarity === 'SSR') gotHigh = true;

        if (!this.data.unlockedSkinIds.includes(pick.id)) {
          this.data.unlockedSkinIds.push(pick.id);
          this.data.skinStars[pick.id] = 1;
          results.push({ kind: 'skin_new', label: `新角色·${pick.name}`, rarity: pick.rarity });
        } else {
          const shard = pick.rarity === 'SSR' ? 30 : pick.rarity === 'SR' ? 20 : 12;
          this.data.starShards += shard;
          shardsGained += shard;
          results.push({ kind: 'skin_shard', label: `${pick.name}→${shard}碎片`, rarity: pick.rarity });
        }
      } else if (r < 0.7) {
        const star = 35 + Math.floor(Math.random() * 25);
        this.data.stardust += star;
        results.push({ kind: 'stardust', label: `${star} 星尘`, rarity: 'R' });
      } else {
        const c = r > 0.9 ? 180 : 90;
        this.data.coins += c;
        results.push({ kind: 'coins', label: `${c} 金币`, rarity: r > 0.9 ? 'SR' : 'R' });
      }
    }

    this.save();
    const newSkins = results.filter((x) => x.kind === 'skin_new').map((x) => x.label);
    const summary =
      newSkins.length > 0
        ? `欧气爆发！获得 ${newSkins.slice(0, 2).join('、')}`
        : shardsGained > 0
          ? `抽到 ${shardsGained} 星辉碎片与星尘补给`
          : `抽中 ${results[0]?.label ?? '星际补给'}`;
    return { ok: true, message: summary, results, shardsGained };
  }

  /** ==================== 独立特效外观（下坠拖尾 & 碎盘特效） ==================== */
  public isTrailUnlocked(id: TrailEffectId): boolean {
    return this.data.unlockedTrailIds.includes(id);
  }

  public buyOrSelectTrail(id: TrailEffectId): { ok: boolean; message: string } {
    const spec = TRAIL_EFFECTS.find((t) => t.id === id);
    if (!spec) return { ok: false, message: '特效不存在' };
    if (this.isTrailUnlocked(id)) {
      this.data.selectedTrailId = id;
      this.save();
      return { ok: true, message: `已装备特效：${spec.name}` };
    }
    if (this.data.coins < spec.cost) {
      return { ok: false, message: `金币不足（需 ${spec.cost} 金币）` };
    }
    this.data.coins -= spec.cost;
    this.data.unlockedTrailIds.push(id);
    this.data.selectedTrailId = id;
    this.save();
    return { ok: true, message: `已解锁并装备：${spec.name}` };
  }

  /** ==================== 局前祝福 Buff 购买 ==================== */
  public purchasePreRunBuffs(buffIds: PreRunBuffType[]): {
    ok: boolean;
    totalCost: number;
    message: string;
  } {
    const unique = Array.from(new Set(buffIds));
    let totalCost = 0;
    for (const id of unique) {
      const spec = PRE_RUN_BUFFS.find((b) => b.id === id);
      if (spec) totalCost += spec.cost;
    }
    if (totalCost === 0) return { ok: true, totalCost: 0, message: '' };
    if (this.data.coins < totalCost) {
      return { ok: false, totalCost, message: `金币不足（所选局前 Buff 共需 ${totalCost} 金币）` };
    }
    this.data.coins -= totalCost;
    this.save();
    return { ok: true, totalCost, message: `已消耗 ${totalCost} 金币激活局前祝福` };
  }

  /** ==================== 每日任务系统 ==================== */
  private syncDailyTasks(): void {
    const today = getTodayString();
    if (this.data.dailyTaskDate !== today) {
      this.data.dailyTaskDate = today;
      this.data.dailyTasks = {
        play_2: { progress: 0, claimed: false },
        fireball_2: { progress: 0, claimed: false },
        use_item_1: { progress: 0, claimed: false },
        score_800: { progress: 0, claimed: false }
      };
    }
  }

  public getDailyTasks(): Array<{
    key: DailyTaskKey;
    title: string;
    progress: number;
    target: number;
    rewardCoins: number;
    rewardStardust: number;
    done: boolean;
    claimed: boolean;
  }> {
    this.syncDailyTasks();
    return DAILY_TASK_DEFS.map((def) => {
      const st: DailyTaskItemState = this.data.dailyTasks[def.key] ?? { progress: 0, claimed: false };
      return {
        ...def,
        progress: Math.min(def.target, st.progress),
        done: st.progress >= def.target,
        claimed: st.claimed
      };
    });
  }

  public recordDailyTask(key: DailyTaskKey, amount: number, isMaxMode = false): void {
    this.syncDailyTasks();
    const cur = this.data.dailyTasks[key] ?? { progress: 0, claimed: false };
    cur.progress = isMaxMode ? Math.max(cur.progress, amount) : cur.progress + amount;
    this.data.dailyTasks[key] = cur;
    this.save();
  }

  public claimDailyTask(key: DailyTaskKey): { ok: boolean; message: string } {
    this.syncDailyTasks();
    const def = DAILY_TASK_DEFS.find((d) => d.key === key);
    const st = this.data.dailyTasks[key];
    if (!def || !st || st.claimed || st.progress < def.target) {
      return { ok: false, message: '任务尚未完成或已领取' };
    }
    st.claimed = true;
    this.data.coins += def.rewardCoins;
    this.data.stardust += def.rewardStardust;
    this.save();
    return { ok: true, message: `领取成功：+${def.rewardCoins} 金币、+${def.rewardStardust} 星尘` };
  }

  public hasClaimableDailyTask(): boolean {
    return this.getDailyTasks().some((t) => t.done && !t.claimed);
  }
}
