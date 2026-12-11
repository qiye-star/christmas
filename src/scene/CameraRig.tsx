/**
 * 多层自由运镜 + 首次 2.0s 魔盒俯冲入场（spec §3.3 / §4.1）。
 *
 * - 首次进入（`!introDone`）：自高空全景 `[28, 26, 30]` 平滑俯冲约 2.0s 至 `overview` 机位；
 *   用户只要开始拖拽、滚轮或点击任意按钮/地标，立即中断开场运镜并标记 `introDone`；
 * - 全景：OrbitControls 禁平移，俯仰放宽到 0.28..1.92、距离 8..46，
 *   触屏阻尼 0.055 / 旋转速度 0.72；
 * - 三层视角：overview / underwater / underside 预设机位；
 * - 7 大地标特写：帧率无关指数阻尼平滑过渡，用户拖拽时交还控制权；
 * - 竖屏自动按距离放缩，保证 26 × 26 果冻方盒完整居中。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { ElementRef } from 'react';
import * as THREE from 'three';
import type { LandmarkId } from './navigation/pathGraph';
import type { CameraLayerPreset } from '../state/useIslandStore';
import { useIslandStore } from '../state/useIslandStore';
import { hubRuntime } from './hubRuntime';

export interface CameraPreset {
  cameraPos: [number, number, number];
  targetPos: [number, number, number];
}

export const INTRO_START_CAMERA_POS: [number, number, number] = [28, 26, 30];
export const INTRO_START_TARGET_POS: [number, number, number] = [0, 2.8, 0];
const INTRO_DURATION_SEC = 2.0;

export const CAMERA_LAYER_PRESETS: Record<CameraLayerPreset, CameraPreset> = {
  overview: { cameraPos: [17.5, 13.5, 18.5], targetPos: [0, 1.2, -0.8] },
  underwater: { cameraPos: [15.8, 1.15, 13.8], targetPos: [2.0, -1.6, 0.5] },
  underside: { cameraPos: [16.5, -5.8, 16.5], targetPos: [0, -5.2, -0.5] },
};

export const OVERVIEW_PRESET: CameraPreset = CAMERA_LAYER_PRESETS.overview;

export const CAMERA_PRESETS: Record<LandmarkId, CameraPreset> = {
  postbox: {
    cameraPos: [4.6, 3.2, 13.6],
    targetPos: [0, 1.1, 8.8],
  },
  gacha: {
    cameraPos: [12.6, 4.0, 10.4],
    targetPos: [6.2, 1.2, 5.8],
  },
  lake: {
    cameraPos: [14.8, 3.4, 3.6],
    targetPos: [8.4, 1.2, -0.8],
  },
  tree: {
    cameraPos: [4.2, 2.7, 5.4],
    targetPos: [0, 4.4, 0],
  },
  cabin: {
    cameraPos: [-12.2, 4.8, 6.4],
    targetPos: [-6.6, 3.2, 1.4],
  },
  pet: {
    cameraPos: [-11.4, 4.6, -9.6],
    targetPos: [-5.4, 3.0, -4.8],
  },
  observatory: {
    cameraPos: [0, 6.0, -6.2],
    targetPos: [0, 7.6, -24],
  },
};

const TRANSITION_LAMBDA = 2.9;
const PORTRAIT_DISTANCE_BOOST = 1.34;
const MIN_DISTANCE = 8;
const MAX_DISTANCE = 46;
const MIN_POLAR = 0.28;
const MAX_POLAR = 1.92;

/** 单 Canvas 切入全屏 3D 剧场前后保留岛屿相机状态，退出时 0ms 无缝还原。 */
const savedHubCamera = {
  valid: false,
  pos: new THREE.Vector3(),
  target: new THREE.Vector3(),
};

