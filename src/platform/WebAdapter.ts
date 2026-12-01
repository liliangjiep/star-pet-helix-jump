import { LeaderboardEntry } from '../core/types';
import { SOCIAL_PALETTE } from '../theme/tokens';
import { IPlatformAdapter } from './IPlatformAdapter';

const MOCK_FRIENDS: LeaderboardEntry[] = [
  { id: 'f1', name: '小橘猫同学', avatarEmoji: '橘', avatarBg: SOCIAL_PALETTE.avatars[0], score: 2860, level: 12 },
  { id: 'f2', name: '熬夜冲榜王', avatarEmoji: '榜', avatarBg: SOCIAL_PALETTE.avatars[1], score: 2140, level: 9 },
  { id: 'f3', name: '青花瓷仙子', avatarEmoji: '青', avatarBg: SOCIAL_PALETTE.avatars[2], score: 1580, level: 7 },
  { id: 'f4', name: '快乐水母君', avatarEmoji: '水', avatarBg: SOCIAL_PALETTE.avatars[3], score: 960, level: 5 },
  { id: 'f5', name: '摸鱼小柴犬', avatarEmoji: '柴', avatarBg: SOCIAL_PALETTE.avatars[4], score: 540, level: 3 }
];

const MOCK_GROUP: LeaderboardEntry[] = [
  { id: 'g1', name: '产品经理老王', avatarEmoji: '王', avatarBg: SOCIAL_PALETTE.avatars[5], score: 3420, level: 15 },
  { id: 'g2', name: '美术大佬阿琳', avatarEmoji: '琳', avatarBg: SOCIAL_PALETTE.avatars[6], score: 2350, level: 10 },
  { id: 'g3', name: '前端摸鱼侠', avatarEmoji: '侠', avatarBg: SOCIAL_PALETTE.avatars[7], score: 1260, level: 6 }
];

const MOCK_SEASON: LeaderboardEntry[] = [
  { id: 's1', name: '全服第一·星辰', avatarEmoji: '星', avatarBg: SOCIAL_PALETTE.avatars[0], score: 8820, level: 38 },
  { id: 's2', name: '霓虹碎塔神', avatarEmoji: '神', avatarBg: SOCIAL_PALETTE.avatars[2], score: 7190, level: 31 },
  { id: 's3', name: '锦鲤附体喵', avatarEmoji: '鲤', avatarBg: SOCIAL_PALETTE.avatars[1], score: 5420, level: 24 },
  ...MOCK_FRIENDS
];

/**
 * Web 预览端平台适配器（提供逼真的激励视频广告模拟、分享提示与好友榜）
 */
export class WebAdapter implements IPlatformAdapter {
  public readonly platformName = 'web' as const;
  private onShowAdModal?: (
    placement: string,
    rewardDesc: string,
    onDone: (completed: boolean) => void
  ) => void;
  private onToast?: (msg: string) => void;

  public bindUIHandlers(handlers: {
    onShowAdModal: (
      placement: string,
      rewardDesc: string,
      onDone: (completed: boolean) => void
    ) => void;
    onToast: (msg: string) => void;
  }): void {
    this.onShowAdModal = handlers.onShowAdModal;
    this.onToast = handlers.onToast;
  }

  public getStorage<T>(key: string): T | null {
    try {
      const str = localStorage.getItem(key);
      return str ? (JSON.parse(str) as T) : null;
    } catch {
      return null;
    }
  }

  public setStorage<T>(key: string, value: T): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore
    }
  }

  public vibrateShort(type: 'light' | 'medium' | 'heavy' = 'light'): void {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      const ms = type === 'heavy' ? 35 : type === 'medium' ? 20 : 10;
      navigator.vibrate(ms);
    }
  }

  public showRewardedVideoAd(placement: string, rewardDesc: string): Promise<boolean> {
    if (!this.onShowAdModal) return Promise.resolve(true);
    return new Promise((resolve) => {
      this.onShowAdModal?.(placement, rewardDesc, (completed) => resolve(completed));
    });
  }

  public async showInterstitialAd(): Promise<void> {
    this.onToast?.('[模拟插屏广告] 微信端将按频控展示原生模板/插屏广告');
  }

  public async shareToFriend(params: { title: string; query?: string }): Promise<boolean> {
    this.onToast?.(`已触发微信分享卡片：「${params.title}」`);
    return true;
  }

  public submitScoreToLeaderboard(_score: number, _level: number): void {
    // Web 端无需上报开放数据域
  }

  public getLeaderboard(
    tab: 'friends' | 'group' | 'season',
    selfScore: number,
    selfLevel: number
  ): LeaderboardEntry[] {
    const base = tab === 'friends' ? MOCK_FRIENDS : tab === 'group' ? MOCK_GROUP : MOCK_SEASON;
    const list: LeaderboardEntry[] = [
      ...base,
      {
        id: 'self',
        name: '我（当前玩家）',
        avatarEmoji: '我',
        avatarBg: SOCIAL_PALETTE.avatars[0],
        score: selfScore,
        level: selfLevel,
        isSelf: true
      }
    ];
    return list.sort((a, b) => b.score - a.score);
  }

  public async requestSubscribeReminder(): Promise<boolean> {
    this.onToast?.('已模拟订阅微信回流通知（好友超越 / 每日挑战提醒）');
    return true;
  }
}
