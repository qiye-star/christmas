/**
 * 外部 3D 手办模型槽位清单（spec §7.1）。
 *
 * 所有 `.glb` 模型存放于 `public/models/`（Draco 压缩，单文件 <= 800KB）；
 * 缺失或加载失败时由 `ModelSlot` 自动静默回退到程序化几何体。
 */

export type ModelSlotId =
  | 'traveler'
  | 'cabin'
  | 'pet'
  | 'gacha'
  | 'postbox'
  | 'pine';

export interface ModelAssetSpec {
  id: ModelSlotId;
  url: string;
  targetHeight: number;
  yOffset: number;
  rotationY: number;
  castShadow: boolean;
  receiveShadow: boolean;
}

export const MODEL_SLOT_IDS: readonly ModelSlotId[] = [
  'traveler',
  'cabin',
  'pet',
  'gacha',
  'postbox',
  'pine',
] as const;

export const MODEL_MANIFEST: Record<ModelSlotId, ModelAssetSpec> = {
  traveler: {
    id: 'traveler',
    url: '/models/traveler.glb',
    targetHeight: 1.05,
    yOffset: 0,
    rotationY: 0,
    castShadow: true,
    receiveShadow: true,
  },
  cabin: {
    id: 'cabin',
    url: '/models/cabin.glb',
    targetHeight: 2.3,
    yOffset: 0,
    rotationY: 0,
    castShadow: true,
    receiveShadow: true,
  },
  pet: {
    id: 'pet',
    url: '/models/pet.glb',
    targetHeight: 1.0,
    yOffset: 0,
    rotationY: Math.PI,
    castShadow: true,
    receiveShadow: true,
  },
  gacha: {
    id: 'gacha',
    url: '/models/gacha.glb',
    targetHeight: 1.65,
    yOffset: 0,
    rotationY: 0,
    castShadow: true,
    receiveShadow: true,
  },
  postbox: {
    id: 'postbox',
    url: '/models/postbox.glb',
    targetHeight: 1.35,
    yOffset: 0,
    rotationY: 0,
    castShadow: true,
    receiveShadow: true,
  },
  pine: {
    id: 'pine',
    url: '/models/pine.glb',
    targetHeight: 2.6,
    yOffset: 0,
    rotationY: 0,
    castShadow: true,
    receiveShadow: true,
  },
};
