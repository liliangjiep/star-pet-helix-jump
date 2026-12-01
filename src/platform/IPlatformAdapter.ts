import { LeaderboardEntry } from '../core/types';

/**
 * 跨平台统一适配接口（Web 预览端 & 微信小游戏端共用）
 */
export interface IPlatformAdapter {
  readonly platformName: 'web' | 'wechat';

  /** 本地持久化读写 */
  getStorage<T>(key: string): T | null;
  setStorage<T>(key: string, value: T): void;

  /** 短震动反馈（提升穿层与碎裂手感） */
  vibrateShort(type?: 'light' | 'medium' | 'heavy'): void;

  /** 激励视频广告（返回 true 表示完整观看可发奖） */
  showRewardedVideoAd(placement: string, rewardDesc: string): Promise<boolean>;

  /** 插屏广告（克制频控） */
  showInterstitialAd(): Promise<void>;

  /** 微信转发/分享裂变 */
  shareToFriend(params: { title: string; query?: string }): Promise<boolean>;

  /** 上报最高分至微信开放数据域排行榜 */
  submitScoreToLeaderboard(score: number, level: number): void;

  /** 获取好友/群排行榜（微信端由开放数据域渲染，Web 端返回模拟好友榜） */
  getLeaderboard(tab: 'friends' | 'group' | 'season', selfScore: number, selfLevel: number): LeaderboardEntry[];

  /** 引导订阅回流消息 */
  requestSubscribeReminder(): Promise<boolean>;
}
