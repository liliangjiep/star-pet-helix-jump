import { IPlatformAdapter } from './IPlatformAdapter';
import { WebAdapter } from './WebAdapter';
import { WechatAdConfig, WechatAdapter } from './WechatAdapter';

/**
 * 【第一版冷启动总开关】
 * - false：第一版未开通微信流量主（0 → 1000 UV 提审期），全站自动隐藏所有“看广告”字样，
 *          无缝切换为「每日限免 + 金币消耗 + 纯自愿战绩分享」合规过审模式；
 * - true ：达到 1000 UV 开通微信流量主后，填入下方真实 adUnitId 并改为 true，一键开启全站 IAA 变现。
 */
export const ENABLE_ADS = false;

/**
 * 微信小游戏上线前替换此处真实广告位 ID 与订阅消息模板 ID
 */
export const WECHAT_CONFIG: WechatAdConfig = {
  rewardedAdUnitId: '',
  interstitialAdUnitId: '',
  subscribeTemplateIds: [],
  shareImageUrl: 'assets/share_cover.jpg'
};

/** 自动环境检测：在微信小游戏环境下启用 WechatAdapter，浏览器环境启用 WebAdapter */
export function createPlatformAdapter(): IPlatformAdapter {
  const globalObj = globalThis as unknown as { wx?: { getSystemInfoSync?: unknown } };
  if (typeof globalObj.wx !== 'undefined' && typeof globalObj.wx.getSystemInfoSync === 'function') {
    return new WechatAdapter(WECHAT_CONFIG);
  }
  return new WebAdapter();
}
