import { getSkinById } from './catalog';
import { getMonumentScoreBonusRate, getSkinStarBonus } from './economy';
import {
  appendEndlessLayers,
  generateTowerLayers,
  getChapterInfo,
  LAYER_SPACING
} from './levelGenerator';
import { ProgressionManager } from './progression';
import {
  ActiveItemType,
  GameMode,
  GameSnapshot,
  GameStatus,
  PlatformSlice,
  PreRunBuffType,
  TowerLayer
} from './types';

const TWO_PI = Math.PI * 2;
const BALL_RADIUS = 0.34;
const DISK_HALF_THICKNESS = 0.22;
/** 边缘容错角（弧度），避免擦边冤死，手感更丝滑 */
const EDGE_FORGIVENESS = 0.08;

export interface EngineCallbacks {
  onBounce?: (
    kind: 'safe' | 'spring' | 'shieldBreak' | 'fragileCrack' | 'boostRing' | 'coinFever' | 'treasureLocked',
    layerIndex: number
  ) => void;
  onLayerPass?: (layer: TowerLayer, combo: number, isFireball: boolean, isFever: boolean) => void;
  onLayerShatter?: (layer: TowerLayer, smash: boolean) => void;
  onNearMiss?: (bonusScore: number) => void;
  onTreasureOpen?: (coins: number, shards: number) => void;
  onShieldPickup?: (layerIndex: number) => void;
  onFeverStart?: () => void;
  onItemUsed?: (item: ActiveItemType) => void;
  onRevivePrompt?: () => void;
  onVictory?: (snapshot: GameSnapshot) => void;
  onGameOver?: (snapshot: GameSnapshot) => void;
  onFriendSurpassed?: (name: string) => void;
  onStateChange?: (snapshot: GameSnapshot) => void;
}

/**
 * 螺旋塔核心物理与玩法引擎（纯 TS，无 DOM/WebGL 依赖，100% 复用至微信小游戏）
 */
export class HelixGameEngine {
  public layers: TowerLayer[] = [];
  public towerRotation = 0;
  public ballY = 2.0;
  public ballVy = 0;
  /** 挤压变形因子（1 = 正常球，落地瞬间 < 1 压扁，起跳瞬间 > 1 拉长） */
  public squashFactor = 1.0;

  private mode: GameMode = 'level';
  private status: GameStatus = 'menu';
  private level = 1;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private feverEnergy = 0;
  private feverRemainingSec = 0;
  private freezeRemainingSec = 0;
  private runElapsedSec = 0;
  private hasShield = false;
  private revivesUsedThisRun = 0;
  private consecutiveFailsOnLevel = 0;
  private coinsEarnedThisRun = 0;
  private stardustEarnedThisRun = 0;
  private trialThemeId?: string;
  private trialSkinId?: string;
  private activeBuffs: Set<PreRunBuffType> = new Set();
  private currentLayerIndex = 0;
  private invulnerableTimer = 0;
  private hitStopTimer = 0;

  private readonly gravity = -34.0;
  private readonly bounceVelocity = 12.6;
  private readonly springVelocity = 18.2;
  private readonly maxFallSpeed = -26.0;

  private progression: ProgressionManager;
  private callbacks: EngineCallbacks;

  constructor(progression: ProgressionManager, callbacks: EngineCallbacks = {}) {
    this.progression = progression;
    this.callbacks = callbacks;
  }

  public getStatus(): GameStatus {
    return this.status;
  }

  public getActiveSkinId(): string {
    return this.trialSkinId ?? this.progression.data.selectedSkinId;
  }

  public getActiveThemeId(): string {
    return this.trialThemeId ?? this.progression.data.selectedThemeId;
  }

