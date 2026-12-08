#!/usr/bin/env node
/**
 * 腾讯云混元生 3D（Hunyuan 3D）批量手办生成脚本（零外部依赖 ESM）。
 *
 * 用法：
 *   npm run gen:models
 *   npm run gen:models -- --only=traveler,cabin
 *   npm run gen:models -- --mode=rapid --force
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'models');

const SERVICE = 'ai3d';
const HOST = 'ai3d.tencentcloudapi.com';
const ENDPOINT = `https://${HOST}`;
const API_VERSION = '2025-05-13';
const POLL_INTERVAL_MS = 5000;
const MAX_POLL_ATTEMPTS = 120;

const UNIFIED_STYLE_SUFFIX =
  '盲盒潮玩黏土手办风格，圆润Q版，暖冬柔和PBR材质，干净无底板，低面数游戏优化';

/** 6 个手办槽位统一提示词（对齐 docs/questions.md Q-002）。 */
const MODEL_PROMPTS = {
  traveler: `穿酒红毛绒斗篷、戴白色绒球毛线帽、系米色围巾、右手提暖黄小灯笼的可爱冬日小女孩盲盒手办，${UNIFIED_STYLE_SUFFIX}，正面站立`,
  cabin: `屋顶覆盖厚厚圆润积雪、原木墙面、透出暖橘色十字格子窗、带小烟囱与木门廊的童话微缩木屋，${UNIFIED_STYLE_SUFFIX}，正面摆放`,
  pet: `圆滚滚毛茸茸的布偶猫抱着一杯粉色珍珠奶茶的可爱黏土摆件，${UNIFIED_STYLE_SUFFIX}，正面站立`,
  gacha: `透明水晶圆顶里装满马卡龙色扭蛋球的奶油红金复古迷你扭蛋机，${UNIFIED_STYLE_SUFFIX}，正面摆放`,
  postbox: `顶部积雪、带金色皇冠花纹与信件插槽的英伦复古红色小邮筒，${UNIFIED_STYLE_SUFFIX}，正面摆放`,
  pine: `五层圆润蓬松积雪覆顶的墨绿色圣诞冬日雪松，点缀少量暖金色小灯球，${UNIFIED_STYLE_SUFFIX}，正面摆放`,
};

const VALID_IDS = Object.keys(MODEL_PROMPTS);

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const line = trimmed.startsWith('export ')
      ? trimmed.slice('export '.length).trim()
      : trimmed;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else {
      const commentOffset = value.indexOf(' #');
      if (commentOffset !== -1) {
        value = value.slice(0, commentOffset).trim();
      }
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function parseCliArgs(argv) {
  let mode = 'pro';
  let only = null;
  let force = false;
  let help = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg.startsWith('--mode=')) {
      mode = arg.slice('--mode='.length).trim().toLowerCase();
    } else if (arg === '--mode' && argv[index + 1]) {
      mode = argv[++index].trim().toLowerCase();
    } else if (arg.startsWith('--only=')) {
      only = arg.slice('--only='.length);
    } else if (arg === '--only' && argv[index + 1]) {
      only = argv[++index];
    } else {
      throw new Error(`未知参数: ${arg}（使用 --help 查看用法）`);
    }
  }

  if (mode !== 'pro' && mode !== 'rapid') {
    throw new Error(`无效 --mode="${mode}"，仅支持 pro 或 rapid`);
  }

  let selectedIds = [...VALID_IDS];
  if (only !== null) {
    const requested = only
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (requested.length === 0) {
      throw new Error('--only 参数不能为空，示例：--only=traveler,cabin');
    }
    const invalid = requested.filter((id) => !VALID_IDS.includes(id));
    if (invalid.length > 0) {
      throw new Error(
        `未知模型槽位: ${invalid.join(', ')}。可选值: ${VALID_IDS.join(', ')}`,
      );
    }
    selectedIds = Array.from(new Set(requested));
  }

  return { mode, selectedIds, force, help };
}

