/**
 * 一键构建微信小游戏成品包：
 * 1. 打包 src/wx/wxMain.ts -> minigame/game.js
 * 2. 复制成品透明萌宠图 -> minigame/assets/skin_pet_cat.png
 * 3. 自动生成 500x400 (5:4) 轻量微信转发封面图 -> minigame/assets/share_card.jpg
 * 4. 统计 minigame/ 总包体大小（确保远小于微信 4MB 首包红线）
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const MINIGAME_DIR = path.resolve('minigame');
const ASSETS_DIR = path.join(MINIGAME_DIR, 'assets');
fs.mkdirSync(ASSETS_DIR, { recursive: true });

console.log('📦 正在打包微信小游戏入口 minigame/game.js ...');
await build({
  entryPoints: ['src/wx/wxMain.ts'],
  outfile: 'minigame/game.js',
  bundle: true,
  platform: 'browser',
  target: 'es2020',
  format: 'iife',
  minify: true
});

// 复制成品透明小橘猫精灵
const catSrc = path.resolve('public/assets/toapi/skin_pet_cat.png');
if (fs.existsSync(catSrc)) {
  fs.copyFileSync(catSrc, path.join(ASSETS_DIR, 'skin_pet_cat.png'));
}

// 用 Pillow 自动裁切压缩 500x400 (5:4) 微信分享卡片图
const iconSrc = path.resolve('public/assets/toapi/app_icon.png');
const shareOut = path.join(ASSETS_DIR, 'share_card.jpg');
if (fs.existsSync(iconSrc)) {
  const pyCmd = `python -c "from PIL import Image; im=Image.open(r'${iconSrc}').convert('RGB'); w,h=im.size; nh=int(w*0.8); top=(h-nh)//2; im.crop((0,top,w,top+nh)).resize((500,400),Image.Resampling.LANCZOS).save(r'${shareOut}','JPEG',quality=85)"`;
  try {
    execSync(pyCmd, { stdio: 'inherit' });
  } catch {
    console.warn('⚠️ 跳过 share_card.jpg 自动裁剪，请手动放入 500x400 分享图');
  }
}

// 统计 minigame 总包体
function dirSize(dir) {
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    total += e.isDirectory() ? dirSize(full) : fs.statSync(full).size;
  }
  return total;
}

const totalKB = (dirSize(MINIGAME_DIR) / 1024).toFixed(1);
console.log(`✅ 微信小游戏成品包构建完成！目录：${MINIGAME_DIR}（总包体：${totalKB} KB / 4096 KB 上限）`);
