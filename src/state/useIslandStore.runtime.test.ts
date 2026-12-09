import { beforeEach, describe, expect, it } from 'vitest';
import { giftConfig } from '../config/giftConfig';
import { PATH_NODES } from '../scene/navigation/pathGraph';
import {
  NAVIGATION_NOTICE_BRIDGE_BLOCKED,
  STORAGE_KEYS,
  useIslandStore,
} from './useIslandStore';

beforeEach(() => {
  useIslandStore.getState().resetAll();
  window.localStorage.clear();
});

describe('§3 运行时寻路状态', () => {
  it('初始位于邮筒、圣诞模式、星桥断开', () => {
    const state = useIslandStore.getState();

    expect(state.currentNodeId).toBe('postbox');
    expect(state.targetNodeId).toBeNull();
    expect(state.walkWaypoints).toEqual([]);
    expect(state.isWalking).toBe(false);
    expect(state.bridgeRotated).toBe(false);
    expect(state.atmosphereMode).toBe('christmas');
    expect(state.cameraLayer).toBe('overview');
    expect(state.cameraLayerSignal).toBe(0);
    expect(state.focusedLandmark).toBeNull();
    expect(state.activeModal).toBeNull();
    expect(state.overviewSignal).toBe(0);
    expect(state.audioLevel).toBe(0);
    expect(state.treeNebulaSignal).toBe(0);
    expect(state.polaroidRingVisible).toBe(true);
    expect(state.activeTreeQuote).toBeNull();
    expect(state.activeScene).toBeNull();
    expect(state.sceneTransitioning).toBe(false);
  });

  it('requestJourney(tree) 生成含台阶插值点的路径，抵达后记录探索并打开预览', () => {
    useIslandStore.getState().requestJourney('tree');

    const walkingState = useIslandStore.getState();
    expect(walkingState.isWalking).toBe(true);
    expect(walkingState.targetNodeId).toBe('tree');
    expect(walkingState.walkNodePath).toEqual(['postbox', 'stairs_low_mid', 'tree']);
    expect(walkingState.walkWaypoints.length).toBeGreaterThan(3);
    expect(walkingState.walkWaypoints[0]).toEqual(PATH_NODES.postbox.position);
    expect(walkingState.walkWaypoints[walkingState.walkWaypoints.length - 1]).toEqual(
      PATH_NODES.tree.position,
    );

    useIslandStore.getState().completeWalk();

    const arrived = useIslandStore.getState();
    expect(arrived.isWalking).toBe(false);
    expect(arrived.currentNodeId).toBe('tree');
    expect(arrived.walkWaypoints).toEqual([]);
    expect(arrived.targetNodeId).toBeNull();
    expect(arrived.focusedLandmark).toBe('tree');
    expect(arrived.activeModal).toBe('tree');
    expect(arrived.visitedLandmarks).toContain('tree');
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.visited) as string)).toContain(
      'tree',
    );
  });

  it('断桥时停在 bridge_pivot，保留中文引导且不记录 observatory 探索', () => {
    useIslandStore.getState().requestJourney('observatory');

    const walkingState = useIslandStore.getState();
    expect(walkingState.isWalking).toBe(true);
    expect(walkingState.navigationNotice).toBe(NAVIGATION_NOTICE_BRIDGE_BLOCKED);
    expect(walkingState.walkNodePath[walkingState.walkNodePath.length - 1]).toBe(
      'bridge_pivot',
    );

    useIslandStore.getState().completeWalk();

    const blocked = useIslandStore.getState();
    expect(blocked.isWalking).toBe(false);
    expect(blocked.currentNodeId).toBe('bridge_pivot');
    expect(blocked.navigationNotice).toBe(NAVIGATION_NOTICE_BRIDGE_BLOCKED);
    expect(blocked.visitedLandmarks).not.toContain('observatory');
    expect(blocked.activeModal).toBeNull();
  });

  it('接通星桥后可从 bridge_pivot 继续抵达 observatory', () => {
    useIslandStore.getState().requestJourney('observatory');
    useIslandStore.getState().completeWalk();

    useIslandStore.getState().setBridgeRotated(true);
    expect(useIslandStore.getState().bridgeRotated).toBe(true);

    useIslandStore.getState().requestJourney('observatory');
    expect(useIslandStore.getState().isWalking).toBe(true);
    expect(useIslandStore.getState().walkNodePath).toEqual(['bridge_pivot', 'observatory']);

    useIslandStore.getState().completeWalk();

    const arrived = useIslandStore.getState();
    expect(arrived.currentNodeId).toBe('observatory');
    expect(arrived.focusedLandmark).toBe('observatory');
    expect(arrived.activeModal).toBe('observatory');
    expect(arrived.visitedLandmarks).toEqual(['observatory']);
  });

  it('行走中再次点击其他地标可丝滑实时改道，递增 walkRevision 并指向新目的地', () => {
    useIslandStore.getState().requestJourney('tree');
    const firstRev = useIslandStore.getState().walkRevision;

    useIslandStore.getState().requestJourney('cabin');

    const state = useIslandStore.getState();
    expect(state.isWalking).toBe(true);
    expect(state.targetNodeId).toBe('cabin');
    expect(state.walkRevision).toBe(firstRev + 1);
    expect(state.walkWaypoints[state.walkWaypoints.length - 1]).toEqual(PATH_NODES.cabin.position);
    expect(state.navigationNotice).toBeNull();
  });

  it('三层视角切换写入 cameraLayer、递增信号并收起地标特写', () => {
    const initial = useIslandStore.getState();
    expect(initial.cameraLayer).toBe('overview');
    expect(initial.cameraLayerSignal).toBe(0);

    initial.setCameraLayer('underwater');
    let state = useIslandStore.getState();
    expect(state.cameraLayer).toBe('underwater');
    expect(state.cameraLayerSignal).toBe(1);

    state.openLandmarkModal('tree');
    expect(useIslandStore.getState().focusedLandmark).toBe('tree');

    state.setCameraLayer('underside');
    state = useIslandStore.getState();
    expect(state.cameraLayer).toBe('underside');
    expect(state.cameraLayerSignal).toBe(2);
    expect(state.focusedLandmark).toBeNull();
    expect(state.activeModal).toBeNull();

    state.returnToOverview();
    state = useIslandStore.getState();
    expect(state.cameraLayer).toBe('overview');
    expect(state.cameraLayerSignal).toBe(3);
  });

  it('「回到全景」清空聚焦并递增相机信号，运行时状态不写入持久化键', () => {
    useIslandStore.getState().openLandmarkModal('lake');
    expect(useIslandStore.getState().focusedLandmark).toBe('lake');
    expect(useIslandStore.getState().activeModal).toBe('lake');

    useIslandStore.getState().toggleAtmosphereMode();
    expect(useIslandStore.getState().atmosphereMode).toBe('newyear');

    useIslandStore.getState().returnToOverview();
    const state = useIslandStore.getState();
    expect(state.focusedLandmark).toBeNull();
    expect(state.activeModal).toBeNull();
    expect(state.overviewSignal).toBe(1);
    expect(state.visitedLandmarks).toContain('lake');

    for (const key of Object.values(STORAGE_KEYS)) {
      if (key === STORAGE_KEYS.visited) {
        continue;
      }
      expect(window.localStorage.getItem(key)).toBeNull();
    }
  });
});

