/**
 * 【CI 白名单文件 #1】全局锁死视觉骨架 Token（对应《全局视觉规范 v1.3-final》）
 * 仅允许在本文件顶层 export const 常量对象中定义基础骨架色值。
 */

export const SURFACE_TOKENS = {
  /** L1 最深冷调中性远景底（H=223°, S=28%, L=10%） */
  bgVoid: '#121620',
  /** 弹窗容器底（与远景同冷调中性体系，L=13%） */
  bgModal: '#181D29',
  /** 二级卡片 / 道具槽 / 列表行底（L=17%） */
  bgCard: '#1F2636',
  /** 弹窗暗幕遮罩 */
  bgScrim: 'rgba(11, 15, 24, 0.78)',
  /** 通用冷调 1px 边框 */
  borderSubtle: 'rgba(148, 163, 184, 0.22)',
  /** 进度条底轨 */
  progressTrack: 'rgba(12, 16, 28, 0.72)',
  /** 进度条 1px 边缘光 */
  progressEdge: 'rgba(255, 255, 255, 0.35)',
  /** 角色与图标统一 4px 深冷柔边（v1.3 统一 alpha=0.55） */
  outlineSoftDark: 'rgba(14, 19, 32, 0.55)',
  /** 主文字与次文字 */
  textPrimary: '#F8FAFC',
  textMuted: 'rgba(226, 232, 240, 0.72)'
} as const;

/** 按钮 3 种唯一语义色（纯色 + 1px 边缘光，严禁渐变与假高光） */
export const BUTTON_SEMANTIC_TOKENS = {
  primary: {
    bg: '#2563EB',
    border: 'rgba(147, 197, 253, 0.75)',
    text: '#F8FAFC',
    /** 环形色相护栏降级时使用的亮蓝边缘/进度色 */
    accentFallback: '#3B82F6',
    accentFallbackRgb: '59, 130, 246'
  },
  reward: {
    bg: '#D97706',
    /** Reward 色相基准值（供环形色相护栏计算） */
    hue: 32,
    border: 'rgba(253, 224, 71, 0.80)',
    text: '#FFFBEB'
  },
  neutral: {
    bg: '#262F42',
    border: 'rgba(148, 163, 184, 0.35)',
    text: '#E2E8F0'
  }
} as const;

/** 稀有度角标与 Rim 强度（严禁更换卡片底色） */
export const RARITY_TOKENS = {
  R: {
    badgeBg: '#64748B',
    badgeText: '#F8FAFC',
    rimIntensity: 0.4,
    frameBorder: 'rgba(148, 163, 184, 0.22)'
  },
  SR: {
    badgeBg: '#8B5CF6',
    badgeText: '#F8FAFC',
    rimIntensity: 0.7,
    frameBorder: 'rgba(139, 92, 246, 0.55)'
  },
  SSR: {
    badgeBg: '#F59E0B',
    badgeText: '#1F1100',
    rimIntensity: 1.0,
    /** 仅限 UI 预览框运行时叠加，严禁烘焙进角色贴图/模型 */
    frameBorder: 'rgba(245, 158, 11, 0.85)'
  }
} as const;

/** 货币/功能语义图标基准色（供 SVG 与 HUD 读取） */
export const ICON_TOKENS = {
  coinLight: '#FFE259',
  coinDark: '#FFA751',
  coinStroke: '#FFF3B0',
  stardustLight: '#7EF9FF',
  stardustDark: '#8B5CF6',
  trophyGold: '#FFD447',
  shieldCyan: '#5EF2FF',
  flameAmber: '#FF9F1C',
  dangerDot: '#EF4444',
  successText: '#34D399'
} as const;

/** 角色五官固定基准色（供 proceduralTextures.ts 读取，避免业务文件出现裸色值） */
export const FACE_PALETTE = {
  eyeDark: '#161622',
  eyeHighlight: '#FFFFFF',
  pandaPatch: '#1E1E26',
  blushPink: 'rgba(255, 96, 144, 0.58)',
  mouthStroke: '#332020',
  beakOrange: '#FF9900',
  visorMecha: '#09152B',
  visorMechaGlow: '#00F0FF',
  visorAstro: '#FFBE0B',
  visorSheen: 'rgba(255, 255, 255, 0.72)',
  hairDark: '#1D1D29',
  scarfRed: '#FF3B5C',
  avatarRing: 'rgba(255, 255, 255, 0.75)'
} as const;

/** 好友榜头像与 3D 标牌基准色 */
export const SOCIAL_PALETTE = {
  markerBg: 'rgba(18, 22, 32, 0.88)',
  markerText: '#F8FAFC',
  avatars: ['#FF8A4C', '#FF4D88', '#3B82F6', '#14B8A6', '#F59E0B', '#7C3AED', '#DB2777', '#0891B2']
} as const;

/** 物理/视觉契约常量引用 */
export const VISUAL_CONSTANTS = {
  /** 4 级字阶与系统双档字重（400 / 700，杜绝安卓假粗） */
  fontFamily: "'PingFang SC', 'HarmonyOS Sans SC', 'Noto Sans CJK SC', 'Droid Sans Fallback', 'Microsoft YaHei', sans-serif",
  /** 全局唯一主光方向：右上 35°（Three.js 世界空间方向向量） */
  mainLightPos: { x: 7.5, y: 11.2, z: 9.2 },
  /** 3 档圆角（px） */
  radius: { sm: 8, md: 14, lg: 22 }
} as const;
