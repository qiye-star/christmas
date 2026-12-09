/**
 * 前端 → FastAPI + SQLAlchemy (SQLite) 全量数据同步客户端。
 *
 * - 启动时调用 `fetchBootstrapState()` 从 `backend/data/starlight_island.db` 拉取全量持久化数据；
 * - 探索地标、核销券、密信解锁、心愿灯、邮筒回信、扭蛋图鉴与全局静音均实时落库至 SQLite；
 * - 在单元测试（jsdom）或离线预览环境下自动静默降级，零报错不阻塞 3D 体验。
 */

import { giftConfig } from '../config/giftConfig';
import type { WishLantern } from '../state/useIslandStore';
import type { PostboxReply } from '../scenes/postboxTheaterStore';

export interface IslandProfilePayload {
  visitedLandmarks: string[];
  redeemedCouponIds: string[];
  secretUnlocked: boolean;
  hiddenBottleFound: boolean;
  soundMuted: boolean;
}

export interface GachaProgressPayload {
  collectedIds: string[];
  pityCounter: number;
  totalSpins: number;
  grandUnlocked: boolean;
}

export interface ProfileNamesPayload {
  recipientName: string;
  senderName: string;
}

export interface BootstrapStatePayload {
  ok: boolean;
  profileNames?: ProfileNamesPayload;
  island: IslandProfilePayload;
  wishes: WishLantern[];
  postboxReplies: PostboxReply[];
  gacha: GachaProgressPayload;
}

function isSyncAllowed(): boolean {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | boolean | undefined> }).env;
  if (metaEnv?.MODE === 'test' || metaEnv?.VITEST) return false;
  return true;
}

function apiUrl(path: string): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const base = (metaEnv?.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  return `${base}${path}`;
}

export async function fetchBootstrapState(): Promise<BootstrapStatePayload | null> {
  if (!isSyncAllowed()) return null;
  try {
    const res = await fetch(apiUrl('/api/state/bootstrap'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as BootstrapStatePayload;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export function syncIslandProfilePatch(patch: Partial<IslandProfilePayload>): void {
  if (!isSyncAllowed()) return;
  void fetch(apiUrl('/api/state/island'), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  }).catch(() => {});
}

export function syncUpsertWish(wish: WishLantern): void {
  if (!isSyncAllowed()) return;
  void fetch(apiUrl('/api/state/wishes'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(wish),
  }).catch(() => {});
}

export function syncDeleteWish(wishId: string): void {
  if (!isSyncAllowed()) return;
  void fetch(apiUrl(`/api/state/wishes/${encodeURIComponent(wishId)}`), {
    method: 'DELETE',
  }).catch(() => {});
}

export function syncUpsertPostboxReply(reply: PostboxReply): void {
  if (!isSyncAllowed()) return;
  void fetch(apiUrl('/api/state/replies'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: reply.id,
      text: reply.text,
      senderName: reply.senderName ?? giftConfig.recipient.nickname,
      moodLabel: reply.moodLabel ?? '✨ 悄悄话',
      emailSent: Boolean(reply.emailSent),
      createdAt: reply.createdAt,
    }),
  }).catch(() => {});
}

export function syncRecordGachaSpin(payload: {
  fortuneId: string;
  rarity: string;
  title: string;
  collectedIds: string[];
  pityCounter: number;
  totalSpins: number;
  grandUnlocked: boolean;
  createdAt: number;
}): void {
  if (!isSyncAllowed()) return;
  void fetch(apiUrl('/api/state/gacha/spin'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}