  /** 启动一局新游戏 */
  public startRun(options: {
    mode: GameMode;
    trialThemeId?: string;
    trialSkinId?: string;
    startWithFever?: boolean;
    preRunBuffs?: PreRunBuffType[];
    friendMarkers?: Array<{ layerIndex: number; name: string; avatarColor: string; score: number }>;
  }): void {
    this.mode = options.mode;
    this.level = options.mode === 'level' ? this.progression.data.currentLevel : 1;
    this.trialThemeId = options.trialThemeId;
    this.trialSkinId = options.trialSkinId;
    this.activeBuffs = new Set(options.preRunBuffs ?? []);

    this.layers = generateTowerLayers({
      mode: this.mode,
      level: this.level,
      consecutiveFails: this.consecutiveFailsOnLevel,
      friendMarkers: options.friendMarkers
    });

    this.towerRotation = 0;
    this.ballY = 1.65;
    this.ballVy = 0;
    this.squashFactor = 1.0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.feverEnergy = options.startWithFever ? 100 : 0;
    this.feverRemainingSec = options.startWithFever ? 3.2 : 0;
    this.freezeRemainingSec = 0;
    this.runElapsedSec = 0;
    this.revivesUsedThisRun = 0;
    this.coinsEarnedThisRun = 0;
    this.stardustEarnedThisRun = 0;
    this.currentLayerIndex = 0;
    this.invulnerableTimer = 0;
    this.hitStopTimer = 0;

    // 应用皮肤被动、局前护盾 Buff 与动态难度防流失保护（连败 3 次自动送 1 层护盾）
    const activeSkin = getSkinById(this.getActiveSkinId());
    this.hasShield =
      Boolean(activeSkin.passive.startShield) ||
      this.activeBuffs.has('startShield') ||
      this.consecutiveFailsOnLevel >= 3;

    // 局前 Buff「极速跳5层」：开局无敌冲穿前 5 层
    if (this.activeBuffs.has('skip5')) {
      const skipCount = Math.min(5, Math.max(0, this.layers.length - 3));
      for (let i = 0; i < skipCount; i++) {
        const layer = this.layers[i];
        layer.passed = true;
        layer.shattered = true;
        this.currentLayerIndex = i + 1;
      }
      if (skipCount > 0) {
        this.ballY = this.layers[skipCount].y + 1.65;
        this.invulnerableTimer = 1.6;
      }
    }

    this.status = 'playing';
    this.progression.data.totalGamesPlayed += 1;
    this.progression.save();

    if (options.startWithFever) {
      this.callbacks.onFeverStart?.();
    }
    this.emitState();
  }

  public setMenuMode(): void {
    this.status = 'menu';
    this.emitState();
  }

  public pause(): void {
    if (this.status === 'playing') {
      this.status = 'paused';
      this.emitState();
    }
  }

  public resume(): void {
    if (this.status === 'paused') {
      this.status = 'playing';
      this.emitState();
    }
  }

  /** 玩家水平拖动旋转螺旋塔 */
  public rotateTower(deltaRad: number): void {
    if (this.status !== 'playing') return;
    const sens = this.progression.data.settings.sensitivity;
    this.towerRotation = (this.towerRotation + deltaRad * sens) % TWO_PI;
  }

  /**
   * 强力复活：原地无敌 2.5 秒 + 直接炸碎下方 3 层（高价值广告/分享回报）
   */
  public reviveAndBlast(): void {
    if (this.status !== 'revive') return;
    this.revivesUsedThisRun += 1;
    this.invulnerableTimer = 2.5;
    this.combo = 0;
    this.status = 'playing';

    // 炸碎当前所在层及下方 2 层（绝不炸毁终点层）
    let blasted = 0;
    for (let i = this.currentLayerIndex; i < this.layers.length && blasted < 3; i++) {
      const layer = this.layers[i];
      if (layer.slices.some((s) => s.kind === 'finish')) break;
      if (!layer.shattered) {
        layer.passed = true;
        layer.shattered = true;
        this.callbacks.onLayerShatter?.(layer, true);
        blasted++;
      }
    }

    this.ballVy = this.bounceVelocity * 0.85;
    this.emitState();
  }

  /** 放弃复活，进入最终结算 */
  public declineRevive(): void {
    if (this.status !== 'revive') return;
    this.finishAsGameOver();
  }

