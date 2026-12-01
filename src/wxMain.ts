import './wx/wxShim';
import { wxEnv } from './wx/wxShim';
import { HelixGameEngine } from './core/gameEngine';
import { ProgressionManager } from './core/progression';
import { GameMode } from './core/types';
import { createPlatformAdapter, ENABLE_ADS } from './platform/createPlatformAdapter';
import { HelixRenderer } from './renderer/HelixRenderer';
import { SoundFX } from './renderer/soundFX';
import { EFFECT_TOKENS } from './theme/effects';
import { WxGameUI } from './wx/WxGameUI';

interface WxTouchEvent {
  touches: Array<{ clientX: number; clientY: number }>;
  changedTouches: Array<{ clientX: number; clientY: number }>;
}

declare const wx: {
  onTouchStart(cb: (e: WxTouchEvent) => void): void;
  onTouchMove(cb: (e: WxTouchEvent) => void): void;
  onTouchEnd(cb: (e: WxTouchEvent) => void): void;
  onTouchCancel?(cb: (e: WxTouchEvent) => void): void;
  onHide?(cb: () => void): void;
  onShareAppMessage?(cb: () => { title: string; imageUrl?: string }): void;
};

const platform = createPlatformAdapter();
const progression = new ProgressionManager(platform);
const sound = new SoundFX();
sound.enabled = progression.data.settings.soundEnabled;

let ui: WxGameUI;
let renderer: HelixRenderer;
let runsSinceInterstitial = 0;

function maybeShowInterstitial(): void {
  if (!ENABLE_ADS) return;
  runsSinceInterstitial += 1;
  if (progression.data.totalGamesPlayed >= 3 && runsSinceInterstitial >= 3) {
    runsSinceInterstitial = 0;
    platform.showInterstitialAd();
  }
}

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
  onShieldPickup: (layerIndex) => {
    sound.playPowerUp();
    renderer.removeShieldPickup(layerIndex);
    ui.showToast('获得能量护盾，可抵挡一次危险撞击');
  },
  onFeverStart: () => {
    sound.playPowerUp();
    if (progression.data.settings.vibrateEnabled) platform.vibrateShort('heavy');
    ui.showToast('狂热巨球启动，无敌碾碎前方楼层');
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
    ui?.markDirty();
  }
});

try {
  renderer = new HelixRenderer(
    wxEnv.screenCanvas,
    progression.data.selectedThemeId,
    progression.data.selectedSkinId
  );
} catch (err) {
  console.error('[WX_BOOT_ERROR] HelixRenderer 初始化失败:', err);
  throw err;
}

function startMode(mode: GameMode): void {
  const friends = platform.getLeaderboard('friends', 0, 1).filter((f) => !f.isSelf);
  const friendMarkers = friends.slice(0, 3).map((f, idx) => ({
    layerIndex: 4 + idx * 5,
    name: f.name,
    avatarColor: f.avatarBg,
    score: f.score
  }));

  engine.startRun({ mode, friendMarkers });
  renderer.applyTheme(engine.getActiveThemeId());
  renderer.applySkin(engine.getActiveSkinId());
  renderer.syncTowerFromEngine(engine);
  ui.markDirty();
}

