/**
 * 7 大地标的展示元信息。
 * 3D 信标、HUD 导航与 Look-Dev 预览卡共享同一份名称与色彩，避免文案漂移。
 */

import type { LandmarkId } from '../scene/navigation/pathGraph';

export interface LandmarkMeta {
  id: LandmarkId;
  name: string;
  shortName: string;
  emoji: string;
  accent: string;
  tier: 1 | 2 | 3;
  teaser: string;
  reveal: string;
}

export const LANDMARK_ORDER: LandmarkId[] = [
  'postbox',
  'gacha',
  'lake',
  'tree',
  'cabin',
  'pet',
  'observatory',
];

export const LANDMARK_META: Record<LandmarkId, LandmarkMeta> = {
  postbox: {
    id: 'postbox',
    name: '红金时光邮筒',
    shortName: '邮筒',
    emoji: '📮',
    accent: '#FFB347',
    tier: 1,
    teaser: '把一整年没说完的话，投进雪里。',
    reveal: '普通总结信已经装好；加密的跨年密信会在零点或答对暗号后解锁。',
  },
  gacha: {
    id: 'gacha',
    name: '星愿扭蛋台',
    shortName: '扭蛋',
    emoji: '🎰',
    accent: '#B388FF',
    tier: 1,
    teaser: '摇一摇，把 2027 的运气先摇出来。',
    reveal: '玻璃穹顶里的彩色扭蛋正在待机，摇一摇抽签与 PNG 海报将在 T-08 接入。',
  },
  lake: {
    id: 'lake',
    name: '冰湖祈愿码头',
    shortName: '冰湖',
    emoji: '🏮',
    accent: '#39E5C9',
    tier: 1,
    teaser: '东岸的浪很轻，适合放一盏愿望灯。',
    reveal: '栈桥灯笼已经点亮；写下愿望放飞的完整交互将在 T-08 接入。',
  },
  tree: {
    id: 'tree',
    name: '粒子圣诞树',
    shortName: '圣诞树',
    emoji: '🎄',
    accent: '#4FFFB0',
    tier: 2,
    teaser: '整座岛最高的一束光，绕着照片星环。',
    reveal: '4,400 粒子双螺旋圣诞树、8 颗金句挂饰与 3D 拍立得星环已点亮；轻触或长按树顶大星可触发星云炸裂重组。',
  },
  cabin: {
    id: 'cabin',
    name: '暖炉童话屋',
    shortName: '木屋',
    emoji: '🏡',
    accent: '#FF8EC7',
    tier: 2,
    teaser: '窗是暖橘色的，烟囱一直冒着甜甜的烟。',
    reveal: 'A 字木屋与烟圈已点亮；黑胶唱片机与语音波形将在后续任务接入。',
  },
  pet: {
    id: 'pet',
    name: '萌宠奶茶角',
    shortName: '萌宠',
    emoji: '🐱',
    accent: '#FFD875',
    tier: 2,
    teaser: '糯米在雪篱笆旁，奶茶还冒着热气。',
    reveal: 'Q 版猫咪与奶茶杯已就位；点击跳跃、爱心音符与兑换券将在 T-08 接入。',
  },
  observatory: {
    id: 'observatory',
    name: '跨年星穹台',
    shortName: '星穹台',
    emoji: '🎆',
    accent: '#FFD875',
    tier: 3,
    teaser: '转正水晶星桥，走到最靠近星星的地方。',
    reveal: '这里是 2027 的倒计时拱门与烟花发射台；点屏烟花将在 T-08 接入。',
  },
};
