import { deriveThemeTokens, DerivedThemeTokens } from './theme.config';
import { BUTTON_SEMANTIC_TOKENS, ICON_TOKENS, SURFACE_TOKENS, VISUAL_CONSTANTS } from './tokens';

/**
 * 将 Theme Guard 派生结果与全局锁死骨架 Token 统一注入 :root CSS 变量
 * 确保 3D 场景、主题预览卡、局内 HUD 与所有弹窗共享唯一真相源
 */
export function applyThemeCssVars(themeId: string): DerivedThemeTokens {
  const derived = deriveThemeTokens(themeId);
  if (typeof document === 'undefined' || !document.documentElement || !document.documentElement.style) {
    return derived;
  }

  const root = document.documentElement.style;

  // 锁死骨架常量（永不随主题篡改）
  root.setProperty('--bg-void', SURFACE_TOKENS.bgVoid);
  root.setProperty('--bg-modal', SURFACE_TOKENS.bgModal);
  root.setProperty('--bg-card', SURFACE_TOKENS.bgCard);
  root.setProperty('--bg-scrim', SURFACE_TOKENS.bgScrim);
  root.setProperty('--border-subtle', SURFACE_TOKENS.borderSubtle);
  root.setProperty('--progress-track', SURFACE_TOKENS.progressTrack);
  root.setProperty('--progress-edge', SURFACE_TOKENS.progressEdge);
  root.setProperty('--outline-soft-dark', SURFACE_TOKENS.outlineSoftDark);
  root.setProperty('--text-primary', SURFACE_TOKENS.textPrimary);
  root.setProperty('--text-muted', SURFACE_TOKENS.textMuted);

  // 3 种唯一按钮语义色
  root.setProperty('--btn-primary-bg', BUTTON_SEMANTIC_TOKENS.primary.bg);
  root.setProperty('--btn-primary-border', BUTTON_SEMANTIC_TOKENS.primary.border);
  root.setProperty('--btn-primary-text', BUTTON_SEMANTIC_TOKENS.primary.text);

  root.setProperty('--btn-reward-bg', BUTTON_SEMANTIC_TOKENS.reward.bg);
  root.setProperty('--btn-reward-border', BUTTON_SEMANTIC_TOKENS.reward.border);
  root.setProperty('--btn-reward-text', BUTTON_SEMANTIC_TOKENS.reward.text);

  root.setProperty('--btn-neutral-bg', BUTTON_SEMANTIC_TOKENS.neutral.bg);
  root.setProperty('--btn-neutral-border', BUTTON_SEMANTIC_TOKENS.neutral.border);
  root.setProperty('--btn-neutral-text', BUTTON_SEMANTIC_TOKENS.neutral.text);

  // 图标与辅助状态色
  root.setProperty('--ico-coin-light', ICON_TOKENS.coinLight);
  root.setProperty('--ico-coin-dark', ICON_TOKENS.coinDark);
  root.setProperty('--ico-coin-stroke', ICON_TOKENS.coinStroke);
  root.setProperty('--ico-star-light', ICON_TOKENS.stardustLight);
  root.setProperty('--ico-star-dark', ICON_TOKENS.stardustDark);
  root.setProperty('--ico-trophy', ICON_TOKENS.trophyGold);
  root.setProperty('--ico-shield', ICON_TOKENS.shieldCyan);
  root.setProperty('--ico-flame', ICON_TOKENS.flameAmber);
  root.setProperty('--ico-danger-dot', ICON_TOKENS.dangerDot);
  root.setProperty('--ico-success', ICON_TOKENS.successText);

  // 字体与圆角
  root.setProperty('--font-sans', VISUAL_CONSTANTS.fontFamily);
  root.setProperty('--radius-sm', `${VISUAL_CONSTANTS.radius.sm}px`);
  root.setProperty('--radius-md', `${VISUAL_CONSTANTS.radius.md}px`);
  root.setProperty('--radius-lg', `${VISUAL_CONSTANTS.radius.lg}px`);

  // 主题派生动态变量（UI 语义通道已过环形色相护栏）
  root.setProperty('--theme-bg-top', derived.bgTop);
  root.setProperty('--theme-bg-bottom', derived.bgBottom);
  root.setProperty('--ui-accent', derived.uiAccent);
  root.setProperty('--ui-accent-rgb', derived.uiAccentRgb);
  root.setProperty('--fx-accent', derived.fxAccent);
  root.setProperty('--env-rim', derived.envRimColor);

  return derived;
}