ui = new WxGameUI(
  wxEnv.sysInfo,
  wxEnv.menuRect ? wxEnv.menuRect.bottom : null,
  engine,
  progression,
  platform,
  {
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
      ui.markDirty();
    },
    onReviveByPrimary: async () => {
      if (!ENABLE_ADS) {
        if (progression.consumeFreeRevive()) {
          engine.reviveAndBlast();
          sound.playPowerUp();
          ui.showToast(`每日限免复活成功（剩 ${progression.getFreeRevivesRemaining()}/3 次）`);
          return;
        }
        if (progression.spendCoins(100)) {
          engine.reviveAndBlast();
          sound.playPowerUp();
          ui.showToast('已消耗 100 金币强力复活');
          return;
        }
        ui.showToast('今日免费复活已用完，且金币不足 100');
        return;
      }
      const quota = progression.canWatchAd('revive');
      if (!quota.allowed) {
        ui.showToast(quota.reason ?? '今日复活激励次数已达上限');
        return;
      }
      const ok = await platform.showRewardedVideoAd('revive_blast', '原地复活');
      if (ok) {
        progression.recordAdWatched('revive');
        engine.reviveAndBlast();
        sound.playPowerUp();
      }
    },
    onReviveByShare: async () => {
      const ok = await platform.shareToFriend({
        title: '救命！我离通关就差最后几层，帮我点一下免费复活！'
      });
      if (ok) {
        progression.recordShareRevive();
        engine.reviveAndBlast();
        sound.playPowerUp();
      }
    },
    onDeclineRevive: () => engine.declineRevive(),
    onUseActiveItem: async (type) => {
      const labels = {
        freeze: '时间冰冻',
        drill: '破冰钻头',
        shield: '能量护盾'
      };
      if (type === 'shield' && engine.getSnapshot().hasShield) {
        ui.showToast('当前已拥有护盾保护');
        return;
      }
      if (progression.data.items[type] <= 0) {
        if (!ENABLE_ADS) {
          if (!progression.spendCoins(80)) {
            ui.showToast('金币不足 80，闯关或签到可获取');
            return;
          }
          progression.grantItem(type, 2, false);
        } else {
          const ok = await platform.showRewardedVideoAd(`item_${type}`, `领取2个${labels[type]}`);
          if (!ok) return;
          progression.grantItem(type, 2, true);
        }
      }
      if (progression.consumeItem(type)) {
        engine.activateItem(type);
        sound.playPowerUp();
        if (progression.data.settings.vibrateEnabled) platform.vibrateShort('medium');
        ui.showToast(`已释放：${labels[type]}`);
      }
    },
    onSettingsChanged: () => {
      sound.enabled = progression.data.settings.soundEnabled;
    }
  }
);

renderer.setAfterRenderHook((glRenderer) => {
  ui.renderOverlay(glRenderer);
});

// 注册微信右上角胶囊分享与切后台自动暂停
if (typeof wx.onShareAppMessage === 'function') {
  wx.onShareAppMessage(() => ({
    title: '星际萌宠弹跳塔：快来挑战超解压 3D 螺旋弹跳！',
    imageUrl: 'assets/share_cover.jpg'
  }));
}

if (typeof wx.onHide === 'function') {
  wx.onHide(() => {
    isDraggingTower = false;
    if (engine.getStatus() === 'playing') {
      engine.pause();
    }
  });
}

// 初始化菜单背景预览塔
engine.startRun({ mode: 'level' });
engine.setMenuMode();
renderer.syncTowerFromEngine(engine);
ui.markDirty();

// 微信单指触控：UI 点击优先，局内空白处水平滑动旋转高塔
let isDraggingTower = false;
let lastTouchX = 0;

wx.onTouchStart((e) => {
  const t = e.touches[0] ?? e.changedTouches[0];
  if (!t) return;
  if (ui.handleTouchStart(t.clientX, t.clientY)) {
    isDraggingTower = false;
    return;
  }
  if (engine.getStatus() === 'playing') {
    isDraggingTower = true;
    lastTouchX = t.clientX;
  }
});

wx.onTouchMove((e) => {
  const t = e.touches[0] ?? e.changedTouches[0];
  if (!t) return;
  if (ui.handleTouchMove(t.clientX, t.clientY)) {
    return;
  }
  if (isDraggingTower && engine.getStatus() === 'playing') {
    const dx = t.clientX - lastTouchX;
    lastTouchX = t.clientX;
    engine.rotateTower(dx * 0.0115 * progression.data.settings.sensitivity);
  }
});

const onTouchFinish = (e: WxTouchEvent) => {
  isDraggingTower = false;
  const t = e.changedTouches[0] ?? e.touches[0];
  if (t) {
    ui.handleTouchEnd(t.clientX, t.clientY);
  }
};

wx.onTouchEnd(onTouchFinish);
if (typeof wx.onTouchCancel === 'function') {
  wx.onTouchCancel(onTouchFinish);
}

// 主循环
let lastTime = Date.now();
function loop(): void {
  const now = Date.now();
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  engine.update(dt);
  renderer.render(engine, dt);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
