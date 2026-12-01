import './styles.css';
import { ECONOMY } from './core/economy';
import { HelixGameEngine } from './core/gameEngine';
import { ProgressionManager } from './core/progression';
import { GameMode, PreRunBuffType } from './core/types';
import { createPlatformAdapter, ENABLE_ADS } from './platform/createPlatformAdapter';
import { WebAdapter } from './platform/WebAdapter';
import { HelixRenderer } from './renderer/HelixRenderer';
import { SoundFX } from './renderer/soundFX';
import { EFFECT_TOKENS } from './theme/effects';
import { GameUI } from './ui/GameUI';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiLayer = document.getElementById('ui-layer') as HTMLElement;

const platform = createPlatformAdapter();
const progression = new ProgressionManager(platform);
const sound = new SoundFX();
sound.enabled = progression.data.settings.soundEnabled;

let ui: GameUI;
let renderer: HelixRenderer;
let runsSinceInterstitial = 0;

const engine = new HelixGameEngine(progression, {
  onBounce: (kind, layerIndex) => {
    if (kind === 'spring') {
      sound.playSpring();
      if (progression.data.settings.vibrateEnabled) platform.vibrateShort('medium');
      renderer.addBounceSplatter(layerIndex, engine, EFFECT_TOKENS.springBase);
    } else if (kind === 'fragileCrack') {
      sound.playBounce();
      if (progression.data.settings.vibrateEnabled) platform.vibrateShort('light');
      renderer.addBounceSplatter(layerIndex, engine, EFFECT_TOKENS.fragileBase);
      ui.showToast('裂纹冰板已开裂，再踩一次直接碎裂穿层');
    } else if (kind === 'shieldBreak') {
      sound.playSmash();
      if (progression.data.settings.vibrateEnabled) platform.vibrateShort('heavy');
      ui.showToast('护盾生效，成功抵挡一次致命撞击');
    } else if (kind === 'boostRing') {
      sound.playPowerUp();
      if (progression.data.settings.vibrateEnabled) platform.vibrateShort('heavy');
      ui.showToast('加速传送环！无敌冲穿 3 层 + 狂热 +40%');
    } else if (kind === 'coinFever') {
      sound.playVictory();
      if (progression.data.settings.vibrateEnabled) platform.vibrateShort('medium');
      ui.showToast('金币狂欢层！爆发 +15 金币雨');
    } else if (kind === 'treasureLocked') {
      sound.playBounce();
      renderer.addBounceSplatter(layerIndex, engine);
      ui.showToast('神秘宝箱！需火球 3 连穿或破冰钻头砸开');
    } else {
      sound.playBounce();
      renderer.addBounceSplatter(layerIndex, engine);
    }
  },
  onLayerPass: (_layer, combo, isFireball, isFever) => {
    sound.playPass(combo);
    if (progression.data.settings.vibrateEnabled) {
      platform.vibrateShort(isFever || isFireball ? 'medium' : 'light');
    }
    renderer.ensureLayersRendered(engine);
  },
  onLayerShatter: (layer, smash) => {
    if (smash) sound.playSmash();
    renderer.shatterLayer(layer, smash);
  },
  onNearMiss: (bonusScore) => {
    ui.showToast(`惊险擦边绝杀！额外 +${bonusScore} 分`);
  },
  onTreasureOpen: (coins, shards) => {
    sound.playVictory();
    if (progression.data.settings.vibrateEnabled) platform.vibrateShort('heavy');
    ui.showToast(`砸开神秘宝箱！获得 +${coins} 金币 + ${shards} 星辉碎片`);
  },
  onShieldPickup: (layerIndex) => {
    sound.playPowerUp();
    renderer.removeShieldPickup(layerIndex);
    ui.showToast('获得能量护盾，可抵挡一次危险撞击');
  },
  onFeverStart: () => {
    sound.playPowerUp();
    if (progression.data.settings.vibrateEnabled) platform.vibrateShort('heavy');
    ui.showToast('狂热巨球启动，3.2秒无敌碾碎前方楼层');
  },
  onFriendSurpassed: (name) => {
    ui.showToast(`已超越好友「${name}」`);
  },
  onRevivePrompt: () => {
    sound.playFail();
    if (progression.data.settings.vibrateEnabled) platform.vibrateShort('heavy');
  },
  onVictory: (snap) => {
    sound.playVictory();
    platform.submitScoreToLeaderboard(snap.score, progression.data.currentLevel);
    maybeShowInterstitial();
  },
  onGameOver: (snap) => {
    sound.playFail();
    platform.submitScoreToLeaderboard(snap.score, progression.data.currentLevel);
    maybeShowInterstitial();
  },
  onStateChange: () => {
    ui?.render();
  }
});

