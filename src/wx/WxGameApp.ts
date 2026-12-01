import { getSkinById, getThemeById, SIGN_IN_REWARDS, SKINS, THEMES } from '../core/catalog';
import {
  ECONOMY,
  getMonumentScoreBonusRate,
  getSkinCoinCost,
  getSkinStarUpgradeCost,
  getThemeCoinCost,
  PRE_RUN_BUFFS,
  TRAIL_EFFECTS
} from '../core/economy';
import { HelixGameEngine } from '../core/gameEngine';
import { getChapterInfo } from '../core/levelGenerator';
import { ProgressionManager } from '../core/progression';
import { ActiveItemType, GameMode, PlatformSlice, PreRunBuffType, TowerLayer } from '../core/types';
import { ENABLE_ADS } from '../platform/createPlatformAdapter';
import { WechatAdapter } from '../platform/WechatAdapter';
import { EFFECT_TOKENS } from '../theme/effects';
import { DerivedThemeTokens, deriveThemeTokens } from '../theme/theme.config';
import {
  BUTTON_SEMANTIC_TOKENS,
  FACE_PALETTE,
  ICON_TOKENS,
  RARITY_TOKENS,
  SURFACE_TOKENS,
  VISUAL_CONSTANTS
} from '../theme/tokens';
import { WxSoundFX } from './WxSoundFX';

/** 微信小游戏原生全局 API 轻量声明 */
declare const wx: {
  createCanvas(): HTMLCanvasElement;
  createImage(): HTMLImageElement;
  getSystemInfoSync(): { windowWidth: number; windowHeight: number; pixelRatio: number };
  getMenuButtonBoundingClientRect?(): { left: number; top: number; right: number; bottom: number; width: number; height: number };
  onTouchStart(cb: (e: { touches: Array<{ clientX: number; clientY: number }> }) => void): void;
  onTouchMove(cb: (e: { touches: Array<{ clientX: number; clientY: number }> }) => void): void;
  onTouchEnd(cb: () => void): void;
  onMemoryWarning?(cb: (res: { level: number }) => void): void;
  triggerGC?(): void;
};

interface HitButton {
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface ShatterShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  vAngle: number;
  color: string;
  life: number;
  maxLife: number;
}

interface PawSplatter {
  layerIndex: number;
  localAngle: number;
  color: string;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  vAngle: number;
  color: string;
  life: number;
}

type WxModal = null | 'themes' | 'skins' | 'trails' | 'blindbox' | 'tasks' | 'signin' | 'wheel' | 'monument' | 'rank';

const TWO_PI = Math.PI * 2;
const HEALTH_NOTICE =
  '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。';

/**
 * 微信小游戏原生 60FPS 引擎（零 DOM 依赖、首包 < 300KB、100% 复用 src/core 与 Theme Guard）
 */
export class WxGameApp {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width: number;
  private height: number;
  private dpr: number;

  private platform: WechatAdapter;
  private progression: ProgressionManager;
  private engine: HelixGameEngine;
  private sound: WxSoundFX;
  private derived: DerivedThemeTokens;

  private activeModal: WxModal = null;
  private skinPage: 0 | 1 = 0;
  private rankTab: 'friends' | 'group' = 'friends';
  private selectedBuffs: Set<PreRunBuffType> = new Set();
  private lastBlindBoxSummary = '单抽 300 币 · 十连 2700 币保底 SR/SSR';
  private hitButtons: HitButton[] = [];
  private particles: BurstParticle[] = [];
  private shards: ShatterShard[] = [];
  private pawSplatters: PawSplatter[] = [];
  private confetti: ConfettiPiece[] = [];
  private bannerText = '';
  private bannerColor: string = EFFECT_TOKENS.smashBurst;
  private bannerLife = 0;
  private victoryCelebrateTimer = 0;
  private landingGlowLife = 0;
  private toastText = '';
  private toastTimer = 0;
  private cameraY = 2.0;
  private clock = 0;
  private shakeTime = 0;

  private catSpriteImg: HTMLImageElement | null = null;
  private catSpriteLoaded = false;
  private userAvatarImg: HTMLImageElement | null = null;
  private cachedBgGrad: CanvasGradient | null = null;
  private cachedPillarGrad: CanvasGradient | null = null;
  private cachedGradKey = '';

  private isDragging = false;
  private touchStartX = 0;
  private touchStartY = 0;
  private lastTouchX = 0;
  private movedDistance = 0;

  constructor(platform: WechatAdapter) {
    this.platform = platform;
    const sys = wx.getSystemInfoSync();
    this.width = sys.windowWidth;
    this.height = sys.windowHeight;
    this.dpr = Math.min(sys.pixelRatio || 2, 2);

    this.canvas = wx.createCanvas();
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化微信 2D Canvas 上下文');
    this.ctx = ctx;

    this.progression = new ProgressionManager(this.platform);
    this.sound = new WxSoundFX();
    this.sound.enabled = this.progression.data.settings.soundEnabled;
    this.derived = deriveThemeTokens(this.progression.data.selectedThemeId);

    // 监听微信系统内存警告：立即清空临时粒子池并主动触发 GC，避免被系统回收
    wx.onMemoryWarning?.(() => {
      this.particles.length = 0;
      this.shards.length = 0;
      this.confetti.length = 0;
      this.pawSplatters.length = 0;
      this.cachedBgGrad = null;
      this.cachedPillarGrad = null;
      this.cachedGradKey = '';
      wx.triggerGC?.();
    });

    this.engine = new HelixGameEngine(this.progression, {
      onBounce: (kind, layerIndex) => {
        this.landingGlowLife = 0.28;
        if (kind === 'spring') {
          this.sound.play('spring');
          this.vibrate('medium');
          this.spawnBurst(this.width / 2, this.worldYToScreenY(this.engine.ballY - 0.3), EFFECT_TOKENS.springBase, 8);
        } else if (kind === 'fragileCrack') {
          this.sound.play('bounce');
          this.vibrate('light');
          this.showToast('裂纹冰板已开裂，再踩一次直接碎裂穿层');
        } else if (kind === 'shieldBreak') {
          this.sound.play('smash');
          this.vibrate('heavy');
          this.shakeTime = 0.16;
          this.showToast('护盾生效，成功抵挡一次致命撞击');
        } else if (kind === 'boostRing') {
          this.sound.play('powerup');
          this.vibrate('heavy');
          this.shakeTime = 0.14;
          this.spawnBurst(this.width / 2, this.worldYToScreenY(this.engine.ballY - 0.3), EFFECT_TOKENS.boostBase, 14);
          this.showToast('加速传送环！无敌冲穿 3 层 + 狂热 +40%');
        } else if (kind === 'coinFever') {
          this.sound.play('victory');
          this.vibrate('medium');
          this.spawnBurst(this.width / 2, this.worldYToScreenY(this.engine.ballY - 0.3), EFFECT_TOKENS.coinBase, 14);
          this.showBanner('金币狂欢 +15币!', EFFECT_TOKENS.coinBase);
        } else if (kind === 'treasureLocked') {
          this.sound.play('bounce');
          this.addPawSplatter(layerIndex);
          this.showToast('神秘宝箱！需火球 3 连穿或破冰钻头砸开');
        } else {
          this.sound.play('bounce');
          this.addPawSplatter(layerIndex);
          this.spawnBurst(this.width / 2, this.worldYToScreenY(this.engine.ballY - 0.3), this.getTrailBurstColor(), 5);
        }
      },
      onLayerPass: (_layer, combo, isFireball, isFever) => {
        this.sound.playPassCombo(combo);
        this.vibrate(isFever || isFireball ? 'medium' : 'light');
        if (combo >= 8) {
          this.showBanner(`x${combo} 封神连穿!`, EFFECT_TOKENS.feverHalo);
        } else if (combo >= 5) {
          this.showBanner(`x${combo} 绝杀连击!`, EFFECT_TOKENS.fireballHalo);
        } else if (combo === 3) {
          this.showBanner('x3 火球破板!', EFFECT_TOKENS.smashBurst);
        }
      },
      onLayerShatter: (layer, smash) => {
        if (smash) this.sound.play('smash');
        const sy = this.worldYToScreenY(layer.y);
        this.spawnShatterShards(sy, smash);
        this.spawnBurst(
          this.width / 2,
          sy,
          smash ? EFFECT_TOKENS.smashBurst : this.getTrailBurstColor(),
          smash ? 14 : 8
        );
        if (smash) this.shakeTime = 0.14;
      },
      onNearMiss: (bonusScore) => {
        this.showBanner(`惊险擦边 +${bonusScore}!`, EFFECT_TOKENS.boostBase);
        this.vibrate('light');
      },
      onTreasureOpen: (coins, shards) => {
        this.sound.play('victory');
        this.vibrate('heavy');
        this.shakeTime = 0.16;
        this.spawnBurst(this.width / 2, this.height * 0.4, EFFECT_TOKENS.awakenHalo, 18);
        this.showBanner(`宝箱开启 +${coins}币 +${shards}碎片!`, EFFECT_TOKENS.awakenHalo);
      },
      onShieldPickup: () => {
        this.sound.play('powerup');
        this.vibrate('medium');
        this.showToast('获得能量护盾，可抵挡一次危险撞击');
      },
      onFeverStart: () => {
        this.sound.play('powerup');
        this.vibrate('heavy');
        this.showToast('狂热巨球启动，3.2秒无敌碾碎前方楼层');
      },
      onRevivePrompt: () => {
        this.sound.play('fail');
        this.vibrate('heavy');
      },
      onVictory: (snap) => {
        this.sound.play('victory');
        this.victoryCelebrateTimer = 1.1;
        this.spawnVictoryConfetti();
        this.showBanner('完美通关!', EFFECT_TOKENS.finishBase);
        this.platform.submitScoreToLeaderboard(snap.score, this.progression.data.currentLevel);
      },
      onGameOver: (snap) => {
        this.sound.play('fail');
        this.platform.submitScoreToLeaderboard(snap.score, this.progression.data.currentLevel);
      },
      onFriendSurpassed: (name) => {
        this.spawnBurst(this.width / 2, this.height * 0.34, EFFECT_TOKENS.awakenHalo, 14);
        this.showToast(`太强了！已超越好友 ${name}`);
      }
    });

    this.loadAssets();
    this.engine.startRun({ mode: 'level' });
    this.engine.setMenuMode();
    this.cameraY = this.engine.ballY + 2.2;
    this.bindTouchEvents();
    this.syncAuthButton();
    this.startLoop();
  }

