import { WECHAT_CONFIG } from '../platform/createPlatformAdapter';
import { WechatAdapter } from '../platform/WechatAdapter';
import { WxGameApp } from './WxGameApp';

/**
 * 微信小游戏主入口（经 npm run build:wx 打包至 minigame/game.js）
 */
const adapter = new WechatAdapter({
  ...WECHAT_CONFIG,
  shareImageUrl: 'assets/share_card.jpg'
});

new WxGameApp(adapter);
