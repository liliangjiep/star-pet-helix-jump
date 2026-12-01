/**
 * 游戏核心类型定义（平台无关，100% 复用至微信小游戏）
 */

export type GameMode = 'level' | 'endless' | 'daily';

export type GameStatus =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'revive'
  | 'victory'
  | 'gameover';

/** 扇区材质与功能类型：普通安全、危险障碍、高跳弹簧、裂纹易碎冰板（踩2次碎）、金币狂欢板、加速传送环、神秘宝箱板、终点 */
export type SliceKind = 'safe' | 'danger' | 'spring' | 'fragile' | 'coin' | 'boost' | 'treasure' | 'finish';

/** 局内主动道具类型 */
export type ActiveItemType = 'freeze' | 'drill' | 'shield';

/** 局前祝福 Buff 类型 */
export type PreRunBuffType = 'startShield' | 'skip5' | 'fever50' | 'score30';

/** 独立下坠拖尾与碎盘特效外观 ID */
export type TrailEffectId = 'starlight' | 'sakura' | 'rainbow' | 'thunder';

/** 每日任务类型键 */
export type DailyTaskKey = 'play_2' | 'fireball_2' | 'use_item_1' | 'score_800';

export interface DailyTaskItemState {
  progress: number;
  claimed: boolean;
}

export interface BlindBoxPullEntry {
  kind: 'skin_new' | 'skin_shard' | 'stardust' | 'coins';
  label: string;
  rarity: 'R' | 'SR' | 'SSR';
}

/** 单层圆盘上的单个扇区 */
export interface PlatformSlice {
  /** 起始角度（弧度，[0, 2π)） */
  startAngle: number;
  /** 跨越角度（弧度） */
  arcAngle: number;
  /** 扇区功能类型 */
  kind: SliceKind;
  /** v1.1 标记位：仅 isHazard=true 允许高饱和警示色与斜向科技格栅 */
  isHazard?: boolean;
  /** 裂纹冰板已踩次数（0=完好，1=出现裂纹警示，第2次直接碎裂穿层） */
  crackCount?: number;
}

/** 螺旋塔单层数据 */
export interface TowerLayer {
  index: number;
  y: number;
  slices: PlatformSlice[];
  /** 是否已经被玩家穿过 */
  passed: boolean;
  /** 是否已被爆碎销毁 */
  shattered: boolean;
  /** 动态旋转速度（弧度/秒，0 表示静止） */
  spinSpeed: number;
  /** 当前额外动态偏转角 */
  spinOffset: number;
  /** 是否为变速反转机关层（每2.6秒自动反向旋转，高阶好玩机制） */
  isReverseSpin?: boolean;
  /** 是否为30°极限窄缝走廊层（穿过双倍狂热+高额加分） */
  isNarrowCorridor?: boolean;
  /** 是否为金币狂欢层（整层旋转金币，砸穿瞬间爆发额外金币雨） */
  isCoinFeverLayer?: boolean;
  /** 是否为加速传送环层（穿过或踩中直接向下冲刺 3 层 + 狂热充能 +40%） */
  isBoostRingLayer?: boolean;
  /** 是否包含神秘宝箱扇区（仅火球/破冰钻头可砸开，爆 +80 金币与 +10 星辉碎片） */
  isTreasureLayer?: boolean;
  /** 是否包含护盾悬浮道具及角度 */
  hasShieldPickup: boolean;
  shieldAngle: number;
  shieldCollected: boolean;
  /** 是否为每 5 关一次的奖励/Boss 层 */
  isBonusLayer: boolean;
  /** 若有微信好友阵亡在此层，显示好友标牌 */
  friendMarker?: {
    name: string;
    avatarColor: string;
    score: number;
  };
}

/** 主题世界配置 */
export interface ThemeConfig {
  id: string;
  name: string;
  tag: string;
  desc: string;
  unlockType: 'free' | 'level' | 'ad' | 'signin' | 'daily';
  /** 需通关数 / 需看广告次数 / 签到天数 / 每日挑战天数 */
  unlockTarget: number;
  /** 可选：看广告提前解锁所需次数 */
  adFastTrackCount?: number;
  /** 3D 配色与材质参数 */
  palette: {
    bgTop: string;
    bgBottom: string;
    fogColor: string;
    pillarColor: string;
    safeColor: string;
    safeEmissive: string;
    dangerColor: string;
    dangerEmissive: string;
    springColor: string;
    finishColor: string;
    particleColor: string;
    ambientLight: string;
    dirLight: string;
    metalness: number;
    roughness: number;
    transparentSafe?: boolean;
  };
  /** 纹理风格标记，用于程序化纹理与 toapi 生图映射 */
  textureStyle:
    | 'jelly'
    | 'cyber'
    | 'porcelain'
    | 'ocean'
    | 'sakura'
    | 'galaxy'
    | 'lava'
    | 'glacier';
  /** 对应 toapi 生图后的本地静态资源路径（存在时自动优先加载） */
  toapiBgPath: string;
  toapiDiskTexPath: string;
}