export default function CameraRig({ paused = false }: { paused?: boolean }) {
  const { camera, size, gl } = useThree();
  const controlsRef = useRef<ElementRef<typeof OrbitControls>>(null);
  const prevPausedRef = useRef(paused);
  const diveCameraPos = useMemo(() => new THREE.Vector3(2.2, 3.85, 2.4), []);
  const diveTargetPos = useMemo(() => new THREE.Vector3(0.1, 3.65, -1.2), []);
  const returnStartPos = useMemo(() => new THREE.Vector3(3.6, 4.3, 4.2), []);
  const returnStartTarget = useMemo(() => new THREE.Vector3(0.1, 3.2, -1.2), []);
  const pullbackRef = useRef<{ active: boolean; elapsed: number; duration: number }>({
    active: false,
    elapsed: 0,
    duration: 0.95,
  });
  const pullbackEndPos = useMemo(() => new THREE.Vector3(), []);
  const pullbackEndTarget = useMemo(() => new THREE.Vector3(), []);

  const introDone = useIslandStore((state) => state.introDone);
  const focusedLandmark = useIslandStore((state) => state.focusedLandmark);
  const activeModal = useIslandStore((state) => state.activeModal);
  const isWalking = useIslandStore((state) => state.isWalking);
  const overviewSignal = useIslandStore((state) => state.overviewSignal);
  const cameraLayer = useIslandStore((state) => state.cameraLayer);
  const cameraLayerSignal = useIslandStore((state) => state.cameraLayerSignal);

  const isPortrait = size.width > 0 && size.height > size.width * 1.18;
  const portraitBoost = isPortrait ? PORTRAIT_DISTANCE_BOOST : 1;

  const desiredCamera = useRef(new THREE.Vector3(...OVERVIEW_PRESET.cameraPos));
  const desiredTarget = useRef(new THREE.Vector3(...OVERVIEW_PRESET.targetPos));
  const transitioning = useRef(false);
  const lastOverviewSignal = useRef(overviewSignal);
  const lastLayerSignal = useRef(introDone ? -1 : cameraLayerSignal);

  const introActiveRef = useRef(!introDone);
  const introElapsedRef = useRef(0);
  const introStartCamera = useRef(new THREE.Vector3(...INTRO_START_CAMERA_POS));
  const introStartTarget = useMemo(() => new THREE.Vector3(...INTRO_START_TARGET_POS), []);
  const introEndTarget = useMemo(() => new THREE.Vector3(...OVERVIEW_PRESET.targetPos), []);
  const introEndCamera = useMemo(() => new THREE.Vector3(), []);

  const applyPreset = useCallback((preset: CameraPreset, boost: number) => {
    const target = new THREE.Vector3(...preset.targetPos);
    const offset = new THREE.Vector3(...preset.cameraPos)
      .sub(target)
      .multiplyScalar(boost);
    desiredTarget.current.copy(target);
    desiredCamera.current.copy(target).add(offset);
    transitioning.current = true;
  }, []);

  const cancelIntro = useCallback(() => {
    if (!introActiveRef.current) {
      return;
    }
    introActiveRef.current = false;
    const controls = controlsRef.current;
    if (controls) {
      controls.enabled = true;
      controls.maxDistance = MAX_DISTANCE;
      controls.update();
    }
    if (!useIslandStore.getState().introDone) {
      useIslandStore.getState().markIntroDone();
    }
  }, []);

  useLayoutEffect(() => {
    if (introDone) {
      if (savedHubCamera.valid) {
        camera.position.copy(savedHubCamera.pos);
        camera.lookAt(savedHubCamera.target);
        if (controlsRef.current) {
          controlsRef.current.target.copy(savedHubCamera.target);
          controlsRef.current.update();
        }
      }
      return;
    }
    const startBoost = isPortrait ? 1.15 : 1;
    introStartCamera.current
      .set(...INTRO_START_CAMERA_POS)
      .sub(introStartTarget)
      .multiplyScalar(startBoost)
      .add(introStartTarget);
    camera.position.copy(introStartCamera.current);
    camera.lookAt(introStartTarget);
    if (controlsRef.current) {
      controlsRef.current.target.copy(introStartTarget);
      controlsRef.current.maxDistance = 80;
    }
    // 仅在首次挂载时放置入场高空起点或还原离岛前相机机位。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      savedHubCamera.pos.copy(camera.position);
      if (controlsRef.current) {
        savedHubCamera.target.copy(controlsRef.current.target);
      } else {
        savedHubCamera.target.copy(desiredTarget.current);
      }
      savedHubCamera.valid = true;
    };
  }, [camera]);

  useEffect(() => {
    if (paused) {
      return;
    }
    if (camera instanceof THREE.PerspectiveCamera) {
      const desiredFov = isPortrait ? 56 : 46;
      if (Math.abs(camera.fov - desiredFov) > 0.01) {
        camera.fov = desiredFov;
        camera.updateProjectionMatrix();
      }
    }
  }, [camera, isPortrait, paused]);

  /* 主岛 <-> 全屏剧场 0ms 零卡顿无缝切换 + 返回丝滑拉远回撤运镜 */
  useEffect(() => {
    const wasPaused = prevPausedRef.current;
    prevPausedRef.current = paused;

    if (!wasPaused && paused) {
      // 离开主岛进入剧场：保存当前理想全景机位
      const overview = CAMERA_LAYER_PRESETS.overview;
      const target = new THREE.Vector3(...overview.targetPos);
      const offset = new THREE.Vector3(...overview.cameraPos)
        .sub(target)
        .multiplyScalar(portraitBoost);
      savedHubCamera.target.copy(target);
      savedHubCamera.pos.copy(target).add(offset);
      savedHubCamera.valid = true;
      transitioning.current = false;
      pullbackRef.current.active = false;
      if (controlsRef.current) {
        controlsRef.current.enabled = false;
      }
    } else if (wasPaused && !paused) {
      // 返回主岛：从圣诞树近景优雅回撤至全景，零跳跃零卡顿
      // 关键修复：剧场 OrbitControls dispose 会清空 touchAction，手机端必须显式恢复，
      // 否则浏览器接管滑动并派发 pointercancel，主岛拖拽永久锁死！
      gl.domElement.style.touchAction = 'none';
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = isPortrait ? 56 : 46;
        camera.updateProjectionMatrix();
      }
      pullbackEndPos.copy(savedHubCamera.valid ? savedHubCamera.pos : desiredCamera.current);
      pullbackEndTarget.copy(savedHubCamera.valid ? savedHubCamera.target : desiredTarget.current);
      camera.position.copy(returnStartPos);
      camera.lookAt(returnStartTarget);
      if (controlsRef.current) {
        controlsRef.current.target.copy(returnStartTarget);
        controlsRef.current.enabled = false;
        controlsRef.current.update();
      }
      transitioning.current = false;
      pullbackRef.current = { active: true, elapsed: 0, duration: 0.95 };
    }
  }, [
    paused,
    camera,
    isPortrait,
    portraitBoost,
    pullbackEndPos,
    pullbackEndTarget,
    returnStartPos,
    returnStartTarget,
  ]);

  /* 用户外部交互（点击地标/按钮）时立即取消开场运镜 */
  useEffect(() => {
    if (
      introActiveRef.current &&
      (introDone ||
        focusedLandmark !== null ||
        activeModal !== null ||
        isWalking ||
        cameraLayer !== 'overview')
    ) {
      cancelIntro();
    }
  }, [introDone, focusedLandmark, activeModal, isWalking, cameraLayer, cancelIntro]);

  /* 三层视角切换 */
  useEffect(() => {
    if (lastLayerSignal.current === cameraLayerSignal) {
      return;
    }
    lastLayerSignal.current = cameraLayerSignal;
    cancelIntro();
    applyPreset(CAMERA_LAYER_PRESETS[cameraLayer], portraitBoost);
  }, [cameraLayer, cameraLayerSignal, portraitBoost, applyPreset, cancelIntro]);

  /* 地标聚焦 */
  useEffect(() => {
    if (!focusedLandmark) {
      return;
    }
    cancelIntro();
    applyPreset(CAMERA_PRESETS[focusedLandmark], isPortrait ? 1.1 : 1);
  }, [focusedLandmark, isPortrait, applyPreset, cancelIntro]);

  /* 「回到全景」 */
  useEffect(() => {
    if (overviewSignal === lastOverviewSignal.current) {
      return;
    }
    lastOverviewSignal.current = overviewSignal;
    cancelIntro();
    applyPreset(CAMERA_LAYER_PRESETS.overview, portraitBoost);
  }, [overviewSignal, portraitBoost, applyPreset, cancelIntro]);

  /* 竖屏 / 横屏切换时重新适配当前视角 */
  useEffect(() => {
    if (introActiveRef.current || !useIslandStore.getState().introDone) {
      return;
    }
    if (useIslandStore.getState().focusedLandmark) {
      return;
    }
    applyPreset(CAMERA_LAYER_PRESETS[cameraLayer], portraitBoost);
    // 仅在屏幕比例变化时执行，不响应 cameraLayer 自身变化。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portraitBoost]);

  const scratch = useMemo(
    () => ({
      cameraDistance: 0,
      targetDistance: 0,
    }),
    [],
  );

  /* 捕获阶段监听拖拽/滚轮，确保首帧拖拽就能零阻滞接管控制权 */
  useEffect(() => {
    const domElement = gl.domElement;
    const handlePointerOrWheel = () => {
      if (paused) {
        return;
      }
      if (introActiveRef.current) {
        cancelIntro();
      }
      if (pullbackRef.current.active) {
        pullbackRef.current.active = false;
        if (controlsRef.current) {
          controlsRef.current.enabled = true;
        }
      }
    };
    domElement.addEventListener('pointerdown', handlePointerOrWheel, {
      capture: true,
      passive: true,
    });
    domElement.addEventListener('wheel', handlePointerOrWheel, {
      capture: true,
      passive: true,
    });
    return () => {
      domElement.removeEventListener('pointerdown', handlePointerOrWheel, {
        capture: true,
      });
      domElement.removeEventListener('wheel', handlePointerOrWheel, {
        capture: true,
      });
    };
    // paused 必须入依赖：否则闭包永远持有旧值，返岛回撤期间首次触摸无法中断运镜交还控制权
  }, [gl, paused, cancelIntro]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }

    const handleStart = () => {
      if (introActiveRef.current) {
        cancelIntro();
      }
      if (useIslandStore.getState().focusedLandmark) {
        useIslandStore.getState().setFocusedLandmark(null);
        useIslandStore.getState().closeLandmarkModal();
        transitioning.current = false;
      }
    };

    controls.addEventListener('start', handleStart);
    return () => {
      controls.removeEventListener('start', handleStart);
    };
  }, [cancelIntro]);

  useFrame((_, delta) => {
    if (paused) {
      return;
    }
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }

    const safeDelta = Math.min(delta, 0.08);

    // 进树前柔和俯冲推近粉金圣诞树树冠
    if (hubRuntime.enteringTreeDive) {
      controls.enabled = false;
      const diveAlpha = 1 - Math.exp(-6.5 * safeDelta);
      camera.position.lerp(diveCameraPos, diveAlpha);
      controls.target.lerp(diveTargetPos, diveAlpha);
      camera.lookAt(controls.target);
      return;
    }

    // 从全屏圣诞树返回主岛：0.95s 电影级丝滑拉远回撤至全景
    if (pullbackRef.current.active) {
      controls.enabled = false;
      pullbackRef.current.elapsed += safeDelta;
      const p = Math.min(1, pullbackRef.current.elapsed / pullbackRef.current.duration);
      const eased = 1 - Math.pow(1 - p, 3);
      camera.position.lerpVectors(returnStartPos, pullbackEndPos, eased);
      controls.target.lerpVectors(returnStartTarget, pullbackEndTarget, eased);
      camera.lookAt(controls.target);
      if (p >= 1) {
        pullbackRef.current.active = false;
        // 加固：显式锁定 touchAction 并推迟一帧交还控制权，确保树剧场
        // OrbitControls dispose 的副作用已完全消散，手机端首次触摸即刻丝滑拖拽
        gl.domElement.style.touchAction = 'none';
        requestAnimationFrame(() => {
          const c = controlsRef.current;
          if (c) {
            c.enabled = true;
            c.update();
          }
        });
      }
      return;
    }

    if (introActiveRef.current) {
      if (useIslandStore.getState().introDone) {
        cancelIntro();
      } else {
        controls.enabled = false;
        introElapsedRef.current += safeDelta;
        const progress = Math.min(1, introElapsedRef.current / INTRO_DURATION_SEC);
        const eased = 1 - Math.pow(1 - progress, 3);

        introEndCamera
          .set(...OVERVIEW_PRESET.cameraPos)
          .sub(introEndTarget)
          .multiplyScalar(portraitBoost)
          .add(introEndTarget);

        camera.position.lerpVectors(introStartCamera.current, introEndCamera, eased);
        controls.target.lerpVectors(introStartTarget, introEndTarget, eased);
        camera.lookAt(controls.target);

        if (progress >= 1) {
          camera.position.copy(introEndCamera);
          controls.target.copy(introEndTarget);
          introActiveRef.current = false;
          controls.enabled = true;
          controls.maxDistance = MAX_DISTANCE;
          controls.update();
          useIslandStore.getState().markIntroDone();
        }
        return;
      }
    }

    if (transitioning.current) {
      controls.enabled = false;

      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        desiredCamera.current.x,
        TRANSITION_LAMBDA,
        safeDelta,
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        desiredCamera.current.y,
        TRANSITION_LAMBDA,
        safeDelta,
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        desiredCamera.current.z,
        TRANSITION_LAMBDA,
        safeDelta,
      );
      controls.target.x = THREE.MathUtils.damp(
        controls.target.x,
        desiredTarget.current.x,
        TRANSITION_LAMBDA,
        safeDelta,
      );
      controls.target.y = THREE.MathUtils.damp(
        controls.target.y,
        desiredTarget.current.y,
        TRANSITION_LAMBDA,
        safeDelta,
      );
      controls.target.z = THREE.MathUtils.damp(
        controls.target.z,
        desiredTarget.current.z,
        TRANSITION_LAMBDA,
        safeDelta,
      );
      camera.lookAt(controls.target);

      scratch.cameraDistance = camera.position.distanceTo(desiredCamera.current);
      scratch.targetDistance = controls.target.distanceTo(desiredTarget.current);
      if (scratch.cameraDistance < 0.04 && scratch.targetDistance < 0.04) {
        transitioning.current = false;
        controls.enabled = true;
        controls.update();
      }
      return;
    }

    if (!controls.enabled) {
      controls.enabled = true;
    }
    // 防御性兼顾：任何外部控制器 dispose 后 touchAction 被清空都能在下一帧自愈
    if (gl.domElement.style.touchAction !== 'none') {
      gl.domElement.style.touchAction = 'none';
    }
    controls.minDistance = MIN_DISTANCE;
    controls.maxDistance = MAX_DISTANCE;
    controls.minPolarAngle = MIN_POLAR;
    controls.maxPolarAngle = MAX_POLAR;
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault={!paused}
      enabled={!paused}
      enablePan={false}
      minPolarAngle={MIN_POLAR}
      maxPolarAngle={MAX_POLAR}
      minDistance={MIN_DISTANCE}
      maxDistance={MAX_DISTANCE}
      enableDamping
      dampingFactor={0.055}
      rotateSpeed={0.72}
      zoomSpeed={0.82}
    />
  );
}
