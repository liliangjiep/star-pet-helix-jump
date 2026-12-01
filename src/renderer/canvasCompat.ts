/**
 * 双端（Web / 微信小游戏）2D Canvas 与圆角路径兼容工具
 */

declare const wx:
  | {
      createCanvas?(): HTMLCanvasElement;
    }
  | undefined;

/** 创建一个离屏 2D 画布（兼容浏览器 DOM 与微信小游戏 wx.createCanvas） */
export function create2DCanvas(width: number, height: number): HTMLCanvasElement {
  let canvas: HTMLCanvasElement;
  if (typeof wx !== 'undefined' && typeof wx.createCanvas === 'function') {
    canvas = wx.createCanvas();
  } else {
    canvas = document.createElement('canvas');
  }
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** 兼容旧版微信客户端的圆角矩形路径绘制（不依赖原生 ctx.roundRect） */
export function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}
