/**
 * 第一版上线前全量自动化 QA 回归测试套件
 * 覆盖：1~105关零死局、无尽/每日挑战、物理与道具仿真、金币购买、广告解锁、7日签到、幸运转盘、纪念塔、多用户存档隔离、Theme Guard
 */
import assert from 'node:assert/strict';
import { SKINS, THEMES } from '../src/core/catalog';
import { HelixGameEngine } from '../src/core/gameEngine';
import { appendEndlessLayers, generateTowerLayers } from '../src/core/levelGenerator';
import { ProgressionManager } from '../src/core/progression';
import { IPlatformAdapter } from '../src/platform/IPlatformAdapter';
import { deriveThemeTokens } from '../src/theme/theme.config';

/** 内存模拟平台适配器（支持多用户隔离测试） */
class MockPlatform implements IPlatformAdapter {
  public readonly platformName = 'web' as const;
  private store = new Map<string, string>();
  public getStorage<T>(key: string): T | null {
    const v = this.store.get(key);
    return v ? (JSON.parse(v) as T) : null;
  }
  public setStorage<T>(key: string, value: T): void {
    this.store.set(key, JSON.stringify(value));
  }
  public vibrateShort(): void {}
  public async showRewardedVideoAd(): Promise<boolean> {
    return true;
  }
  public async showInterstitialAd(): Promise<void> {}
  public async shareToFriend(): Promise<boolean> {
    return true;
  }
  public submitScoreToLeaderboard(): void {}
  public getLeaderboard() {
    return [];
  }
  public async requestSubscribeReminder(): Promise<boolean> {
    return true;
  }
}

let passedTests = 0;
function test(name: string, fn: () => void): void {
  fn();
  passedTests += 1;
  console.log(`  ✅ ${name}`);
}

console.log('🚀 开始执行《星际萌宠弹跳塔》第一版上线前全量回归测试...\n');

// 1. 1~105 关（10 大章节 + 大师巅峰）+ 无尽 + 每日挑战可达性校验
test('1~105 关全部楼层零死局校验（每层必有缺口、出生点安全、终点层完整）', () => {
  const TWO_PI = Math.PI * 2;
  for (let lv = 1; lv <= 105; lv++) {
    const layers = generateTowerLayers({ mode: 'level', level: lv, consecutiveFails: 0 });
    assert.ok(layers.length >= 28, `第 ${lv} 关层数异常: ${layers.length}`);

    // 第 0 层必须有缺口且 90°（π/2）出生点为安全踏板
    const first = layers[0];
    const birthSlice = first.slices.find((s) => Math.PI / 2 >= s.startAngle && Math.PI / 2 <= s.startAngle + s.arcAngle);
    assert.equal(birthSlice?.kind, 'safe', `第 ${lv} 关出生点非安全踏板`);

    // 中间所有楼层必须存在缺口（总弧长 < 2π - 0.1），杜绝封死死局
    for (let i = 0; i < layers.length - 1; i++) {
      const totalArc = layers[i].slices.reduce((sum, s) => sum + s.arcAngle, 0);
      assert.ok(totalArc < TWO_PI - 0.1, `第 ${lv} 关第 ${i} 层无缺口死局`);
    }

    // 终点层必须完整
    const last = layers[layers.length - 1];
    assert.equal(last.slices.length, 1);
    assert.equal(last.slices[0].kind, 'finish');
  }
});

test('无尽模式动态追加与每日挑战统一种子确定性校验', () => {
  const endless = generateTowerLayers({ mode: 'endless', level: 1, consecutiveFails: 0 });
  assert.equal(endless.length, 120);
  const more = appendEndlessLayers(endless, 35);
  assert.equal(more.length, 35);
  assert.equal(more[0].index, 120);

  const d1 = generateTowerLayers({ mode: 'daily', level: 1, consecutiveFails: 0 });
  const d2 = generateTowerLayers({ mode: 'daily', level: 1, consecutiveFails: 0 });
  assert.equal(d1.length, 50);
  assert.deepEqual(d1[5].slices, d2[5].slices, '每日挑战同日地图不一致');
});