function printHelp() {
  console.log(`
星光果冻岛 · 混元生 3D 模型生成工具

用法：
  npm run gen:models [-- 选项]

选项：
  --mode=pro|rapid      生成版本，默认 pro（Hunyuan 3D Pro 3.0 + PBR）
                        rapid 使用极速版（SubmitHunyuanTo3DRapidJob）
  --only=id1,id2        仅生成指定槽位，可选：${VALID_IDS.join(', ')}
  --force               覆盖已存在的 public/models/<id>.glb
  -h, --help            显示帮助信息

环境变量（支持写入 .env.local）：
  TENCENTCLOUD_SECRET_ID   腾讯云 API SecretId（必填）
  TENCENTCLOUD_SECRET_KEY  腾讯云 API SecretKey（必填）
  TENCENTCLOUD_REGION      接口地域，默认 ap-guangzhou
`);
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

function hmacSha256(key, message, encoding) {
  return crypto.createHmac('sha256', key).update(message, 'utf8').digest(encoding);
}

/** 腾讯云 API 3.0 TC3-HMAC-SHA256 签名。 */
function buildTc3Headers({ secretId, secretKey, region, action, payload }) {
  const timestamp = Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const contentType = 'application/json; charset=utf-8';

  const canonicalHeaders = `content-type:${contentType}\nhost:${HOST}\n`;
  const signedHeaders = 'content-type;host';
  const hashedRequestPayload = sha256Hex(payload);

  const canonicalRequest = [
    'POST',
    '/',
    '',
    canonicalHeaders,
    signedHeaders,
    hashedRequestPayload,
  ].join('\n');

  const algorithm = 'TC3-HMAC-SHA256';
  const credentialScope = `${date}/${SERVICE}/tc3_request`;
  const stringToSign = [
    algorithm,
    String(timestamp),
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`TC3${secretKey}`, date);
  const kService = hmacSha256(kDate, SERVICE);
  const kSigning = hmacSha256(kService, 'tc3_request');
  const signature = hmacSha256(kSigning, stringToSign, 'hex');

  const authorization = `${algorithm} Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers = {
    Authorization: authorization,
    'Content-Type': contentType,
    Host: HOST,
    'X-TC-Action': action,
    'X-TC-Timestamp': String(timestamp),
    'X-TC-Version': API_VERSION,
    'X-TC-Region': region,
  };

  if (process.env.TENCENTCLOUD_TOKEN) {
    headers['X-TC-Token'] = process.env.TENCENTCLOUD_TOKEN;
  }

  return headers;
}

async function callTencentAi3d({ secretId, secretKey, region, action, body }) {
  const payload = JSON.stringify(body);
  const headers = buildTc3Headers({
    secretId,
    secretKey,
    region,
    action,
    payload,
  });

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers,
    body: payload,
  });

  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${action} 响应非合法 JSON (HTTP ${response.status}): ${text.slice(0, 200)}`);
  }

  const apiResponse = parsed?.Response;
  if (!response.ok || apiResponse?.Error) {
    const code = apiResponse?.Error?.Code ?? `HTTP_${response.status}`;
    const message = apiResponse?.Error?.Message ?? text.slice(0, 200);
    const requestId = apiResponse?.RequestId ?? 'unknown';
    throw new Error(`${action} 调用失败 [${code}]: ${message} (RequestId: ${requestId})`);
  }

  return apiResponse;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickGlbFile(resultFiles) {
  if (!Array.isArray(resultFiles)) {
    return null;
  }
  return (
    resultFiles.find((file) => String(file?.Type || '').toUpperCase() === 'GLB') ??
    resultFiles.find((file) => String(file?.Url || '').toLowerCase().includes('.glb')) ??
    null
  );
}

