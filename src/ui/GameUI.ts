import { getDerivedThemeById, getSkinById, getThemeById, SIGN_IN_REWARDS, SKINS, THEMES } from '../core/catalog';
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
import { ActiveItemType, DailyTaskKey, GameMode, GameSnapshot, PreRunBuffType, TrailEffectId } from '../core/types';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';
import { ENABLE_ADS } from '../platform/createPlatformAdapter';
import { createSkinPreviewDataUrl } from '../renderer/proceduralTextures';
import { RARITY_TOKENS } from '../theme/tokens';
import { ICONS } from './icons';

type ActiveModal =
  | null
  | 'shop'
  | 'blindbox'
  | 'tasks'
  | 'rank'
  | 'signin'
  | 'wheel'
  | 'monument'
  | 'settings'
  | 'trial'
  | 'ad_sim';

export interface UIActions {
  onStartMode: (
    mode: GameMode,
    opts?: { trialThemeId?: string; trialSkinId?: string; startWithFever?: boolean; preRunBuffs?: PreRunBuffType[] }
  ) => void;
  onSelectTheme: (themeId: string) => void;
  onSelectSkin: (skinId: string) => void;
  onPause: () => void;
  onResume: () => void;
  onReturnMenu: () => void;
  onReviveByAd: () => void;
  onReviveByShare: () => void;
  onDeclineRevive: () => void;
  onClaimTripleReward: () => Promise<boolean>;
  onUseActiveItem: (type: ActiveItemType) => void;
  onSettingsChanged: () => void;
}

/**
 * 全局视觉规范 v1.3-final UI 控制器
 * 严格遵守：3语义纯色按钮、零渐变、选中态1px描边+内发光、稀有度不换卡片底色、零裸色值
 */
export class GameUI {
  private root: HTMLElement;
  private engine: HelixGameEngine;
  private progression: ProgressionManager;
  private platform: IPlatformAdapter;
  private actions: UIActions;

  private activeModal: ActiveModal = null;
  private shopTab: 'themes' | 'pets' | 'chars' | 'trails' = 'themes';
  private rankTab: 'friends' | 'group' | 'season' = 'friends';
  private selectedBuffs: Set<PreRunBuffType> = new Set();
  private lastBlindBoxSummary = '单抽 300 币 · 十连 2700 币保底 SR/SSR';
  private rewardTripled = false;
  private toastText = '';
  private toastTimer?: number;

  private pendingTrial?: {
    mode: GameMode;
    themeId?: string;
    skinId?: string;
    title: string;
    desc: string;
  };

  private adSimState?: {
    placement: string;
    rewardDesc: string;
    remaining: number;
    onDone: (completed: boolean) => void;
    timerId?: number;
  };

  private skinPreviewCache = new Map<string, string>();

  constructor(
    root: HTMLElement,
    engine: HelixGameEngine,
    progression: ProgressionManager,
    platform: IPlatformAdapter,
    actions: UIActions
  ) {
    this.root = root;
    this.engine = engine;
    this.progression = progression;
    this.platform = platform;
    this.actions = actions;

    for (const s of SKINS) {
      this.skinPreviewCache.set(s.id, createSkinPreviewDataUrl(s));
    }
  }

