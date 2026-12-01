/**
 * 统一风格矢量 SVG 图标库（零裸色值：全部继承 currentColor 或引用 tokens.ts 注入的 CSS 变量）
 */
export const ICONS = {
  coin: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.5" fill="var(--ico-coin-dark)" stroke="var(--ico-coin-stroke)" stroke-width="1.5"/><circle cx="12" cy="12" r="6" stroke="var(--ico-coin-light)" stroke-width="1.3" stroke-dasharray="2 2"/><path d="M12 8v8M9.5 10.5h5" stroke="var(--ico-coin-stroke)" stroke-width="1.8" stroke-linecap="round"/></svg>`,

  stardust: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M12 2.5l2.4 6.1 6.1 2.4-6.1 2.4-2.4 6.1-2.4-6.1-6.1-2.4 6.1-2.4L12 2.5z" fill="var(--ico-star-light)" stroke="var(--ico-star-dark)" stroke-width="1.2"/></svg>`,

  pause: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><rect x="6.5" y="5" width="4" height="14" rx="1.6" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.6" fill="currentColor"/></svg>`,

  play: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M7.5 5.2L19 12 7.5 18.8V5.2z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`,

  settings: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="2"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`,

  palette: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M12 3C7 3 3 6.8 3 11.5c0 4.2 3.3 7.5 7.5 7.5h1.2c1.1 0 1.8-.9 1.6-2-.1-.6.3-1.2.9-1.3h1.3c3 0 5.5-2.3 5.5-5.2C21 6.3 17 3 12 3z" stroke="currentColor" stroke-width="1.8"/><circle cx="7.8" cy="10.5" r="1.3" fill="currentColor"/><circle cx="11.2" cy="7.5" r="1.3" fill="var(--ui-accent)"/><circle cx="15.3" cy="8.5" r="1.3" fill="var(--ico-trophy)"/></svg>`,

  calendar: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="5" width="17" height="15.5" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="15" r="1.8" fill="var(--ico-trophy)"/></svg>`,

  wheel: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" stroke="currentColor" stroke-width="1.3" opacity="0.7"/><circle cx="12" cy="12" r="2.6" fill="var(--ico-trophy)"/></svg>`,

  trophy: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M7 4h10v5a5 5 0 01-10 0V4z" stroke="var(--ico-trophy)" stroke-width="1.8"/><path d="M7 6H4.5A1.5 1.5 0 003 7.5V9a3 3 0 003 3h1M17 6h2.5A1.5 1.5 0 0121 7.5V9a3 3 0 01-3 3h-1M12 14v4M8.5 20h7" stroke="var(--ico-trophy)" stroke-width="1.8" stroke-linecap="round"/></svg>`,

  tower: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M12 2.5l3 5.5H9l3-5.5z" fill="var(--ui-accent)"/><path d="M9 8h6l1.5 5.5h-9L9 8zM7.5 13.5h9L18 20H6l1.5-6.5z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`,

  star: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3z" fill="var(--ico-trophy)" stroke="var(--ico-coin-stroke)" stroke-width="1.2" stroke-linejoin="round"/></svg>`,

  infinity: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,

  shield: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M12 3l7.5 3v5.5c0 4.7-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.8-7.5-9.5V6L12 3z" stroke="var(--ico-shield)" stroke-width="1.8" stroke-linejoin="round"/></svg>`,

  flame: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M12.5 2.5c.8 3.6-2.5 5.2-2.5 8 0 1.4 1 2.5 2.3 2.5 1.7 0 2.7-1.4 2.7-3.2 2.4 1.8 3.5 4.2 3.5 6.5a6.5 6.5 0 11-13 0c0-3.8 2.8-7.2 7-13.8z" fill="var(--ico-flame)" stroke="var(--ico-coin-light)" stroke-width="1.3"/></svg>`,

  video: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><rect x="3" y="5.5" width="18" height="13" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M10 9.5l5 2.5-5 2.5v-5z" fill="currentColor"/></svg>`,

  share: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><circle cx="18" cy="5.5" r="2.5" stroke="currentColor" stroke-width="1.8"/><circle cx="6" cy="12" r="2.5" stroke="currentColor" stroke-width="1.8"/><circle cx="18" cy="18.5" r="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M8.3 10.8l7.4-4.1M8.3 13.2l7.4 4.1" stroke="currentColor" stroke-width="1.7"/></svg>`,

  home: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M4 10.5L12 4l8 6.5V19a1.5 1.5 0 01-1.5 1.5h-4.5v-5.5h-4v5.5H5.5A1.5 1.5 0 014 19v-8.5z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,

  retry: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M4.5 12a7.5 7.5 0 112.2 5.3M4.5 12V7.5M4.5 12H9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,

  close: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,

  check: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M5.5 12.5l4.2 4.2 8.8-9.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,

  bell: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M6.5 16.5h11l-1.3-2.2V10a4.2 4.2 0 10-8.4 0v4.3l-1.3 2.2zM10 19a2 2 0 004 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,

  snowflake: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.8L12 7l2.5-2.2M9.5 19.2L12 17l2.5 2.2" stroke="var(--ico-shield)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,

  drill: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M7 4h10l-5 16L7 4z" stroke="var(--ico-flame)" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.5 8.5h7M10 13h4" stroke="var(--ico-coin-light)" stroke-width="1.7" stroke-linecap="round"/></svg>`,

  soundOn: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M4.5 9.5h3.8L13 5.5v13l-4.7-4H4.5v-5z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M16.2 9.2a4.2 4.2 0 010 5.6M18.8 6.8a7.5 7.5 0 010 10.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,

  soundOff: `<svg class="svg-ico" viewBox="0 0 24 24" fill="none"><path d="M4.5 9.5h3.8L13 5.5v13l-4.7-4H4.5v-5z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M16.2 9.5l4.3 5M20.5 9.5l-4.3 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`
};
