import { beforeEach, describe, expect, it } from 'vitest';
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

  it('行走中再次点击地标只提示等待，不打断当前路径', () => {
    useIslandStore.getState().requestJourney('tree');
    const originalPath = useIslandStore.getState().walkWaypoints;

    useIslandStore.getState().requestJourney('cabin');

    const state = useIslandStore.getState();
    expect(state.targetNodeId).toBe('tree');
    expect(state.walkWaypoints).toBe(originalPath);
    expect(state.navigationNotice).toContain('还在雪路上');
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
