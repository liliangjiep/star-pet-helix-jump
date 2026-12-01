/**
 * 调用本地 TOAPIS_API_KEY (https://toapis.cn, gpt-image-2) 批量或单张生成高颜值游戏美术素材
 * 用法：
 *   单张试生成：node tools/toapi-assets/generate-assets.mjs --only app_icon.png
 *   全部生成：  npm run gen:assets
 *   强制覆盖：  node tools/toapi-assets/generate-assets.mjs --only app_icon.png --force
 */
import fs from 'node:fs';
import path from 'node:path';

const apiKey = process.env.TOAPIS_API_KEY || process.env.TOAPI_API_KEY;
const baseUrl = process.env.TOAPI_BASE_URL || 'https://toapis.cn';
const model = process.env.TOAPI_MODEL || 'gpt-image-2';

if (!apiKey) {
  console.error('❌ 未检测到环境变量 TOAPIS_API_KEY，请确认本机系统环境变量已配置。');
  process.exit(1);
}

const args = process.argv.slice(2);
const onlyIdx = args.indexOf('--only');
const onlyFile = onlyIdx >= 0 ? args[onlyIdx + 1] : null;
const force = args.includes('--force');

const configPath = path.resolve('tools/toapi-assets/prompts.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
const outDir = path.resolve(config.outputDir);
fs.mkdirSync(outDir, { recursive: true });

const items = onlyFile ? config.items.filter((i) => i.file === onlyFile) : config.items;
if (items.length === 0) {
  console.error(`❌ 未在 prompts.json 中找到目标文件：${onlyFile}`);
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${apiKey}`,
  'Content-Type': 'application/json'
};

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function generateOne(item) {
  const targetFile = path.join(outDir, item.file);
  if (!force && fs.existsSync(targetFile)) {
    console.log(`⏭️ 已存在，跳过：${item.file}`);
    return true;
  }

  console.log(`🎨 [toapi] 正在提交生图任务：${item.file} (${item.size}, ${model}) ...`);
  const createRes = await fetch(`${baseUrl}/v1/images/generations`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      prompt: item.prompt,
      size: item.size || '1:1',
      resolution: '2k',
      n: 1
    })
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    console.error(`❌ 创建任务失败 (${createRes.status}): ${errText.slice(0, 300)}`);
    return false;
  }

  const createJson = await createRes.json();
  const taskId = createJson.id;
  if (!taskId) {
    console.error('❌ 未返回任务 ID:', JSON.stringify(createJson).slice(0, 300));
    return false;
  }
  console.log(`⏳ 任务已提交 ID=${taskId}，轮询等待渲染完成...`);

  for (let i = 0; i < 60; i++) {
    await sleep(3000);
    const pollRes = await fetch(`${baseUrl}/v1/images/generations/${taskId}`, { headers });
    if (!pollRes.ok) continue;
    const pollJson = await pollRes.json();
    const status = pollJson.status;

    if (status === 'completed') {
      const imgUrl = pollJson?.result?.data?.[0]?.url;
      if (!imgUrl) {
        console.error('❌ 任务完成但未返回图片 URL:', JSON.stringify(pollJson).slice(0, 300));
        return false;
      }
      const imgRes = await fetch(imgUrl);
      const buf = Buffer.from(await imgRes.arrayBuffer());
      fs.writeFileSync(targetFile, buf);
      console.log(`✅ [完成] 已保存至 ${targetFile} (${(buf.length / 1024).toFixed(1)} KB)`);
      return true;
    }

    if (status === 'failed') {
      console.error('❌ 生图失败:', JSON.stringify(pollJson).slice(0, 300));
      return false;
    }
  }

  console.error('❌ 轮询超时');
  return false;
}

let allOk = true;
for (const item of items) {
  const ok = await generateOne(item);
  if (!ok) allOk = false;
}
process.exit(allOk ? 0 : 1);