renderer = new HelixRenderer(
  canvas,
  progression.data.selectedThemeId,
  progression.data.selectedSkinId
);

function startMode(
  mode: GameMode,
  opts?: { trialThemeId?: string; trialSkinId?: string; startWithFever?: boolean; preRunBuffs?: PreRunBuffType[] }
): void {
  ui.resetRunFlags();

  // 生成塔内好友阵亡标记（直观呈现社交超越感）
  const friends = platform.getLeaderboard('friends', 0, 1).filter((f) => !f.isSelf);
  const friendMarkers = friends.slice(0, 3).map((f, idx) => ({
    layerIndex: 4 + idx * 5,
    name: f.name,
    avatarColor: f.avatarBg,
    score: f.score
  }));

  engine.startRun({
    mode,
    trialThemeId: opts?.trialThemeId,
    trialSkinId: opts?.trialSkinId,
    startWithFever: opts?.startWithFever,
    preRunBuffs: opts?.preRunBuffs,
    friendMarkers
  });

  renderer.applyTheme(engine.getActiveThemeId());
  renderer.applySkin(engine.getActiveSkinId());
  renderer.syncTowerFromEngine(engine);
  ui.render();
}

function maybeShowInterstitial(): void {
  if (!ENABLE_ADS) return;
  runsSinceInterstitial += 1;
  // 克制频控：新手前 2 局绝不弹插屏，之后每 3 局结算展示 1 次
  if (progression.data.totalGamesPlayed >= 3 && runsSinceInterstitial >= 3) {
    runsSinceInterstitial = 0;
    platform.showInterstitialAd();
  }
}