describe('§4 粒子圣诞树与照片星环交互状态', () => {
  it('triggerTreeNebulaBurst 递增信号并标记开场完成，不污染持久化存储', () => {
    expect(useIslandStore.getState().treeNebulaSignal).toBe(0);
    expect(useIslandStore.getState().introDone).toBe(false);

    useIslandStore.getState().triggerTreeNebulaBurst();
    expect(useIslandStore.getState().treeNebulaSignal).toBe(1);
    expect(useIslandStore.getState().introDone).toBe(true);

    useIslandStore.getState().triggerTreeNebulaBurst();
    expect(useIslandStore.getState().treeNebulaSignal).toBe(2);

    for (const key of Object.values(STORAGE_KEYS)) {
      expect(window.localStorage.getItem(key)).toBeNull();
    }
  });

  it('togglePolaroidRing 切换 3D 照片星环可见性', () => {
    expect(useIslandStore.getState().polaroidRingVisible).toBe(true);

    useIslandStore.getState().togglePolaroidRing();
    expect(useIslandStore.getState().polaroidRingVisible).toBe(false);
    expect(useIslandStore.getState().introDone).toBe(true);

    useIslandStore.getState().togglePolaroidRing();
    expect(useIslandStore.getState().polaroidRingVisible).toBe(true);
  });

  it('showTreeQuote 支持指定挂饰金句、随机轮换与 clearTreeQuote 清空', () => {
    const targetQuote = giftConfig.treeQuotes[2];
    useIslandStore.getState().showTreeQuote(targetQuote.id);
    expect(useIslandStore.getState().activeTreeQuote).toEqual(targetQuote);

    // 传入未知 ID 时安全忽略
    useIslandStore.getState().showTreeQuote('unknown-quote-id');
    expect(useIslandStore.getState().activeTreeQuote).toEqual(targetQuote);

    // 无参随机摘取应避开当前展示的金句
    useIslandStore.getState().showTreeQuote();
    const randomPicked = useIslandStore.getState().activeTreeQuote;
    expect(randomPicked).not.toBeNull();
    expect(giftConfig.treeQuotes).toContainEqual(randomPicked);
    expect(randomPicked?.id).not.toBe(targetQuote.id);

    useIslandStore.getState().clearTreeQuote();
    expect(useIslandStore.getState().activeTreeQuote).toBeNull();
  });

  it('setAudioLevel 将音频能量限制在 [0, 1] 区间，resetAll 复位全部树态', () => {
    useIslandStore.getState().setAudioLevel(1.8);
    expect(useIslandStore.getState().audioLevel).toBe(1);

    useIslandStore.getState().setAudioLevel(-0.4);
    expect(useIslandStore.getState().audioLevel).toBe(0);

    useIslandStore.getState().setAudioLevel(Number.NaN);
    expect(useIslandStore.getState().audioLevel).toBe(0);

    useIslandStore.getState().setAudioLevel(0.65);
    expect(useIslandStore.getState().audioLevel).toBe(0.65);

    useIslandStore.getState().triggerTreeNebulaBurst();
    useIslandStore.getState().togglePolaroidRing();
    useIslandStore.getState().showTreeQuote(giftConfig.treeQuotes[0].id);

    useIslandStore.getState().resetAll();
    const reset = useIslandStore.getState();
    expect(reset.audioLevel).toBe(0);
    expect(reset.treeNebulaSignal).toBe(0);
    expect(reset.polaroidRingVisible).toBe(true);
    expect(reset.activeTreeQuote).toBeNull();
    expect(reset.activeScene).toBeNull();
    expect(reset.sceneTransitioning).toBe(false);
  });
});