  public showToast(msg: string): void {
    this.toastText = msg;
    this.render();
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastText = '';
      this.render();
    }, 2200);
  }

  public resetRunFlags(): void {
    this.rewardTripled = false;
  }

  public openSimulatedAdModal(
    placement: string,
    rewardDesc: string,
    onDone: (completed: boolean) => void
  ): void {
    if (this.adSimState?.timerId) window.clearInterval(this.adSimState.timerId);
    this.adSimState = {
      placement,
      rewardDesc,
      remaining: 3,
      onDone
    };
    this.activeModal = 'ad_sim';
    this.render();

    this.adSimState.timerId = window.setInterval(() => {
      if (!this.adSimState) return;
      this.adSimState.remaining -= 1;
      if (this.adSimState.remaining <= 0) {
        window.clearInterval(this.adSimState.timerId);
        this.adSimState.timerId = undefined;
      }
      this.render();
    }, 1000);
  }

  public maybePromptTrialThenStart(mode: GameMode): void {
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
    if (!ENABLE_ADS) {
      this.actions.onStartMode(mode, { preRunBuffs: buffList });
      return;
    }
    const lockedSkins = SKINS.filter((s) => !this.progression.isSkinUnlocked(s.id));
    const lockedThemes = THEMES.filter((t) => !this.progression.isThemeUnlocked(t.id));
    const shouldOffer =
      this.progression.canWatchAd('trial').allowed &&
      this.progression.data.totalGamesPlayed > 0 &&
      this.progression.data.totalGamesPlayed % 3 === 0 &&
      (lockedSkins.length > 0 || lockedThemes.length > 0);

    if (!shouldOffer) {
      this.actions.onStartMode(mode);
      return;
    }

    const pickSkin = lockedSkins[Math.floor(Math.random() * lockedSkins.length)];
    const pickTheme = lockedThemes[Math.floor(Math.random() * lockedThemes.length)];
    this.pendingTrial = {
      mode,
      skinId: pickSkin?.id,
      themeId: pickTheme?.id,
      title: pickSkin ? `免费试用「${pickSkin.name}」` : `免费体验「${pickTheme.name}」`,
      desc: pickSkin
        ? `观看 1 次激励视频，本局免费体验 ${pickSkin.rarity} 限定角色 + 开局狂热护体`
        : `观看 1 次激励视频，本局畅玩限定主题「${pickTheme.name}」+ 开局狂热护体`
    };
    this.activeModal = 'trial';
    this.render();
  }

  public render(): void {
    const snap = this.engine.getSnapshot();
    const save = this.progression.data;

    this.root.innerHTML = `
      ${this.toastText ? `<div class="toast">${this.toastText}</div>` : ''}
      ${this.renderTopBar(snap)}
      ${snap.status === 'playing' ? this.renderPlayingHud(snap) : ''}
      ${snap.status === 'menu' ? this.renderMainMenu() : ''}
      ${snap.status === 'paused' ? this.renderPauseModal() : ''}
      ${snap.status === 'revive' ? this.renderReviveModal(snap) : ''}
      ${snap.status === 'victory' || snap.status === 'gameover' ? this.renderResultModal(snap) : ''}
      ${this.renderActiveModal()}
      ${snap.status === 'playing' && save.totalGamesPlayed <= 2 ? '<div class="drag-hint">左右滑动旋转螺旋塔 · 连穿 3 层触发火球破板</div>' : ''}
    `;

    this.bindEvents(snap);
  }

  private renderTopBar(snap: GameSnapshot): string {
    const save = this.progression.data;
    return `
      <div class="top-bar pointer-auto">
        <div style="display:flex;gap:6px;align-items:center;">
          <div class="pill">${ICONS.coin}<span>${save.coins}</span></div>
          <div class="pill">${ICONS.stardust}<span>${save.stardust}</span></div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          ${snap.status === 'playing' ? `<button class="icon-btn" data-action="pause" title="暂停">${ICONS.pause}</button>` : ''}
          <button class="icon-btn" data-action="toggle-sound" title="${save.settings.soundEnabled ? '点击静音' : '点击开启音效'}">${save.settings.soundEnabled ? ICONS.soundOn : ICONS.soundOff}</button>
          <button class="icon-btn" data-action="open-settings" title="设置">${ICONS.settings}</button>
        </div>
      </div>
    `;
  }

  private renderPlayingHud(snap: GameSnapshot): string {
    const progressPct =
      snap.mode === 'endless'
        ? 100
        : Math.min(100, Math.round(((snap.totalLayers - 1 - snap.remainingLayers) / Math.max(1, snap.totalLayers - 1)) * 100));

    const modeLabel =
      snap.mode === 'endless'
        ? `无尽冲榜 · 最高 ${snap.bestScore}`
        : snap.mode === 'daily'
          ? `每日挑战 · 剩余 ${snap.remainingLayers} 层`
          : `第 ${snap.level} 关 · 剩余 ${snap.remainingLayers} 层`;

    return `
      <div class="hud-center">
        <div class="hud-score">${snap.score}</div>
        <div class="hud-sub">
          <span>${modeLabel}</span>
          ${snap.hasShield ? `<span style="display:inline-flex;align-items:center;gap:3px;color:var(--ico-shield);">${ICONS.shield}护盾</span>` : ''}
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${progressPct}%"></div>
        </div>
        <div class="fever-track" title="狂热蓄力条">
          <div class="fever-fill" style="width:${Math.round(snap.feverEnergy)}%"></div>
        </div>
        ${
          snap.isFeverActive
            ? `<div class="combo-banner">${ICONS.flame} 狂热破冰钻无敌 ${snap.feverRemainingSec.toFixed(1)}s</div>`
            : snap.freezeRemainingSec > 0
              ? `<div class="combo-banner">${ICONS.snowflake} 时间冰冻 ${snap.freezeRemainingSec.toFixed(1)}s</div>`
              : snap.combo >= 2
                ? `<div class="combo-banner">${ICONS.flame} COMBO x${snap.combo} ${snap.isFireball ? '· 火球破板' : ''}</div>`
                : ''
        }
      </div>
      ${this.renderActiveItemDock(snap)}
    `;
  }

  private renderActiveItemDock(snap: GameSnapshot): string {
    const items = this.progression.data.items;
    const renderBtn = (type: ActiveItemType, label: string, icon: string, isActive: boolean) => {
      const count = items[type];
      const emptyLabel = ENABLE_ADS ? '广告+1' : `${ECONOMY.ITEM_COIN_COST[type]}币`;
      const badge = count > 0 ? `<span class="skill-badge">${count}</span>` : `<span class="skill-badge ad-tag">${emptyLabel}</span>`;
      return `
        <button class="skill-btn ${isActive ? 'is-selected' : ''}" data-use-item="${type}">
          ${badge}
          ${icon}
          <span class="skill-name">${label}</span>
        </button>
      `;
    };

    return `
      <div class="item-dock pointer-auto">
        ${renderBtn('freeze', '时间冰冻', ICONS.snowflake, snap.freezeRemainingSec > 0)}
        ${renderBtn('drill', '破冰钻头', ICONS.drill, snap.isFeverActive)}
        ${renderBtn('shield', '能量护盾', ICONS.shield, snap.hasShield)}
      </div>
    `;
  }

  private renderMainMenu(): string {
    const save = this.progression.data;
    const theme = getThemeById(save.selectedThemeId);
    const skin = getSkinById(save.selectedSkinId);
    const canSign = this.progression.canSignInToday();
    const spinsLeft = Math.max(0, 6 - this.progression.getWheelSpinsToday());
    const chapter = getChapterInfo(save.currentLevel);

    return `
      <div class="menu-overlay pointer-auto">
        <div class="brand-hero">
          <div class="brand-badge">${chapter.title}${chapter.isBossLevel ? ' · BOSS塔' : ''}</div>
          <div class="brand-title">星际萌宠弹跳塔</div>
          <div class="brand-sub">当前主题：${theme.name} ｜ 出战角色：${skin.name}</div>
        </div>

        <div class="side-dock left">
          <button class="dock-btn" data-action="open-shop">
            ${ICONS.palette}
            <span>主题萌宠</span>
          </button>
          <button class="dock-btn" data-action="open-blindbox">
            ${ICONS.star}
            <span>星际盲盒</span>
          </button>
          <button class="dock-btn" data-action="open-signin">
            ${canSign ? '<span class="red-dot"></span>' : ''}
            ${ICONS.calendar}
            <span>7日签到</span>
          </button>
          <button class="dock-btn" data-action="open-wheel">
            ${spinsLeft > 0 ? '<span class="red-dot"></span>' : ''}
            ${ICONS.wheel}
            <span>幸运转盘</span>
          </button>
        </div>

        <div class="side-dock right">
          <button class="dock-btn" data-action="open-tasks">
            ${this.progression.hasClaimableDailyTask() ? '<span class="red-dot"></span>' : ''}
            ${ICONS.check}
            <span>每日任务</span>
          </button>
          <button class="dock-btn" data-action="open-rank">
            ${ICONS.trophy}
            <span>排行榜</span>
          </button>
          <button class="dock-btn" data-action="open-monument">
            ${ICONS.tower}
            <span>纪念塔Lv${save.monumentLevel}</span>
          </button>
          ${
            !save.favoriteRewardClaimed
              ? `<button class="dock-btn" data-action="claim-favorite">
                  <span class="red-dot"></span>
                  ${ICONS.star}
                  <span>收藏领奖</span>
                </button>`
              : ''
          }
        </div>

        <div class="menu-bottom">
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:8px;">
            ${PRE_RUN_BUFFS.map((b) => {
              const active = this.selectedBuffs.has(b.id);
              return `<button class="mini-btn ${active ? 'reward' : 'neutral'}" data-toggle-buff="${b.id}" style="font-size:11px;padding:6px 2px;">${b.shortLabel}<br/>${b.cost}币</button>`;
            }).join('')}
          </div>
          <button class="btn btn-primary" data-action="start-level">
            ${ICONS.play} 开始第 ${save.currentLevel} 关
          </button>
          <div class="mode-row">
            <button class="btn btn-neutral" data-action="start-endless">
              ${ICONS.infinity} 无尽冲榜
            </button>
            <button class="btn btn-neutral" data-action="start-daily">
              ${ICONS.calendar} 每日挑战 ${this.progression.isDailyCompletedToday() ? '(已完成)' : ''}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private renderPauseModal(): string {
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card" style="text-align:center;">
          <div class="modal-title" style="justify-content:center;margin-bottom:16px;">游戏已暂停</div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            <button class="btn btn-primary compact" data-action="resume">${ICONS.play} 继续挑战</button>
            <button class="btn btn-neutral" data-action="return-menu">${ICONS.home} 返回主菜单</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderReviveModal(snap: GameSnapshot): string {
    const shareLeft = this.progression.getShareRevivesRemaining();
    const coinCost = this.progression.getNextCoinReviveCost();
    const streak = this.progression.data.winStreak ?? 0;
    const shareBtn =
      shareLeft > 0
        ? `<button class="btn btn-reward" data-action="revive-share">${ICONS.share} 分享给好友继续挑战（今日剩 ${shareLeft}/3 次）</button>`
        : `<button class="btn btn-neutral" disabled>${ICONS.share} 今日分享复活已达上限 (3/3)</button>`;
    const primaryBtns = ENABLE_ADS
      ? `<button class="btn btn-reward" data-action="revive-ad">${ICONS.video} 观看广告强力复活（炸穿下3层 + 无敌）</button>
         ${shareBtn}`
      : `${shareBtn}
         <button class="btn btn-primary compact" data-action="revive-ad">${ICONS.coin} 消耗 ${coinCost} 金币强力复活</button>`;

    const subDesc =
      streak >= 3
        ? `当前 ${streak} 连胜火焰中！复活即可保住连胜金币加成`
        : snap.mode === 'endless'
          ? `当前得分 ${snap.score}，离打破纪录近在咫尺`
          : `仅剩 ${snap.remainingLayers} 层即可征服本关`;

    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card" style="text-align:center;">
          <div class="modal-badge-ico">${ICONS.shield}</div>
          <div class="modal-title" style="justify-content:center;">距离通关仅差一步</div>
          <div style="font-size:14px;color:var(--text-muted);margin:8px 0 16px;">
            ${subDesc}
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${primaryBtns}
            <button class="btn btn-neutral" data-action="decline-revive">放弃复活，进入结算</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderResultModal(snap: GameSnapshot): string {
    const isWin = snap.status === 'victory';
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card" style="text-align:center;">
          <div class="modal-badge-ico">${isWin ? ICONS.trophy : ICONS.flame}</div>
          <div class="modal-title" style="justify-content:center;">${isWin ? `第 ${snap.level} 关挑战成功` : '本局挑战结束'}</div>
          <div style="font-size:36px;font-weight:700;color:var(--ico-trophy);margin:8px 0;">${snap.score} 分</div>
          <div style="font-size:14px;color:var(--text-muted);margin-bottom:14px;display:flex;justify-content:center;align-items:center;gap:10px;">
            <span>最高连击 x${snap.maxCombo}</span>
            <span style="display:inline-flex;align-items:center;gap:3px;">${ICONS.coin}+${snap.coinsEarnedThisRun}</span>
            <span style="display:inline-flex;align-items:center;gap:3px;">${ICONS.stardust}+${snap.stardustEarnedThisRun}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${
              ENABLE_ADS
                ? !this.rewardTripled
                  ? `<button class="btn btn-reward" data-action="triple-reward">
                      ${ICONS.video} 看广告 3 倍领取本局奖励
                    </button>`
                  : `<div class="pill" style="justify-content:center;color:var(--ico-success);">${ICONS.check} 已成功领取 3 倍奖励</div>`
                : ''
            }
            <button class="btn btn-primary compact" data-action="${isWin ? 'start-level' : 'retry-mode'}">
              ${isWin ? `${ICONS.play} 挑战第 ${this.progression.data.currentLevel} 关` : `${ICONS.retry} 再来一局`}
            </button>
            <div class="mode-row">
              <button class="btn btn-neutral" data-action="share-score">${ICONS.share} 炫耀战绩</button>
              <button class="btn btn-neutral" data-action="return-menu">${ICONS.home} 主菜单</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderActiveModal(): string {
    if (!this.activeModal) return '';
    if (this.activeModal === 'shop') return this.renderShopModal();
    if (this.activeModal === 'blindbox') return this.renderBlindBoxModal();
    if (this.activeModal === 'tasks') return this.renderTasksModal();
    if (this.activeModal === 'rank') return this.renderRankModal();
    if (this.activeModal === 'signin') return this.renderSignInModal();
    if (this.activeModal === 'wheel') return this.renderWheelModal();
    if (this.activeModal === 'monument') return this.renderMonumentModal();
    if (this.activeModal === 'settings') return this.renderSettingsModal();
    if (this.activeModal === 'trial') return this.renderTrialModal();
    if (this.activeModal === 'ad_sim') return this.renderAdSimModal();
    return '';
  }

  private renderShopModal(): string {
    const save = this.progression.data;
    let gridHtml = '';

    if (this.shopTab === 'themes') {
      gridHtml = THEMES.map((t) => {
        const derived = getDerivedThemeById(t.id);
        const unlocked = this.progression.isThemeUnlocked(t.id);
        const equipped = save.selectedThemeId === t.id;
        const adKey = `theme_${t.id}`;
        const adProg = this.progression.getAdProgress(adKey);
        const adNeed = t.adFastTrackCount ?? t.unlockTarget;

        let btnHtml = '';
        if (equipped) {
          btnHtml = `<button class="mini-btn is-selected">使用中</button>`;
        } else if (unlocked) {
          btnHtml = `<button class="mini-btn primary" data-select-theme="${t.id}">立即切换</button>`;
        } else if (t.unlockType === 'ad' || t.adFastTrackCount) {
          const themeCost = getThemeCoinCost(t.id, adNeed);
          btnHtml = ENABLE_ADS
            ? `<button class="mini-btn reward" data-ad-theme="${t.id}">看广告解锁 (${adProg}/${adNeed})</button>`
            : `<button class="mini-btn reward" data-ad-theme="${t.id}">${themeCost} 金币解锁</button>`;
        } else {
          btnHtml = `<button class="mini-btn neutral" disabled>${t.tag}</button>`;
        }

        const displayTag = ENABLE_ADS
          ? t.tag
          : t.unlockType === 'ad'
            ? '金币解锁'
            : t.unlockType === 'signin'
              ? `签到${t.unlockTarget}天解锁`
              : t.unlockType === 'daily'
                ? `每日挑战${t.unlockTarget}天`
                : t.tag;

        // 预览卡严格遵守 v1.3：>=85% 冷调派生底色 + 居中微型螺旋塔 + <=15% 面积 AccentLightColor 边缘光与主题结构符号
        return `
          <div class="item-card ${equipped ? 'is-selected' : ''}">
            <div class="theme-swatch" style="background-color:${derived.bgTop};">
              ${this.renderThemePreviewSvg(derived)}
              <span class="theme-swatch-tag">${displayTag}</span>
            </div>
            <div class="item-name">${t.name}</div>
            <div class="item-desc">${t.desc}</div>
            ${btnHtml}
          </div>
        `;
      }).join('');
    } else if (this.shopTab === 'pets' || this.shopTab === 'chars') {
      const list = SKINS.filter((s) =>
        this.shopTab === 'pets' ? s.category === 'pet' : s.category !== 'pet'
      );
      gridHtml = list
        .map((s) => {
          const unlocked = this.progression.isSkinUnlocked(s.id);
          const equipped = save.selectedSkinId === s.id;
          const adProg = this.progression.getAdProgress(`skin_${s.id}`);
          const preview = this.skinPreviewCache.get(s.id) ?? '';
          const raritySpec = RARITY_TOKENS[s.rarity];
          const starLv = this.progression.getSkinStar(s.id);
          const upReq = getSkinStarUpgradeCost(starLv, save.starShards);
          const starHtml = unlocked
            ? `<div style="font-size:11px;color:var(--ico-trophy);margin-bottom:4px;">${'★'.repeat(starLv)}${'☆'.repeat(5 - starLv)}</div>`
            : '';
          let btnHtml = '';
          if (unlocked) {
            const equipBtn = equipped
              ? `<button class="mini-btn is-selected" style="flex:1;">出战中</button>`
              : `<button class="mini-btn primary" style="flex:1;" data-select-skin="${s.id}">出战</button>`;
            const upBtn =
              starLv >= 5
                ? `<button class="mini-btn neutral" style="flex:1;" disabled>满星5★</button>`
                : `<button class="mini-btn reward" style="flex:1;" data-upgrade-skin="${s.id}">升星 ${upReq.coins}币</button>`;
            btnHtml = `<div style="display:flex;gap:4px;">${equipBtn}${upBtn}</div>`;
          } else if (s.unlockType === 'coins') {
            btnHtml = `<button class="mini-btn reward" data-buy-skin="${s.id}">${s.unlockTarget} 金币解锁</button>`;
          } else if (s.unlockType === 'ad') {
            const skinCost = getSkinCoinCost(s.id, s.unlockType, s.unlockTarget);
            btnHtml = ENABLE_ADS
              ? `<button class="mini-btn reward" data-ad-skin="${s.id}">看广告 (${adProg}/${s.unlockTarget})</button>`
              : `<button class="mini-btn reward" data-ad-skin="${s.id}">${skinCost} 金币解锁</button>`;
          } else if (s.unlockType === 'signin') {
            btnHtml = `<button class="mini-btn reward" data-action="open-signin">7日签到领取</button>`;
          } else {
            btnHtml = `<button class="mini-btn reward" data-action="open-wheel">幸运转盘抽取</button>`;
          }

          // 稀有度只用左上角标 + 预览框运行时边框表达，严禁更换卡片底色
          return `
            <div class="item-card ${equipped ? 'is-selected' : ''}">
              <span class="rarity-tag" style="background-color:${raritySpec.badgeBg};color:${raritySpec.badgeText};">${s.rarity}</span>
              <div class="skin-avatar-frame" style="border:1px solid ${raritySpec.frameBorder};">
                <img class="skin-avatar" src="${s.toapiAvatarPath || preview}" onerror="this.onerror=null;this.src='${preview}'" alt="${s.name}" />
              </div>
              <div class="item-name">${s.name}</div>
              ${starHtml}
              <div class="item-desc">${s.passiveText}</div>
              ${btnHtml}
            </div>
          `;
        })
        .join('');
    }

    if (this.shopTab === 'trails') {
      gridHtml = TRAIL_EFFECTS.map((tr) => {
        const unlocked = this.progression.isTrailUnlocked(tr.id);
        const equipped = save.selectedTrailId === tr.id;
        return `
          <div class="item-card ${equipped ? 'is-selected' : ''}">
            <div class="item-name">${tr.name}</div>
            <div class="item-desc">${tr.desc}</div>
            <button class="mini-btn ${equipped ? 'is-selected' : unlocked ? 'primary' : 'reward'}" data-trail-id="${tr.id}">
              ${equipped ? '使用中' : unlocked ? '立即装备' : `${tr.cost} 金币解锁`}
            </button>
          </div>
        `;
      }).join('');
    }

    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title">${ICONS.palette} 主题与原创萌宠馆</div>
            <button class="icon-btn" data-action="close-modal">${ICONS.close}</button>
          </div>
          <div class="tabs">
            <button class="tab-btn ${this.shopTab === 'themes' ? 'is-selected' : ''}" data-shop-tab="themes">主题馆</button>
            <button class="tab-btn ${this.shopTab === 'pets' ? 'is-selected' : ''}" data-shop-tab="pets">萌宠馆</button>
            <button class="tab-btn ${this.shopTab === 'chars' ? 'is-selected' : ''}" data-shop-tab="chars">人物神兽</button>
            <button class="tab-btn ${this.shopTab === 'trails' ? 'is-selected' : ''}" data-shop-tab="trails">特效馆</button>
          </div>
          <div class="card-grid">${gridHtml}</div>
        </div>
      </div>
    `;
  }

  private renderBlindBoxModal(): string {
    const shards = this.progression.data.starShards;
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card" style="text-align:center;">
          <div class="modal-header">
            <div class="modal-title">${ICONS.star} 星际盲盒机</div>
            <button class="icon-btn" data-action="close-modal">${ICONS.close}</button>
          </div>
          <div class="modal-badge-ico">${ICONS.star}</div>
          <div style="font-size:14px;font-weight:700;color:var(--ico-trophy);margin-bottom:6px;">
            星辉碎片：${shards}（满 20 碎片升星享 5 折金币优惠）
          </div>
          <div style="font-size:13px;color:var(--text-muted);margin-bottom:16px;line-height:1.5;">
            ${this.lastBlindBoxSummary}
          </div>
          <div style="display:flex;gap:10px;">
            <button class="btn btn-primary compact" style="flex:1;" data-action="pull-box-1">单抽 (${ECONOMY.BLIND_BOX_SINGLE_COST}币)</button>
            <button class="btn btn-reward" style="flex:1;" data-action="pull-box-10">十连保底 (${ECONOMY.BLIND_BOX_TEN_COST}币)</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderTasksModal(): string {
    const tasks = this.progression.getDailyTasks();
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title">${ICONS.check} 每日任务中心</div>
            <button class="icon-btn" data-action="close-modal">${ICONS.close}</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${tasks
              .map(
                (t) => `
              <div class="item-card" style="display:flex;justify-content:space-between;align-items:center;text-align:left;padding:10px 12px;">
                <div>
                  <div class="item-name" style="margin:0 0 4px;">${t.title} (${t.progress}/${t.target})</div>
                  <div class="item-desc" style="margin:0;">奖励：+${t.rewardCoins} 金币 · +${t.rewardStardust} 星尘</div>
                </div>
                <button class="mini-btn ${t.done && !t.claimed ? 'reward' : 'neutral'}" data-claim-task="${t.key}" ${t.done && !t.claimed ? '' : 'disabled'}>
                  ${t.claimed ? '已领取' : t.done ? '领取' : '进行中'}
                </button>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  /** 为每套主题绘制微型 3D 螺旋塔 + 专属结构符号与点缀粒子（总光效面积 <= 12%，零裸色值） */
  private renderThemePreviewSvg(derived: ReturnType<typeof getDerivedThemeById>): string {
    const { bgBottom, pillarAlbedo, diskAlbedo, fxAccent, patternId } = derived;

    let motif = '';
    if (patternId === 'sakura') {
      motif = `
        <ellipse cx="132" cy="18" rx="5" ry="2.6" transform="rotate(-25 132 18)" fill="${fxAccent}" opacity="0.85"/>
        <ellipse cx="146" cy="34" rx="4.2" ry="2.2" transform="rotate(30 146 34)" fill="${fxAccent}" opacity="0.65"/>
        <ellipse cx="32" cy="54" rx="4.5" ry="2.2" transform="rotate(-15 32 54)" fill="${fxAccent}" opacity="0.6"/>
      `;
    } else if (patternId === 'cyber') {
      motif = `
        <path d="M122 14h22v14h-12M16 56h18v-10" stroke="${fxAccent}" stroke-width="1.3" opacity="0.7" fill="none"/>
        <rect x="142" y="26" width="4" height="4" transform="rotate(45 144 28)" fill="${fxAccent}" opacity="0.85"/>
      `;
    } else if (patternId === 'porcelain') {
      motif = `
        <path d="M116 20q10-8 20 0t20 0M14 58q10-6 20 0" stroke="${fxAccent}" stroke-width="1.4" opacity="0.75" fill="none"/>
        <circle cx="136" cy="48" r="2.2" fill="${fxAccent}" opacity="0.7"/>
      `;
    } else if (patternId === 'ocean') {
      motif = `
        <path d="M138 0l-22 76M152 0l-20 76" stroke="${fxAccent}" stroke-width="1.2" opacity="0.22"/>
        <circle cx="134" cy="24" r="4" stroke="${fxAccent}" stroke-width="1.3" fill="none" opacity="0.8"/>
        <circle cx="144" cy="40" r="2.4" stroke="${fxAccent}" stroke-width="1.2" fill="none" opacity="0.65"/>
      `;
    } else if (patternId === 'galaxy') {
      motif = `
        <path d="M136 14v10M131 19h10M148 36v6M145 39h6M26 52v8M22 56h8" stroke="${fxAccent}" stroke-width="1.4" stroke-linecap="round" opacity="0.9"/>
      `;
    } else if (patternId === 'lava') {
      motif = `
        <path d="M128 54l6-12 5 6 7-16" stroke="${fxAccent}" stroke-width="1.5" fill="none" opacity="0.8"/>
        <circle cx="136" cy="18" r="2.2" fill="${fxAccent}" opacity="0.9"/>
        <circle cx="146" cy="28" r="1.8" fill="${fxAccent}" opacity="0.7"/>
        <circle cx="30" cy="46" r="2" fill="${fxAccent}" opacity="0.75"/>
      `;
    } else if (patternId === 'glacier') {
      motif = `
        <polygon points="138,14 145,18 145,26 138,30 131,26 131,18" stroke="${fxAccent}" stroke-width="1.3" fill="none" opacity="0.85"/>
        <polygon points="28,48 33,51 33,57 28,60 23,57 23,51" stroke="${fxAccent}" stroke-width="1.1" fill="none" opacity="0.6"/>
      `;
    } else {
      // jelly 晶透果冻折射泡泡
      motif = `
        <circle cx="136" cy="22" r="5" fill="${fxAccent}" opacity="0.32"/>
        <circle cx="136" cy="22" r="5" stroke="${fxAccent}" stroke-width="1.2" fill="none" opacity="0.85"/>
        <circle cx="146" cy="38" r="2.6" fill="${fxAccent}" opacity="0.7"/>
        <circle cx="28" cy="54" r="3" fill="${fxAccent}" opacity="0.5"/>
      `;
    }

    return `
      <svg class="theme-swatch-svg" viewBox="0 0 160 76" preserveAspectRatio="none">
        <rect x="0" y="38" width="160" height="38" fill="${bgBottom}" opacity="0.65"/>
        <!-- 中心哑光科技立柱 -->
        <rect x="69" y="0" width="22" height="76" fill="${pillarAlbedo}"/>
        <!-- 3 层错位螺旋圆盘 + 右上35° 边缘亮光 -->
        <ellipse cx="80" cy="60" rx="40" ry="9" fill="${diskAlbedo}" stroke="${fxAccent}" stroke-width="1.3" stroke-opacity="0.75"/>
        <path d="M40 42 A40 9 0 0 1 112 37 L96 42 A18 4 0 0 0 64 42 Z" fill="${diskAlbedo}" stroke="${fxAccent}" stroke-width="1.3" stroke-opacity="0.85"/>
        <ellipse cx="80" cy="25" rx="34" ry="7.5" fill="${diskAlbedo}" stroke="${fxAccent}" stroke-width="1.5" stroke-opacity="0.95"/>
        <!-- 顶部落点柔光点 -->
        <ellipse cx="80" cy="24" rx="9" ry="2.6" fill="${fxAccent}" opacity="0.85"/>
        ${motif}
      </svg>
    `;
  }

  private renderRankModal(): string {
    const save = this.progression.data;
    const entries = this.platform.getLeaderboard(
      this.rankTab,
      save.bestEndlessScore,
      save.currentLevel
    );

    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title">${ICONS.trophy} 微信排行榜</div>
            <button class="icon-btn" data-action="close-modal">${ICONS.close}</button>
          </div>
          <div class="tabs">
            <button class="tab-btn ${this.rankTab === 'friends' ? 'is-selected' : ''}" data-rank-tab="friends">好友榜</button>
            <button class="tab-btn ${this.rankTab === 'group' ? 'is-selected' : ''}" data-rank-tab="group">微信群榜</button>
            <button class="tab-btn ${this.rankTab === 'season' ? 'is-selected' : ''}" data-rank-tab="season">赛季全服</button>
          </div>
          <div class="rank-list">
            ${entries
              .map(
                (e, i) => `
              <div class="rank-row ${e.isSelf ? 'self' : ''}">
                <div class="rank-num">${i + 1}</div>
                <div class="rank-avatar" style="background-color:${e.avatarBg};">${e.avatarEmoji}</div>
                <div style="flex:1;">
                  <div style="font-size:14px;font-weight:700;">${e.name}</div>
                  <div style="font-size:11px;color:var(--text-muted);">主线第 ${e.level} 关</div>
                </div>
                <div style="font-size:14px;font-weight:700;color:var(--ico-trophy);">${e.score}</div>
              </div>
            `
              )
              .join('')}
          </div>
          <button class="btn btn-primary compact" style="width:100%;margin-top:12px;" data-action="share-pk">
            ${ICONS.share} 分享到微信群发起 PK
          </button>
        </div>
      </div>
    `;
  }

  private renderSignInModal(): string {
    const claimedDays = this.progression.data.signInDays;
    const canClaim = this.progression.canSignInToday();
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title">${ICONS.calendar} 7 日登录豪礼</div>
            <button class="icon-btn" data-action="close-modal">${ICONS.close}</button>
          </div>
          <div class="sign-grid">
            ${SIGN_IN_REWARDS.map(
              (r) => `
              <div class="sign-cell ${r.day === 7 ? 'day7' : ''} ${r.day <= claimedDays ? 'claimed' : ''}">
                <div style="color:var(--ico-trophy);">第${r.day}天</div>
                <div style="margin-top:4px;">${r.label}</div>
                <div style="margin-top:4px;color:${r.day <= claimedDays ? 'var(--ico-success)' : 'var(--text-muted)'};">${r.day <= claimedDays ? '已领取' : '待领取'}</div>
              </div>
            `
            ).join('')}
          </div>
          <button class="btn ${canClaim ? 'btn-reward' : 'btn-neutral'}" style="width:100%;" data-action="claim-signin" ${canClaim ? '' : 'disabled'}>
            ${canClaim ? `立即领取第 ${claimedDays + 1} 天奖励` : '今日已签到，明天记得回来领大奖'}
          </button>
        </div>
      </div>
    `;
  }

  private renderWheelModal(): string {
    const used = this.progression.getWheelSpinsToday();
    const freeQuota = ENABLE_ADS ? 1 : 2;
    const isFree = used < freeQuota;
    const left = Math.max(0, 6 - used);
    const paidLabel = ENABLE_ADS
      ? `${ICONS.video} 看激励广告再抽 1 次`
      : `${ICONS.coin} 消耗 ${ECONOMY.WHEEL_SPIN_COIN_COST} 金币再抽 1 次`;
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card" style="text-align:center;">
          <div class="modal-header">
            <div class="modal-title">${ICONS.wheel} 每日幸运转盘</div>
            <button class="icon-btn" data-action="close-modal">${ICONS.close}</button>
          </div>
          <div class="modal-badge-ico">${ICONS.wheel}</div>
          <div style="font-size:14px;color:var(--text-muted);margin-bottom:14px;line-height:1.5;">
            奖池含：<b>SSR 炽焰小龙蛋</b>、${ECONOMY.WHEEL_BIG_COINS} 金币大奖、星尘补给<br/>今日剩余次数：${left} / 6
          </div>
          <button class="btn ${left === 0 ? 'btn-neutral' : 'btn-reward'}" style="width:100%;" data-action="spin-wheel" ${left === 0 ? 'disabled' : ''}>
            ${left === 0 ? '今日次数已用完' : isFree ? `免费抽取 1 次（剩 ${freeQuota - used} 次免费）` : paidLabel}
          </button>
        </div>
      </div>
    `;
  }

  private renderMonumentModal(): string {
    const save = this.progression.data;
    const starCost = this.progression.getMonumentUpgradeCost();
    const coinCost = this.progression.getMonumentUpgradeCoinCost();
    const bonusPct = Math.round(getMonumentScoreBonusRate(save.monumentLevel) * 100);
    const canUp = save.monumentLevel < 20 && save.stardust >= starCost && save.coins >= coinCost;
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card" style="text-align:center;">
          <div class="modal-header">
            <div class="modal-title">${ICONS.tower} 我的星际纪念塔</div>
            <button class="icon-btn" data-action="close-modal">${ICONS.close}</button>
          </div>
          <div class="modal-badge-ico">${ICONS.tower}</div>
          <div style="font-size:18px;font-weight:700;color:var(--ui-accent);">当前等级 Lv.${save.monumentLevel} / 20（全局得分 +${bonusPct}%）</div>
          <div style="font-size:14px;color:var(--text-muted);margin:8px 0 14px;line-height:1.45;">
            消耗星尘与金币升级纪念塔，每升 1 级永久提升 +3% 全局得分（冲榜神器）
          </div>
          <button class="btn ${canUp ? 'btn-primary compact' : 'btn-neutral'}" style="width:100%;" data-action="upgrade-monument" ${canUp ? '' : 'disabled'}>
            ${ICONS.stardust} ${starCost} 星尘 + ${coinCost} 金币升级
          </button>
        </div>
      </div>
    `;
  }

  private renderSettingsModal(): string {
    const s = this.progression.data.settings;
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title">${ICONS.settings} 游戏设置与数据</div>
            <button class="icon-btn" data-action="close-modal">${ICONS.close}</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:12px;font-size:14px;">
            <label style="display:flex;justify-content:space-between;align-items:center;">
              <span>解压合成音效</span>
              <input type="checkbox" id="set-sound" ${s.soundEnabled ? 'checked' : ''} />
            </label>
            <label style="display:flex;justify-content:space-between;align-items:center;">
              <span>穿层震动反馈</span>
              <input type="checkbox" id="set-vibrate" ${s.vibrateEnabled ? 'checked' : ''} />
            </label>
            <label>
              <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
                <span>旋转灵敏度</span>
                <span>${s.sensitivity.toFixed(1)}x</span>
              </div>
              <input type="range" id="set-sens" min="0.6" max="1.8" step="0.1" value="${s.sensitivity}" style="width:100%;" />
            </label>
            ${
              ENABLE_ADS
                ? `<div class="pill" style="justify-content:space-between;">
                    <span>今日激励广告额度</span>
                    <b>${this.progression.getDailyAdUsage().used} / ${this.progression.getDailyAdUsage().limit} 次</b>
                  </div>
                  <div class="pill" style="justify-content:space-between;">
                    <span>历史累计观看激励广告</span>
                    <b>${this.progression.data.totalAdsWatched} 次</b>
                  </div>`
                : `<div class="pill" style="justify-content:space-between;">
                    <span>当前模式</span>
                    <b>第一版纯净无广告体验</b>
                  </div>`
            }
            <button class="btn btn-primary compact" data-action="subscribe-msg">${ICONS.bell} 开启好友超越回流提醒</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderTrialModal(): string {
    if (!this.pendingTrial) return '';
    return `
      <div class="modal-backdrop pointer-auto">
        <div class="modal-card" style="text-align:center;">
          <div class="modal-badge-ico">${ICONS.star}</div>
          <div class="modal-title" style="justify-content:center;">${this.pendingTrial.title}</div>
          <div style="font-size:14px;color:var(--text-muted);margin:10px 0 16px;">${this.pendingTrial.desc}</div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            <button class="btn btn-reward" data-action="accept-trial">${ICONS.video} 看广告免费试用 + 开局满狂热</button>
            <button class="btn btn-neutral" data-action="skip-trial">暂不需要，直接开始</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderAdSimModal(): string {
    if (!this.adSimState) return '';
    const done = this.adSimState.remaining <= 0;
    return `
      <div class="modal-backdrop pointer-auto" style="z-index:50;">
        <div class="modal-card" style="text-align:center;">
          <div style="font-size:11px;font-weight:700;color:var(--ui-accent);margin-bottom:10px;">微信激励视频模拟 · ${this.adSimState.placement}</div>
          <div class="modal-badge-ico">${ICONS.video}</div>
          <div class="modal-title" style="justify-content:center;">${done ? '广告播放完成' : `奖励发放倒计时 ${this.adSimState.remaining} 秒`}</div>
          <div style="font-size:14px;color:var(--text-muted);margin:8px 0 16px;">完成后获得：${this.adSimState.rewardDesc}</div>
          <div style="display:flex;gap:10px;">
            <button class="btn btn-neutral" style="flex:1;" data-action="ad-cancel">提前关闭</button>
            <button class="btn ${done ? 'btn-reward' : 'btn-neutral'}" style="flex:1;" data-action="ad-claim" ${done ? '' : 'disabled'}>
              ${done ? '领取奖励' : `等待 ${this.adSimState.remaining}s`}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(snap: GameSnapshot): void {
    this.root.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
      el.onclick = async () => {
        const act = el.dataset.action;
        switch (act) {
          case 'start-level':
            this.maybePromptTrialThenStart('level');
            break;
          case 'start-endless':
            this.maybePromptTrialThenStart('endless');
            break;
          case 'start-daily':
            this.maybePromptTrialThenStart('daily');
            break;
          case 'retry-mode':
            this.actions.onStartMode(snap.mode);
            break;
          case 'pause':
            this.actions.onPause();
            break;
          case 'toggle-sound': {
            const next = !this.progression.data.settings.soundEnabled;
            this.progression.data.settings.soundEnabled = next;
            this.progression.save();
            this.actions.onSettingsChanged();
            this.showToast(next ? '已开启游戏音效' : '已静音');
            this.render();
            break;
          }
          case 'resume':
            this.actions.onResume();
            break;
          case 'return-menu':
            this.activeModal = null;
            this.actions.onReturnMenu();
            break;
          case 'revive-ad':
            this.actions.onReviveByAd();
            break;
          case 'revive-share':
            this.actions.onReviveByShare();
            break;
          case 'decline-revive':
            this.actions.onDeclineRevive();
            break;
          case 'triple-reward': {
            if (this.rewardTripled) break;
            const claimed = await this.actions.onClaimTripleReward();
            if (claimed) {
              this.rewardTripled = true;
              this.render();
            }
            break;
          }
          case 'share-score':
            await this.platform.shareToFriend({
              title: `我在《星际萌宠弹跳塔》打出 ${snap.score} 分，连穿 ${snap.maxCombo} 层，敢来超越我吗？`
            });
            break;
          case 'share-pk':
            await this.platform.shareToFriend({
              title: `群内 PK！来看看谁能破掉我的 ${this.progression.data.bestEndlessScore} 分记录！`
            });
            break;
          case 'open-shop':
            this.activeModal = 'shop';
            this.render();
            break;
          case 'open-rank':
            this.activeModal = 'rank';
            this.render();
            break;
          case 'open-signin':
            this.activeModal = 'signin';
            this.render();
            break;
          case 'open-wheel':
            this.activeModal = 'wheel';
            this.render();
            break;
          case 'open-blindbox':
            this.activeModal = 'blindbox';
            this.render();
            break;
          case 'open-tasks':
            this.activeModal = 'tasks';
            this.render();
            break;
          case 'pull-box-1': {
            const res = this.progression.pullBlindBox(1);
            if (res.ok) this.lastBlindBoxSummary = res.message;
            this.showToast(res.message);
            this.render();
            break;
          }
          case 'pull-box-10': {
            const res = this.progression.pullBlindBox(10);
            if (res.ok) this.lastBlindBoxSummary = res.message;
            this.showToast(res.message);
            this.render();
            break;
          }
          case 'open-monument':
            this.activeModal = 'monument';
            this.render();
            break;
          case 'open-settings':
            this.activeModal = 'settings';
            this.render();
            break;
          case 'close-modal':
            this.activeModal = null;
            this.render();
            break;
          case 'claim-signin': {
            const res = this.progression.claimSignIn();
            if (res.ok) this.showToast(`签到成功，获得 ${res.rewardLabel}`);
            this.render();
            break;
          }
          case 'spin-wheel': {
            const freeQuota = ENABLE_ADS ? 1 : 2;
            const isFree = this.progression.getWheelSpinsToday() < freeQuota;
            if (!isFree) {
              if (!ENABLE_ADS) {
                if (!this.progression.spendCoins(ECONOMY.WHEEL_SPIN_COIN_COST)) {
                  this.showToast(`金币不足 ${ECONOMY.WHEEL_SPIN_COIN_COST}，闯关或签到可获取`);
                  return;
                }
              } else {
                const quota = this.progression.canWatchAd('wheel');
                if (!quota.allowed) {
                  this.showToast(quota.reason ?? '今日转盘广告次数已用完');
                  return;
                }
                const ok = await this.platform.showRewardedVideoAd('lucky_wheel', '幸运转盘抽奖 1 次');
                if (!ok) return;
              }
            }
            const res = this.progression.spinWheel(!isFree && ENABLE_ADS);
            this.showToast(res.ok ? `恭喜抽中：${res.rewardLabel}` : res.rewardLabel);
            this.render();
            break;
          }
          case 'upgrade-monument':
            if (this.progression.upgradeMonument()) {
              const pct = Math.round(getMonumentScoreBonusRate(this.progression.data.monumentLevel) * 100);
              this.showToast(`纪念塔升级成功！永久全局得分 +${pct}%`);
              this.render();
            }
            break;
          case 'claim-favorite':
            if (this.progression.claimFavoriteReward()) {
              this.showToast(`已收藏到“我的小程序”，发放 ${ECONOMY.COLLECTION_REWARD_COINS} 金币 + 40 星尘`);
              this.render();
            }
            break;
          case 'subscribe-msg':
            await this.platform.requestSubscribeReminder();
            break;
          case 'accept-trial': {
            const trial = this.pendingTrial;
            if (!trial) return;
            const quota = this.progression.canWatchAd('trial');
            if (!quota.allowed) {
              this.activeModal = null;
              this.pendingTrial = undefined;
              this.showToast(quota.reason ?? '今日试用次数已用完');
              this.actions.onStartMode(trial.mode);
              return;
            }
            const ok = await this.platform.showRewardedVideoAd('trial_start', trial.title);
            this.activeModal = null;
            this.pendingTrial = undefined;
            if (ok) {
              this.progression.recordAdWatched('trial');
              this.actions.onStartMode(trial.mode, {
                trialThemeId: trial.themeId,
                trialSkinId: trial.skinId,
                startWithFever: true
              });
            } else {
              this.actions.onStartMode(trial.mode);
            }
            break;
          }
          case 'skip-trial': {
            const mode = this.pendingTrial?.mode ?? 'level';
            this.activeModal = null;
            this.pendingTrial = undefined;
            this.actions.onStartMode(mode);
            break;
          }
          case 'ad-cancel':
            if (this.adSimState) {
              if (this.adSimState.timerId) window.clearInterval(this.adSimState.timerId);
              const cb = this.adSimState.onDone;
              this.adSimState = undefined;
              this.activeModal = null;
              this.render();
              cb(false);
            }
            break;
          case 'ad-claim':
            if (this.adSimState && this.adSimState.remaining <= 0) {
              const cb = this.adSimState.onDone;
              this.adSimState = undefined;
              this.activeModal = null;
              this.render();
              cb(true);
            }
            break;
        }
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-use-item]').forEach((el) => {
      el.onclick = () => {
        const type = el.dataset.useItem as ActiveItemType;
        this.actions.onUseActiveItem(type);
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-toggle-buff]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.toggleBuff as PreRunBuffType;
        if (this.selectedBuffs.has(id)) {
          this.selectedBuffs.delete(id);
        } else {
          this.selectedBuffs.add(id);
        }
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-upgrade-skin]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.upgradeSkin!;
        const res = this.progression.upgradeSkinStar(id);
        this.showToast(res.message);
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-trail-id]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.trailId as TrailEffectId;
        const res = this.progression.buyOrSelectTrail(id);
        this.showToast(res.message);
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-claim-task]').forEach((el) => {
      el.onclick = () => {
        const key = el.dataset.claimTask as DailyTaskKey;
        const res = this.progression.claimDailyTask(key);
        this.showToast(res.message);
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-shop-tab]').forEach((el) => {
      el.onclick = () => {
        this.shopTab = el.dataset.shopTab as 'themes' | 'pets' | 'chars' | 'trails';
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>('[data-rank-tab]').forEach((el) => {
      el.onclick = () => {
        this.rankTab = el.dataset.rankTab as 'friends' | 'group' | 'season';
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-select-theme]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.selectTheme!;
        this.actions.onSelectTheme(id);
        this.showToast(`已切换主题：${getThemeById(id).name}`);
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>('[data-ad-theme]').forEach((el) => {
      el.onclick = async () => {
        const id = el.dataset.adTheme!;
        const theme = getThemeById(id);
        if (!ENABLE_ADS) {
          if (this.progression.buyThemeWithCoins(id)) {
            this.actions.onSelectTheme(id);
            this.showToast(`已用金币解锁并切换主题「${theme.name}」`);
            this.render();
          } else {
            this.showToast('金币不足，闯关或抽奖可快速获取');
          }
          return;
        }
        const quota = this.progression.canWatchAd('unlock');
        if (!quota.allowed) {
          this.showToast(quota.reason ?? '今日解锁广告次数已用完');
          return;
        }
        const ok = await this.platform.showRewardedVideoAd('unlock_theme', `推进「${theme.name}」解锁进度`);
        if (!ok) return;
        const res = this.progression.advanceThemeAdUnlock(id);
        if (res.unlocked) {
          this.actions.onSelectTheme(id);
          this.showToast(`永久解锁并切换主题「${theme.name}」`);
        } else {
          this.showToast(`解锁进度 ${res.current}/${res.target}，再看 ${res.target - res.current} 次永久解锁`);
        }
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-select-skin]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.selectSkin!;
        this.actions.onSelectSkin(id);
        this.showToast(`已切换角色：${getSkinById(id).name}`);
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLElement>('[data-buy-skin]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.buySkin!;
        if (this.progression.buySkinWithCoins(id)) {
          this.actions.onSelectSkin(id);
          this.showToast(`成功解锁角色「${getSkinById(id).name}」`);
        } else {
          this.showToast('金币不足，闯关或抽奖可快速获取');
        }
      };
    });
    this.root.querySelectorAll<HTMLElement>('[data-ad-skin]').forEach((el) => {
      el.onclick = async () => {
        const id = el.dataset.adSkin!;
        const skin = getSkinById(id);
        if (!ENABLE_ADS) {
          if (this.progression.buySkinWithCoins(id, true)) {
            this.actions.onSelectSkin(id);
            this.showToast(`已用金币解锁角色「${skin.name}」`);
            this.render();
          } else {
            this.showToast('金币不足，闯关或抽奖可快速获取');
          }
          return;
        }
        const quota = this.progression.canWatchAd('unlock');
        if (!quota.allowed) {
          this.showToast(quota.reason ?? '今日解锁广告次数已用完');
          return;
        }
        const ok = await this.platform.showRewardedVideoAd('unlock_skin', `推进「${skin.name}」解锁进度`);
        if (!ok) return;
        const res = this.progression.advanceSkinAdUnlock(id);
        if (res.unlocked) {
          this.actions.onSelectSkin(id);
          this.showToast(`永久解锁角色「${skin.name}」`);
        } else {
          this.showToast(`解锁进度 ${res.current}/${res.target}`);
        }
        this.render();
      };
    });

    const soundEl = this.root.querySelector<HTMLInputElement>('#set-sound');
    if (soundEl) {
      soundEl.onchange = () => {
        this.progression.data.settings.soundEnabled = soundEl.checked;
        this.progression.save();
        this.actions.onSettingsChanged();
      };
    }
    const vibEl = this.root.querySelector<HTMLInputElement>('#set-vibrate');
    if (vibEl) {
      vibEl.onchange = () => {
        this.progression.data.settings.vibrateEnabled = vibEl.checked;
        this.progression.save();
        this.actions.onSettingsChanged();
      };
    }
    const sensEl = this.root.querySelector<HTMLInputElement>('#set-sens');
    if (sensEl) {
      sensEl.oninput = () => {
        this.progression.data.settings.sensitivity = Number(sensEl.value);
        this.progression.save();
        this.render();
      };
    }
  }
}
