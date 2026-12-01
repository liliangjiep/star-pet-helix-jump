import { GameMode, PlatformSlice, TowerLayer } from './types';

export const LAYER_SPACING = 2.55;
const TWO_PI = Math.PI * 2;

/** 10 大星际章节（每章 10 关 = 100 关主线大征程，101 关起进入大师无尽巅峰） */
const CHAPTER_NAMES = [
  '第1章 · 糖果初探',
  '第2章 · 霓虹迷宫',
  '第3章 · 青花秘境',
  '第4章 · 深海漩涡',
  '第5章 · 樱花夜塔',
  '第6章 · 星空回廊',
  '第7章 · 熔岩裂谷',
  '第8章 · 极地冰渊',
  '第9章 · 星云试炼',
  '第10章 · 终焉神殿'
];

export function getChapterInfo(level: number): { chapterIndex: number; title: string; isBossLevel: boolean } {
  const isBossLevel = level % 5 === 0;
  if (level > 100) {
    return { chapterIndex: 11, title: `大师巅峰 · 第${level}层域`, isBossLevel };
  }
  const idx = Math.floor((level - 1) / 10);
  return {
    chapterIndex: idx + 1,
    title: `${CHAPTER_NAMES[idx]} (${level}/100)`,
    isBossLevel
  };
}

/** 轻量确定性随机数生成器（确保每日挑战全服地图一致） */
function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/** 获取当日日期整数种子（如 20261201） */
export function getTodaySeed(): number {
  const now = new Date();
  return now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
}

export interface GenerateTowerOptions {
  mode: GameMode;
  level: number;
  /** 同一关连续失败次数，用于动态难度保护（DAA） */
  consecutiveFails: number;
  /** 模拟或真实微信好友阵亡层标记 */
  friendMarkers?: Array<{ layerIndex: number; name: string; avatarColor: string; score: number }>;
}

/**
 * 生成一整座螺旋塔（关卡模式 / 每日挑战 / 无尽初始段）
 */
export function generateTowerLayers(options: GenerateTowerOptions): TowerLayer[] {
  const { mode, level, consecutiveFails, friendMarkers = [] } = options;

  const isDaily = mode === 'daily';
  const isEndless = mode === 'endless';
  const seed = isDaily
    ? getTodaySeed() * 31
    : isEndless
      ? Date.now()
      : level * 7919 + 1337;
  const rand = createSeededRandom(seed);

  // 100+ 关四段式渐进层数曲线（适配局前跳层/钻头/加速环/狂热，兼顾前期爽快与后期耐打）：
  // - 第 1~5 关：28 -> 44 层（第5关 Boss 50层）
  // - 第 6~20 关：48 -> 104 层（Boss 额外 +10 层）
  // - 第 21~50 关：107 -> 165 层（Boss 额外 +15 层，最高 180 层）
  // - 第 51~100+ 关：稳步爬坡至最高 220 层（Boss 最高 240 层）
  const isBoss = !isEndless && level % 5 === 0;
  let levelLayers: number;
  if (level <= 5) {
    levelLayers = 24 + level * 4 + (isBoss ? 6 : 0);
  } else if (level <= 20) {
    levelLayers = 24 + level * 4 + (isBoss ? 10 : 0);
  } else if (level <= 50) {
    levelLayers = 104 + (level - 20) * 2 + (isBoss ? 15 : 0);
  } else {
    levelLayers = Math.min(220, 164 + Math.floor((level - 50) * 1.15)) + (isBoss ? 20 : 0);
  }

  const totalLayers = isEndless ? 120 : isDaily ? 80 : levelLayers;

  const layers: TowerLayer[] = [];

  for (let i = 0; i < totalLayers; i++) {
    const isLast = !isEndless && i === totalLayers - 1;
    const progress = isEndless ? Math.min(1, i / 70) : i / Math.max(1, totalLayers - 1);
    const layer = buildSingleLayer({
      index: i,
      level: isEndless ? 1 + Math.floor(i / 8) : level,
      progress,
      isFirst: i === 0,
      isLast,
      isBonusLevel: !isEndless && level % 5 === 0,
      consecutiveFails,
      rand
    });

    const marker = friendMarkers.find((m) => m.layerIndex === i);
    if (marker) {
      layer.friendMarker = {
        name: marker.name,
        avatarColor: marker.avatarColor,
        score: marker.score
      };
    }

    layers.push(layer);
  }

  return layers;
}