  private loadAssets(): void {
    const img = wx.createImage();
    img.src = 'assets/skin_pet_cat.png';
    img.onload = () => {
      this.catSpriteImg = img;
      this.catSpriteLoaded = true;
    };

    const profile = this.platform.getUserProfile();
    if (profile && profile.avatarUrl) {
      this.loadUserAvatar(profile.avatarUrl);
    }
  }

  private loadUserAvatar(url: string): void {
    const img = wx.createImage();
    img.src = url;
    img.onload = () => {
      this.userAvatarImg = img;
    };
  }

  private vibrate(type: 'light' | 'medium' | 'heavy'): void {
    if (this.progression.data.settings.vibrateEnabled) {
      this.platform.vibrateShort(type);
    }
  }

  private showToast(msg: string): void {
    this.toastText = msg;
    this.toastTimer = 2.2;
  }

  private syncAuthButton(): void {
    const isMenu = this.engine.getStatus() === 'menu' && !this.activeModal;
    if (!isMenu || this.platform.getUserProfile()) {
      this.platform.destroyUserInfoButton();
      return;
    }
    // 在主界面顶部“点击同步微信头像昵称”徽章位置铺设透明合规授权按钮
    const w = 168;
    const h = 34;
    this.platform.mountUserInfoButton(
      { left: (this.width - w) / 2, top: 96, width: w, height: h },
      (profile) => {
        this.loadUserAvatar(profile.avatarUrl);
        this.showToast(`欢迎回来，${profile.nickName}`);
      }
    );
  }

  private bindTouchEvents(): void {
    wx.onTouchStart((e) => {
      if (!e.touches || e.touches.length === 0) return;
      const t = e.touches[0];
      this.isDragging = true;
      this.touchStartX = t.clientX;
      this.touchStartY = t.clientY;
      this.lastTouchX = t.clientX;
      this.movedDistance = 0;
    });

    wx.onTouchMove((e) => {
      if (!this.isDragging || !e.touches || e.touches.length === 0) return;
      const t = e.touches[0];
      const dx = t.clientX - this.lastTouchX;
      this.lastTouchX = t.clientX;
      this.movedDistance += Math.abs(dx) + Math.abs(t.clientY - this.touchStartY) * 0.1;

      if (this.engine.getStatus() === 'playing' && !this.activeModal) {
        this.engine.rotateTower(dx * 0.012);
      }
    });

    wx.onTouchEnd(() => {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (this.movedDistance < 14) {
        this.handleTap(this.touchStartX, this.touchStartY);
      }
    });
  }