// 2. 物理下落、旋转穿层、主动道具、复活、通关仿真测试
test('核心物理引擎仿真：弹跳、主动道具（冰冻/钻头/护盾）、连穿破板与通关', () => {
  const plat = new MockPlatform();
  const prog = new ProgressionManager(plat);
  let victoryTriggered = false;
  const engine = new HelixGameEngine(prog, {
    onVictory: () => {
      victoryTriggered = true;
    }
  });

  engine.startRun({ mode: 'level' });
  assert.equal(engine.getStatus(), 'playing');

  // 释放时间冰冻与破冰钻头
  assert.equal(engine.activateItem('freeze'), true);
  assert.ok(engine.getSnapshot().freezeRemainingSec > 4.5);
  assert.equal(engine.activateItem('shield'), true);
  assert.equal(engine.getSnapshot().hasShield, true);
  assert.equal(engine.activateItem('shield'), false, '已有护盾时应阻止重复释放');

  // 释放破冰钻头无敌冲刺，模拟帧步进直至抵达终点通关
  assert.equal(engine.activateItem('drill'), true);
  for (let frame = 0; frame < 900 && !victoryTriggered; frame++) {
    // 持续在狂热结束前补充钻头以验证整塔穿透至终点无卡死
    if (engine.getSnapshot().feverRemainingSec < 0.3 && engine.getStatus() === 'playing') {
      engine.activateItem('drill');
    }
    engine.update(1 / 60);
  }
  assert.equal(victoryTriggered, true, '物理仿真未正常触发通关');
  assert.equal(prog.data.currentLevel, 2, '通关后关卡未推进至第 2 关');
  assert.ok(prog.data.coins > 100, '通关后金币未增加');
});

// 3. 金币购买皮肤（扣币/余额不足/防重复扣费）
test('金币购买皮肤：余额不足拦截、正常扣费解锁、重复购买不二次扣费', () => {
  const plat = new MockPlatform();
  const prog = new ProgressionManager(plat);
  assert.equal(prog.data.coins, 100);
  // 荧光小水母需 600 金币，当前 100 应拦截
  assert.equal(prog.buySkinWithCoins('pet_jellyfish'), false);
  assert.equal(prog.data.coins, 100);

  prog.data.coins = 800;
  assert.equal(prog.buySkinWithCoins('pet_jellyfish'), true);
  assert.equal(prog.data.coins, 200);
  assert.equal(prog.isSkinUnlocked('pet_jellyfish'), true);
  assert.equal(prog.data.selectedSkinId, 'pet_jellyfish');

  // 重复调用不得二次扣币
  assert.equal(prog.buySkinWithCoins('pet_jellyfish'), true);
  assert.equal(prog.data.coins, 200);
});

// 4. 看广告解锁主题 & 皮肤进度累计与防重复
test('激励广告解锁主题与皮肤：进度准确累计、达标自动解锁、已解锁不再计次', () => {
  const plat = new MockPlatform();
  const prog = new ProgressionManager(plat);

  const r1 = prog.advanceThemeAdUnlock('sakura'); // 需 2 次
  assert.equal(r1.unlocked, false);
  assert.equal(r1.current, 1);

  const r2 = prog.advanceThemeAdUnlock('sakura');
  assert.equal(r2.unlocked, true);
  assert.equal(prog.isThemeUnlocked('sakura'), true);
  const adsBefore = prog.data.totalAdsWatched;

  // 已解锁再次调用不得再增加广告计数
  const r3 = prog.advanceThemeAdUnlock('sakura');
  assert.equal(r3.unlocked, true);
  assert.equal(prog.data.totalAdsWatched, adsBefore);

  // 皮肤广告解锁（元气小柴犬需 2 次）
  assert.equal(prog.advanceSkinAdUnlock('pet_shiba').unlocked, false);
  assert.equal(prog.advanceSkinAdUnlock('pet_shiba').unlocked, true);
  assert.equal(prog.isSkinUnlocked('pet_shiba'), true);
});

// 5. 7 日签到全周期 + 同日防重 + 第4/7天特殊奖励
test('7 日签到：同日防重签、第4天解锁熔岩火山、第7天解锁SSR锦鲤福娃', () => {
  const plat = new MockPlatform();
  const prog = new ProgressionManager(plat);

  for (let day = 1; day <= 7; day++) {
    assert.equal(prog.canSignInToday(), true, `第 ${day} 天应可签到`);
    const res = prog.claimSignIn();
    assert.equal(res.ok, true);
    // 同日重复签到必须拦截
    assert.equal(prog.canSignInToday(), false);
    assert.equal(prog.claimSignIn().ok, false);
    // 模拟跨天
    prog.data.lastSignInDate = `2026-11-0${day}`;
  }

  assert.equal(prog.data.signInDays, 7);
  assert.equal(prog.isThemeUnlocked('lava'), true, '第4天应解锁熔岩火山主题');
  assert.equal(prog.isSkinUnlocked('myth_koi'), true, '第7天应解锁锦鲤福娃');
  // 满 7 天后不可再签
  assert.equal(prog.canSignInToday(), false);
});

