import { LeaderboardEntry } from '../core/types';
import { SOCIAL_PALETTE } from '../theme/tokens';
import { IPlatformAdapter } from './IPlatformAdapter';

export interface WxUserProfile {
  nickName: string;
  avatarUrl: string;
}

const USER_PROFILE_KEY = 'helix_wx_user_profile_v1';

/** 微信小游戏全局 wx API 类型声明 */
declare const wx:
  | {
      getSystemInfoSync(): { windowWidth: number; windowHeight: number; pixelRatio: number };
      getLaunchOptionsSync?(): { shareTicket?: string; query?: Record<string, string> };
      onShow?(cb: (res: { shareTicket?: string }) => void): void;
      getStorageSync(key: string): string | undefined;
      setStorageSync(key: string, data: string): void;
      vibrateShort(opts: { type: 'light' | 'medium' | 'heavy' }): void;
      createRewardedVideoAd(opts: { adUnitId: string }): {
        show(): Promise<void>;
        load(): Promise<void>;
        onClose(cb: (res?: { isEnded?: boolean }) => void): void;
        offClose(cb: (res?: { isEnded?: boolean }) => void): void;
        onError(cb: (err: unknown) => void): void;
      };
      createInterstitialAd(opts: { adUnitId: string }): {
        show(): Promise<void>;
        onError(cb: (err: unknown) => void): void;
      };
      shareAppMessage(opts: { title: string; imageUrl?: string; query?: string }): void;
      onShareAppMessage?(cb: () => { title: string; imageUrl?: string; query?: string }): void;
      onShareTimeline?(cb: () => { title: string; imageUrl?: string; query?: string }): void;
      showShareMenu(opts: { withShareTicket: boolean; menus: string[] }): void;
      createUserInfoButton?(opts: {
        type: 'text' | 'image';
        text?: string;
        style: {
          left: number;
          top: number;
          width: number;
          height: number;
          lineHeight: number;
          backgroundColor: string;
          color: string;
          textAlign: string;
          fontSize: number;
          borderRadius: number;
        };
      }): {
        onTap(cb: (res: { userInfo?: WxUserProfile }) => void): void;
        show(): void;
        hide(): void;
        destroy(): void;
      };
      getOpenDataContext(): {
        canvas: HTMLCanvasElement;
        postMessage(msg: Record<string, unknown>): void;
      };
      setUserCloudStorage(opts: {
        KVDataList: Array<{ key: string; value: string }>;
      }): void;
      requestSubscribeMessage?(opts: {
        tmplIds: string[];
        success?: () => void;
        fail?: () => void;
      }): void;
    }
  | undefined;

export interface WechatAdConfig {
  rewardedAdUnitId: string;
  interstitialAdUnitId: string;
  subscribeTemplateIds: string[];
  shareImageUrl: string;
}

/**
 * 微信小游戏真实平台适配层（除流量主外全部真机能力已就绪）
 * 包含：右上角被动转发/朋友圈、群 shareTicket 捕获、合规按需用户授权按钮、开放数据域好友/群排行榜、震动与持久化
 */
export class WechatAdapter implements IPlatformAdapter {
  public readonly platformName = 'wechat' as const;
  private config: WechatAdConfig;
  private shareTicket = '';
  private userProfile: WxUserProfile | null = null;
  private activeAuthBtn: { destroy(): void } | null = null;
  private pendingShareResolve: ((ok: boolean) => void) | null = null;

  constructor(config: WechatAdConfig) {
    this.config = config;
    this.userProfile = this.getStorage<WxUserProfile>(USER_PROFILE_KEY);
    this.initWechatSocialHooks();
  }

