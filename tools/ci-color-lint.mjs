/**
 * CI 颜色字面量静态门禁（《全局视觉规范 v1.3-final》）
 * 规则：
 * 1. 仅允许 src/theme/tokens.ts、src/theme/theme.config.ts、src/theme/effects.ts 出现颜色字面量；
 * 2. 其余所有 src 下的 .ts / .css 文件严禁出现裸 #HEX、rgb()、rgba()、hsl()、hsla()（允许 rgba(var(--...)) 形式）；
 * 3. 白名单文件内禁止在 function 体内出现裸色值（仅限顶层 export const 常量对象）。
 */
import fs from 'node:fs';
import path from 'node:path';

const SRC_DIR = path.resolve('src');
const WHITELIST = new Set([
  path.resolve('src/theme/tokens.ts'),
  path.resolve('src/theme/theme.config.ts'),
  path.resolve('src/theme/effects.ts')
]);

// 匹配 #HEX 或含数字参数的 rgb()/rgba()/hsl()/hsla()，排除 rgba(var(--...))
const COLOR_LITERAL_RE = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*\d/g;
const violations = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (/\.(ts|css)$/.test(entry.name)) {
      checkFile(full);
    }
  }
}

function checkFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split(/\r?\n/);
  const isWhite = WHITELIST.has(filePath);
  let insideFunction = false;

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;

    if (isWhite) {
      if (/^(export\s+)?function\s+/.test(trimmed)) insideFunction = true;
      if (trimmed.startsWith('export const ')) insideFunction = false;
      if (!insideFunction) return;
    }

    const matches = line.match(COLOR_LITERAL_RE);
    if (matches) {
      violations.push({
        file: path.relative(process.cwd(), filePath),
        line: idx + 1,
        tokens: matches.join(', '),
        snippet: trimmed.slice(0, 90)
      });
    }
  });
}

walk(SRC_DIR);

if (violations.length > 0) {
  console.error(`❌ CI 颜色门禁不通过：发现 ${violations.length} 处违规裸色值！`);
  for (const v of violations) {
    console.error(`  - ${v.file}:${v.line} [${v.tokens}] -> ${v.snippet}`);
  }
  process.exit(1);
}

console.log('✅ CI 颜色字面量门禁通过：0 违规裸色值（全部收口至 tokens.ts / theme.config.ts / effects.ts）');