ui = new GameUI(uiLayer, engine, progression, platform, {
  onStartMode: startMode,
  onSelectTheme: (themeId) => {
    progression.data.selectedThemeId = themeId;
    progression.save();
    renderer.applyTheme(themeId);
    renderer.syncTowerFromEngine(engine);
  },
  onSelectSkin: (skinId) => {
    progression.data.selectedSkinId = skinId;
    progression.save();
    renderer.applySkin(skinId);
  },
  onPause: () => engine.pause(),
  onResume: () => engine.resume(),
  onReturnMenu: () => {
    engine.setMenuMode();
    renderer.applyTheme(progression.data.selectedThemeId);
    renderer.applySkin(progression.data.selectedSkinId);
    ui.render();
  },
  onReviveByAd: async () => {
    if (!ENABLE_ADS) {
      // 第一版无流量主模式：不免费，当日阶梯金币价（300 -> 500 -> 800）强力复活
      const res = progression.payCoinRevive();
      if (res.ok) {
        engine.reviveAndBlast();
        sound.playPowerUp();
        ui.showToast(`已消耗 ${res.cost} 金币强力复活（炸穿下3层 + 无敌）`);
        return;
      }
      ui.showToast(`金币不足 ${res.cost}，闯关或签到可获得金币`);
      return;
    }
    const quota = progression.canWatchAd('revive');
    if (!quota.allowed) {
      ui.showToast(quota.reason ?? '今日复活激励次数已达上限');
      return;
    }
    const ok = await platform.showRewardedVideoAd('revive_blast', '原地复活并炸碎下方 3 层 + 无敌护体');
    if (ok) {
      progression.recordAdWatched('revive');
      engine.reviveAndBlast();
      sound.playPowerUp();
    }
  },
  onReviveByShare: async () => {
    if (!progression.canShareReviveToday()) {
      ui.showToast('今日分享复活次数已用完（每日限 3 次），可使用金币继续');
      return;
    }
    const snap = engine.getSnapshot();
    const ok = await platform.shareToFriend({
      title: `星际萌宠弹跳塔 · 我正在挑战第 ${snap.level} 关，一起来玩吧！`,
      query: 'from=game_share'
    });
    if (ok && progression.recordShareRevive()) {
      engine.reviveAndBlast();
      sound.playPowerUp();
      ui.showToast(`复活成功，已炸穿下方 3 层（今日剩 ${progression.getShareRevivesRemaining()}/3 次）`);
    }
  },
  onDeclineRevive: () => engine.declineRevive(),
  onClaimTripleReward: async () => {
    const quota = progression.canWatchAd('triple');
    if (!quota.allowed) {
      ui.showToast(quota.reason ?? '今日 3 倍领取次数已达上限');
      return false;
    }
    const ok = await platform.showRewardedVideoAd('triple_reward', '本局金币与星尘 3 倍领取');
    if (ok) {
      const extra = engine.claimMultipliedRewards(3);
      ui.showToast(`3 倍领取成功，额外获得 ${extra.extraCoins} 金币、${extra.extraStardust} 星尘`);
      return true;
    }
    return false;
  },
  onUseActiveItem: async (type) => {
    const labels = {
      freeze: '时间冰冻（冻结机关5秒+缓速）',
      drill: '破冰钻头（无敌砸穿前方楼层）',
      shield: '能量护盾（抵挡一次危险撞击）'
    };
    if (type === 'shield' && engine.getSnapshot().hasShield) {
      ui.showToast('当前已拥有护盾保护，无需重复开启');
      return;
    }
    if (progression.data.items[type] <= 0) {
      if (!ENABLE_ADS) {
        const itemCost = ECONOMY.ITEM_COIN_COST[type];
        if (!progression.spendCoins(itemCost)) {
          ui.showToast(`金币不足 ${itemCost}，闯关或签到可获取`);
          return;
        }
        progression.grantItem(type, 1, false);
        ui.showToast(`已消耗 ${itemCost} 金币购买 1 个${labels[type]}`);
      } else {
        const quota = progression.canWatchAd('item');
        if (!quota.allowed) {
          ui.showToast(quota.reason ?? '今日道具补充次数已用完');
          return;
        }
        engine.pause();
        const ok = await platform.showRewardedVideoAd(`item_${type}`, `免费领取 2 个「${labels[type]}」`);
        engine.resume();
        if (!ok) return;
        progression.grantItem(type, 2, true);
        ui.showToast(`已领取 2 个${labels[type]}`);
      }
    }
    if (progression.consumeItem(type)) {
      engine.activateItem(type);
      sound.playPowerUp();
      if (progression.data.settings.vibrateEnabled) platform.vibrateShort('medium');
      ui.showToast(`已释放：${labels[type]}`);
      ui.render();
    }
  },
  onSettingsChanged: () => {
    sound.enabled = progression.data.settings.soundEnabled;
  }
});

if (platform instanceof WebAdapter) {
  platform.bindUIHandlers({
    onShowAdModal: (placement, rewardDesc, onDone) => {
      ui.openSimulatedAdModal(placement, rewardDesc, onDone);
    },
    onToast: (msg) => ui.showToast(msg)
  });
}

// 初始化菜单背景预览塔
engine.startRun({ mode: 'level' });
engine.setMenuMode();
renderer.syncTowerFromEngine(engine);
ui.render();

// 触摸 & 鼠标水平拖拽旋转控制（完美兼容手机单指与 PC 鼠标）
let isDragging = false;
let lastPointerX = 0;

const shell = document.getElementById('phone-shell')!;
shell.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('button, input, .modal-card')) return;
  isDragging = true;
  lastPointerX = e.clientX;
});

window.addEventListener('pointermove', (e) => {
  if (!isDragging || engine.getStatus() !== 'playing') return;
  const dx = e.clientX - lastPointerX;
  lastPointerX = e.clientX;
  engine.rotateTower(dx * 0.0115);
});

window.addEventListener('pointerup', () => {
  isDragging = false;
});

// 键盘左右方向键 / A D 辅助调试
const keys = { left: false, right: false };
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
});

window.addEventListener('resize', () => renderer.resize());

// 主游戏循环
let lastTime = performance.now();
function loop(now: number): void {
  const dt = (now - lastTime) / 1000;
  lastTime = now;

  if (engine.getStatus() === 'playing') {
    if (keys.left) engine.rotateTower(-2.6 * dt);
    if (keys.right) engine.rotateTower(2.6 * dt);
  }

  engine.update(dt);
  renderer.render(engine, dt);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