/** 无尽模式动态追加更多层 */
export function appendEndlessLayers(existingLayers: TowerLayer[], count: number): TowerLayer[] {
  const startIndex = existingLayers.length;
  const rand = createSeededRandom(Date.now() + startIndex * 97);
  const added: TowerLayer[] = [];
  for (let i = 0; i < count; i++) {
    const idx = startIndex + i;
    added.push(
      buildSingleLayer({
        index: idx,
        level: 1 + Math.floor(idx / 8),
        progress: Math.min(1, 0.55 + (idx % 40) / 80),
        isFirst: false,
        isLast: false,
        isBonusLevel: false,
        consecutiveFails: 0,
        rand
      })
    );
  }
  return added;
}

interface BuildLayerParams {
  index: number;
  level: number;
  /** 当前层在整关中的深度进度 0~1，用于实现“热身 -> 节奏提速 -> 冲刺高压”三段式曲线 */
  progress: number;
  isFirst: boolean;
  isLast: boolean;
  isBonusLevel: boolean;
  consecutiveFails: number;
  rand: () => number;
}

function buildSingleLayer(params: BuildLayerParams): TowerLayer {
  const { index, level, progress, isFirst, isLast, isBonusLevel, consecutiveFails, rand } = params;
  const y = -index * LAYER_SPACING;

  // 终点层：整圈金色/绿色终点台
  if (isLast) {
    return {
      index,
      y,
      slices: [{ startAngle: 0, arcAngle: TWO_PI, kind: 'finish' }],
      passed: false,
      shattered: false,
      spinSpeed: 0,
      spinOffset: 0,
      hasShieldPickup: false,
      shieldAngle: 0,
      shieldCollected: false,
      isBonusLayer: false
    };
  }

  // 每层划分 12 个等分扇区（每块 30 度）
  const SEGMENTS = 12;
  const segArc = TWO_PI / SEGMENTS;
  const slots: Array<'empty' | 'safe' | 'danger' | 'spring' | 'fragile' | 'coin' | 'boost' | 'treasure'> = new Array(
    SEGMENTS
  ).fill('safe');

  // 第 0 层：安全起步层，小球初始位于 90°（3号位）安全踏板弹跳，缺口开在 6~8 号位（一眼可见）
  if (isFirst) {
    slots[6] = 'empty';
    slots[7] = 'empty';
    slots[8] = 'empty';
    return {
      index,
      y,
      slices: compressSlotsToSlices(slots, segArc),
      passed: false,
      shattered: false,
      spinSpeed: 0,
      spinOffset: 0,
      hasShieldPickup: false,
      shieldAngle: 0,
      shieldCollected: false,
      isBonusLayer: false
    };
  }

  // 三段式难度阶段：热身段 (<0.3) -> 节奏提速段 (0.3~0.7) -> 冲刺高压段 (>0.7，黄金复活/道具转化区)
  const isSprintZone = progress >= 0.7;
  const isMidZone = progress >= 0.3 && progress < 0.7;
  const assistLevel = consecutiveFails >= 3 ? 1 : 0;

  // 【好玩新机制 1：30° 极限窄缝走廊】（第4关起冲刺段或 Boss 关出现：仅1格缺口，穿过得3倍分+双倍狂热！）
  const isNarrowCorridor =
    !assistLevel &&
    ((level >= 4 && isSprintZone && rand() < 0.24) || (isBonusLevel && isSprintZone && index % 3 === 0));

  const gapCount = isNarrowCorridor
    ? 1
    : isSprintZone
      ? rand() < 0.16
        ? 2
        : 1
      : rand() < (level === 1 ? 0.32 : 0.22)
        ? 2
        : 1;

  const primaryGapWidth = isNarrowCorridor
    ? 1
    : level === 1 && !isSprintZone
      ? 3
      : isSprintZone || level >= 3
        ? 2
        : rand() < 0.6
          ? 2
          : 3;

  const gapStart1 = Math.floor(rand() * SEGMENTS);
  for (let g = 0; g < primaryGapWidth; g++) {
    slots[(gapStart1 + g) % SEGMENTS] = 'empty';
  }
  if (gapCount === 2) {
    const gapStart2 = (gapStart1 + 6 + Math.floor(rand() * 2)) % SEGMENTS;
    slots[gapStart2] = 'empty';
    slots[(gapStart2 + 1) % SEGMENTS] = 'empty';
  }

  // 危险块密度随关卡 + 深度平滑渐进攀升：第1-2关温和上手 -> 中期逐步加密 -> 高阶冲刺压迫感拉满
  const stageDanger = isSprintZone ? 3 : isMidZone ? 2 : 1;
  const levelRamp = level <= 2 ? 0 : level <= 8 ? Math.floor((level - 1) * 0.45) : Math.min(5, 3 + Math.floor((level - 8) * 0.12));
  const rawDanger = isNarrowCorridor
    ? Math.min(7, 4 + Math.floor(level / 8))
    : level === 1
      ? index >= 4
        ? Math.min(2, stageDanger)
        : 0
      : Math.min(8, stageDanger + levelRamp);
  const dangerCount = Math.max(0, rawDanger - assistLevel);

  let placedDanger = 0;
  if ((isMidZone || isSprintZone || isNarrowCorridor) && dangerCount > 0) {
    const edgeBefore = (gapStart1 - 1 + SEGMENTS) % SEGMENTS;
    const edgeAfter = (gapStart1 + primaryGapWidth) % SEGMENTS;
    if (slots[edgeBefore] === 'safe' && (isNarrowCorridor || rand() < 0.7)) {
      slots[edgeBefore] = 'danger';
      placedDanger++;
    }
    if (placedDanger < dangerCount && slots[edgeAfter] === 'safe' && (isNarrowCorridor || rand() < 0.7)) {
      slots[edgeAfter] = 'danger';
      placedDanger++;
    }
  }

  let attempts = 0;
  while (placedDanger < dangerCount && attempts < 24) {
    attempts++;
    const idx = Math.floor(rand() * SEGMENTS);
    if (slots[idx] === 'safe') {
      slots[idx] = 'danger';
      placedDanger++;
    }
  }

  // 【好玩新机制 2：裂纹易碎冰板（踩第1次开裂，第2次直接爆碎穿层！）】第1关中后段起即可体验
  if ((level >= 2 || isMidZone || isSprintZone) && rand() < Math.min(0.45, 0.18 + level * 0.03)) {
    const safeIndices = slots
      .map((s, i) => (s === 'safe' ? i : -1))
      .filter((i) => i >= 0);
    const fragileCount = Math.min(2, Math.max(1, Math.floor(safeIndices.length / 3)));
    for (let f = 0; f < fragileCount && safeIndices.length > 1; f++) {
      const pickPos = Math.floor(rand() * safeIndices.length);
      const slotIdx = safeIndices.splice(pickPos, 1)[0];
      slots[slotIdx] = 'fragile';
    }
  }

  // 弹簧跳板（约 8% 概率出现）
  if (index >= 4 && rand() < 0.08) {
    const safeIndices = slots
      .map((s, i) => (s === 'safe' ? i : -1))
      .filter((i) => i >= 0);
    if (safeIndices.length > 2) {
      const pick = safeIndices[Math.floor(rand() * safeIndices.length)];
      slots[pick] = 'spring';
    }
  }

  // 【趣味新机关 4：金币狂欢层】（第2关起每11层或中段8%概率出现：整层安全区变金色金币板，穿层爆发 +15 金币雨！）
  let isCoinFeverLayer = false;
  if (level >= 2 && !isNarrowCorridor && index >= 5 && (index % 11 === 6 || rand() < 0.07)) {
    let converted = 0;
    for (let k = 0; k < SEGMENTS; k++) {
      if (slots[k] === 'safe') {
        slots[k] = 'coin';
        converted++;
      }
    }
    if (converted > 0) isCoinFeverLayer = true;
  }

  // 【趣味新机关 5：加速传送环】（第3关起非金币层约8%概率出现：踩中直接无敌下穿3层 + 狂热充能+40%！）
  let isBoostRingLayer = false;
  if (level >= 3 && !isCoinFeverLayer && !isNarrowCorridor && index >= 6 && rand() < 0.085) {
    const safeIndices = slots
      .map((s, i) => (s === 'safe' ? i : -1))
      .filter((i) => i >= 0);
    if (safeIndices.length >= 2) {
      const pick = safeIndices[Math.floor(rand() * safeIndices.length)];
      slots[pick] = 'boost';
      isBoostRingLayer = true;
    }
  }

  // 【趣味新机关 6：神秘宝箱层】（第2关起每14层或7%概率出现：仅火球/破冰钻头可砸开爆80金币+10星辉碎片！）
  let isTreasureLayer = false;
  if (level >= 2 && !isCoinFeverLayer && !isBoostRingLayer && !isNarrowCorridor && index >= 7 && (index % 14 === 9 || rand() < 0.065)) {
    const safeIndices = slots
      .map((s, i) => (s === 'safe' ? i : -1))
      .filter((i) => i >= 0);
    if (safeIndices.length >= 2) {
      const pick = safeIndices[Math.floor(rand() * safeIndices.length)];
      slots[pick] = 'treasure';
      isTreasureLayer = true;
    }
  }

  // 动态旋转 + 【好玩新机制 3：变速反转机关层（每2.6秒突然反转方向！）】
  let spinSpeed = 0;
  let isReverseSpin = false;
  const spinChance =
    level === 1
      ? isSprintZone
        ? 0.35
        : 0
      : isSprintZone
        ? Math.min(0.88, 0.38 + level * 0.05)
        : isMidZone
          ? Math.min(0.6, 0.16 + level * 0.035)
          : Math.min(0.25, level * 0.02);

  if (index > 3 && (isCoinFeverLayer || rand() < spinChance)) {
    const dir = index % 2 === 0 ? 1 : -1;
    const speedMag =
      (0.45 + Math.min(1.25, level * 0.055) + (isSprintZone ? 0.32 : 0)) *
      (assistLevel ? 0.68 : 1);
    spinSpeed = dir * speedMag;
    // 第3关起或 Boss 关冲刺段触发变速反转层
    if ((level >= 3 || isBonusLevel) && isSprintZone && rand() < Math.min(0.65, 0.35 + level * 0.02)) {
      isReverseSpin = true;
    }
  }

  // 护盾道具保持稀缺性（每 15 层概率刷新一次）
  const hasShieldPickup = index >= 9 && index % 15 === 9 && rand() < 0.5;
  const shieldAngle = ((gapStart1 + 0.5) * segArc) % TWO_PI;

  return {
    index,
    y,
    slices: compressSlotsToSlices(slots, segArc),
    passed: false,
    shattered: false,
    spinSpeed,
    spinOffset: 0,
    isReverseSpin,
    isNarrowCorridor,
    isCoinFeverLayer,
    isBoostRingLayer,
    isTreasureLayer,
    hasShieldPickup,
    shieldAngle,
    shieldCollected: false,
    isBonusLayer: isBonusLevel && index % 5 === 0
  };
}

/** 将相邻同类型扇区合并为连续圆弧，减少渲染 DrawCall 与网格数 */
function compressSlotsToSlices(
  slots: Array<'empty' | 'safe' | 'danger' | 'spring' | 'fragile' | 'coin' | 'boost' | 'treasure'>,
  segArc: number
): PlatformSlice[] {
  const slices: PlatformSlice[] = [];
  let i = 0;
  while (i < slots.length) {
    const kind = slots[i];
    if (kind === 'empty') {
      i++;
      continue;
    }
    let len = 1;
    while (i + len < slots.length && slots[i + len] === kind) {
      len++;
    }
    slices.push({
      startAngle: i * segArc,
      arcAngle: len * segArc,
      kind,
      isHazard: kind === 'danger',
      crackCount: kind === 'fragile' ? 0 : undefined
    });
    i += len;
  }
  return slices;
}