  private initWechatSocialHooks(): void {
    if (typeof wx === 'undefined') return;

    // 1. 开启右上角「转发好友」与「分享到朋友圈」
    if (wx.showShareMenu) {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline']
      });
    }

    // 2. 注册被动转发默认卡片（纯中性合规文案）
    if (wx.onShareAppMessage) {
      wx.onShareAppMessage(() => ({
        title: '星际萌宠弹跳塔 · 轻松解压的3D弹跳小游戏，一起来玩吧！',
        imageUrl: this.config.shareImageUrl,
        query: 'from=menu_share'
      }));
    }

    if (wx.onShareTimeline) {
      wx.onShareTimeline(() => ({
        title: '星际萌宠弹跳塔 · 轻松解压的3D弹跳小游戏',
        imageUrl: this.config.shareImageUrl
      }));
    }

    // 3. 捕获启动与切回前台时的群 shareTicket（用于群排行榜）
    if (wx.getLaunchOptionsSync) {
      const launch = wx.getLaunchOptionsSync();
      if (launch && launch.shareTicket) {
        this.shareTicket = launch.shareTicket;
      }
    }
    if (wx.onShow) {
      wx.onShow((res) => {
        if (res && res.shareTicket) {
          this.shareTicket = res.shareTicket;
        }
        // 真机从微信聊天转发面板切回游戏前台时触发分享完成回调
        if (this.pendingShareResolve) {
          const done = this.pendingShareResolve;
          this.pendingShareResolve = null;
          done(true);
        }
      });
    }
  }

  public getUserProfile(): WxUserProfile | null {
    return this.userProfile;
  }

  /**
   * 微信合规按需获取用户昵称/头像（在指定区域铺设透明 wx.createUserInfoButton）
   */
  public mountUserInfoButton(
    rect: { left: number; top: number; width: number; height: number },
    onAuthorized: (profile: WxUserProfile) => void
  ): void {
    this.destroyUserInfoButton();
    if (typeof wx === 'undefined' || !wx.createUserInfoButton || this.userProfile) return;

    const btn = wx.createUserInfoButton({
      type: 'text',
      text: '',
      style: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        lineHeight: rect.height,
        backgroundColor: '',
        color: '',
        textAlign: 'center',
        fontSize: 14,
        borderRadius: 12
      }
    });
    btn.onTap((res) => {
      if (res && res.userInfo) {
        this.userProfile = {
          nickName: res.userInfo.nickName,
          avatarUrl: res.userInfo.avatarUrl
        };
        this.setStorage(USER_PROFILE_KEY, this.userProfile);
        this.destroyUserInfoButton();
        onAuthorized(this.userProfile);
      }
    });
    this.activeAuthBtn = btn;
  }

  public destroyUserInfoButton(): void {
    if (this.activeAuthBtn) {
      try {
        this.activeAuthBtn.destroy();
      } catch {
        // ignore
      }
      this.activeAuthBtn = null;
    }
  }

  /** 获取开放数据域离屏画布，供主域直接 drawImage 渲染好友/群排行榜 */
  public getOpenDataCanvas(): HTMLCanvasElement | null {
    if (typeof wx === 'undefined' || !wx.getOpenDataContext) return null;
    try {
      return wx.getOpenDataContext().canvas;
    } catch {
      return null;
    }
  }

  public requestOpenDataRank(tab: 'friends' | 'group'): void {
    if (typeof wx === 'undefined' || !wx.getOpenDataContext) return;
    try {
      wx.getOpenDataContext().postMessage({
        type: 'SHOW_RANK',
        tab,
        shareTicket: this.shareTicket
      });
    } catch {
      // ignore
    }
  }

  public getStorage<T>(key: string): T | null {
    if (typeof wx === 'undefined') return null;
    try {
      const str = wx.getStorageSync(key);
      return str ? (JSON.parse(str) as T) : null;
    } catch {
      return null;
    }
  }

  public setStorage<T>(key: string, value: T): void {
    if (typeof wx === 'undefined') return;
    try {
      wx.setStorageSync(key, JSON.stringify(value));
    } catch {
      // ignore
    }
  }

  public vibrateShort(type: 'light' | 'medium' | 'heavy' = 'light'): void {
    if (typeof wx === 'undefined') return;
    try {
      wx.vibrateShort({ type });
    } catch {
      // ignore
    }
  }

  public showRewardedVideoAd(_placement: string, _rewardDesc: string): Promise<boolean> {
    if (typeof wx === 'undefined' || !this.config.rewardedAdUnitId) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      const ad = wx.createRewardedVideoAd({ adUnitId: this.config.rewardedAdUnitId });
      const onClose = (res?: { isEnded?: boolean }) => {
        ad.offClose(onClose);
        resolve(Boolean(res && res.isEnded));
      };
      ad.onClose(onClose);
      ad.show().catch(() => {
        ad.load()
          .then(() => ad.show())
          .catch(() => {
            ad.offClose(onClose);
            resolve(false);
          });
      });
    });
  }

  public async showInterstitialAd(): Promise<void> {
    if (typeof wx === 'undefined' || !this.config.interstitialAdUnitId) return;
    try {
      const ad = wx.createInterstitialAd({ adUnitId: this.config.interstitialAdUnitId });
      await ad.show();
    } catch {
      // ignore
    }
  }

  public shareToFriend(params: { title: string; query?: string }): Promise<boolean> {
    if (typeof wx === 'undefined') return Promise.resolve(false);
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        this.pendingShareResolve = null;
        resolve(ok);
      };
      this.pendingShareResolve = finish;
      wx.shareAppMessage({
        title: params.title,
        imageUrl: this.config.shareImageUrl,
        query: params.query
      });
      // 开发者工具模拟器不会触发切后台 onShow，1.5s 兜底完成
      setTimeout(() => finish(true), 1500);
    });
  }

  public submitScoreToLeaderboard(score: number, level: number): void {
    if (typeof wx === 'undefined') return;
    try {
      wx.setUserCloudStorage({
        KVDataList: [
          { key: 'score', value: String(score) },
          { key: 'level', value: String(level) }
        ]
      });
    } catch {
      // ignore
    }
  }

  public getLeaderboard(
    tab: 'friends' | 'group' | 'season',
    selfScore: number,
    selfLevel: number
  ): LeaderboardEntry[] {
    this.requestOpenDataRank(tab === 'group' ? 'group' : 'friends');
    return [
      {
        id: 'self',
        name: this.userProfile?.nickName || '我',
        avatarEmoji: '我',
        avatarBg: SOCIAL_PALETTE.avatars[0],
        score: selfScore,
        level: selfLevel,
        isSelf: true
      }
    ];
  }

  public requestSubscribeReminder(): Promise<boolean> {
    if (typeof wx === 'undefined' || !wx.requestSubscribeMessage || !this.config.subscribeTemplateIds.length) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      wx.requestSubscribeMessage?.({
        tmplIds: this.config.subscribeTemplateIds,
        success: () => resolve(true),
        fail: () => resolve(false)
      });
    });
  }
}
