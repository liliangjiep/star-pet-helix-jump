# 星际萌宠弹跳塔（Star Pet Helix Jump）

一款 3D 螺旋弹跳休闲游戏，提供 **Web 3D（Three.js）预览版** 与 **微信小游戏（原生 Canvas 60FPS + 开放数据域好友排行）** 双端支持。

## 核心特性

- **100+ 关卡与多种模式**：10 大主题章节、裂纹易碎冰板、变速反转层、极限窄缝走廊、Boss 塔、无尽冲榜与每日挑战。
- **8 套主题 × 12 款原创萌宠**：晶透糖果、赛博霓虹、国风青花玉石、深海发光水母等主题与 Pop Mart 盲盒风大眼萌宠体系。
- **爽感物理与主动道具**：连击火球、狂热暴走、时间冰冻、破冰钻头、能量护盾与强力复活炸层。
- **微信小游戏全链路适配**：全面屏安全区与胶囊避让、原生 WAV 零延迟音效、转发分享与群排行、开放数据域好友排行、冷启动无广告模式开关（`ENABLE_ADS`）。
- **Theme Guard 视觉门禁**：内置 CI 颜色字面量门禁（`npm run lint:colors`），严格约束色值来源与深冷科技画风一致性。

## 项目结构

```text
├── src/
│   ├── core/          # 平台无关核心引擎（物理、关卡生成、成长与存档）
│   ├── theme/         # Theme Guard 语义色盘与特效配置
│   ├── renderer/      # Web 端 Three.js 3D 渲染与音效
│   ├── ui/            # Web 端交互界面
│   ├── platform/      # 平台适配层（Web / 微信小游戏）
│   └── wx/            # 微信小游戏原生 Canvas 渲染与音频
├── minigame/          # 微信开发者工具可直接导入运行的成品目录
├── tools/             # 构建脚本、颜色门禁、音效生成、自动化 QA 测试
└── screenshots/       # 游戏实机运行高清截图
```

## 快速开始

```bash
# 安装依赖
npm install

# 启动 Web 3D 预览
npm run dev

# 运行颜色门禁检查
npm run lint:colors

# 构建 Web 生产包
npm run build

# 构建微信小游戏成品包（输出至 minigame/）
npm run build:wx
```