  /** 结算时领取多倍奖励（看激励视频） */
  public claimMultipliedRewards(multiplier: number): { extraCoins: number; extraStardust: number } {
    const extraCoins = Math.round(this.coinsEarnedThisRun * (multiplier - 1));
    const extraStardust = Math.round(this.stardustEarnedThisRun * (multiplier - 1));
    this.progression.data.coins += extraCoins;
    this.progression.data.stardust += extraStardust;
    this.progression.recordAdWatched('triple');
    return { extraCoins, extraStardust };
  }

  /** 主动释放局内道具（时间冰冻 / 破冰钻头 / 能量护盾） */
  public activateItem(type: ActiveItemType): boolean {
    if (this.status !== 'playing') return false;
    if (type === 'shield' && this.hasShield) return false;

    if (type === 'freeze') {
      this.freezeRemainingSec = 5.0;
    } else if (type === 'drill') {
      this.feverEnergy = 100;
      this.feverRemainingSec = Math.max(this.feverRemainingSec, 2.6);
      this.callbacks.onFeverStart?.();
    } else if (type === 'shield') {
      this.hasShield = true;
    }

    this.progression.recordDailyTask('use_item_1', 1);
    this.callbacks.onItemUsed?.(type);
    this.emitState();
    return true;
  }

  /** 每帧物理更新 */
  public update(dt: number): void {
    if (this.status !== 'playing') return;
    const clampedDt = Math.min(dt, 0.04);
    this.runElapsedSec += clampedDt;

    // 命中微顿帧（提升砸碎层板时的打击感）
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= clampedDt;
      return;
    }

    if (this.invulnerableTimer > 0) {
      this.invulnerableTimer = Math.max(0, this.invulnerableTimer - clampedDt);
    }

    if (this.freezeRemainingSec > 0) {
      this.freezeRemainingSec = Math.max(0, this.freezeRemainingSec - clampedDt);
    }

    // 狂热模式倒计时（3.2秒珍贵爆发，避免一路无脑平推）
    if (this.feverRemainingSec > 0) {
      this.feverRemainingSec = Math.max(0, this.feverRemainingSec - clampedDt);
      this.feverEnergy = (this.feverRemainingSec / 3.2) * 100;
    }

    // 更新动态机关层自转（时间冰冻期间完全冻结旋转；变速反转层每2.6秒反向一次！）
    const isFrozen = this.freezeRemainingSec > 0;
    if (!isFrozen) {
      const reverseDir = Math.floor(this.runElapsedSec / 2.6) % 2 === 0 ? 1 : -1;
      for (const layer of this.layers) {
        if (!layer.shattered && layer.spinSpeed !== 0) {
          const speed = layer.isReverseSpin ? layer.spinSpeed * reverseDir : layer.spinSpeed;
          layer.spinOffset = (layer.spinOffset + speed * clampedDt) % TWO_PI;
        }
      }
    }

    // 挤压变形弹性恢复
    this.squashFactor += (1.0 - this.squashFactor) * Math.min(1, clampedDt * 14);

    // 重力与位移（时间冰冻时下落减缓 28%，方便从容对准窄缝）
    const physDt = isFrozen ? clampedDt * 0.72 : clampedDt;
    const prevY = this.ballY;
    this.ballVy = Math.max(this.maxFallSpeed, this.ballVy + this.gravity * physDt);
    this.ballY += this.ballVy * physDt;

    // 仅在下落过程中检测穿层与碰撞
    if (this.ballVy < 0) {
      this.checkLayerInteractions(prevY);
    }

