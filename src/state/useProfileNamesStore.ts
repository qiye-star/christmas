/**
 * 全局收件人（朋友昵称）与写信人落款响应式配置 Store。
 *
 * - 构建/启动时自动读取根目录 `.env` 的 `RECIPIENT_NAME` / `SENDER_NAME`；
 * - 启动后从 FastAPI `/api/state/bootstrap` 热同步最新字段并同步更新 `giftConfig`，
 *   以后只需改 `.env` 一处即可全站（含 3D 剧场、信纸、扭蛋卡与 QQ 邮箱）统一生效！
 */

import { create } from 'zustand';

declare const __APP_RECIPIENT_NAME__: string | undefined;
declare const __APP_SENDER_NAME__: string | undefined;

function readInitialName(
  definedVal: string | undefined,
  viteKey: 'VITE_RECIPIENT_NAME' | 'VITE_SENDER_NAME',
  fallback: string,
): string {
  const fromDefine = typeof definedVal === 'string' ? definedVal.trim() : '';
  if (fromDefine) return fromDefine;
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const fromMeta = (metaEnv?.[viteKey] ?? '').trim();
  return fromMeta || fallback;
}

export const INITIAL_RECIPIENT_NAME = readInitialName(
  typeof __APP_RECIPIENT_NAME__ !== 'undefined' ? __APP_RECIPIENT_NAME__ : undefined,
  'VITE_RECIPIENT_NAME',
  '星境旅人',
);

export const INITIAL_SENDER_NAME = readInitialName(
  typeof __APP_SENDER_NAME__ !== 'undefined' ? __APP_SENDER_NAME__ : undefined,
  'VITE_SENDER_NAME',
  '星境守灯人',
);

interface ProfileNamesState {
  recipientName: string;
  senderName: string;
  setNames: (names: { recipientName?: string; senderName?: string }) => void;
}

export const useProfileNamesStore = create<ProfileNamesState>((set) => ({
  recipientName: INITIAL_RECIPIENT_NAME,
  senderName: INITIAL_SENDER_NAME,
  setNames: ({ recipientName, senderName }) =>
    set((prev) => ({
      recipientName: (recipientName ?? prev.recipientName).trim() || prev.recipientName,
      senderName: (senderName ?? prev.senderName).trim() || prev.senderName,
    })),
}));