async function generateOneModel({ id, prompt, mode, credentials, force }) {
  const targetPath = path.join(OUTPUT_DIR, `${id}.glb`);

  if (!force && fs.existsSync(targetPath)) {
    const stats = fs.statSync(targetPath);
    console.log(
      `⏭️  [${id}] 已存在 (${(stats.size / 1024).toFixed(1)} KB)，跳过（如需覆盖请加 --force）`,
    );
    return;
  }

  const isRapid = mode === 'rapid';
  const submitAction = isRapid ? 'SubmitHunyuanTo3DRapidJob' : 'SubmitHunyuanTo3DProJob';
  const queryAction = isRapid ? 'QueryHunyuanTo3DRapidJob' : 'QueryHunyuanTo3DProJob';
  const submitBody = isRapid
    ? {
        Prompt: prompt,
        ResultFormat: 'GLB',
      }
    : {
        Model: '3.0',
        Prompt: prompt,
        GenerateType: 'Normal',
        EnablePBR: true,
        FaceCount: 35000,
      };

  console.log(`\n🚀 [${id}] 提交 ${isRapid ? 'Rapid' : 'Pro 3.0'} 任务 (${submitAction})...`);
  const submitResp = await callTencentAi3d({
    ...credentials,
    action: submitAction,
    body: submitBody,
  });

  const jobId = submitResp?.JobId;
  if (!jobId) {
    throw new Error(`[${id}] ${submitAction} 未返回 JobId`);
  }
  console.log(`   JobId: ${jobId}`);

  let queryResp = null;
  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt += 1) {
    await sleep(POLL_INTERVAL_MS);
    queryResp = await callTencentAi3d({
      ...credentials,
      action: queryAction,
      body: { JobId: jobId },
    });

    const status = queryResp?.Status ?? 'UNKNOWN';
    if (status === 'DONE') {
      console.log(`   [${id}] 任务完成 (第 ${attempt} 次轮询)`);
      break;
    }
    if (status === 'FAIL') {
      const code = queryResp?.ErrorCode ?? 'JOB_FAILED';
      const message = queryResp?.ErrorMessage ?? '未返回错误详情';
      throw new Error(`[${id}] 3D 生成任务失败 [${code}]: ${message}`);
    }

    console.log(`   [${id}] 状态: ${status} (${attempt}/${MAX_POLL_ATTEMPTS})...`);
    if (attempt === MAX_POLL_ATTEMPTS) {
      throw new Error(`[${id}] 轮询超时（超过 ${MAX_POLL_ATTEMPTS * 5} 秒仍未完成）`);
    }
  }

  const glbFile = pickGlbFile(queryResp?.ResultFile3Ds);
  if (!glbFile?.Url) {
    throw new Error(
      `[${id}] 任务已完成但 ResultFile3Ds 中未找到 GLB 文件链接: ${JSON.stringify(queryResp?.ResultFile3Ds ?? [])}`,
    );
  }

  console.log(`⬇️  [${id}] 正在下载 GLB...`);
  const downloadRes = await fetch(glbFile.Url);
  if (!downloadRes.ok) {
    throw new Error(`[${id}] 下载 GLB 失败 (HTTP ${downloadRes.status})`);
  }

  const buffer = Buffer.from(await downloadRes.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new Error(`[${id}] 下载的 GLB 文件为空`);
  }

  await fsp.mkdir(OUTPUT_DIR, { recursive: true });
  await fsp.writeFile(targetPath, buffer);

  const sizeKb = (buffer.byteLength / 1024).toFixed(1);
  console.log(`✅ [${id}] 已保存至 public/models/${id}.glb (${sizeKb} KB)`);
  if (buffer.byteLength > 800 * 1024) {
    console.log(
      `   ⚠️ 提示：文件体积超过 spec §7.1 建议上限 800 KB，建议后续使用 Draco 压缩优化移动端加载。`,
    );
  }
}

async function main() {
  loadEnvFile(path.join(ROOT_DIR, '.env.local'));
  loadEnvFile(path.join(ROOT_DIR, '.env'));

  let options;
  try {
    options = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }

  if (options.help) {
    printHelp();
    process.exit(0);
  }

  const secretId = process.env.TENCENTCLOUD_SECRET_ID?.trim() ?? '';
  const secretKey = process.env.TENCENTCLOUD_SECRET_KEY?.trim() ?? '';
  const region = process.env.TENCENTCLOUD_REGION?.trim() || 'ap-guangzhou';

  const looksLikePlaceholder =
    !secretId ||
    !secretKey ||
    secretId.startsWith('your_') ||
    secretKey.startsWith('your_');

  if (looksLikePlaceholder) {
    console.error(`
❌ 未检测到有效的腾讯云 API 密钥（TENCENTCLOUD_SECRET_ID / TENCENTCLOUD_SECRET_KEY）。

请按以下步骤配置后重新运行：
  1. 复制项目根目录下的 .env.local.example 为 .env.local
  2. 在 .env.local 中填入你的腾讯云 SecretId 与 SecretKey（需开通混元生 3D 服务）
  3. 执行命令：npm run gen:models
     可选参数：--only=traveler,cabin  --mode=rapid  --force
`);
    process.exit(1);
  }

  console.log(
    `✨ 准备使用混元生 3D (${options.mode === 'rapid' ? 'Rapid' : 'Pro 3.0'}) 生成 ${options.selectedIds.length} 个模型：${options.selectedIds.join(', ')}`,
  );
  console.log(`   地域: ${region} | 输出目录: ${path.relative(ROOT_DIR, OUTPUT_DIR)}`);

  const credentials = { secretId, secretKey, region };
  const failures = [];

  for (const id of options.selectedIds) {
    try {
      await generateOneModel({
        id,
        prompt: MODEL_PROMPTS[id],
        mode: options.mode,
        credentials,
        force: options.force,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`❌ ${message}`);
      failures.push({ id, message });
    }
  }

  console.log('\n---------------- 生成汇总 ----------------');
  console.log(
    `总计: ${options.selectedIds.length} | 成功/跳过: ${options.selectedIds.length - failures.length} | 失败: ${failures.length}`,
  );
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`  - ${failure.id}: ${failure.message}`);
    }
    process.exit(1);
  }
}

await main();