    // 无尽模式自动延展塔身
    if (this.mode === 'endless' && this.currentLayerIndex > this.layers.length - 25) {
      const more = appendEndlessLayers(this.layers, 35);
      this.layers.push(...more);
    }
  }

  private checkLayerInteractions(prevY: number): void {
    for (let i = Math.max(0, this.currentLayerIndex - 1); i < this.layers.length; i++) {
      const layer = this.layers[i];
      if (layer.shattered) continue;

      const surfaceY = layer.y + DISK_HALF_THICKNESS + BALL_RADIUS;

      // 护盾道具拾取检测
      if (layer.hasShieldPickup && !layer.shieldCollected && Math.abs(this.ballY - (layer.y + 0.9)) < 0.75) {
        const ballLocalAngle = this.getBallAngleOnLayer(layer);
        const diff = Math.abs(this.shortestAngleDiff(ballLocalAngle, layer.shieldAngle));
        if (diff < 0.55) {
          layer.shieldCollected = true;
          this.hasShield = true;
          this.callbacks.onShieldPickup?.(layer.index);
          this.emitState();
        }
      }

      // 球从上方越过该层表面
      if (prevY >= surfaceY - 0.15 && this.ballY <= surfaceY) {
        const hitSlice = this.findSliceUnderBall(layer);

        // 1. 缺口：直接穿过该层，累积连击！
        if (!hitSlice) {
          if (!layer.passed) {
            this.handleLayerPassed(layer, false);
          }
          continue;
        }

        // 2. 终点台：闯关胜利！
        if (hitSlice.kind === 'finish') {
          this.ballY = surfaceY;
          this.ballVy = this.bounceVelocity * 0.9;
          this.squashFactor = 0.68;
          this.handleVictory();
          return;
        }

        // 3. 狂热无敌巨球 OR 连击 >= 3 的火球状态：直接砸碎整层！
        const isFireball = this.combo >= 3;
        const isFever = this.feverRemainingSec > 0;
        if (isFever || isFireball) {
          this.ballY = surfaceY;
          this.ballVy = isFever ? this.maxFallSpeed * 0.72 : this.bounceVelocity;
          this.squashFactor = 0.62;
          this.hitStopTimer = 0.028;
          this.handleLayerPassed(layer, true);
          if (!isFever) {
            this.combo = 0; // 普通火球砸碎一层后重置连击，狂热模式保持一路狂砸
          }
          this.emitState();
          return;
        }

        // 4. 危险色块判定
        if (hitSlice.kind === 'danger') {
          if (this.invulnerableTimer > 0) {
            // 复活无敌保护期：直接安全弹起
            this.ballY = surfaceY;
            this.ballVy = this.bounceVelocity;
            this.squashFactor = 0.68;
            this.callbacks.onBounce?.('safe', layer.index);
            return;
          }
          if (this.hasShield) {
            // 护盾抵挡一次致命伤害并碎掉当前层
            this.hasShield = false;
            this.invulnerableTimer = 1.0;
            this.ballY = surfaceY;
            this.ballVy = this.bounceVelocity * 1.1;
            this.squashFactor = 0.64;
            layer.passed = true;
            layer.shattered = true;
            this.callbacks.onBounce?.('shieldBreak', layer.index);
            this.callbacks.onLayerShatter?.(layer, true);
            this.emitState();
            return;
          }
          // 触发死亡（优先给复活机会，每局最多复活 2 次）
          this.ballY = surfaceY;
          this.ballVy = 0;
          this.combo = 0;
          if (this.revivesUsedThisRun < 2) {
            this.status = 'revive';
            this.callbacks.onRevivePrompt?.();
            this.emitState();
          } else {
            this.finishAsGameOver();
          }
          return;
        }

        // 5. 弹簧跳板：高跳并获得更佳下方视野
        if (hitSlice.kind === 'spring') {
          this.ballY = surfaceY;
          this.ballVy = this.springVelocity;
          this.squashFactor = 0.56;
          this.combo = 0;
          this.score += 15;
          this.callbacks.onBounce?.('spring', layer.index);
          this.emitState();
          return;
        }

        // 5.5 裂纹易碎冰板：第 1 次弹起并开裂预警，第 2 次直接爆碎穿层！
        if (hitSlice.kind === 'fragile') {
          hitSlice.crackCount = (hitSlice.crackCount ?? 0) + 1;
          if (hitSlice.crackCount >= 2) {
            this.ballY = surfaceY;
            this.ballVy = this.bounceVelocity * 0.45;
            this.squashFactor = 0.65;
            this.handleLayerPassed(layer, true);
            this.emitState();
            return;
          }
          this.ballY = surfaceY;
          this.ballVy = this.bounceVelocity;
          this.squashFactor = 0.7;
          this.combo = 0;
          this.callbacks.onBounce?.('fragileCrack', layer.index);
          this.emitState();
          return;
        }

        // 5.6 加速传送环：触发向下无敌冲刺穿透 3 层 + 狂热能量 +40%
        if (hitSlice.kind === 'boost') {
          this.ballY = surfaceY;
          this.ballVy = this.bounceVelocity * 0.4;
          this.squashFactor = 0.6;
          this.invulnerableTimer = Math.max(this.invulnerableTimer, 1.4);
          this.feverEnergy = Math.min(100, this.feverEnergy + 40);
          if (this.feverEnergy >= 100 && this.feverRemainingSec <= 0) {
            this.feverRemainingSec = 3.2;
            this.callbacks.onFeverStart?.();
          }
          for (let k = layer.index; k < Math.min(this.layers.length - 1, layer.index + 3); k++) {
            const targetL = this.layers[k];
            if (!targetL.shattered && targetL.slices[0]?.kind !== 'finish') {
              this.handleLayerPassed(targetL, true);
            }
          }
          this.callbacks.onBounce?.('boostRing', layer.index);
          this.emitState();
          return;
        }

        // 5.7 金币狂欢板：踩中直接爆碎穿层并爆发 +15 金币雨
        if (hitSlice.kind === 'coin') {
          this.ballY = surfaceY;
          this.ballVy = this.bounceVelocity * 0.5;
          this.squashFactor = 0.65;
          this.coinsEarnedThisRun += 15;
          this.handleLayerPassed(layer, true);
          this.callbacks.onBounce?.('coinFever', layer.index);
          this.emitState();
          return;
        }

        // 5.8 神秘宝箱板：普通弹跳仅提示需火球/破冰钻头砸开（火球/狂热状态下已在前面步骤 3 直接砸穿并爆大奖！）
        if (hitSlice.kind === 'treasure') {
          this.ballY = surfaceY;
          this.ballVy = this.bounceVelocity;
          this.squashFactor = 0.68;
          this.combo = 0;
          this.callbacks.onBounce?.('treasureLocked', layer.index);
          this.emitState();
          return;
        }

        // 6. 普通安全踏板：弹跳
        this.ballY = surfaceY;
        this.ballVy = this.bounceVelocity;
        this.squashFactor = 0.7;
        this.combo = 0;
        this.callbacks.onBounce?.('safe', layer.index);
        this.emitState();
        return;
      }
    }
  }

  private handleLayerPassed(layer: TowerLayer, smash: boolean): void {
    layer.passed = true;
    layer.shattered = true;
    this.currentLayerIndex = Math.max(this.currentLayerIndex, layer.index + 1);

    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const isFireball = this.combo >= 3;
    const isFever = this.feverRemainingSec > 0;
    const mult = isFever ? 4 : Math.min(5, this.combo);
    // 叠加：极限窄缝 3x、星际纪念塔永久加分、萌宠星级加分、局前冲榜 +30% Buff
    const corridorMult = layer.isNarrowCorridor ? 3 : 1;
    const activeSkinId = this.getActiveSkinId();
    const skin = getSkinById(activeSkinId);
    const starBonus = getSkinStarBonus(this.progression.getSkinStar(activeSkinId));
    const monumentBonus = 1 + getMonumentScoreBonusRate(this.progression.data.monumentLevel);
    const scoreBuffMult = this.activeBuffs.has('score30') ? 1.3 : 1;
    const layerScore = Math.round(
      (smash ? 25 : 10) * mult * corridorMult * monumentBonus * (1 + starBonus.scoreBonusRate) * scoreBuffMult
    );
    this.score += layerScore;

    // 累加局内金币与狂热能量（单层产出 1~2 金币，金币狂欢层额外 +12 币）
    const coinRate = 1 + (skin.passive.coinBonusRate ?? 0) + starBonus.coinBonusRate;
    const coinGain =
      Math.max(1, Math.round((smash ? 2 : 1) * coinRate)) + (layer.isCoinFeverLayer ? 12 : 0);
    this.coinsEarnedThisRun += coinGain;

    // 神秘宝箱层被火球或狂热/破冰钻头砸穿：直接爆 +80 金币 + 10 星辉碎片！
    if (smash && layer.isTreasureLayer) {
      this.coinsEarnedThisRun += 80;
      this.progression.data.starShards += 10;
      this.progression.save();
      this.callbacks.onTreasureOpen?.(80, 10);
    }

    // 擦边绝杀（Near Miss）：从红色危险区边缘 16° 内擦肩穿过缺口触发额外加分与微顿帧！
    if (!smash) {
      const ballA = this.getBallAngleOnLayer(layer);
      let isNearDanger = false;
      for (const s of layer.slices) {
        if (!s.isHazard) continue;
        const a0 = ((s.startAngle % TWO_PI) + TWO_PI) % TWO_PI;
        const a1 = ((s.startAngle + s.arcAngle) % TWO_PI + TWO_PI) % TWO_PI;
        const d0 = Math.min(Math.abs(ballA - a0), TWO_PI - Math.abs(ballA - a0));
        const d1 = Math.min(Math.abs(ballA - a1), TWO_PI - Math.abs(ballA - a1));
        if (d0 < 0.28 || d1 < 0.28) {
          isNearDanger = true;
          break;
        }
      }
      if (isNearDanger) {
        this.score += 50;
        this.hitStopTimer = Math.max(this.hitStopTimer, 0.045);
        this.callbacks.onNearMiss?.(50);
      }
    }

    if (smash && (isFireball || isFever)) {
      this.progression.recordDailyTask('fireball_2', 1);
    }
    this.progression.recordDailyTask('score_800', this.score, true);

    if (!isFever) {
      const feverBuffMult = this.activeBuffs.has('fever50') ? 1.5 : 1;
      const charge =
        (smash ? 12 : 7) *
        (layer.isNarrowCorridor ? 2 : 1) *
        (1 + (skin.passive.feverChargeBonus ?? 0) + starBonus.feverBonusRate) *
        feverBuffMult;
      this.feverEnergy = Math.min(100, this.feverEnergy + charge);
      if (this.feverEnergy >= 100) {
        this.feverRemainingSec = 3.2;
        this.callbacks.onFeverStart?.();
      }
    }

    if (layer.friendMarker) {
      this.callbacks.onFriendSurpassed?.(layer.friendMarker.name);
    }

    this.callbacks.onLayerShatter?.(layer, smash || isFireball || isFever);
    this.callbacks.onLayerPass?.(layer, this.combo, isFireball, isFever);
    this.emitState();
  }

  private handleVictory(): void {
    this.status = 'victory';
    this.consecutiveFailsOnLevel = 0;

    const baseCoins = 25 + Math.min(60, this.level * 3);
    const baseStardust = this.mode === 'daily' ? 35 : 14 + Math.min(20, Math.floor(this.level / 2));
    this.progression.incrementWinStreak();
    const streakBonus = 1 + this.progression.getWinStreakCoinBonusRate();
    this.coinsEarnedThisRun = Math.round((this.coinsEarnedThisRun + baseCoins) * streakBonus);
    this.stardustEarnedThisRun += baseStardust;

    this.progression.data.coins += this.coinsEarnedThisRun;
    this.progression.data.stardust += this.stardustEarnedThisRun;

    if (this.mode === 'level') {
      this.progression.data.currentLevel += 1;
      this.progression.syncLevelUnlocks();
    } else if (this.mode === 'daily') {
      this.progression.markDailyCompleted();
    }

    if (this.score > this.progression.data.bestEndlessScore) {
      this.progression.data.bestEndlessScore = this.score;
    }
    this.progression.recordDailyTask('play_2', 1);
    this.progression.save();

    const snap = this.getSnapshot();
    this.callbacks.onVictory?.(snap);
    this.emitState();
  }

  private finishAsGameOver(): void {
    this.status = 'gameover';
    this.progression.resetWinStreak();
    if (this.mode === 'level') {
      this.consecutiveFailsOnLevel += 1;
    }

    this.stardustEarnedThisRun += Math.max(4, Math.floor(this.currentLayerIndex / 3));
    this.progression.data.coins += this.coinsEarnedThisRun;
    this.progression.data.stardust += this.stardustEarnedThisRun;
    if (this.score > this.progression.data.bestEndlessScore) {
      this.progression.data.bestEndlessScore = this.score;
    }
    this.progression.recordDailyTask('play_2', 1);
    this.progression.save();

    const snap = this.getSnapshot();
    this.callbacks.onGameOver?.(snap);
    this.emitState();
  }

  /**
   * 计算小球相对于某一层圆盘的局部角度
   * 几何推导：ExtrudeGeometry.rotateX(+π/2) 将局部 (cos θ, sin θ) 映射至 XZ 平面 (cos θ, 0, sin θ)；
   * 绕 Y 轴旋转 α = towerRotation + spinOffset 后，世界极角为 θ - α。
   * 小球固定在世界 +Z 方向（世界极角 π/2），故局部角度 θ = π/2 + α。
   */
  private getBallAngleOnLayer(layer: TowerLayer): number {
    const worldBallAngle = Math.PI / 2;
    let local = (worldBallAngle + this.towerRotation + layer.spinOffset) % TWO_PI;
    if (local < 0) local += TWO_PI;
    return local;
  }

  private findSliceUnderBall(layer: TowerLayer): PlatformSlice | null {
    const angle = this.getBallAngleOnLayer(layer);
    // 先检测安全/终点/弹簧（边缘容错优先保护玩家）
    let dangerCandidate: PlatformSlice | null = null;
    for (const s of layer.slices) {
      const end = s.startAngle + s.arcAngle;
      const inSlice =
        (angle >= s.startAngle && angle <= end) ||
        (end > TWO_PI && angle + TWO_PI <= end);
      if (!inSlice) continue;
      if (s.kind === 'danger') {
        // 边缘 5% 容错：若极度贴近危险块边缘，不立即判死
        const distFromStart = Math.min(Math.abs(angle - s.startAngle), Math.abs(angle + TWO_PI - s.startAngle));
        const distFromEnd = Math.min(Math.abs(end - angle), Math.abs(end - (angle + TWO_PI)));
        if (distFromStart > EDGE_FORGIVENESS && distFromEnd > EDGE_FORGIVENESS) {
          dangerCandidate = s;
        }
      } else {
        return s;
      }
    }
    return dangerCandidate;
  }

  private shortestAngleDiff(a: number, b: number): number {
    let diff = (a - b + Math.PI) % TWO_PI - Math.PI;
    if (diff < -Math.PI) diff += TWO_PI;
    return diff;
  }

  public getSnapshot(): GameSnapshot {
    const total = this.layers.length;
    const remaining =
      this.mode === 'endless'
        ? 999
        : Math.max(0, total - 1 - this.currentLayerIndex);
    const chapter = getChapterInfo(this.level);
    return {
      mode: this.mode,
      status: this.status,
      level: this.level,
      score: this.score,
      bestScore: Math.max(this.score, this.progression.data.bestEndlessScore),
      totalLayers: total,
      remainingLayers: remaining,
      combo: this.combo,
      maxCombo: this.maxCombo,
      isFireball: this.combo >= 3,
      feverEnergy: this.feverEnergy,
      isFeverActive: this.feverRemainingSec > 0,
      feverRemainingSec: this.feverRemainingSec,
      freezeRemainingSec: this.freezeRemainingSec,
      hasShield: this.hasShield,
      chapterTitle: chapter.title,
      isBossLevel: chapter.isBossLevel,
      revivesUsedThisRun: this.revivesUsedThisRun,
      consecutiveFailsOnLevel: this.consecutiveFailsOnLevel,
      coinsEarnedThisRun: this.coinsEarnedThisRun,
      stardustEarnedThisRun: this.stardustEarnedThisRun,
      trialThemeId: this.trialThemeId,
      trialSkinId: this.trialSkinId
    };
  }

  private emitState(): void {
    this.callbacks.onStateChange?.(this.getSnapshot());
  }

  public getLayerSpacing(): number {
    return LAYER_SPACING;
  }
}
