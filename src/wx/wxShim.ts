/**
 * 微信小游戏极简运行环境垫片
 * 必须在 src/wxMain.ts 第 1 行导入，确保 Three.js 初始化前全局 DOM/Window 符号已就绪
 */

export interface WxSystemInfo {
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  statusBarHeight?: number;
  safeArea?: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
  };
}

interface WxGlobalApi {
  createCanvas(): HTMLCanvasElement;
  createImage?(): HTMLImageElement;
  getWindowInfo?(): WxSystemInfo;
  getSystemInfoSync(): WxSystemInfo;
  getMenuButtonBoundingClientRect?(): {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
    height: number;
  };
}

declare const wx: WxGlobalApi;
declare const GameGlobal: Record<string, unknown> | undefined;

function patchElementProps<T extends object>(el: T, width?: number, height?: number): T {
  const rec = el as Record<string, unknown>;
  try {
    if (!rec.style) rec.style = {};
    if (typeof rec.addEventListener !== 'function') rec.addEventListener = () => undefined;
    if (typeof rec.removeEventListener !== 'function') rec.removeEventListener = () => undefined;
    if (typeof width === 'number' && rec.clientWidth === undefined) rec.clientWidth = width;
    if (typeof height === 'number' && rec.clientHeight === undefined) rec.clientHeight = height;
  } catch {
    // 忽略只读宿主属性
  }
  return el;
}

/** 安全写入全局对象属性（兼容微信开发者工具只读/getter-only 全局属性） */
function safeSetGlobal(target: Record<string, unknown>, key: string, value: unknown): void {
  try {
    const desc = Object.getOwnPropertyDescriptor(target, key);
    if (!desc) {
      target[key] = value;
      return;
    }
    if (desc.writable) {
      target[key] = value;
      return;
    }
    if (desc.configurable) {
      Object.defineProperty(target, key, {
        value,
        writable: true,
        configurable: true,
        enumerable: desc.enumerable ?? true
      });
    }
  } catch {
    // 若宿主锁定该全局属性（如部分环境下的 self/navigator），安全跳过
  }
}

const sysInfo: WxSystemInfo =
  typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
const screenCanvas = patchElementProps(
  wx.createCanvas(),
  sysInfo.windowWidth,
  sysInfo.windowHeight
);

const g = (typeof GameGlobal !== 'undefined' ? GameGlobal : globalThis) as Record<string, unknown>;

// 1. 安全绑定 window / self 及视口尺寸
if (typeof g.window === 'undefined') safeSetGlobal(g, 'window', g);
if (typeof g.self === 'undefined') safeSetGlobal(g, 'self', g);
safeSetGlobal(g, 'innerWidth', sysInfo.windowWidth);
safeSetGlobal(g, 'innerHeight', sysInfo.windowHeight);
safeSetGlobal(g, 'devicePixelRatio', sysInfo.pixelRatio || 2);
if (typeof g.addEventListener !== 'function') safeSetGlobal(g, 'addEventListener', () => undefined);
if (typeof g.removeEventListener !== 'function') safeSetGlobal(g, 'removeEventListener', () => undefined);

// 如果 window 对象与 globalThis 不是同一个引用，同步补齐关键字段
const winObj = g.window as Record<string, unknown> | undefined;
if (winObj && winObj !== g) {
  safeSetGlobal(winObj, 'innerWidth', sysInfo.windowWidth);
  safeSetGlobal(winObj, 'innerHeight', sysInfo.windowHeight);
  safeSetGlobal(winObj, 'devicePixelRatio', sysInfo.pixelRatio || 2);
}

// 2. 补齐 performance.now()
if (!g.performance || typeof (g.performance as { now?: unknown }).now !== 'function') {
  safeSetGlobal(g, 'performance', { now: () => Date.now() });
}

// 3. 补齐 navigator
if (!g.navigator) {
  safeSetGlobal(g, 'navigator', { userAgent: 'MicroMessenger MiniGame', platform: 'WeChat' });
}

// 4. 暴露 HTMLCanvasElement / HTMLImageElement 构造器供 Three.js instanceof 检测
if (typeof g.HTMLCanvasElement === 'undefined') {
  safeSetGlobal(g, 'HTMLCanvasElement', (screenCanvas as unknown as { constructor: unknown }).constructor);
}
if (typeof g.HTMLImageElement === 'undefined' && typeof wx.createImage === 'function') {
  try {
    const sampleImg = wx.createImage();
    safeSetGlobal(g, 'HTMLImageElement', (sampleImg as unknown as { constructor: unknown }).constructor);
  } catch {
    // ignore
  }
}
if (typeof g.HTMLElement === 'undefined') {
  safeSetGlobal(g, 'HTMLElement', function HTMLElementShim() {});
}

// 5. 模拟最小 document 对象
const createElement = (tagName: string): unknown => {
  const tag = tagName.toLowerCase();
  if (tag === 'canvas') {
    return patchElementProps(wx.createCanvas());
  }
  if (tag === 'img' && typeof wx.createImage === 'function') {
    return patchElementProps(wx.createImage());
  }
  return patchElementProps({});
};

if (!g.document || typeof (g.document as { createElement?: unknown }).createElement !== 'function') {
  safeSetGlobal(g, 'document', {
    createElement,
    createElementNS: (_ns: string, tagName: string) => createElement(tagName),
    documentElement: {
      style: {
        setProperty: () => undefined
      }
    },
    body: patchElementProps({}),
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  });
} else {
  const docObj = g.document as Record<string, unknown>;
  if (typeof docObj.createElementNS !== 'function') {
    safeSetGlobal(docObj, 'createElementNS', (_ns: string, tagName: string) => createElement(tagName));
  }
}

// 6. requestAnimationFrame 兜底
if (typeof g.requestAnimationFrame !== 'function') {
  const rafHost = screenCanvas as unknown as {
    requestAnimationFrame?: (cb: (ts: number) => void) => number;
  };
  if (typeof rafHost.requestAnimationFrame === 'function') {
    safeSetGlobal(g, 'requestAnimationFrame', rafHost.requestAnimationFrame.bind(screenCanvas));
  }
}

export const wxEnv = {
  screenCanvas,
  sysInfo,
  menuRect:
    typeof wx.getMenuButtonBoundingClientRect === 'function'
      ? wx.getMenuButtonBoundingClientRect()
      : null
};
