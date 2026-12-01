import * as THREE from 'three';
import { getSkinById, getThemeById, SIGN_IN_REWARDS, SKINS, THEMES } from '../core/catalog';
import { HelixGameEngine } from '../core/gameEngine';
import { getChapterInfo } from '../core/levelGenerator';
import { ProgressionManager } from '../core/progression';
import { ActiveItemType, GameMode, GameSnapshot } from '../core/types';
import { ENABLE_ADS } from '../platform/createPlatformAdapter';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';
import { create2DCanvas, drawRoundRectPath } from '../renderer/canvasCompat';
import { EFFECT_TOKENS } from '../theme/effects';
import { deriveThemeTokens } from '../theme/theme.config';
import {
  BUTTON_SEMANTIC_TOKENS,
  ICON_TOKENS,
  RARITY_TOKENS,
  SURFACE_TOKENS,
  VISUAL_CONSTANTS
} from '../theme/tokens';
import { WxSystemInfo } from './wxShim';

type WxModal = null | 'shop' | 'signin' | 'wheel' | 'monument' | 'settings' | 'age';

export interface WxUIActions {
  onStartMode: (mode: GameMode) => void;
  onSelectTheme: (themeId: string) => void;
  onSelectSkin: (skinId: string) => void;
  onPause: () => void;
  onResume: () => void;
  onReturnMenu: () => void;
  onReviveByPrimary: () => void;
  onReviveByShare: () => void;
  onDeclineRevive: () => void;
  onUseActiveItem: (type: ActiveItemType) => void;
  onSettingsChanged: () => void;
}

interface HitBox {
  x: number;
  y: number;
  w: number;
  h: number;
  onTap: () => void;
}

/**
 * 微信小游戏专用零 DOM Canvas2D UI 与 Three.js 叠层合成器
 * 严格遵循全局视觉规范 v1.3-final（全色值从 tokens/theme.config/effects 导入）
 */
export class WxGameUI {
  private engine: HelixGameEngine;
  private progression: ProgressionManager;
  private platform: IPlatformAdapter;
  private actions: WxUIActions;

  private width: number;
  private height: number;
  private dpr: number;
  private safeTop: number;
  private safeBottom: number;

  private uiCanvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private uiTexture: THREE.CanvasTexture;
  private uiScene: THREE.Scene;
  private uiCamera: THREE.OrthographicCamera;

  private activeModal: WxModal = null;
  private shopTab: 'themes' | 'skins' = 'themes';
  private shopScrollY = 0;
  private shopMaxScroll = 0;
  private scrollArea: { x: number; y: number; w: number; h: number } | null = null;
  private isDraggingScroll = false;
  private touchStartX = 0;
  private touchStartY = 0;
  private lastTouchY = 0;
  private movedDist = 0;

  private hitBoxes: HitBox[] = [];
  private toastText = '';
  private toastUntil = 0;
  private lastRenderSignature = '';
  private dirty = true;