/** 球体/萌宠/人物皮肤配置 */
export interface SkinConfig {
  id: string;
  name: string;
  category: 'pet' | 'character' | 'myth';
  rarity: 'R' | 'SR' | 'SSR';
  desc: string;
  passiveText: string;
  /** 局内轻度被动：初始护盾 / 金币加成 / 狂热充能加速 */
  passive: {
    startShield?: boolean;
    coinBonusRate?: number;
    feverChargeBonus?: number;
  };
  unlockType: 'free' | 'coins' | 'ad' | 'signin' | 'wheel';
  unlockTarget: number;
  /** 主色调与拖尾颜色 */
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  trailColor: string;
  /** 可爱面部/角色绘制类型 */
  avatarKind:
    | 'cat'
    | 'jellyfish'
    | 'panda'
    | 'shiba'
    | 'penguin'
    | 'rabbit'
    | 'mecha'
    | 'taoist'
    | 'astronaut'
    | 'dragon'
    | 'ghost'
    | 'koi';
  /** 接触阴影宽度缩放白名单参数 ∈ [0.85, 1.25] */
  shadowWidthScale: number;
  /** 可选：真 3D GLB 骨骼模型路径（优先加载，彻底告别 2D 纸片感） */
  glbModelPath?: string;
  /** 可选：GLB 模型正面朝向偏航角校准（弧度） */
  modelYawOffset?: number;
  /** 对应 toapi 生图立绘路径 */
  toapiAvatarPath: string;
}

/** 好友排行榜记录 */
export interface LeaderboardEntry {
  id: string;
  name: string;
  avatarEmoji: string;
  avatarBg: string;
  score: number;
  level: number;
  isSelf?: boolean;
}

/** 激励广告细分场景（用于每日精细化频控与防刷风控） */
export type AdScene = 'revive' | 'triple' | 'item' | 'wheel' | 'unlock' | 'trial';

/** 玩家完整存档数据 */
export interface PlayerSaveData {
  currentLevel: number;
  bestEndlessScore: number;
  coins: number;
  stardust: number;
  /** 局外纪念塔建造等级（0~20） */
  monumentLevel: number;
  selectedThemeId: string;
  selectedSkinId: string;
  unlockedThemeIds: string[];
  unlockedSkinIds: string[];
  /** 主题/皮肤的看广告解锁累计进度 */
  adUnlockProgress: Record<string, number>;
  /** 7 日签到状态 */
  signInDays: number;
  lastSignInDate: string;
  /** 每日挑战完成日期列表 */
  dailyCompletedDates: string[];
  /** 今日幸运转盘已抽次数 */
  wheelSpinsToday: number;
  lastWheelDate: string;
  /** 今日分享复活已用次数（每日限 3 次） */
  shareReviveToday: number;
  lastShareDate: string;
  /** 今日金币复活已用次数（用于阶梯涨价 300 -> 500 -> 800） */
  coinReviveToday: number;
  lastCoinReviveDate: string;
  /** 当前连续通关连胜数（3/5/10连胜提供 +20%/+40%/+80% 结算金币倍率） */
  winStreak: number;
  /** 第一版无广告模式：今日免费复活已用次数（每日限 3 次） */
  freeRevivesToday: number;
  lastFreeReviveDate: string;
  /** 是否领取过“添加到我的小程序”收藏奖励 */
  favoriteRewardClaimed: boolean;
  /** 累计观看广告次数（用于数据监控与测试 IPU） */
  totalAdsWatched: number;
  /** 今日已观看激励视频总次数（防止触碰微信流量主刷量风控与 eCPM 衰减） */
  adsWatchedToday: number;
  /** 今日各细分场景已看次数 */
  dailyAdSceneCounts: Partial<Record<AdScene, number>>;
  lastAdDate: string;
  /** 累计游戏局数 */
  totalGamesPlayed: number;
  /** 局内主动道具库存（时间冰冻 / 破冰钻头 / 能量护盾） */
  items: {
    freeze: number;
    drill: number;
    shield: number;
  };
  /** 萌宠/角色星级（1~5 星觉醒） */
  skinStars: Record<string, number>;
  /** 星辉碎片（星际盲盒抽到重复角色自动转化，用于抵扣升星费用） */
  starShards: number;
  /** 累计星际盲盒抽取次数 */
  totalBlindBoxPulls: number;
  /** 已解锁与当前装备的下坠/碎盘特效外观 */
  unlockedTrailIds: TrailEffectId[];
  selectedTrailId: TrailEffectId;
  /** 每日任务日期与进度 */
  dailyTaskDate: string;
  dailyTasks: Record<DailyTaskKey, DailyTaskItemState>;
  /** 玩家基础设置 */
  settings: {
    soundEnabled: boolean;
    vibrateEnabled: boolean;
    sensitivity: number; // 0.6 ~ 1.8
  };
}

/** 游戏引擎实时快照（供 UI 与渲染层读取） */
export interface GameSnapshot {
  mode: GameMode;
  status: GameStatus;
  level: number;
  score: number;
  bestScore: number;
  totalLayers: number;
  remainingLayers: number;
  combo: number;
  maxCombo: number;
  isFireball: boolean;
  /** 狂热能量 0~100 */
  feverEnergy: number;
  isFeverActive: boolean;
  feverRemainingSec: number;
  /** 时间冰冻剩余秒数（冻结旋转机关+缓速） */
  freezeRemainingSec: number;
  hasShield: boolean;
  /** 当前大章节标题（共10大章100+关） */
  chapterTitle: string;
  isBossLevel: boolean;
  revivesUsedThisRun: number;
  consecutiveFailsOnLevel: number;
  coinsEarnedThisRun: number;
  stardustEarnedThisRun: number;
  /** 本局是否使用了限时试用皮肤/主题 */
  trialThemeId?: string;
  trialSkinId?: string;
}
