/**
 * 两段式运镜（spec §3.3）。
 *
 * - 全景：OrbitControls 禁平移，minPolarAngle 0.38 / maxPolarAngle 1.25、
 *   minDistance 10 / maxDistance 32，默认机位 [15.5, 13, 16.5] → [0, 1.6, 0]；
 * - 地标聚焦：7 套预设特写机位，帧率无关指数阻尼平滑过渡；
 * - 用户主动拖拽或点击「回到全景」时平滑交还控制权。
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { ElementRef } from 'react';
import * as THREE from 'three';
import type { LandmarkId } from './navigation/pathGraph';
import { useIslandStore } from '../state/useIslandStore';

export interface CameraPreset {
  cameraPos: [number, number, number];
  targetPos: [number, number, number];
}

export const OVERVIEW_PRESET: CameraPreset = {
  cameraPos: [15.5, 13.0, 16.5],
  targetPos: [0, 1.6, 0],
};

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

export default function CameraRig() {
  const { camera, size } = useThree();
  const controlsRef = useRef<ElementRef<typeof OrbitControls>>(null);
  const focusedLandmark = useIslandStore((state) => state.focusedLandmark);
  const overviewSignal = useIslandStore((state) => state.overviewSignal);

  const isPortrait = size.width > 0 && size.height > size.width * 1.18;
  const portraitBoost = isPortrait ? 1.62 : 1;

  const overviewCamera = useMemo(() => {
    const target = new THREE.Vector3(...OVERVIEW_PRESET.targetPos);
    const offset = new THREE.Vector3(...OVERVIEW_PRESET.cameraPos).sub(target);
    offset.multiplyScalar(portraitBoost);
    return target.clone().add(offset);
  }, [portraitBoost]);

  const desiredCamera = useRef(overviewCamera.clone());
  const desiredTarget = useRef(new THREE.Vector3(...OVERVIEW_PRESET.targetPos));
  const transitioning = useRef(false);
  const returningOverview = useRef(false);
  const relaxedLimits = useRef(false);
  const lastOverviewSignal = useRef(overviewSignal);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      const desiredFov = isPortrait ? 56 : 46;
      if (Math.abs(camera.fov - desiredFov) > 0.01) {
        camera.fov = desiredFov;
        camera.updateProjectionMatrix();
      }
    }
  }, [camera, isPortrait]);

  const scratch = useMemo(
    () => ({
      cameraDistance: 0,
      targetDistance: 0,
    }),
    [],
  );

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || useIslandStore.getState().focusedLandmark || relaxedLimits.current) {
      return;
    }
    controls.target.set(
      OVERVIEW_PRESET.targetPos[0],
      OVERVIEW_PRESET.targetPos[1],
      OVERVIEW_PRESET.targetPos[2],
    );
    camera.position.copy(overviewCamera);
    controls.update();
  }, [camera, overviewCamera]);

  useEffect(() => {
    if (!focusedLandmark) {
      return;
    }
    const preset = CAMERA_PRESETS[focusedLandmark];
    desiredCamera.current.set(preset.cameraPos[0], preset.cameraPos[1], preset.cameraPos[2]);
    desiredTarget.current.set(preset.targetPos[0], preset.targetPos[1], preset.targetPos[2]);
    relaxedLimits.current = true;
    returningOverview.current = false;
    transitioning.current = true;
  }, [focusedLandmark]);

  useEffect(() => {
    if (overviewSignal === lastOverviewSignal.current) {
      return;
    }
    lastOverviewSignal.current = overviewSignal;
    desiredCamera.current.copy(overviewCamera);
    desiredTarget.current.set(
      OVERVIEW_PRESET.targetPos[0],
      OVERVIEW_PRESET.targetPos[1],
      OVERVIEW_PRESET.targetPos[2],
    );
    returningOverview.current = true;
    transitioning.current = true;
  }, [overviewSignal, overviewCamera]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) {
      return;
    }

    const handleStart = () => {
      if (useIslandStore.getState().focusedLandmark) {
        useIslandStore.getState().setFocusedLandmark(null);
        useIslandStore.getState().closeLandmarkModal();
        returningOverview.current = false;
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
      if (relaxedLimits.current) {
        controls.minDistance = 3;
        controls.maxDistance = 48;
        controls.minPolarAngle = 0.06;
        controls.maxPolarAngle = Math.PI - 0.06;
      }

      const lambda = 2.8;
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        desiredCamera.current.x,
        lambda,
        safeDelta,
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        desiredCamera.current.y,
        lambda,
        safeDelta,
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        desiredCamera.current.z,
        lambda,
        safeDelta,
      );
      controls.target.x = THREE.MathUtils.damp(
        controls.target.x,
        desiredTarget.current.x,
        lambda,
        safeDelta,
      );
      controls.target.y = THREE.MathUtils.damp(
        controls.target.y,
        desiredTarget.current.y,
        lambda,
        safeDelta,
      );
      controls.target.z = THREE.MathUtils.damp(
        controls.target.z,
        desiredTarget.current.z,
        lambda,
        safeDelta,
      );
      camera.lookAt(controls.target);

      scratch.cameraDistance = camera.position.distanceTo(desiredCamera.current);
      scratch.targetDistance = controls.target.distanceTo(desiredTarget.current);
      if (scratch.cameraDistance < 0.035 && scratch.targetDistance < 0.035) {
        transitioning.current = false;
        controls.enabled = true;
        if (returningOverview.current) {
          returningOverview.current = false;
          relaxedLimits.current = false;
        }
        controls.update();
      }
      return;
    }

    controls.enabled = true;
    if (relaxedLimits.current) {
      controls.minDistance = 3;
      controls.maxDistance = 48;
      controls.minPolarAngle = 0.06;
      controls.maxPolarAngle = Math.PI - 0.06;
    } else {
      controls.minDistance = 10;
      controls.maxDistance = isPortrait ? 44 : 32;
      controls.minPolarAngle = 0.38;
      controls.maxPolarAngle = 1.25;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      minPolarAngle={0.38}
      maxPolarAngle={1.25}
      minDistance={10}
      maxDistance={isPortrait ? 44 : 32}
      enableDamping
      dampingFactor={0.07}
      rotateSpeed={0.62}
      zoomSpeed={0.8}
    />
  );
}