// 6. 幸运转盘 6 次每日上限 & 跨天重置
test('幸运转盘：每日 6 次硬上限拦截 + 跨天自动重置', () => {
  const plat = new MockPlatform();
  const prog = new ProgressionManager(plat);

  for (let i = 0; i < 6; i++) {
    const res = prog.spinWheel(i > 0);
    assert.equal(res.ok, true);
  }
  const seventh = prog.spinWheel(true);
  assert.equal(seventh.ok, false, '第 7 次转盘必须被硬上限拦截');

  // 模拟跨天
  prog.data.lastWheelDate = '2026-01-01';
  assert.equal(prog.getWheelSpinsToday(), 0);
  assert.equal(prog.spinWheel(false).ok, true);
});

// 7. 纪念塔升级、收藏领奖与多用户存档隔离/异常恢复
test('纪念塔升级、收藏防重与多用户独立存档恢复', () => {
  const platUserA = new MockPlatform();
  const platUserB = new MockPlatform();

  const progA = new ProgressionManager(platUserA);
  const progB = new ProgressionManager(platUserB);

  // 收藏领奖
  assert.equal(progA.claimFavoriteReward(), true);
  assert.equal(progA.claimFavoriteReward(), false, '收藏奖励不得重复领取');
  assert.equal(progA.data.coins, 250); // 100 + 150
  assert.equal(progA.data.stardust, 60); // 20 + 40

  // 纪念塔升级（Lv.1 需 50 星尘 + 270 金币，先校验金币不足拦截，再补充金币升级）
  assert.equal(progA.upgradeMonument(), false);
  progA.data.coins = 300;
  assert.equal(progA.upgradeMonument(), true);
  assert.equal(progA.data.monumentLevel, 2);
  assert.equal(progA.data.coins, 30);

  // 用户 B 数据完全独立，不受用户 A 影响
  assert.equal(progB.data.coins, 100);
  assert.equal(progB.data.monumentLevel, 1);

  // 模拟用户 A 重新打开游戏，持久化存档完整恢复
  const progAReloaded = new ProgressionManager(platUserA);
  assert.equal(progAReloaded.data.coins, 30);
  assert.equal(progAReloaded.data.monumentLevel, 2);
  assert.equal(progAReloaded.data.favoriteRewardClaimed, true);
});

// 8. Theme Guard（8套主题色域 + 熔岩火山环形色相护栏）与 12 款皮肤契约校验
test('Theme Guard 8 大主题色域合规与 12 款皮肤契约校验', () => {
  assert.equal(THEMES.length, 8);
  for (const t of THEMES) {
    const d = deriveThemeTokens(t.id);
    assert.ok(d.hue >= 210 && d.hue <= 240, `${t.id} 色相越界: ${d.hue}`);
  }
  const lava = deriveThemeTokens('lava');
  assert.equal(lava.guardrailTriggered, true, '熔岩火山必须触发环形色相护栏');
  assert.equal(lava.uiAccent, '#3B82F6', '熔岩火山 UI 通道必须降级为 Primary 蓝');
  assert.equal(lava.fxAccent, '#FF7A1A', '熔岩火山特效通道必须保持原始炽橙');

  assert.equal(SKINS.length, 12);
  for (const s of SKINS) {
    assert.ok(s.shadowWidthScale >= 0.85 && s.shadowWidthScale <= 1.25, `${s.id} 阴影系数越界`);
  }
});

// 9. 每日激励广告全局上限（18次）+ 分场景上限 + 跨天重置校验
test('每日激励广告频控：分场景上限拦截、全局18次拦截与跨天自动清零', () => {
  const plat = new MockPlatform();
  const prog = new ProgressionManager(plat);

  // 解锁场景上限为 4 次
  for (let i = 0; i < 4; i++) {
    assert.equal(prog.canWatchAd('unlock').allowed, true);
    prog.recordAdWatched('unlock');
  }
  assert.equal(prog.canWatchAd('unlock').allowed, false, '解锁场景满 4 次必须拦截');
  assert.equal(prog.canWatchAd('revive').allowed, true, '其他场景仍应可用');

  // 刷满全局 18 次（已有 4 次，再加 14 次）
  for (let i = 0; i < 6; i++) prog.recordAdWatched('revive');
  for (let i = 0; i < 5; i++) prog.recordAdWatched('triple');
  for (let i = 0; i < 3; i++) prog.recordAdWatched('item');
  assert.equal(prog.getDailyAdUsage().used, 18);
  assert.equal(prog.canWatchAd('item').allowed, false, '全局满 18 次所有场景必须拦截');
  assert.equal(prog.canWatchAd('trial').allowed, false);

  // 模拟跨天自动清零
  prog.data.lastAdDate = '2026-01-01';
  assert.equal(prog.getDailyAdUsage().used, 0);
  assert.equal(prog.canWatchAd('unlock').allowed, true);
});

