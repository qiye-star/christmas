/**
 * 前端 → FastAPI 后端 (`backend/`) 极光邮筒 QQ 邮箱投递客户端。
 *
 * - 开发期与隧道域名通过 Vite `/api` 代理直连 FastAPI (`127.0.0.1:8000`)；
 * - 生产前后端分离部署时，可通过 `VITE_API_BASE_URL` 指定 FastAPI 根地址。
 */

export interface PostboxReplyEmailPayload {
  replyId?: string;
  message: string;
  senderName: string;
  moodLabel: string;
}

export interface PostboxReplyEmailResult {
  ok: boolean;
  sent: boolean;
  configured: boolean;
  reason?: string;
  messageId?: string;
  missing?: string[];
  error?: string;
}

export interface PostboxMailStatusResult {
  ok: boolean;
  configured: boolean;
  host?: string;
  port?: number;
  recipientMasked?: string | null;
  missing?: string[];
}

function getApiUrl(path: string): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const base = (metaEnv?.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  return `${base}${path}`;
}

/** 查询 FastAPI 后端 QQ 邮箱 SMTP 配置状态。 */
export async function fetchPostboxMailStatus(): Promise<PostboxMailStatusResult> {
  try {
    const res = await fetch(getApiUrl('/api/postbox/mail-status'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { ok: false, configured: false };
    }
    return (await res.json()) as PostboxMailStatusResult;
  } catch {
    return { ok: false, configured: false };
  }
}

/** 将极光邮筒回信发送到 FastAPI QQ 邮箱 SMTP 接口（后端未启动或未配置时静默降级）。 */
export async function sendPostboxReplyEmailApi(
  payload: PostboxReplyEmailPayload,
): Promise<PostboxReplyEmailResult> {
  try {
    const res = await fetch(getApiUrl('/api/postbox/reply-email'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => null)) as PostboxReplyEmailResult | null;
    if (data && typeof data === 'object') {
      return data;
    }

    return {
      ok: false,
      sent: false,
      configured: false,
      reason: `后端接口响应异常（HTTP ${res.status}），回信已安全保存在本地邮筒。`,
    };
  } catch {
    return {
      ok: false,
      sent: false,
      configured: false,
      reason: 'FastAPI 邮件服务未启动或暂不可达，回信已安全封存在本地邮筒。',
    };
  }
}