  private handleTap(x: number, y: number): void {
    for (let i = this.hitButtons.length - 1; i >= 0; i--) {
      const b = this.hitButtons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        b.onClick();
        this.syncAuthButton();
        return;
      }
    }
  }

  private getTrailBurstColor(): string {
    const t = this.progression.data.selectedTrailId;
    if (t === 'sakura') return EFFECT_TOKENS.trailSakura;
    if (t === 'rainbow') return EFFECT_TOKENS.trailRainbow;
    if (t === 'thunder') return EFFECT_TOKENS.trailThunder;
    return this.derived.fxAccent;
  }

  private startRun(mode: GameMode): void {
    const buffList = Array.from(this.selectedBuffs);
    if (buffList.length > 0) {
      const paid = this.progression.purchasePreRunBuffs(buffList);
      if (!paid.ok) {
        this.showToast(paid.message);
        return;
      }
      if (paid.message) this.showToast(paid.message);
      this.selectedBuffs.clear();
    }
    this.activeModal = null;
    this.pawSplatters.length = 0;
    this.shards.length = 0;
    this.confetti.length = 0;
    this.victoryCelebrateTimer = 0;
    this.derived = deriveThemeTokens(this.progression.data.selectedThemeId);
    this.engine.startRun({ mode, preRunBuffs: buffList });
    this.cameraY = this.engine.ballY + 2.2;
    this.syncAuthButton();
  }

  private startLoop(): void {
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      this.update(dt);
      this.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.clock += dt;
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) this.toastText = '';
    }
    if (this.landingGlowLife > 0) {
      this.landingGlowLife = Math.max(0, this.landingGlowLife - dt);
    }
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }
    if (this.bannerLife > 0) {
      this.bannerLife = Math.max(0, this.bannerLife - dt);
    }
    if (this.victoryCelebrateTimer > 0) {
      this.victoryCelebrateTimer = Math.max(0, this.victoryCelebrateTimer - dt);
    }

    if (this.engine.getStatus() === 'menu') {
      this.engine.towerRotation = (this.engine.towerRotation + 0.32 * dt) % TWO_PI;
      this.cameraY = 2.6;
    } else if (!this.activeModal) {
      this.engine.update(dt);
      const targetCam = this.engine.ballY + 2.4;
      if (targetCam < this.cameraY || targetCam > this.cameraY + 3.5) {
        this.cameraY += (targetCam - this.cameraY) * Math.min(1, dt * 7);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.life -= dt;
      sh.vy += 680 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.angle += sh.vAngle * dt;
      if (sh.life <= 0) this.shards.splice(i, 1);
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.life -= dt;
      c.vy += 260 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.angle += c.vAngle * dt;
      if (c.life <= 0) this.confetti.splice(i, 1);
    }
  }

  private showBanner(text: string, color: string): void {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerLife = 0.85;
  }

  private addPawSplatter(layerIndex: number): void {
    const layer = this.engine.layers[layerIndex];
    if (!layer) return;
    const localAngle = ((Math.PI * 0.5 + this.engine.towerRotation + layer.spinOffset) % TWO_PI + TWO_PI) % TWO_PI;
    const sameLayer = this.pawSplatters.filter((p) => p.layerIndex === layerIndex);
    if (sameLayer.length >= 4) {
      const idx = this.pawSplatters.findIndex((p) => p.layerIndex === layerIndex);
      if (idx >= 0) this.pawSplatters.splice(idx, 1);
    }
    if (this.pawSplatters.length >= 32) {
      this.pawSplatters.shift();
    }
    this.pawSplatters.push({ layerIndex, localAngle, color: this.getTrailBurstColor() });
  }

  private spawnShatterShards(screenY: number, smash: boolean): void {
    const MAX_SHARDS = 48;
    const count = smash ? 6 : 4;
    const cx = this.width / 2;
    for (let i = 0; i < count; i++) {
      if (this.shards.length >= MAX_SHARDS) this.shards.shift();
      const side = i % 2 === 0 ? -1 : 1;
      const spread = 0.35 + Math.random() * 0.9;
      this.shards.push({
        x: cx + side * (45 + Math.random() * 55),
        y: screenY + (Math.random() - 0.5) * 14,
        vx: side * (120 + Math.random() * 190) * spread,
        vy: -(80 + Math.random() * 140),
        w: 22 + Math.random() * 18,
        h: 10 + Math.random() * 8,
        angle: Math.random() * TWO_PI,
        vAngle: side * (4 + Math.random() * 6),
        color: smash ? EFFECT_TOKENS.smashBurst : this.derived.diskAlbedo,
        life: 0.55,
        maxLife: 0.55
      });
    }
  }

  private spawnVictoryConfetti(): void {
    const palette = [
      EFFECT_TOKENS.awakenHalo,
      EFFECT_TOKENS.boostBase,
      EFFECT_TOKENS.trailSakura,
      EFFECT_TOKENS.finishBase,
      EFFECT_TOKENS.fireballHalo
    ];
    for (let i = 0; i < 42; i++) {
      this.confetti.push({
        x: Math.random() * this.width,
        y: -10 - Math.random() * 120,
        vx: (Math.random() - 0.5) * 120,
        vy: 90 + Math.random() * 180,
        w: 7 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        angle: Math.random() * TWO_PI,
        vAngle: (Math.random() - 0.5) * 10,
        color: palette[i % palette.length],
        life: 1.5
      });
    }
  }

  private worldYToScreenY(worldY: number): number {
    const pxPerUnit = this.height * 0.088;
    return this.height * 0.28 + (this.cameraY - worldY) * pxPerUnit;
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    const MAX_PARTICLES = 80;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      const a = Math.random() * TWO_PI;
      const spd = 70 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 90,
        size: 3 + Math.random() * 4,
        color,
        life: 0.42,
        maxLife: 0.42
      });
    }
  }

  private ensureThemeGradients(ctx: CanvasRenderingContext2D): void {
    const key = `${this.derived.bgTop}|${this.derived.bgBottom}|${this.derived.pillarAlbedo}|${this.derived.diskAlbedo}|${this.width}x${this.height}`;
    if (this.cachedGradKey === key && this.cachedBgGrad && this.cachedPillarGrad) return;

    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, this.derived.bgTop);
    bgGrad.addColorStop(1, this.derived.bgBottom);
    this.cachedBgGrad = bgGrad;

    const cx = this.width / 2;
    const innerRx = Math.min(44, this.width * 0.115);
    const pGrad = ctx.createLinearGradient(cx - innerRx, 0, cx + innerRx, 0);
    pGrad.addColorStop(0, this.derived.bgBottom);
    pGrad.addColorStop(0.55, this.derived.pillarAlbedo);
    pGrad.addColorStop(0.84, this.derived.diskAlbedo);
    pGrad.addColorStop(1, this.derived.pillarAlbedo);
    this.cachedPillarGrad = pGrad;
    this.cachedGradKey = key;
  }

  private render(): void {
    const ctx = this.ctx;
    this.hitButtons = [];
    this.ensureThemeGradients(ctx);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 镜头微震动
    if (this.shakeTime > 0) {
      ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }

    // 1. L1 冷调远景背景（复用缓存渐变，零每帧对象分配）
    ctx.fillStyle = this.cachedBgGrad ?? this.derived.bgTop;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. 绘制 3D 透视螺旋塔（先远后近深度排序）
    this.renderTower3D(ctx);

    // 3. 绘制粒子特效、扇区物理飞片与通关彩带雨
    for (const sh of this.shards) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sh.life / sh.maxLife);
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.angle);
      ctx.fillStyle = sh.color;
      ctx.fillRect(-sh.w / 2, -sh.h / 2, sh.w, sh.h);
      ctx.restore();
    }

    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    for (const c of this.confetti) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, c.life);
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }

    // 居中弹性连击 / 擦边绝杀 / 宝箱开启大字浮窗
    if (this.bannerLife > 0 && this.bannerText) {
      const p = 1 - this.bannerLife / 0.85;
      const scale = p < 0.2 ? 0.7 + (p / 0.2) * 0.45 : 1.15 - (p - 0.2) * 0.2;
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerLife * 2.2);
      ctx.translate(this.width / 2, this.height * 0.29 - p * 26);
      ctx.scale(scale, scale);
      ctx.textAlign = 'center';
      ctx.font = `bold 24px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.strokeStyle = SURFACE_TOKENS.bgVoid;
      ctx.lineWidth = 4;
      ctx.strokeText(this.bannerText, 0, 0);
      ctx.fillStyle = this.bannerColor;
      ctx.fillText(this.bannerText, 0, 0);
      ctx.restore();
    }

    // 4. 绘制顶栏 & 对应状态 UI
    const snap = this.engine.getSnapshot();
    this.renderTopBar(ctx);

    if (snap.status === 'playing') {
      this.renderPlayingHud(ctx);
    } else if (snap.status === 'menu') {
      this.renderMainMenu(ctx);
    } else if (snap.status === 'paused') {
      this.renderPauseModal(ctx);
    } else if (snap.status === 'revive') {
      this.renderReviveModal(ctx);
    } else if ((snap.status === 'victory' && this.victoryCelebrateTimer <= 0) || snap.status === 'gameover') {
      this.renderResultModal(ctx);
    }

    if (this.activeModal) {
      this.renderActiveModal(ctx);
    }

    if (this.toastText) {
      this.renderToast(ctx, this.toastText);
    }

    ctx.restore();
  }

  private renderTower3D(ctx: CanvasRenderingContext2D): void {
    const cx = this.width / 2;
    const innerRx = Math.min(44, this.width * 0.115);
    const innerRy = innerRx * 0.34;
    const outerRx = Math.min(144, this.width * 0.37);
    const outerRy = outerRx * 0.34;
    const thickness = 20;

    // 筛选屏幕可见楼层（从下往上绘制实现严丝合缝的 3D 遮挡关系）
    const visibleLayers: TowerLayer[] = [];
    for (const layer of this.engine.layers) {
      if (layer.shattered) continue;
      const sy = this.worldYToScreenY(layer.y);
      if (sy > -100 && sy < this.height + 120) {
        visibleLayers.push(layer);
      }
    }
    visibleLayers.reverse();

    // 1. 先绘制最底部的连续中心立柱（复用缓存渐变，零每帧对象分配）
    const drawPillarSegment = (topY: number, bottomY: number) => {
      if (bottomY <= topY) return;
      ctx.fillStyle = this.cachedPillarGrad ?? this.derived.pillarAlbedo;
      ctx.fillRect(cx - innerRx, topY, innerRx * 2, bottomY - topY);
    };

    // 先画整根贯通立柱底座
    drawPillarSegment(0, this.height);

    const ballScreenY = this.worldYToScreenY(this.engine.ballY);
    const ballFrontOffsetY = (innerRy + outerRy) * 0.56;
    let nearestSurfaceY: number | null = null;

    for (const layer of visibleLayers) {
      const sy = this.worldYToScreenY(layer.y);

      // 2. 第一步：只画本层位于柱子【后半圈 (π ~ 2π)】的圆环扇区
      this.drawLayerHalf(ctx, layer, cx, sy, innerRx, innerRy, outerRx, outerRy, thickness, 'back');

      // 3. 第二步：用立柱覆盖后半圈内侧，形成“立柱从圆盘中央真实穿出”的严密立体遮挡
      drawPillarSegment(0, sy + innerRy * 0.15);

      // 4. 第三步：画本层位于柱子【前半圈 (0 ~ π)】的真实外弧侧面厚度 + 剖面厚度 + 圆环顶面
      this.drawLayerHalf(ctx, layer, cx, sy, innerRx, innerRy, outerRx, outerRy, thickness, 'front');

      // 记录小球正下方最近楼层的表面 Y（循环是从下往上，因此最后一次满足 >= 即为正下方最近层）
      if (sy >= ballScreenY - 12) {
        nearestSurfaceY = sy + ballFrontOffsetY;
      }
    }

    // 5. 全部楼层与立柱画完后，最后在最前景（+Z 朝向镜头）绘制接触阴影、落点柔光与萌宠本体，绝不被立柱遮挡！
    if (nearestSurfaceY !== null) {
      this.drawContactShadowAndGlow(ctx, cx, nearestSurfaceY, ballScreenY + ballFrontOffsetY);
    }
    this.drawCharacter(ctx, cx, ballScreenY + ballFrontOffsetY);
  }

  /** 将任意角度区间裁剪至 [minA, maxA]（支持跨 2π 环绕，杜绝背面/正面混淆脱模） */
  private clipArcRanges(start: number, end: number, minA: number, maxA: number): Array<[number, number]> {
    const res: Array<[number, number]> = [];
    // 归一化起点到 [0, 2π)
    let s = ((start % TWO_PI) + TWO_PI) % TWO_PI;
    const len = Math.min(TWO_PI, Math.max(0, end - start));
    const e = s + len;

    const segments: Array<[number, number]> = e <= TWO_PI ? [[s, e]] : [[s, TWO_PI], [0, e - TWO_PI]];
    for (const [a, b] of segments) {
      const cs = Math.max(a, minA);
      const ce = Math.min(b, maxA);
      if (ce - cs > 0.005) {
        res.push([cs, ce]);
      }
    }
    return res;
  }

  /** 判断指定屏幕角度的相邻一侧是否紧贴另一块实心扇区（内部拼接缝绝不画径向切面） */
  private hasAdjacentSlice(layer: TowerLayer, rot: number, screenAngle: number, dir: -1 | 1): boolean {
    const probe = (((screenAngle + dir * 0.025) % TWO_PI) + TWO_PI) % TWO_PI;
    for (const s of layer.slices) {
      const a0 = (((s.startAngle - rot) % TWO_PI) + TWO_PI) % TWO_PI;
      const len = s.arcAngle;
      const delta = ((probe - a0) % TWO_PI + TWO_PI) % TWO_PI;
      if (delta <= len + 0.005) {
        return true;
      }
    }
    return false;
  }

  private drawLayerHalf(
    ctx: CanvasRenderingContext2D,
    layer: TowerLayer,
    cx: number,
    cy: number,
    innerRx: number,
    innerRy: number,
    outerRx: number,
    outerRy: number,
    thickness: number,
    half: 'back' | 'front'
  ): void {
    const rot = this.engine.towerRotation + layer.spinOffset;
    const minA = half === 'front' ? 0 : Math.PI;
    const maxA = half === 'front' ? Math.PI : TWO_PI;

    interface ClippedArc {
      slice: PlatformSlice;
      cs: number;
      ce: number;
      topColor: string;
      sideColor: string;
      cutColor: string;
    }

    const arcs: ClippedArc[] = [];
    for (const slice of layer.slices) {
      const aStart = slice.startAngle - rot;
      const aEnd = slice.startAngle + slice.arcAngle - rot;
      const clipped = this.clipArcRanges(aStart, aEnd, minA, maxA);
      if (clipped.length === 0) continue;

      const topColor = this.getSliceTopColor(slice);
      const sideColor = slice.isHazard ? EFFECT_TOKENS.hazardEmissive : this.derived.bgBottom;
      const cutColor = slice.isHazard ? EFFECT_TOKENS.hazardEmissive : this.derived.bgTop;
      for (const [cs, ce] of clipped) {
        arcs.push({ slice, cs, ce, topColor, sideColor, cutColor });
      }
    }

    if (arcs.length === 0) return;

    // 严格三阶段分层绘制：先画可见缺口径向切面 -> 再画外弧侧面厚度 -> 最后统一画顶面与微光边，彻底杜绝任何穿模与盖顶
    if (half === 'front') {
      // Pass 1：仅在真正缺口边缘且法线朝向镜头（+Y）时绘制径向切面壁
      // - 起点切面 cs：法线 y 分量为 -cos(cs) > 0 => cs ∈ (π/2, π)
      // - 终点切面 ce：法线 y 分量为 +cos(ce) > 0 => ce ∈ (0, π/2)
      const cutWalls: Array<{ angle: number; color: string; depth: number }> = [];
      for (const item of arcs) {
        if (
          item.cs > Math.PI * 0.5 + 0.015 &&
          item.cs < Math.PI - 0.02 &&
          !this.hasAdjacentSlice(layer, rot, item.cs, -1)
        ) {
          cutWalls.push({ angle: item.cs, color: item.cutColor, depth: Math.sin(item.cs) });
        }
        if (
          item.ce > 0.02 &&
          item.ce < Math.PI * 0.5 - 0.015 &&
          !this.hasAdjacentSlice(layer, rot, item.ce, 1)
        ) {
          cutWalls.push({ angle: item.ce, color: item.cutColor, depth: Math.sin(item.ce) });
        }
      }
      cutWalls.sort((a, b) => a.depth - b.depth);
      for (const w of cutWalls) {
        this.drawRadialCutWall(ctx, cx, cy, innerRx, innerRy, outerRx, outerRy, thickness, w.angle, w.color);
      }

      // Pass 2：按深度从远到近（sin 从小到大）绘制前半圈外弧侧面厚度
      const sortedFront = [...arcs].sort(
        (a, b) => Math.sin((a.cs + a.ce) * 0.5) - Math.sin((b.cs + b.ce) * 0.5)
      );
      for (const item of sortedFront) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, outerRx, outerRy, 0, item.cs, item.ce);
        ctx.lineTo(cx + Math.cos(item.ce) * outerRx, cy + Math.sin(item.ce) * outerRy + thickness);
        ctx.ellipse(cx, cy + thickness, outerRx, outerRy, 0, item.ce, item.cs, true);
        ctx.closePath();
        ctx.fillStyle = item.sideColor;
        ctx.fill();
      }
    }

    // Pass 3：统一绘制所有扇区的真实圆环顶面与外缘微光倒角边（绝不被任何侧壁遮挡）
    for (const item of arcs) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, outerRx, outerRy, 0, item.cs, item.ce);
      ctx.ellipse(cx, cy, innerRx, innerRy, 0, item.ce, item.cs, true);
      ctx.closePath();
      ctx.fillStyle = item.topColor;
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(cx, cy, outerRx, outerRy, 0, item.cs, item.ce);
      ctx.strokeStyle = item.slice.isHazard ? EFFECT_TOKENS.hazardStripe : this.derived.fxAccent;
      ctx.lineWidth = item.slice.isHazard ? 1.5 : 1.2;
      ctx.globalAlpha = item.slice.isHazard ? 0.65 : 0.55;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Pass 4（前半圈顶面）：绘制随圆盘旋转的萌宠猫爪肉垫留痕（Paw Splatter）
    if (half === 'front' && this.pawSplatters.length > 0) {
      const midRx = (innerRx + outerRx) * 0.52;
      const midRy = (innerRy + outerRy) * 0.52;
      for (const sp of this.pawSplatters) {
        if (sp.layerIndex !== layer.index) continue;
        const a = (((sp.localAngle - rot) % TWO_PI) + TWO_PI) % TWO_PI;
        if (a <= 0.08 || a >= Math.PI - 0.08) continue;
        const px = cx + Math.cos(a) * midRx;
        const py = cy + Math.sin(a) * midRy;
        ctx.save();
        ctx.globalAlpha = 0.52;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.ellipse(px, py + 2, 7, 3.6, 0, 0, TWO_PI);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(px - 6, py - 2.5, 2.4, 1.5, 0, 0, TWO_PI);
        ctx.ellipse(px, py - 4, 2.6, 1.6, 0, 0, TWO_PI);
        ctx.ellipse(px + 6, py - 2.5, 2.4, 1.5, 0, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  /** 绘制缺口两端的径向剖面侧壁 */
  private drawRadialCutWall(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    innerRx: number,
    innerRy: number,
    outerRx: number,
    outerRy: number,
    thickness: number,
    angle: number,
    color: string
  ): void {
    const ix = cx + Math.cos(angle) * innerRx;
    const iy = cy + Math.sin(angle) * innerRy;
    const ox = cx + Math.cos(angle) * outerRx;
    const oy = cy + Math.sin(angle) * outerRy;
    ctx.beginPath();
    ctx.moveTo(ix, iy);
    ctx.lineTo(ox, oy);
    ctx.lineTo(ox, oy + thickness);
    ctx.lineTo(ix, iy + thickness);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  private getSliceTopColor(slice: PlatformSlice): string {
    if (slice.isHazard) return EFFECT_TOKENS.hazardBase;
    if (slice.kind === 'spring') return EFFECT_TOKENS.springBase;
    if (slice.kind === 'fragile') return EFFECT_TOKENS.fragileBase;
    if (slice.kind === 'coin') return EFFECT_TOKENS.coinBase;
    if (slice.kind === 'boost') return EFFECT_TOKENS.boostBase;
    if (slice.kind === 'treasure') return EFFECT_TOKENS.treasureBase;
    if (slice.kind === 'finish') return EFFECT_TOKENS.finishBase;
    return this.derived.diskAlbedo;
  }

  private drawContactShadowAndGlow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    surfaceY: number,
    footY: number
  ): void {
    const h = Math.max(0, surfaceY - footY);
    const t = Math.min(1, h / 140);
    const alpha = 0.55 * Math.pow(1 - t, 1.6);
    const skin = getSkinById(this.engine.getActiveSkinId());
    const rx = (22 + 10 * t) * skin.shadowWidthScale;
    const ry = 8 + 4 * t;

    if (alpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = SURFACE_TOKENS.bgVoid;
      ctx.beginPath();
      ctx.ellipse(cx, surfaceY, rx, ry, 0, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    // Additive 落点柔光（仅取 fxAccent）
    if (this.landingGlowLife > 0) {
      const p = 1 - this.landingGlowLife / 0.28;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.pow(1 - p, 2) * 0.8;
      ctx.strokeStyle = this.derived.fxAccent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, surfaceY, 18 + p * 28, 7 + p * 10, 0, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawCharacter(ctx: CanvasRenderingContext2D, cx: number, footY: number): void {
    const snap = this.engine.getSnapshot();
    const skin = getSkinById(this.engine.getActiveSkinId());
    const feverScale = snap.isFeverActive ? 1.24 : snap.isFireball ? 1.08 : 1.0;
    const sy = this.engine.squashFactor * feverScale;
    const sx = (1 / Math.sqrt(Math.max(0.58, this.engine.squashFactor))) * feverScale;

    ctx.save();
    // 严格锁定 Anchor_Contact 脚底为形变 Pivot
    ctx.translate(cx, footY);
    ctx.scale(sx, sy);

    // 护盾 / 狂热 / 火球 / 5★满星觉醒专属金色光环
    const starLv = this.progression.getSkinStar(skin.id);
    if (snap.hasShield || snap.isFeverActive || snap.isFireball || starLv >= 5) {
      ctx.save();
      ctx.strokeStyle = snap.isFeverActive
        ? EFFECT_TOKENS.feverHalo
        : snap.isFireball
          ? EFFECT_TOKENS.fireballHalo
          : snap.hasShield
            ? EFFECT_TOKENS.shieldShell
            : EFFECT_TOKENS.awakenHalo;
      ctx.lineWidth = starLv >= 5 && !snap.hasShield ? 2.5 : 3;
      ctx.beginPath();
      ctx.ellipse(0, -34, 34, 42, 0, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();
    }

    // 优先绘制高清 Pop Mart 透明小橘猫精灵（饱满萌感尺寸 106px）
    if (skin.id === 'pet_cat' && this.catSpriteLoaded && this.catSpriteImg) {
      const tilt = Math.sin(this.clock * 6.5) * 0.065;
      ctx.rotate(tilt);
      const size = 106;
      // 512 画布脚底在 432，向上偏移对齐脚底 y=0
      ctx.drawImage(this.catSpriteImg, -size / 2, -size * (432 / 512), size, size);
    } else {
      // 其余萌宠绘制精致二头身 Q 版矢量公仔（带 4px 深冷柔边）
      ctx.lineWidth = 4;
      ctx.strokeStyle = SURFACE_TOKENS.outlineSoftDark;

      // 小身体
      ctx.fillStyle = skin.primaryColor;
      this.roundRect(ctx, -16, -28, 32, 26, 12);
      ctx.fill();
      ctx.stroke();

      // 圆润大头
      ctx.beginPath();
      ctx.arc(0, -44, 22, 0, TWO_PI);
      ctx.fill();
      ctx.stroke();

      // 可爱五官
      ctx.fillStyle = FACE_PALETTE.eyeDark;
      ctx.beginPath();
      ctx.arc(-8, -46, 3.6, 0, TWO_PI);
      ctx.arc(8, -46, 3.6, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = FACE_PALETTE.eyeHighlight;
      ctx.beginPath();
      ctx.arc(-9, -47, 1.4, 0, TWO_PI);
      ctx.arc(7, -47, 1.4, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = FACE_PALETTE.blushPink;
      ctx.beginPath();
      ctx.ellipse(-13, -40, 4, 2.2, 0, 0, TWO_PI);
      ctx.ellipse(13, -40, 4, 2.2, 0, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }

  private renderTopBar(ctx: CanvasRenderingContext2D): void {
    const save = this.progression.data;
    // 动态获取微信右上角胶囊真实位置，彻底杜绝按钮被胶囊遮挡
    const menuRect =
      typeof wx !== 'undefined' && wx.getMenuButtonBoundingClientRect
        ? wx.getMenuButtonBoundingClientRect()
        : { left: this.width - 96, top: 44, height: 32 };
    const topY = menuRect.top;
    const barH = Math.max(30, menuRect.height);

    this.drawPill(ctx, 14, topY, 88, barH, `金币 ${save.coins}`, ICON_TOKENS.coinLight);
    this.drawPill(ctx, 108, topY, 80, barH, `星尘 ${save.stardust}`, ICON_TOKENS.stardustLight);

    if (this.engine.getStatus() === 'playing') {
      // 暂停按钮严格避开微信右上角胶囊，紧贴胶囊左侧对齐
      this.drawButton(ctx, menuRect.left - 52, topY, 44, barH, '暂停', 'neutral', () => {
        this.engine.pause();
      });
    } else {
      // 主菜单及非游玩状态在胶囊左侧提供一键声音开关，随时静音/开启
      const sfxOn = this.progression.data.settings.soundEnabled;
      this.drawButton(ctx, menuRect.left - 62, topY, 54, barH, sfxOn ? '音效开' : '已静音', 'neutral', () => {
        const next = !this.progression.data.settings.soundEnabled;
        this.progression.data.settings.soundEnabled = next;
        this.sound.setEnabled(next);
        this.progression.save();
        this.showToast(next ? '已开启游戏音效' : '已静音');
      });
    }
  }

  private renderPlayingHud(ctx: CanvasRenderingContext2D): void {
    const snap = this.engine.getSnapshot();
    const cx = this.width / 2;

    // H1 大分数
    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `bold 36px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(snap.score), cx, 118);

    const sub =
      snap.mode === 'endless'
        ? `无尽冲榜 · 最高 ${snap.bestScore}`
        : snap.mode === 'daily'
          ? `每日挑战 · 剩余 ${snap.remainingLayers} 层`
          : `第 ${snap.level} 关 · 剩余 ${snap.remainingLayers} 层`;
    this.drawPill(ctx, cx - 86, 128, 172, 24, sub, SURFACE_TOKENS.textPrimary);

    // T9 6px 细进度条 + 1px 边缘光
    const pct =
      snap.mode === 'endless'
        ? 1
        : Math.min(1, (snap.totalLayers - 1 - snap.remainingLayers) / Math.max(1, snap.totalLayers - 1));
    this.drawProgressBar(ctx, cx - 105, 160, 210, 6, pct);
    this.drawProgressBar(ctx, cx - 85, 171, 170, 6, snap.feverEnergy / 100);

    // 底部三大主动道具槽
    const items = this.progression.data.items;
    const bw = 96;
    const gap = 10;
    const totalW = bw * 3 + gap * 2;
    const startX = (this.width - totalW) / 2;
    const by = this.height - 96; // 预留全面屏底部 Home Indicator 安全区

    const specs: Array<{ type: ActiveItemType; label: string }> = [
      { type: 'freeze', label: '时间冰冻' },
      { type: 'drill', label: '破冰钻头' },
      { type: 'shield', label: '能量护盾' }
    ];

    specs.forEach((sp, idx) => {
      const bx = startX + idx * (bw + gap);
      const count = items[sp.type];
      const itemCost = ECONOMY.ITEM_COIN_COST[sp.type];
      const tag = count > 0 ? `${sp.label}(${count})` : `${sp.label}(${itemCost}币)`;
      this.drawButton(ctx, bx, by, bw, 46, tag, count > 0 ? 'neutral' : 'reward', () => {
        this.useActiveItem(sp.type);
      });
    });

    ctx.textAlign = 'left';
  }

  private useActiveItem(type: ActiveItemType): void {
    if (type === 'shield' && this.engine.getSnapshot().hasShield) {
      this.showToast('当前已拥有护盾保护');
      return;
    }
    if (this.progression.data.items[type] <= 0) {
      if (!ENABLE_ADS) {
        const itemCost = ECONOMY.ITEM_COIN_COST[type];
        if (!this.progression.spendCoins(itemCost)) {
          this.showToast(`金币不足 ${itemCost}，闯关或签到可获取`);
          return;
        }
        this.progression.grantItem(type, 1, false);
        this.showToast(`已用 ${itemCost} 金币购买 1 个道具`);
      } else {
        this.showToast('开通流量主后可看广告领取');
        return;
      }
    }
    if (this.progression.consumeItem(type)) {
      this.engine.activateItem(type);
      this.sound.play('powerup');
      this.vibrate('medium');
    }
  }

  private renderMainMenu(ctx: CanvasRenderingContext2D): void {
    const save = this.progression.data;
    const chapter = getChapterInfo(save.currentLevel);
    const cx = this.width / 2;
    const profile = this.platform.getUserProfile();

    // 微信用户昵称头像名片（合规按需授权入口）
    this.drawPill(
      ctx,
      cx - 84,
      96,
      168,
      34,
      profile ? `玩家：${profile.nickName.slice(0, 6)}` : '点击同步微信头像昵称',
      this.derived.uiAccent
    );

    ctx.textAlign = 'center';
    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `bold 30px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText('星际萌宠弹跳塔', cx, 166);

    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `bold 12px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`${chapter.title} ｜ ${getThemeById(save.selectedThemeId).name}`, cx, 188);

    // 左侧功能栏（4 项：主题馆 / 萌宠馆 / 特效馆 / 7日签到）
    const dockItems: Array<{ label: string; modal: WxModal }> = [
      { label: '主题馆', modal: 'themes' },
      { label: '萌宠馆', modal: 'skins' },
      { label: '特效馆', modal: 'trails' },
      { label: '7日签到', modal: 'signin' }
    ];
    dockItems.forEach((d, i) => {
      this.drawButton(ctx, 14, 210 + i * 48, 76, 38, d.label, 'neutral', () => {
        this.activeModal = d.modal;
      });
    });

    // 右侧功能栏（4 项：星际盲盒 / 每日任务 / 好友排行 / 纪念塔）
    const hasTaskRedDot = this.progression.hasClaimableDailyTask();
    const rightItems: Array<{ label: string; sem: 'neutral' | 'reward'; action: () => void }> = [
      { label: '星际盲盒', sem: 'reward', action: () => (this.activeModal = 'blindbox') },
      { label: hasTaskRedDot ? '任务·可领' : '每日任务', sem: hasTaskRedDot ? 'reward' : 'neutral', action: () => (this.activeModal = 'tasks') },
      {
        label: '好友排行',
        sem: 'neutral',
        action: () => {
          this.activeModal = 'rank';
          this.platform.requestOpenDataRank('friends');
        }
      },
      { label: `纪念塔Lv${save.monumentLevel}`, sem: 'neutral', action: () => (this.activeModal = 'monument') }
    ];
    rightItems.forEach((r, i) => {
      this.drawButton(ctx, this.width - 98, 210 + i * 48, 84, 38, r.label, r.sem, r.action);
    });

    // 底部：局前祝福 Buff 勾选条（开局护盾 / 跳5层 / 狂热+50% / 得分+30%）
    const bottomBase = this.height - 178;
    const buffY = bottomBase - 44;
    const buffGap = 6;
    const buffW = (this.width - 40 - buffGap * 3) / 4;
    PRE_RUN_BUFFS.forEach((b, idx) => {
      const bx = 20 + idx * (buffW + buffGap);
      const active = this.selectedBuffs.has(b.id);
      this.drawButton(
        ctx,
        bx,
        buffY,
        buffW,
        34,
        `${b.shortLabel.slice(0, 4)} ${b.cost}`,
        active ? 'reward' : 'neutral',
        () => {
          if (active) {
            this.selectedBuffs.delete(b.id);
          } else {
            this.selectedBuffs.add(b.id);
            this.showToast(`已选局前祝福：${b.name}（开局扣 ${b.cost} 币）`);
          }
        }
      );
    });

    // 底部核心模式按钮（严格 3 语义纯色）
    const buffCost = PRE_RUN_BUFFS.filter((b) => this.selectedBuffs.has(b.id)).reduce((s, b) => s + b.cost, 0);
    const startText =
      buffCost > 0 ? `开始第 ${save.currentLevel} 关（含祝福 ${buffCost}币）` : `开始第 ${save.currentLevel} 关`;
    this.drawButton(ctx, 20, bottomBase, this.width - 40, 48, startText, 'primary', () => {
      this.startRun('level');
    });

    const halfW = (this.width - 50) / 2;
    this.drawButton(ctx, 20, bottomBase + 58, halfW, 42, '无尽冲榜', 'neutral', () => {
      this.startRun('endless');
    });
    this.drawButton(ctx, 30 + halfW, bottomBase + 58, halfW, 42, '每日挑战', 'neutral', () => {
      this.startRun('daily');
    });

    // 微信过审硬要求：首屏底部 48 字健康游戏忠告
    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 10px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(HEALTH_NOTICE.slice(0, 24), cx, this.height - 34);
    ctx.fillText(HEALTH_NOTICE.slice(24), cx, this.height - 18);
    ctx.textAlign = 'left';
  }

  private renderPauseModal(ctx: CanvasRenderingContext2D): void {
    const { x, y, w } = this.drawModalFrame(ctx, '游戏已暂停', 318, false);
    const vibOn = this.progression.data.settings.vibrateEnabled;
    const sfxOn = this.progression.data.settings.soundEnabled;
    this.drawButton(ctx, x + 20, y + 66, w - 40, 44, '继续挑战', 'primary', () => this.engine.resume());
    this.drawButton(
      ctx,
      x + 20,
      y + 122,
      w - 40,
      40,
      `游戏音效：${sfxOn ? '已开启' : '已关闭'}`,
      'neutral',
      () => {
        this.progression.data.settings.soundEnabled = !sfxOn;
        this.sound.setEnabled(this.progression.data.settings.soundEnabled);
        this.progression.save();
        this.showToast(this.sound.enabled ? '已开启游戏音效' : '已关闭游戏音效');
      }
    );
    this.drawButton(
      ctx,
      x + 20,
      y + 172,
      w - 40,
      40,
      `穿层震动反馈：${vibOn ? '已开启' : '已关闭'}`,
      'neutral',
      () => {
        this.progression.data.settings.vibrateEnabled = !vibOn;
        this.progression.save();
        this.showToast(this.progression.data.settings.vibrateEnabled ? '已开启震动反馈' : '已关闭震动反馈');
      }
    );
    this.drawButton(ctx, x + 20, y + 224, w - 40, 44, '返回主菜单', 'neutral', () => {
      this.engine.setMenuMode();
    });
  }

  private renderReviveModal(ctx: CanvasRenderingContext2D): void {
    const snap = this.engine.getSnapshot();
    const shareLeft = this.progression.getShareRevivesRemaining();
    const coinCost = this.progression.getNextCoinReviveCost();
    const streak = this.progression.data.winStreak ?? 0;
    const { x, y, w } = this.drawModalFrame(ctx, '距离通关仅差一步', 310, false);
    ctx.textAlign = 'center';
    ctx.fillStyle = streak >= 3 ? ICON_TOKENS.trophyGold : SURFACE_TOKENS.textMuted;
    ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
    const subText =
      streak >= 3
        ? `当前 ${streak} 连胜火焰中！复活可保住连胜加成`
        : snap.mode === 'endless'
          ? `当前得分 ${snap.score}`
          : `仅剩 ${snap.remainingLayers} 层即可通关`;
    ctx.fillText(subText, this.width / 2, y + 70);

    // 1. 转发好友复活（每日限 3 次，性价比最高，纯中性合规文案）
    const shareLabel =
      shareLeft > 0
        ? `分享给好友继续挑战（今日剩 ${shareLeft}/3 次）`
        : '今日分享复活已达上限 (3/3)';
    this.drawButton(ctx, x + 20, y + 92, w - 40, 46, shareLabel, shareLeft > 0 ? 'reward' : 'neutral', () => {
      if (shareLeft <= 0) {
        this.showToast('今日分享复活次数已用完，可使用金币继续');
        return;
      }
      this.platform
        .shareToFriend({
          title: `星际萌宠弹跳塔 · 我正在挑战第 ${snap.level} 关，一起来玩吧！`,
          query: 'from=game_share'
        })
        .then((ok) => {
          if (ok && this.engine.getStatus() === 'revive' && this.progression.recordShareRevive()) {
            this.engine.reviveAndBlast();
            this.sound.play('powerup');
            this.showToast(`复活成功，已炸穿下方 3 层（今日剩 ${this.progression.getShareRevivesRemaining()}/3 次）`);
          }
        });
    });

    // 2. 金币复活（常驻合规备选，当日阶梯价 300 -> 500 -> 800）
    this.drawButton(
      ctx,
      x + 20,
      y + 150,
      w - 40,
      44,
      `消耗 ${coinCost} 金币强力复活`,
      'primary',
      () => {
        const res = this.progression.payCoinRevive();
        if (res.ok) {
          this.engine.reviveAndBlast();
          this.sound.play('powerup');
          this.showToast(`已消耗 ${res.cost} 金币强力复活`);
        } else {
          this.showToast(`金币不足 ${res.cost}，闯关或签到可获得金币`);
        }
      }
    );

    this.drawButton(ctx, x + 20, y + 206, w - 40, 42, '放弃复活，查看结算', 'neutral', () => {
      this.engine.declineRevive();
    });
    ctx.textAlign = 'left';
  }

  private renderResultModal(ctx: CanvasRenderingContext2D): void {
    const snap = this.engine.getSnapshot();
    const isWin = snap.status === 'victory';
    const { x, y, w } = this.drawModalFrame(ctx, isWin ? `第 ${snap.level} 关挑战成功` : '本局挑战结束', 286, false);

    ctx.textAlign = 'center';
    ctx.fillStyle = ICON_TOKENS.trophyGold;
    ctx.font = `bold 34px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`${snap.score} 分`, this.width / 2, y + 96);

    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(
      `最高连击 x${snap.maxCombo} ｜ 金币 +${snap.coinsEarnedThisRun} ｜ 星尘 +${snap.stardustEarnedThisRun}`,
      this.width / 2,
      y + 124
    );

    this.drawButton(
      ctx,
      x + 20,
      y + 146,
      w - 40,
      44,
      isWin ? `挑战第 ${this.progression.data.currentLevel} 关` : '再来一局',
      'primary',
      () => this.startRun(snap.mode)
    );

    const hw = (w - 50) / 2;
    this.drawButton(ctx, x + 20, y + 202, hw, 42, '分享战绩', 'reward', () => {
      this.platform.shareToFriend({
        title: `我在《星际萌宠弹跳塔》拿到了 ${snap.score} 分，一起来玩吧！`
      });
    });
    this.drawButton(ctx, x + 30 + hw, y + 202, hw, 42, '返回主菜单', 'neutral', () => {
      this.engine.setMenuMode();
    });
    ctx.textAlign = 'left';
  }

  private renderActiveModal(ctx: CanvasRenderingContext2D): void {
    if (this.activeModal === 'themes') {
      const { x, y, w } = this.drawModalFrame(ctx, '8 大主题世界', 480, true);
      const cw = (w - 36) / 2;
      THEMES.forEach((t, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = x + 12 + col * (cw + 12);
        const cy = y + 58 + row * 100;
        const unlocked = this.progression.isThemeUnlocked(t.id);
        const equipped = this.progression.data.selectedThemeId === t.id;
        const d = deriveThemeTokens(t.id);

        this.roundRect(ctx, cx, cy, cw, 90, 12);
        ctx.fillStyle = SURFACE_TOKENS.bgCard;
        ctx.fill();
        ctx.strokeStyle = equipped ? this.derived.uiAccent : SURFACE_TOKENS.borderSubtle;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = d.fxAccent;
        ctx.fillRect(cx + 10, cy + 12, 6, 22);
        ctx.fillStyle = SURFACE_TOKENS.textPrimary;
        ctx.font = `bold 14px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(t.name, cx + 22, cy + 28);

        const cost = getThemeCoinCost(t.id, t.adFastTrackCount ?? t.unlockTarget);
        const btnText = equipped ? '使用中' : unlocked ? '立即切换' : cost > 0 ? `${cost}币解锁` : t.tag;
        const sem = equipped ? 'neutral' : unlocked ? 'primary' : 'reward';
        this.drawButton(ctx, cx + 10, cy + 48, cw - 20, 32, btnText, sem, () => {
          if (unlocked) {
            this.progression.data.selectedThemeId = t.id;
            this.progression.save();
            this.derived = deriveThemeTokens(t.id);
            this.showToast(`已切换主题：${t.name}`);
          } else if (this.progression.buyThemeWithCoins(t.id)) {
            this.derived = deriveThemeTokens(t.id);
            this.showToast(`已解锁主题：${t.name}`);
          } else {
            this.showToast(`金币不足（需 ${cost} 金币）`);
          }
        });
      });
    } else if (this.activeModal === 'skins') {
      const { x, y, w } = this.drawModalFrame(ctx, '原创萌宠与人物馆', 480, true);
      const tabW = (w - 36) / 2;
      this.drawButton(ctx, x + 12, y + 52, tabW, 32, '萌宠动物 (6)', this.skinPage === 0 ? 'primary' : 'neutral', () => {
        this.skinPage = 0;
      });
      this.drawButton(ctx, x + 24 + tabW, y + 52, tabW, 32, '人物神兽 (6)', this.skinPage === 1 ? 'primary' : 'neutral', () => {
        this.skinPage = 1;
      });

      const cw = (w - 36) / 2;
      const list = this.skinPage === 0 ? SKINS.slice(0, 6) : SKINS.slice(6, 12);
      list.forEach((s, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = x + 12 + col * (cw + 12);
        const cy = y + 96 + row * 120;
        const unlocked = this.progression.isSkinUnlocked(s.id);
        const equipped = this.progression.data.selectedSkinId === s.id;
        const rar = RARITY_TOKENS[s.rarity];

        this.roundRect(ctx, cx, cy, cw, 110, 12);
        ctx.fillStyle = SURFACE_TOKENS.bgCard;
        ctx.fill();
        ctx.strokeStyle = equipped ? this.derived.uiAccent : SURFACE_TOKENS.borderSubtle;
        ctx.stroke();

        ctx.fillStyle = rar.badgeBg;
        this.roundRect(ctx, cx + 8, cy + 8, 30, 18, 6);
        ctx.fill();
        ctx.fillStyle = rar.badgeText;
        ctx.font = `bold 11px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(s.rarity, cx + 14, cy + 21);

        ctx.fillStyle = SURFACE_TOKENS.textPrimary;
        ctx.font = `bold 14px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(s.name, cx + 44, cy + 22);

        const starLv = this.progression.getSkinStar(s.id);
        ctx.fillStyle = unlocked ? ICON_TOKENS.trophyGold : SURFACE_TOKENS.textMuted;
        ctx.font = `400 11px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(
          unlocked ? `${'★'.repeat(starLv)}${'☆'.repeat(5 - starLv)} · ${s.passiveText.slice(0, 7)}` : s.passiveText.slice(0, 12),
          cx + 10,
          cy + 48
        );

        const cost = getSkinCoinCost(s.id, s.unlockType, s.unlockTarget);
        const isSigninSkin = s.unlockType === 'signin';
        const isWheelSkin = s.unlockType === 'wheel';
        if (unlocked) {
          const halfBw = (cw - 24) / 2;
          this.drawButton(ctx, cx + 10, cy + 68, halfBw, 32, equipped ? '出战中' : '出战', equipped ? 'neutral' : 'primary', () => {
            this.progression.data.selectedSkinId = s.id;
            this.progression.save();
            this.showToast(`已出战：${s.name}`);
          });
          const upReq = getSkinStarUpgradeCost(starLv, this.progression.data.starShards);
          const upLabel = starLv >= 5 ? '满星5★' : `升星${upReq.coins}`;
          this.drawButton(ctx, cx + 14 + halfBw, cy + 68, halfBw, 32, upLabel, starLv >= 5 ? 'neutral' : 'reward', () => {
            const res = this.progression.upgradeSkinStar(s.id);
            this.showToast(res.message);
          });
        } else {
          const btnText = isSigninSkin ? `签到${s.unlockTarget}天领` : isWheelSkin ? '转盘抽奖领' : `${cost}币解锁`;
          this.drawButton(ctx, cx + 10, cy + 68, cw - 20, 32, btnText, 'reward', () => {
            if (isSigninSkin) {
              this.activeModal = 'signin';
              this.showToast(`累计签到 ${s.unlockTarget} 天免费领取 ${s.name}`);
            } else if (isWheelSkin) {
              this.activeModal = 'wheel';
              this.showToast(`前往每日幸运转盘抽取 ${s.name}`);
            } else if (this.progression.buySkinWithCoins(s.id, true)) {
              this.showToast(`已解锁并出战：${s.name}`);
            } else {
              this.showToast(`金币不足（需 ${cost} 金币）`);
            }
          });
        }
      });
    } else if (this.activeModal === 'trails') {
      const { x, y, w } = this.drawModalFrame(ctx, '独立特效外观馆', 380, true);
      TRAIL_EFFECTS.forEach((tr, idx) => {
        const ty = y + 60 + idx * 74;
        const unlocked = this.progression.isTrailUnlocked(tr.id);
        const equipped = this.progression.data.selectedTrailId === tr.id;
        this.roundRect(ctx, x + 14, ty, w - 28, 64, 12);
        ctx.fillStyle = SURFACE_TOKENS.bgCard;
        ctx.fill();
        ctx.strokeStyle = equipped ? this.derived.uiAccent : SURFACE_TOKENS.borderSubtle;
        ctx.stroke();

        ctx.fillStyle = SURFACE_TOKENS.textPrimary;
        ctx.font = `bold 15px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(tr.name, x + 26, ty + 26);
        ctx.fillStyle = SURFACE_TOKENS.textMuted;
        ctx.font = `400 12px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(tr.desc, x + 26, ty + 48);

        this.drawButton(
          ctx,
          x + w - 110,
          ty + 16,
          86,
          32,
          equipped ? '使用中' : unlocked ? '装备' : `${tr.cost}币`,
          equipped ? 'neutral' : unlocked ? 'primary' : 'reward',
          () => {
            const res = this.progression.buyOrSelectTrail(tr.id);
            this.showToast(res.message);
          }
        );
      });
    } else if (this.activeModal === 'blindbox') {
      const { x, y, w } = this.drawModalFrame(ctx, '星际盲盒机', 300, true);
      ctx.textAlign = 'center';
      ctx.fillStyle = ICON_TOKENS.trophyGold;
      ctx.font = `bold 15px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText(
        `星辉碎片：${this.progression.data.starShards}（满20碎片升星享5折）`,
        this.width / 2,
        y + 84
      );
      ctx.fillStyle = SURFACE_TOKENS.textMuted;
      ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText(this.lastBlindBoxSummary.slice(0, 26), this.width / 2, y + 118);

      const hw = (w - 48) / 2;
      this.drawButton(ctx, x + 18, y + 148, hw, 46, `单抽 (${ECONOMY.BLIND_BOX_SINGLE_COST}币)`, 'primary', () => {
        const res = this.progression.pullBlindBox(1);
        if (res.ok) {
          this.lastBlindBoxSummary = res.message;
          this.sound.play('victory');
        }
        this.showToast(res.message);
      });
      this.drawButton(ctx, x + 30 + hw, y + 148, hw, 46, `十连抽 (${ECONOMY.BLIND_BOX_TEN_COST}币)`, 'reward', () => {
        const res = this.progression.pullBlindBox(10);
        if (res.ok) {
          this.lastBlindBoxSummary = res.message;
          this.sound.play('victory');
        }
        this.showToast(res.message);
      });
      this.drawButton(ctx, x + 18, y + 210, w - 36, 40, '前往每日幸运转盘', 'neutral', () => {
        this.activeModal = 'wheel';
      });
      ctx.textAlign = 'left';
    } else if (this.activeModal === 'tasks') {
      const tasks = this.progression.getDailyTasks();
      const { x, y, w } = this.drawModalFrame(ctx, '每日任务中心', 380, true);
      tasks.forEach((t, idx) => {
        const ty = y + 60 + idx * 74;
        this.roundRect(ctx, x + 14, ty, w - 28, 64, 12);
        ctx.fillStyle = SURFACE_TOKENS.bgCard;
        ctx.fill();
        ctx.strokeStyle = t.done && !t.claimed ? ICON_TOKENS.trophyGold : SURFACE_TOKENS.borderSubtle;
        ctx.stroke();

        ctx.fillStyle = SURFACE_TOKENS.textPrimary;
        ctx.font = `bold 14px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(`${t.title} (${t.progress}/${t.target})`, x + 24, ty + 26);
        ctx.fillStyle = SURFACE_TOKENS.textMuted;
        ctx.font = `400 12px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(`奖励：+${t.rewardCoins} 金币  +${t.rewardStardust} 星尘`, x + 24, ty + 48);

        this.drawButton(
          ctx,
          x + w - 102,
          ty + 16,
          78,
          32,
          t.claimed ? '已领取' : t.done ? '领取' : '进行中',
          t.done && !t.claimed ? 'reward' : 'neutral',
          () => {
            if (!t.done || t.claimed) return;
            const res = this.progression.claimDailyTask(t.key);
            if (res.ok) this.sound.play('victory');
            this.showToast(res.message);
          }
        );
      });
    } else if (this.activeModal === 'signin') {
      const { x, y, w } = this.drawModalFrame(ctx, '7 日登录豪礼', 320, true);
      const claimed = this.progression.data.signInDays;
      SIGN_IN_REWARDS.forEach((r, idx) => {
        const col = idx % 4;
        const row = Math.floor(idx / 4);
        const bw = (w - 44) / 4;
        const bx = x + 12 + col * (bw + 6);
        const by = y + 60 + row * 78;
        this.roundRect(ctx, bx, by, idx === 6 ? bw * 2 + 6 : bw, 68, 10);
        ctx.fillStyle = SURFACE_TOKENS.bgCard;
        ctx.fill();
        ctx.strokeStyle = r.day <= claimed ? ICON_TOKENS.successText : SURFACE_TOKENS.borderSubtle;
        ctx.stroke();

        ctx.fillStyle = ICON_TOKENS.trophyGold;
        ctx.font = `bold 11px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(`第${r.day}天`, bx + 8, by + 22);
        ctx.fillStyle = SURFACE_TOKENS.textPrimary;
        ctx.fillText(r.label.slice(0, 6), bx + 8, by + 46);
      });

      const can = this.progression.canSignInToday();
      this.drawButton(
        ctx,
        x + 20,
        y + 244,
        w - 40,
        44,
        can ? `领取第 ${claimed + 1} 天奖励` : '今日已签到',
        can ? 'reward' : 'neutral',
        () => {
          const res = this.progression.claimSignIn();
          this.showToast(res.ok ? `签到成功：${res.rewardLabel}` : '今日已签到');
        }
      );
    } else if (this.activeModal === 'wheel') {
      const used = this.progression.getWheelSpinsToday();
      const left = Math.max(0, 6 - used);
      const isFree = used < 2;
      const { x, y, w } = this.drawModalFrame(ctx, '每日幸运转盘', 240, true);
      ctx.textAlign = 'center';
      ctx.fillStyle = SURFACE_TOKENS.textMuted;
      ctx.font = `400 14px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText(
        `含 SSR 炽焰小龙蛋、${ECONOMY.WHEEL_BIG_COINS} 金币大奖（剩余 ${left}/6 次）`,
        this.width / 2,
        y + 104
      );
      this.drawButton(
        ctx,
        x + 20,
        y + 150,
        w - 40,
        46,
        left === 0
          ? '今日次数已用完'
          : isFree
            ? '免费抽取 1 次'
            : `${ECONOMY.WHEEL_SPIN_COIN_COST} 金币再抽 1 次`,
        left === 0 ? 'neutral' : 'reward',
        () => {
          if (left === 0) return;
          if (!isFree && !this.progression.spendCoins(ECONOMY.WHEEL_SPIN_COIN_COST)) {
            this.showToast(`金币不足 ${ECONOMY.WHEEL_SPIN_COIN_COST}`);
            return;
          }
          const res = this.progression.spinWheel(false);
          this.showToast(res.ok ? `抽中：${res.rewardLabel}` : res.rewardLabel);
        }
      );
      ctx.textAlign = 'left';
    } else if (this.activeModal === 'monument') {
      const save = this.progression.data;
      const starCost = this.progression.getMonumentUpgradeCost();
      const coinCost = this.progression.getMonumentUpgradeCoinCost();
      const bonusPct = Math.round(getMonumentScoreBonusRate(save.monumentLevel) * 100);
      const canUp = save.monumentLevel < 20 && save.stardust >= starCost && save.coins >= coinCost;
      const { x, y, w } = this.drawModalFrame(ctx, '星际纪念塔', 258, true);
      ctx.textAlign = 'center';
      ctx.fillStyle = this.derived.uiAccent;
      ctx.font = `bold 18px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText(`Lv.${save.monumentLevel}/20 · 全局得分 +${bonusPct}%`, this.width / 2, y + 92);
      ctx.fillStyle = SURFACE_TOKENS.textMuted;
      ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText('每升 1 级永久提升 +3% 全局得分（冲榜神器）', this.width / 2, y + 122);
      this.drawButton(
        ctx,
        x + 20,
        y + 156,
        w - 40,
        46,
        `${starCost}星尘 + ${coinCost}金币升级`,
        canUp ? 'primary' : 'neutral',
        () => {
          if (this.progression.upgradeMonument()) {
            const nextPct = Math.round(getMonumentScoreBonusRate(this.progression.data.monumentLevel) * 100);
            this.showToast(`纪念塔升级成功！全局得分 +${nextPct}%`);
          } else {
            this.showToast(`需 ${starCost} 星尘与 ${coinCost} 金币`);
          }
        }
      );
      ctx.textAlign = 'left';
    } else if (this.activeModal === 'rank') {
      const { x, y, w, h } = this.drawModalFrame(ctx, '微信好友 / 群排行榜', 470, true);
      const tabW = (w - 36) / 2;
      this.drawButton(ctx, x + 12, y + 54, tabW, 34, '好友榜', this.rankTab === 'friends' ? 'primary' : 'neutral', () => {
        this.rankTab = 'friends';
        this.platform.requestOpenDataRank('friends');
      });
      this.drawButton(ctx, x + 24 + tabW, y + 54, tabW, 34, '微信群榜', this.rankTab === 'group' ? 'primary' : 'neutral', () => {
        this.rankTab = 'group';
        this.platform.requestOpenDataRank('group');
      });

      // 主域直接将开放数据域 sharedCanvas 绘制至排行榜区域
      const openCanvas = this.platform.getOpenDataCanvas();
      if (openCanvas) {
        ctx.drawImage(openCanvas, x + 12, y + 98, w - 24, h - 166);
      }

      this.drawButton(ctx, x + 12, y + h - 56, w - 24, 42, '分享给好友一起玩', 'primary', () => {
        this.platform.shareToFriend({
          title: `星际萌宠弹跳塔 · 我的最高纪录 ${this.progression.data.bestEndlessScore} 分，来一起玩！`
        });
      });
    }
  }

  private drawModalFrame(
    ctx: CanvasRenderingContext2D,
    title: string,
    h: number,
    closable: boolean
  ): { x: number; y: number; w: number; h: number } {
    ctx.fillStyle = SURFACE_TOKENS.bgScrim;
    ctx.fillRect(0, 0, this.width, this.height);

    const w = this.width - 32;
    const x = 16;
    const y = Math.max(82, (this.height - h) / 2);

    this.roundRect(ctx, x, y, w, h, 22);
    ctx.fillStyle = SURFACE_TOKENS.bgModal;
    ctx.fill();
    ctx.strokeStyle = SURFACE_TOKENS.borderSubtle;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `bold 18px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(title, x + 18, y + 34);

    if (closable) {
      this.drawButton(ctx, x + w - 46, y + 12, 34, 30, '关闭', 'neutral', () => {
        this.activeModal = null;
      });
    }
    return { x, y, w, h };
  }

  private drawPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    textColor: string
  ): void {
    this.roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = SURFACE_TOKENS.bgModal;
    ctx.fill();
    ctx.strokeStyle = SURFACE_TOKENS.borderSubtle;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.font = `bold 12px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(text, x + w / 2, y + h / 2 + 4);
    ctx.textAlign = 'left';
  }

  private drawProgressBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number
  ): void {
    this.roundRect(ctx, x, y, w, h, 4);
    ctx.fillStyle = SURFACE_TOKENS.progressTrack;
    ctx.fill();
    const fillW = Math.max(0, Math.min(1, ratio)) * w;
    if (fillW > 2) {
      this.roundRect(ctx, x, y, fillW, h, 4);
      ctx.fillStyle = this.derived.uiAccent;
      ctx.fill();
    }
  }

  private drawButton(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    semantic: 'primary' | 'reward' | 'neutral',
    onClick: () => void
  ): void {
    const spec = BUTTON_SEMANTIC_TOKENS[semantic];
    this.roundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = spec.bg;
    ctx.fill();
    ctx.strokeStyle = spec.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = spec.text;
    ctx.font = `bold 13px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(text, x + w / 2, y + h / 2 + 5);
    ctx.textAlign = 'left';

    this.hitButtons.push({ x, y, w, h, onClick });
  }

  private renderToast(ctx: CanvasRenderingContext2D, text: string): void {
    const w = Math.min(this.width - 40, text.length * 14 + 34);
    const x = (this.width - w) / 2;
    const y = 188;
    this.roundRect(ctx, x, y, w, 34, 12);
    ctx.fillStyle = SURFACE_TOKENS.bgModal;
    ctx.fill();
    ctx.strokeStyle = this.derived.uiAccent;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `bold 13px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(text, this.width / 2, y + 22);
    ctx.textAlign = 'left';
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