describe('§1.2 / §4 Hub-to-Fullscreen 全屏剧场导航状态', () => {
  it('enterScene(tree) 切入全屏剧场、标记已探索并收起 Hub 预览弹窗', () => {
    useIslandStore.getState().requestJourney('tree');
    useIslandStore.getState().completeWalk();
    expect(useIslandStore.getState().activeModal).toBe('tree');

    useIslandStore.getState().setSceneTransitioning(true);
    useIslandStore.getState().enterScene('tree');

    const state = useIslandStore.getState();
    expect(state.activeScene).toBe('tree');
    expect(state.sceneTransitioning).toBe(false);
    expect(state.activeModal).toBeNull();
    expect(state.visitedLandmarks).toContain('tree');
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.visited) as string)).toEqual([
      'tree',
    ]);
    for (const key of Object.values(STORAGE_KEYS)) {
      if (key === STORAGE_KEYS.visited) {
        continue;
      }
      expect(window.localStorage.getItem(key)).toBeNull();
    }
  });

  it('exitScene() 退出剧场并平滑恢复 Hub 全景与控制器，同时保留旅人当前位置', () => {
    useIslandStore.getState().requestJourney('tree');
    useIslandStore.getState().completeWalk();
    const overviewBefore = useIslandStore.getState().overviewSignal;

    useIslandStore.getState().enterScene('tree');
    useIslandStore.getState().exitScene();

    const state = useIslandStore.getState();
    expect(state.activeScene).toBeNull();
    expect(state.sceneTransitioning).toBe(false);
    expect(state.activeModal).toBeNull();
    expect(state.focusedLandmark).toBeNull();
    expect(state.cameraLayer).toBe('overview');
    expect(state.overviewSignal).toBe(overviewBefore + 1);
    expect(state.currentNodeId).toBe('tree');
    expect(state.visitedLandmarks).toContain('tree');
  });
});