// 10. 满血二期长线系统校验（星际盲盒、1★→5★觉醒、独立特效、局前Buff跳层、每日任务）
test('满血长线系统：星际盲盒十连、萌宠升星觉醒、特效购买、局前Buff与每日任务', () => {
  const plat = new MockPlatform();
  const prog = new ProgressionManager(plat);

  // 星际盲盒余额不足拦截 + 十连保底 SR/SSR
  assert.equal(prog.pullBlindBox(1).ok, false);
  prog.data.coins = 5000;
  const ten = prog.pullBlindBox(10);
  assert.equal(ten.ok, true);
  assert.equal(ten.results.length, 10);
  assert.ok(ten.results.some((r) => r.rarity === 'SR' || r.rarity === 'SSR'), '十连抽必须保底 SR/SSR');

  // 萌宠升星（含 20 碎片 5 折优惠）
  prog.data.coins = 20000;
  prog.data.starShards = 20;
  assert.equal(prog.getSkinStar('pet_cat'), 1);
  const up1 = prog.upgradeSkinStar('pet_cat');
  assert.equal(up1.ok, true);
  assert.equal(up1.newStar, 2);
  assert.equal(prog.data.starShards, 0, '应消耗 20 星辉碎片享 5 折');
  for (let s = 2; s < 5; s++) {
    assert.equal(prog.upgradeSkinStar('pet_cat').ok, true);
  }
  assert.equal(prog.getSkinStar('pet_cat'), 5);
  assert.equal(prog.upgradeSkinStar('pet_cat').ok, false, '满 5 星不可再升');

  // 独立特效购买与切换
  assert.equal(prog.buyOrSelectTrail('sakura').ok, true);
  assert.equal(prog.data.selectedTrailId, 'sakura');

  // 局前 Buff（开局护盾 + 极速跳 5 层）
  const buffPay = prog.purchasePreRunBuffs(['startShield', 'skip5']);
  assert.equal(buffPay.ok, true);
  assert.equal(buffPay.totalCost, 400);
  const engine = new HelixGameEngine(prog);
  engine.startRun({ mode: 'level', preRunBuffs: ['startShield', 'skip5'] });
  assert.equal(engine.getSnapshot().hasShield, true);
  assert.equal(engine.layers[0].shattered, true);
  assert.equal(engine.layers[4].shattered, true);

  // 每日任务完成与领奖防重
  prog.recordDailyTask('use_item_1', 1);
  assert.equal(prog.hasClaimableDailyTask(), true);
  assert.equal(prog.claimDailyTask('use_item_1').ok, true);
  assert.equal(prog.claimDailyTask('use_item_1').ok, false, '每日任务奖励不可重复领取');
});

// 11. 复活双轨梯度（每日3次分享上限 + 300/500/800金币阶梯价）与连胜火焰倍率校验
test('复活双轨梯度：每日3次分享硬上限、金币复活300/500/800阶梯价与连胜火焰倍率', () => {
  const plat = new MockPlatform();
  const prog = new ProgressionManager(plat);

  // 分享复活每日限 3 次
  assert.equal(prog.getShareRevivesRemaining(), 3);
  assert.equal(prog.recordShareRevive(), true);
  assert.equal(prog.recordShareRevive(), true);
  assert.equal(prog.recordShareRevive(), true);
  assert.equal(prog.getShareRevivesRemaining(), 0);
  assert.equal(prog.recordShareRevive(), false, '第4次分享复活必须拦截');

  // 金币复活当日阶梯价 300 -> 500 -> 800
  prog.data.coins = 2000;
  assert.equal(prog.getNextCoinReviveCost(), 300);
  assert.equal(prog.payCoinRevive().cost, 300);
  assert.equal(prog.getNextCoinReviveCost(), 500);
  assert.equal(prog.payCoinRevive().cost, 500);
  assert.equal(prog.getNextCoinReviveCost(), 800);
  assert.equal(prog.payCoinRevive().cost, 800);
  assert.equal(prog.data.coins, 400);

  // 连胜火焰倍率 3/5/10 关
  assert.equal(prog.getWinStreakCoinBonusRate(), 0);
  for (let i = 0; i < 3; i++) prog.incrementWinStreak();
  assert.equal(prog.getWinStreakCoinBonusRate(), 0.2);
  for (let i = 0; i < 2; i++) prog.incrementWinStreak();
  assert.equal(prog.getWinStreakCoinBonusRate(), 0.4);
  for (let i = 0; i < 5; i++) prog.incrementWinStreak();
  assert.equal(prog.getWinStreakCoinBonusRate(), 0.8);
  prog.resetWinStreak();
  assert.equal(prog.getWinStreakCoinBonusRate(), 0);
});

console.log(`\n🎉 全量回归测试通过：${passedTests}/${passedTests} 项全部绿灯！`);
