import { defineConfig } from 'vite';

/** 微信小游戏单包构建配置：输出 IIFE 格式 minigame/game.js，不清空 minigame 已有工程文件 */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'minigame',
    emptyOutDir: false,
    sourcemap: false,
    target: 'es2018',
    lib: {
      entry: 'src/wxMain.ts',
      name: 'HelixStarJumpWx',
      formats: ['iife'],
      fileName: () => 'game.js'
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true
      }
    }
  }
});
