/**
 * 多层自由运镜（spec §3.3）。
 *
 * - 全景：OrbitControls 禁平移，俯仰放宽到 0.28..1.92、距离 8..46，
 *   触屏阻尼 0.055 / 旋转速度 0.72；
 * - 三层视角：overview / underwater / underside 预设机位；
 * - 7 大地标特写：帧率无关指数阻尼平滑过渡，用户拖拽时交还控制权；
 * - 竖屏自动按距离放缩，保证 26 × 26 果冻方盒完整居中。
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { ElementRef } from 'react';
import * as THREE from 'three';
import type { LandmarkId } from './navigation/pathGraph';
import type { CameraLayerPreset } from '../state/useIslandStore';
import { useIslandStore } from '../state/useIslandStore';

export interface CameraPreset {
  cameraPos: [number, number, number];
  targetPos: [number, number, number];
}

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

export default function CameraRig() {
  const { camera, size } = useThree();
  const controlsRef = useRef<ElementRef<typeof OrbitControls>>(null);

  const focusedLandmark = useIslandStore((state) => state.focusedLandmark);
  const overviewSignal = useIslandStore((state) => state.overviewSignal);
  const cameraLayer = useIslandStore((state) => state.cameraLayer);
  const cameraLayerSignal = useIslandStore((state) => state.cameraLayerSignal);

  const isPortrait = size.width > 0 && size.height > size.width * 1.18;
  const portraitBoost = isPortrait ? PORTRAIT_DISTANCE_BOOST : 1;

  const desiredCamera = useRef(new THREE.Vector3(...OVERVIEW_PRESET.cameraPos));
  const desiredTarget = useRef(new THREE.Vector3(...OVERVIEW_PRESET.targetPos));
  const transitioning = useRef(false);
  const lastOverviewSignal = useRef(overviewSignal);
  const lastLayerSignal = useRef(-1);

  const applyPreset = useCallback((preset: CameraPreset, boost: number) => {
    const target = new THREE.Vector3(...preset.targetPos);
    const offset = new THREE.Vector3(...preset.cameraPos)
      .sub(target)
      .multiplyScalar(boost);
    desiredTarget.current.copy(target);
    desiredCamera.current.copy(target).add(offset);
    transitioning.current = true;
  }, []);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      const desiredFov = isPortrait ? 56 : 46;
      if (Math.abs(camera.fov - desiredFov) > 0.01) {
        camera.fov = desiredFov;
        camera.updateProjectionMatrix();
      }
    }
  }, [camera, isPortrait]);

  /* 三层视角切换 */
  useEffect(() => {
    if (lastLayerSignal.current === cameraLayerSignal) {
      return;
    }
    lastLayerSignal.current = cameraLayerSignal;
    applyPreset(CAMERA_LAYER_PRESETS[cameraLayer], portraitBoost);
  }, [cameraLayer, cameraLayerSignal, portraitBoost, applyPreset]);

  /* 地标聚焦 */
  useEffect(() => {
    if (!focusedLandmark) {
      return;
    }
    applyPreset(CAMERA_PRESETS[focusedLandmark], isPortrait ? 1.1 : 1);
  }, [focusedLandmark, isPortrait, applyPreset]);

  /* 「回到全景」 */
  useEffect(() => {
    if (overviewSignal === lastOverviewSignal.current) {
      return;
    }
    lastOverviewSignal.current = overviewSignal;
    applyPreset(CAMERA_LAYER_PRESETS.overview, portraitBoost);
  }, [overviewSignal, portraitBoost, applyPreset]);

  /* 竖屏 / 横屏切换时重新适配当前视角 */
  useEffect(() => {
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

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }

    const handleStart = () => {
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
  }, []);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }

    const safeDelta = Math.min(delta, 0.08);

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
    controls.minDistance = MIN_DISTANCE;
    controls.maxDistance = MAX_DISTANCE;
    controls.minPolarAngle = MIN_POLAR;
    controls.maxPolarAngle = MAX_POLAR;
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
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