  constructor(
    sysInfo: WxSystemInfo,
    menuBottom: number | null,
    engine: HelixGameEngine,
    progression: ProgressionManager,
    platform: IPlatformAdapter,
    actions: WxUIActions
  ) {
    this.engine = engine;
    this.progression = progression;
    this.platform = platform;
    this.actions = actions;

    this.width = sysInfo.windowWidth;
    this.height = sysInfo.windowHeight;
    this.dpr = Math.min(sysInfo.pixelRatio || 2, 2);

    const statusTop = sysInfo.safeArea?.top ?? sysInfo.statusBarHeight ?? 20;
    this.safeTop = Math.max(statusTop + 8, menuBottom ? menuBottom + 8 : statusTop + 44);
    const safeBottomRaw = sysInfo.safeArea ? this.height - sysInfo.safeArea.bottom : 12;
    this.safeBottom = Math.max(12, safeBottomRaw);

    this.uiCanvas = create2DCanvas(
      Math.max(1, Math.round(this.width * this.dpr)),
      Math.max(1, Math.round(this.height * this.dpr))
    );
    this.ctx = this.uiCanvas.getContext('2d')!;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.uiTexture = new THREE.CanvasTexture(this.uiCanvas);
    this.uiTexture.colorSpace = THREE.SRGBColorSpace;
    this.uiTexture.minFilter = THREE.LinearFilter;
    this.uiTexture.magFilter = THREE.LinearFilter;

    this.uiScene = new THREE.Scene();
    this.uiCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        map: this.uiTexture,
        transparent: true,
        toneMapped: false,
        depthTest: false,
        depthWrite: false
      })
    );
    this.uiScene.add(quad);
  }

  public markDirty(): void {
    this.dirty = true;
  }

  public showToast(msg: string): void {
    this.toastText = msg;
    this.toastUntil = Date.now() + 2400;
    this.dirty = true;
  }

  public renderOverlay(renderer: THREE.WebGLRenderer): void {
    const now = Date.now();
    if (this.toastText && now > this.toastUntil) {
      this.toastText = '';
      this.dirty = true;
    }

    const snap = this.engine.getSnapshot();
    const passedCount = Math.max(0, snap.totalLayers - snap.remainingLayers);
    const isFreezeActive = snap.freezeRemainingSec > 0;
    const sig = [
      snap.status,
      snap.score,
      snap.combo,
      passedCount,
      snap.hasShield ? 1 : 0,
      snap.isFeverActive ? 1 : 0,
      isFreezeActive ? 1 : 0,
      this.progression.data.coins,
      this.progression.data.stardust,
      this.activeModal ?? 'none',
      this.shopTab,
      Math.round(this.shopScrollY),
      this.toastText
    ].join('|');

    if (this.dirty || sig !== this.lastRenderSignature) {
      this.lastRenderSignature = sig;
      this.dirty = false;
      this.redraw(snap);
      this.uiTexture.needsUpdate = true;
    }

    renderer.render(this.uiScene, this.uiCamera);
  }

  /** 处理触摸按下，返回 true 表示被 UI 拦截消费 */
  public handleTouchStart(x: number, y: number): boolean {
    this.touchStartX = x;
    this.touchStartY = y;
    this.lastTouchY = y;
    this.movedDist = 0;
    this.isDraggingScroll = false;

    if (this.activeModal === 'shop' && this.scrollArea) {
      const a = this.scrollArea;
      if (x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) {
        this.isDraggingScroll = true;
        return true;
      }
    }

    if (this.activeModal !== null) return true;
    if (this.engine.getStatus() !== 'playing') return true;

    // 局内仅拦截命中按钮的区域，其余交给 3D 旋转拖拽
    return this.hitBoxes.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  }

  public handleTouchMove(x: number, y: number): boolean {
    const dy = y - this.lastTouchY;
    this.movedDist += Math.hypot(x - this.touchStartX, y - this.touchStartY);
    this.lastTouchY = y;

    if (this.isDraggingScroll && this.activeModal === 'shop') {
      this.shopScrollY = Math.max(0, Math.min(this.shopMaxScroll, this.shopScrollY - dy));
      this.dirty = true;
      return true;
    }
    return this.activeModal !== null || this.engine.getStatus() !== 'playing';
  }

  public handleTouchEnd(x: number, y: number): boolean {
    const wasScrollDrag = this.isDraggingScroll && this.movedDist > 10;
    this.isDraggingScroll = false;
    if (wasScrollDrag) return true;

    // 从后往前匹配最顶层命中区域
    for (let i = this.hitBoxes.length - 1; i >= 0; i--) {
      const box = this.hitBoxes[i];
      if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
        box.onTap();
        this.dirty = true;
        return true;
      }
    }

    if (this.activeModal !== null) {
      // 点击遮罩关闭弹窗
      this.activeModal = null;
      this.dirty = true;
      return true;
    }

    return this.engine.getStatus() !== 'playing';
  }

  private redraw(snap: GameSnapshot): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    this.hitBoxes = [];
    this.scrollArea = null;

    const derived = deriveThemeTokens(this.engine.getActiveThemeId());

    if (snap.status === 'menu') {
      this.drawMenu(snap, derived.uiAccent);
    } else if (snap.status === 'playing') {
      this.drawHud(snap, derived.uiAccent);
    } else if (snap.status === 'paused') {
      this.drawHud(snap, derived.uiAccent);
      this.drawPauseModal();
    } else if (snap.status === 'revive') {
      this.drawHud(snap, derived.uiAccent);
      this.drawReviveModal(snap);
    } else if (snap.status === 'victory') {
      this.drawVictoryModal(snap);
    } else if (snap.status === 'gameover') {
      this.drawGameOverModal(snap);
    }

    if (this.activeModal === 'shop') {
      this.drawShopModal(derived.uiAccent);
    } else if (this.activeModal === 'signin') {
      this.drawSignInModal();
    } else if (this.activeModal === 'wheel') {
      this.drawWheelModal();
    } else if (this.activeModal === 'monument') {
      this.drawMonumentModal(derived.uiAccent);
    } else if (this.activeModal === 'settings') {
      this.drawSettingsModal(derived.uiAccent);
    } else if (this.activeModal === 'age') {
      this.drawAgeModal();
    }

    if (this.toastText) {
      this.drawToast();
    }
  }

  private drawMenu(snap: GameSnapshot, accent: string): void {
    const ctx = this.ctx;
    const pad = 16;
    const topY = this.safeTop;

    // 顶部货币与设置栏
    this.drawPill(pad, topY, 96, 32, SURFACE_TOKENS.bgModal, SURFACE_TOKENS.borderSubtle, `币 ${this.progression.data.coins}`, ICON_TOKENS.coinLight);
    this.drawPill(pad + 104, topY, 90, 32, SURFACE_TOKENS.bgModal, SURFACE_TOKENS.borderSubtle, `星 ${this.progression.data.stardust}`, ICON_TOKENS.stardustLight);
    this.drawButton(this.width - pad - 68, topY, 68, 32, 'neutral', '设置', () => {
      this.activeModal = 'settings';
    }, 13);

    // 游戏主标题 + 章节标签
    const titleY = topY + 56;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `700 28px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText('星际萌宠弹跳塔', this.width / 2, titleY);

    const chapter = getChapterInfo(this.progression.data.currentLevel);
    ctx.fillStyle = accent;
    ctx.font = `700 13px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(chapter.title, this.width / 2, titleY + 26);

    const activeSkin = getSkinById(this.progression.data.selectedSkinId);
    const activeTheme = getThemeById(this.progression.data.selectedThemeId);
    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 12px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`当前出战：${activeSkin.name} · ${activeTheme.name}`, this.width / 2, titleY + 46);

    // 底部操作区（留出健康游戏忠告位置）
    const adviceH = 44;
    const dockH = 44;
    const modeH = 40;
    const startH = 52;
    const bottomY = this.height - this.safeBottom;

    // 适龄提示 + 健康游戏忠告
    const adviceY = bottomY - adviceH;
    this.drawButton(pad, adviceY + 4, 38, 36, 'neutral', '8+', () => {
      this.activeModal = 'age';
    }, 13);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 10px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText('抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。', pad + 46, adviceY + 14);
    ctx.fillText('适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。', pad + 46, adviceY + 30);

    // 4 宫格功能入口
    const dockY = adviceY - dockH - 10;
    const gap = 8;
    const dockBtnW = (this.width - pad * 2 - gap * 3) / 4;
    const dockItems: Array<{ label: string; modal: WxModal }> = [
      { label: '装扮商店', modal: 'shop' },
      { label: '7日签到', modal: 'signin' },
      { label: '幸运转盘', modal: 'wheel' },
      { label: '星际排行', modal: 'monument' }
    ];
    dockItems.forEach((item, idx) => {
      const bx = pad + idx * (dockBtnW + gap);
      this.drawButton(bx, dockY, dockBtnW, dockH, 'neutral', item.label, () => {
        this.shopScrollY = 0;
        this.activeModal = item.modal;
      }, 12);
    });

    // 无尽 / 每日挑战
    const modeY = dockY - modeH - 10;
    const halfW = (this.width - pad * 2 - gap) / 2;
    this.drawButton(pad, modeY, halfW, modeH, 'neutral', `无尽冲分 (最高 ${this.progression.data.bestEndlessScore})`, () => {
      this.actions.onStartMode('endless');
    }, 12);
    this.drawButton(pad + halfW + gap, modeY, halfW, modeH, 'neutral', '每日挑战', () => {
      this.actions.onStartMode('daily');
    }, 12);

    // 主开始按钮
    const startY = modeY - startH - 10;
    this.drawButton(
      pad,
      startY,
      this.width - pad * 2,
      startH,
      'primary',
      `开始闯关 · 第 ${snap.level} 关`,
      () => {
        this.actions.onStartMode('level');
      },
      17
    );
  }

  private drawHud(snap: GameSnapshot, accent: string): void {
    const ctx = this.ctx;
    const pad = 16;
    const topY = this.safeTop;

    // 左上角暂停
    this.drawButton(pad, topY, 64, 34, 'neutral', '暂停', () => {
      this.actions.onPause();
    }, 13);

    // 顶部居中分数与连击
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `700 28px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(String(snap.score), this.width / 2, topY + 18);

    if (snap.combo >= 2) {
      ctx.fillStyle = ICON_TOKENS.flameAmber;
      ctx.font = `700 13px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText(`连击 x${snap.combo}`, this.width / 2, topY + 42);
    }

    // 右上角金币（避让微信胶囊：放在胶囊下方 safeTop 同一行偏内或第二行）
    this.drawPill(this.width - pad - 92, topY, 92, 32, SURFACE_TOKENS.bgModal, SURFACE_TOKENS.borderSubtle, `币 ${this.progression.data.coins}`, ICON_TOKENS.coinLight);

    // 关卡进度条
    const barW = this.width - pad * 2;
    const barY = topY + 56;
    drawRoundRectPath(ctx, pad, barY, barW, 10, 5);
    ctx.fillStyle = SURFACE_TOKENS.progressTrack;
    ctx.fill();
    ctx.strokeStyle = SURFACE_TOKENS.progressEdge;
    ctx.lineWidth = 1;
    ctx.stroke();

    const passedCount = Math.max(0, snap.totalLayers - snap.remainingLayers);
    const ratio = snap.mode === 'endless'
      ? (passedCount % 20) / 20
      : Math.min(1, passedCount / Math.max(1, snap.totalLayers));
    if (ratio > 0) {
      drawRoundRectPath(ctx, pad, barY, Math.max(10, barW * ratio), 10, 5);
      ctx.fillStyle = accent;
      ctx.fill();
    }

    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 12px ${VISUAL_CONSTANTS.fontFamily}`;
    const levelDesc =
      snap.mode === 'endless'
        ? `无尽模式 · 已穿 ${passedCount} 层`
        : snap.mode === 'daily'
          ? `每日挑战 · ${passedCount}/${snap.totalLayers} 层`
          : `第 ${snap.level} 关 · ${passedCount}/${snap.totalLayers} 层`;
    ctx.fillText(levelDesc, this.width / 2, barY + 24);

    // 状态提示条
    if (snap.isFeverActive) {
      this.drawPill(this.width / 2 - 84, barY + 40, 168, 28, SURFACE_TOKENS.bgModal, EFFECT_TOKENS.feverHalo, `狂热无敌 ${snap.feverRemainingSec.toFixed(1)}s`, ICON_TOKENS.flameAmber);
    } else if (snap.freezeRemainingSec > 0) {
      this.drawPill(this.width / 2 - 84, barY + 40, 168, 28, SURFACE_TOKENS.bgModal, EFFECT_TOKENS.freezeTint, `机关冰冻 ${snap.freezeRemainingSec.toFixed(1)}s`, ICON_TOKENS.shieldCyan);
    }

    // 底部 3 个主动道具按钮
    const itemY = this.height - this.safeBottom - 54;
    const gap = 10;
    const btnW = (this.width - pad * 2 - gap * 2) / 3;
    const items: Array<{ key: ActiveItemType; label: string }> = [
      { key: 'freeze', label: '冰冻' },
      { key: 'drill', label: '钻头' },
      { key: 'shield', label: '护盾' }
    ];
    items.forEach((it, idx) => {
      const count = this.progression.data.items[it.key];
      const bx = pad + idx * (btnW + gap);
      const text = count > 0 ? `${it.label} x${count}` : `${it.label} (80币)`;
      this.drawButton(bx, itemY, btnW, 46, 'neutral', text, () => {
        this.actions.onUseActiveItem(it.key);
      }, 13);
    });
  }

  private drawModalFrame(title: string, cardH: number): { x: number; y: number; w: number; h: number } {
    const ctx = this.ctx;
    ctx.fillStyle = SURFACE_TOKENS.bgScrim;
    ctx.fillRect(0, 0, this.width, this.height);

    const w = Math.min(340, this.width - 28);
    const h = Math.min(cardH, this.height - this.safeTop - this.safeBottom - 20);
    const x = (this.width - w) / 2;
    const y = (this.height - h) / 2;

    drawRoundRectPath(ctx, x, y, w, h, VISUAL_CONSTANTS.radius.lg);
    ctx.fillStyle = SURFACE_TOKENS.bgModal;
    ctx.fill();
    ctx.strokeStyle = SURFACE_TOKENS.borderSubtle;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 阻止点击弹窗内部误触背景关闭
    this.hitBoxes.push({ x, y, w, h, onTap: () => undefined });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `700 18px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(title, x + w / 2, y + 28);

    return { x, y, w, h };
  }

  private drawPauseModal(): void {
    const box = this.drawModalFrame('游戏暂停', 250);
    const bw = box.w - 40;
    const bx = box.x + 20;
    this.drawButton(bx, box.y + 66, bw, 46, 'primary', '继续游玩', () => this.actions.onResume(), 15);
    this.drawButton(bx, box.y + 124, bw, 44, 'neutral', '重新开始本局', () => {
      this.actions.onStartMode(this.engine.getSnapshot().mode);
    }, 14);
    this.drawButton(bx, box.y + 180, bw, 44, 'neutral', '返回主菜单', () => this.actions.onReturnMenu(), 14);
  }

  private drawReviveModal(snap: GameSnapshot): void {
    const box = this.drawModalFrame('哎呀，撞到危险区了！', 290);
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`当前分数 ${snap.score} · 复活即炸碎下方 3 层`, box.x + box.w / 2, box.y + 62);

    const bw = box.w - 40;
    const bx = box.x + 20;
    const freeLeft = this.progression.getFreeRevivesRemaining();
    const primaryLabel = ENABLE_ADS
      ? '看视频原地复活'
      : freeLeft > 0
        ? `每日限免复活 (剩 ${freeLeft}/3 次)`
        : '100 金币强力复活';

    this.drawButton(bx, box.y + 92, bw, 48, 'reward', primaryLabel, () => {
      this.actions.onReviveByPrimary();
    }, 15);

    if (this.progression.canShareReviveToday()) {
      this.drawButton(bx, box.y + 152, bw, 44, 'primary', '分享给好友免费复活', () => {
        this.actions.onReviveByShare();
      }, 14);
    }

    this.drawButton(bx, box.y + 216, bw, 42, 'neutral', '放弃并结算', () => {
      this.actions.onDeclineRevive();
    }, 14);
  }

  private drawVictoryModal(snap: GameSnapshot): void {
    const box = this.drawModalFrame(`第 ${snap.level} 关 通关成功！`, 280);
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.fillStyle = ICON_TOKENS.trophyGold;
    ctx.font = `700 24px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`${snap.score} 分`, box.x + box.w / 2, box.y + 72);

    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(
      `最高连击 x${snap.maxCombo} · 获得 +${snap.coinsEarnedThisRun} 金币  +${snap.stardustEarnedThisRun} 星尘`,
      box.x + box.w / 2,
      box.y + 106
    );

    const bw = box.w - 40;
    const bx = box.x + 20;
    this.drawButton(bx, box.y + 140, bw, 48, 'primary', '进入下一关', () => {
      this.actions.onStartMode('level');
    }, 16);
    this.drawButton(bx, box.y + 202, bw, 44, 'neutral', '返回主菜单', () => {
      this.actions.onReturnMenu();
    }, 14);
  }

  private drawGameOverModal(snap: GameSnapshot): void {
    const box = this.drawModalFrame('本局挑战结束', 280);
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `700 24px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`${snap.score} 分`, box.x + box.w / 2, box.y + 72);

    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(
      `最高连击 x${snap.maxCombo} · 获得 +${snap.coinsEarnedThisRun} 金币  +${snap.stardustEarnedThisRun} 星尘`,
      box.x + box.w / 2,
      box.y + 106
    );

    const bw = box.w - 40;
    const bx = box.x + 20;
    this.drawButton(bx, box.y + 140, bw, 48, 'primary', '再来一局', () => {
      this.actions.onStartMode(snap.mode);
    }, 16);
    this.drawButton(bx, box.y + 202, bw, 44, 'neutral', '返回主菜单', () => {
      this.actions.onReturnMenu();
    }, 14);
  }

  private drawShopModal(accent: string): void {
    const box = this.drawModalFrame('星际装扮商店', 520);
    const ctx = this.ctx;
    const pad = 16;

    // 顶部 Tab
    const tabW = (box.w - pad * 2 - 8) / 2;
    this.drawButton(
      box.x + pad,
      box.y + 54,
      tabW,
      36,
      this.shopTab === 'themes' ? 'primary' : 'neutral',
      `主题场景 (${THEMES.length})`,
      () => {
        this.shopTab = 'themes';
        this.shopScrollY = 0;
      },
      13
    );
    this.drawButton(
      box.x + pad + tabW + 8,
      box.y + 54,
      tabW,
      36,
      this.shopTab === 'skins' ? 'primary' : 'neutral',
      `萌宠皮肤 (${SKINS.length})`,
      () => {
        this.shopTab = 'skins';
        this.shopScrollY = 0;
      },
      13
    );

    const listX = box.x + pad;
    const listY = box.y + 102;
    const listW = box.w - pad * 2;
    const listH = box.h - 166;
    this.scrollArea = { x: listX, y: listY, w: listW, h: listH };

    const rowH = 74;
    const rowGap = 8;
    const totalCount = this.shopTab === 'themes' ? THEMES.length : SKINS.length;
    const contentH = totalCount * (rowH + rowGap);
    this.shopMaxScroll = Math.max(0, contentH - listH);
    this.shopScrollY = Math.min(this.shopScrollY, this.shopMaxScroll);

    ctx.save();
    ctx.beginPath();
    ctx.rect(listX, listY, listW, listH);
    ctx.clip();

    if (this.shopTab === 'themes') {
      THEMES.forEach((t, idx) => {
        const ry = listY + idx * (rowH + rowGap) - this.shopScrollY;
        if (ry + rowH < listY || ry > listY + listH) return;
        const unlocked = this.progression.isThemeUnlocked(t.id);
        const selected = this.progression.data.selectedThemeId === t.id;
        const cost = (t.adFastTrackCount ?? t.unlockTarget) * 250;

        this.drawListCard(listX, ry, listW, rowH, selected ? accent : SURFACE_TOKENS.borderSubtle, t.accentLightColor);
        ctx.textAlign = 'left';
        ctx.fillStyle = SURFACE_TOKENS.textPrimary;
        ctx.font = `700 14px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(t.name, listX + 54, ry + 26);

        ctx.fillStyle = SURFACE_TOKENS.textMuted;
        ctx.font = `400 11px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(t.tag, listX + 54, ry + 48);

        const btnLabel = selected ? '使用中' : unlocked ? '切换' : `${cost}币`;
        const semantic = selected ? 'neutral' : unlocked ? 'primary' : 'reward';
        if (ry + 19 >= listY && ry + 55 <= listY + listH) {
          this.drawButton(listX + listW - 84, ry + 19, 74, 36, semantic, btnLabel, () => {
            if (unlocked) {
              this.actions.onSelectTheme(t.id);
              this.showToast(`已切换主题：${t.name}`);
            } else if (this.progression.buyThemeWithCoins(t.id)) {
              this.actions.onSelectTheme(t.id);
              this.showToast(`已解锁并启用：${t.name}`);
            } else {
              this.showToast(`金币不足 ${cost}（${t.tag}）`);
            }
          }, 12);
        }
      });
    } else {
      SKINS.forEach((s, idx) => {
        const ry = listY + idx * (rowH + rowGap) - this.shopScrollY;
        if (ry + rowH < listY || ry > listY + listH) return;
        const unlocked = this.progression.isSkinUnlocked(s.id);
        const selected = this.progression.data.selectedSkinId === s.id;
        const cost = s.unlockType === 'coins' ? s.unlockTarget : s.unlockTarget * 250;

        this.drawListCard(listX, ry, listW, rowH, selected ? accent : RARITY_TOKENS[s.rarity].frameBorder, s.primaryColor);
        ctx.textAlign = 'left';
        ctx.fillStyle = SURFACE_TOKENS.textPrimary;
        ctx.font = `700 14px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(`[${s.rarity}] ${s.name}`, listX + 54, ry + 26);

        ctx.fillStyle = SURFACE_TOKENS.textMuted;
        ctx.font = `400 11px ${VISUAL_CONSTANTS.fontFamily}`;
        ctx.fillText(s.passiveText, listX + 54, ry + 48);

        const canBuyCoins = s.unlockType === 'coins' || s.unlockType === 'ad';
        const btnLabel = selected
          ? '出战中'
          : unlocked
            ? '出战'
            : canBuyCoins
              ? `${cost}币`
              : '签到/转盘';
        const semantic = selected ? 'neutral' : unlocked ? 'primary' : 'reward';
        if (ry + 19 >= listY && ry + 55 <= listY + listH) {
          this.drawButton(listX + listW - 84, ry + 19, 74, 36, semantic, btnLabel, () => {
            if (unlocked) {
              this.actions.onSelectSkin(s.id);
              this.showToast(`已出战：${s.name}`);
            } else if (canBuyCoins && this.progression.buySkinWithCoins(s.id, true)) {
              this.actions.onSelectSkin(s.id);
              this.showToast(`解锁成功：${s.name}`);
            } else {
              this.showToast(canBuyCoins ? `金币不足 ${cost}` : '请通过 7 日签到或幸运转盘获取');
            }
          }, 11);
        }
      });
    }

    ctx.restore();

    this.drawButton(box.x + pad, box.y + box.h - 52, box.w - pad * 2, 40, 'neutral', '关闭（可上下滑动列表）', () => {
      this.activeModal = null;
    }, 13);
  }

  private drawSignInModal(): void {
    const box = this.drawModalFrame('7 日登录好礼', 430);
    const ctx = this.ctx;
    const pad = 16;
    const colW = (box.w - pad * 2 - 8) / 2;

    SIGN_IN_REWARDS.forEach((r, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const rx = box.x + pad + col * (colW + 8);
      const ry = box.y + 56 + row * 64;
      const w = idx === 6 ? box.w - pad * 2 : colW;
      const claimed = idx < this.progression.data.signInDays;

      drawRoundRectPath(ctx, rx, ry, w, 56, VISUAL_CONSTANTS.radius.sm);
      ctx.fillStyle = SURFACE_TOKENS.bgCard;
      ctx.fill();
      ctx.strokeStyle = claimed ? ICON_TOKENS.successText : SURFACE_TOKENS.borderSubtle;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = claimed ? ICON_TOKENS.successText : SURFACE_TOKENS.textPrimary;
      ctx.font = `700 13px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText(`第 ${r.day} 天${claimed ? ' ✓' : ''}`, rx + 12, ry + 20);
      ctx.fillStyle = SURFACE_TOKENS.textMuted;
      ctx.font = `400 12px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText(r.label, rx + 12, ry + 40);
    });

    const canClaim = this.progression.canSignInToday();
    this.drawButton(
      box.x + pad,
      box.y + box.h - 104,
      box.w - pad * 2,
      44,
      canClaim ? 'reward' : 'neutral',
      canClaim ? '立即领取今日签到奖励' : '今日已签到，明天再来',
      () => {
        const res = this.progression.claimSignIn();
        this.showToast(res.ok ? `签到成功：获得 ${res.rewardLabel}` : '今日已领取过签到奖励');
      },
      14
    );

    this.drawButton(box.x + pad, box.y + box.h - 50, box.w - pad * 2, 38, 'neutral', '关闭', () => {
      this.activeModal = null;
    }, 13);
  }

  private drawWheelModal(): void {
    const box = this.drawModalFrame('幸运星际转盘', 310);
    const ctx = this.ctx;
    const spinsToday = this.progression.getWheelSpinsToday();
    const freeLeft = spinsToday === 0;

    ctx.textAlign = 'center';
    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText('奖池：SSR 炽焰小龙蛋 / 400金币 / 220金币 / 45星尘', box.x + box.w / 2, box.y + 78);

    ctx.fillStyle = ICON_TOKENS.trophyGold;
    ctx.font = `700 15px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`今日剩余抽奖次数：${Math.max(0, 6 - spinsToday)} / 6`, box.x + box.w / 2, box.y + 114);

    const pad = 20;
    const label = freeLeft ? '每日免费抽 1 次' : '80 金币抽 1 次';
    this.drawButton(box.x + pad, box.y + 152, box.w - pad * 2, 48, 'reward', label, () => {
      if (!freeLeft && !this.progression.spendCoins(80)) {
        this.showToast('金币不足 80，先闯关赚取金币吧');
        return;
      }
      const res = this.progression.spinWheel(false);
      this.showToast(res.ok ? `恭喜抽中：${res.rewardLabel}` : res.rewardLabel);
    }, 15);

    this.drawButton(box.x + pad, box.y + 216, box.w - pad * 2, 42, 'neutral', '关闭', () => {
      this.activeModal = null;
    }, 14);
  }

  private drawMonumentModal(accent: string): void {
    const box = this.drawModalFrame('星际纪念塔 & 战绩榜', 410);
    const ctx = this.ctx;
    const pad = 18;
    const lv = this.progression.data.monumentLevel;
    const cost = this.progression.getMonumentUpgradeCost();

    drawRoundRectPath(ctx, box.x + pad, box.y + 56, box.w - pad * 2, 110, VISUAL_CONSTANTS.radius.md);
    ctx.fillStyle = SURFACE_TOKENS.bgCard;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = accent;
    ctx.font = `700 16px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`星际纪念塔 Lv.${lv} / 20`, box.x + pad + 14, box.y + 82);

    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 12px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`升级消耗 ${cost} 星尘，立即回馈 +120 金币`, box.x + pad + 14, box.y + 108);

    this.drawButton(box.x + pad + 14, box.y + 124, box.w - pad * 2 - 28, 34, 'reward', `升级纪念塔 (${cost} 星尘)`, () => {
      if (this.progression.upgradeMonument()) {
        this.showToast(`纪念塔升至 Lv.${this.progression.data.monumentLevel}，获得 +120 金币`);
      } else {
        this.showToast(lv >= 20 ? '纪念塔已达最高等级' : `星尘不足 ${cost}`);
      }
    }, 13);

    // 个人与好友榜概要
    ctx.textAlign = 'left';
    ctx.fillStyle = SURFACE_TOKENS.textPrimary;
    ctx.font = `700 14px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText('我的最高战绩', box.x + pad, box.y + 194);

    const rows = [
      `主线最高进度：第 ${this.progression.data.currentLevel} 关`,
      `无尽模式最高分：${this.progression.data.bestEndlessScore} 分`,
      `累计完成局数：${this.progression.data.totalGamesPlayed} 局`
    ];
    rows.forEach((line, i) => {
      ctx.fillStyle = SURFACE_TOKENS.textMuted;
      ctx.font = `400 13px ${VISUAL_CONSTANTS.fontFamily}`;
      ctx.fillText(line, box.x + pad, box.y + 224 + i * 26);
    });

    this.drawButton(box.x + pad, box.y + box.h - 54, box.w - pad * 2, 42, 'neutral', '关闭', () => {
      this.activeModal = null;
    }, 14);
  }

  private drawSettingsModal(accent: string): void {
    const box = this.drawModalFrame('游戏设置', 320);
    const pad = 20;
    const s = this.progression.data.settings;

    this.drawButton(
      box.x + pad,
      box.y + 66,
      box.w - pad * 2,
      44,
      s.soundEnabled ? 'primary' : 'neutral',
      `合成音效：${s.soundEnabled ? '开启' : '关闭'}`,
      () => {
        s.soundEnabled = !s.soundEnabled;
        this.progression.save();
        this.actions.onSettingsChanged();
      },
      14
    );

    this.drawButton(
      box.x + pad,
      box.y + 122,
      box.w - pad * 2,
      44,
      s.vibrateEnabled ? 'primary' : 'neutral',
      `震动反馈：${s.vibrateEnabled ? '开启' : '关闭'}`,
      () => {
        s.vibrateEnabled = !s.vibrateEnabled;
        this.progression.save();
      },
      14
    );

    // 操控灵敏度三档切换
    const ctx = this.ctx;
    ctx.textAlign = 'left';
    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 12px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(`旋转灵敏度（当前 ${s.sensitivity.toFixed(1)}x）`, box.x + pad, box.y + 188);

    const levels = [0.7, 1.0, 1.4];
    const bw = (box.w - pad * 2 - 16) / 3;
    levels.forEach((val, idx) => {
      const active = Math.abs(s.sensitivity - val) < 0.05;
      this.drawButton(
        box.x + pad + idx * (bw + 8),
        box.y + 204,
        bw,
        36,
        active ? 'primary' : 'neutral',
        `${val.toFixed(1)}x`,
        () => {
          s.sensitivity = val;
          this.progression.save();
        },
        13
      );
    });

    void accent;
    this.drawButton(box.x + pad, box.y + box.h - 54, box.w - pad * 2, 42, 'neutral', '完成并返回', () => {
      this.activeModal = null;
    }, 14);
  }

  private drawAgeModal(): void {
    const box = this.drawModalFrame('适龄提示 (8+)', 280);
    const ctx = this.ctx;
    const lines = [
      '1. 本游戏是一款休闲益智类 3D 弹跳小游戏，',
      '   适用于年满 8 周岁及以上的用户。',
      '2. 游戏画面明快健康，无暴力、血腥内容，',
      '   不存在任何人民币充值或虚拟货币交易。',
      '3. 请合理安排游戏时间，注意保护视力。'
    ];
    ctx.textAlign = 'left';
    ctx.fillStyle = SURFACE_TOKENS.textMuted;
    ctx.font = `400 12px ${VISUAL_CONSTANTS.fontFamily}`;
    lines.forEach((l, idx) => {
      ctx.fillText(l, box.x + 22, box.y + 72 + idx * 24);
    });
    this.drawButton(box.x + 20, box.y + box.h - 54, box.w - 40, 42, 'primary', '我知道了', () => {
      this.activeModal = null;
    }, 14);
  }

  private drawListCard(x: number, y: number, w: number, h: number, borderColor: string, swatchColor: string): void {
    const ctx = this.ctx;
    drawRoundRectPath(ctx, x, y, w, h, VISUAL_CONSTANTS.radius.md);
    ctx.fillStyle = SURFACE_TOKENS.bgCard;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x + 28, y + h / 2, 16, 0, Math.PI * 2);
    ctx.fillStyle = swatchColor;
    ctx.fill();
    ctx.strokeStyle = SURFACE_TOKENS.outlineSoftDark;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  private drawPill(
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    border: string,
    text: string,
    textColor: string
  ): void {
    const ctx = this.ctx;
    drawRoundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.font = `700 12px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(text, x + w / 2, y + h / 2);
  }

  private drawButton(
    x: number,
    y: number,
    w: number,
    h: number,
    semantic: 'primary' | 'reward' | 'neutral',
    label: string,
    onTap: () => void,
    fontSize = 14
  ): void {
    const ctx = this.ctx;
    const tok = BUTTON_SEMANTIC_TOKENS[semantic];
    drawRoundRectPath(ctx, x, y, w, h, VISUAL_CONSTANTS.radius.md);
    ctx.fillStyle = tok.bg;
    ctx.fill();
    ctx.strokeStyle = tok.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = tok.text;
    ctx.font = `700 ${fontSize}px ${VISUAL_CONSTANTS.fontFamily}`;
    ctx.fillText(label, x + w / 2, y + h / 2, w - 12);

    this.hitBoxes.push({ x, y, w, h, onTap });
  }

  private drawToast(): void {
    const ctx = this.ctx;
    ctx.font = `700 13px ${VISUAL_CONSTANTS.fontFamily}`;
    const textW = ctx.measureText(this.toastText).width;
    const w = Math.min(this.width - 32, Math.max(140, textW + 28));
    const h = 34;
    const x = (this.width - w) / 2;
    const y = this.safeTop + 88;
    this.drawPill(x, y, w, h, SURFACE_TOKENS.bgModal, SURFACE_TOKENS.borderSubtle, this.toastText, SURFACE_TOKENS.textPrimary);
  }
}
