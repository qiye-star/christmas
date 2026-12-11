/**
 * 🎄 圣诞水晶球序幕 3D 舞台（整体复刻 ektogamat/christmas-threejs，MIT License）。
 *
 * 原版资产与技术 1:1 保留：
 * - MMKH 水晶球 GLB（CC-BY-4.0，署名见页脚与 README）+ MeshTransmissionMaterial 真实玻璃折射虹彩；
 * - Blockade Labs `epic.jpg` 球内全景 + `background_hdr.exr` 环境光照 + 三盏 Lightformer 补光；
 * - 原版 2000 颗十二面体雪花（移动端 1200）+ Anderson Mancini 烟花着色器 + DancingScript 花体字；
 * - 原版相机语言：外部 [0,0,5] / FOV 65 → gsap power3.inOut 1.8s 俯冲至 [0.1,y,0.1] / FOV 95。
 *
 * 本项目的细节延展（方案 A「星门穿越」）：
 * - 球内世界中央渐亮一座粉金「星门」，镜头被牵引冲入 → 暖金星尘白纱 → 无缝交棒主岛高空俯冲开场；
 * - 球外支持轻滑赏球（原版 autoRotate 保留）；祝福文案替换为送给收件人的动态字段。
 */

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  Billboard,
  Environment,
  Lightformer,
  MeshTransmissionMaterial,
  Text,
  useGLTF,
  useTexture,
} from '@react-three/drei';
import * as THREE from 'three';
import gsap from 'gsap';
import { easing } from 'maath';
import { usePrologueStore } from './prologueStore';
import { useProfileNamesStore } from '../state/useProfileNamesStore';
import { startGlobalAmbient } from '../audio/globalAudio';
import { playStarSparkleChime } from '../audio/treeChime';
import PrologueFireworks from './PrologueFireworks';
import { createLuxuryStarHaloTexture } from './treeTextures';

const GLOBE_GLB_URL = '/globe/snowglobe-transformed.glb';
const EPIC_URL = '/globe/epic.jpg';
const HDR_URL = '/globe/background_hdr.exr';
const SCRIPT_FONT_URL = '/globe/DancingScript-VariableFont_wght.ttf';

// 原版比例：position [0,-1.1,0] scale 0.09；球内世界球心世界坐标 y = -1.1 + 15*0.09 = 0.25
const GLOBE_POS: [number, number, number] = [0, -1.1, 0];
const GLOBE_SCALE = 0.09;
const INNER_CENTER_Y = 0.25;

const DIVE_DURATION = 1.8; // 原版 gsap 时长
const INSIDE_HOLD = 1.7; // 球内驻留（烟花 + 祝福 + 星门渐亮）
const WARP_DURATION = 1.25; // 冲入星门 → 白纱吞没

/* ------------------------------------------------------------------ */
/* 原版 SnowFlakes：十二面体雪花球内旋涡（鼠标/触点牵引摆动）              */
/* ------------------------------------------------------------------ */

function SnowFlakes({ count }: { count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const particles = useMemo(() => {
    const temp: Array<{
      phi: number;
      theta: number;
      radius: number;
      speed: number;
      scale: number;
    }> = [];
    for (let i = 0; i < count; i += 1) {
      const phi = Math.acos(-1 + Math.random() * 2);
      const theta = Math.random() * 2 * Math.PI;
      const radius = 5 + Math.random() * 6.5;
      const speed = 0.001 + Math.random() / 10;
      const scale = Math.cos(0.5 + Math.random() * 2.5);
      temp.push({ phi, theta, radius, speed, scale });
    }
    return temp;
  }, [count]);

  useFrame((state, delta) => {
    if (!mesh.current) return;
    // 原版雪花旋涡随指针纵向牵引（Euler 手动阻尼，与 maath damp3 等效）
    const targetY = -state.pointer.y * state.viewport.width * 2;
    mesh.current.rotation.y = THREE.MathUtils.damp(mesh.current.rotation.y, targetY, 4.0, delta);
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.theta += p.speed / 20;
      const x = p.radius * Math.sin(p.phi) * Math.cos(p.theta);
      const y = 15 + p.radius * Math.sin(p.phi) * Math.sin(p.theta);
      const z = p.radius * Math.cos(p.phi);
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(p.scale);
      dummy.rotation.set(p.phi, p.theta, 0);
      dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      <dodecahedronGeometry args={[0.1, 0]} />
      <meshStandardMaterial color="#b3b3b3" emissive="grey" emissiveIntensity={2} />
    </instancedMesh>
  );
}

/* ------------------------------------------------------------------ */
/* 球内祝福花体字（原版 Billboard + DancingScript，文案换成礼物动态字段）  */
/* ------------------------------------------------------------------ */

function InnerBlessingTexts() {
  const recipientName = useProfileNamesStore((s) => s.recipientName);
  return (
    <Billboard position={[0, 0, 0]}>
      <Text
        font={SCRIPT_FONT_URL}
        maxWidth={4.2}
        textAlign="center"
        position={[0, 1.62, 0]}
        fontSize={0.42}
        lineHeight={0.9}
        color="#FFF6E0"
        anchorX="center"
        anchorY="middle"
      >
        Merry Christmas
      </Text>
      <Text
        font={SCRIPT_FONT_URL}
        maxWidth={4.6}
        textAlign="center"
        position={[0, 0.94, 0]}
        fontSize={0.17}
        lineHeight={1.1}
        color="#FFEFD4"
        fillOpacity={0.92}
        anchorX="center"
        anchorY="middle"
      >
        {`愿你的圣诞被爱意、安宁与好运环绕。\n2026 → 2027 · To ${recipientName}`}
      </Text>
    </Billboard>
  );
}

/* ------------------------------------------------------------------ */
/* 星门：球内世界中央渐亮的粉金传送漩涡（本项目新增的过渡意象）            */
/* ------------------------------------------------------------------ */

const PORTAL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PORTAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpen;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float ang = atan(p.y, p.x);

    // 螺旋星尘漩涡臂
    float spiral = sin(ang * 3.0 - uTime * 2.6 + r * 9.0) * 0.5 + 0.5;
    float arms = pow(spiral, 2.2) * smoothstep(1.0, 0.15, r);

    // 中心暖白核 + 粉金外环
    float core = exp(-r * r * 10.0);
    float ring = exp(-pow(r - 0.62, 2.0) * 34.0);

    vec3 gold = vec3(1.0, 0.84, 0.48);
    vec3 pink = vec3(1.0, 0.56, 0.78);
    vec3 col = gold * core * 1.7 + mix(pink, gold, 0.5 + 0.5 * sin(ang * 2.0 + uTime)) * (arms * 0.85 + ring * 1.15);

    float alpha = clamp(core + arms * 0.7 + ring, 0.0, 1.0) * uOpen;
    gl_FragColor = vec4(col * uOpen, alpha);
  }
`;

function StarGate({ openRef }: { openRef: React.MutableRefObject<number> }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const grpRef = useRef<THREE.Group>(null);
  const haloTex = useMemo(createLuxuryStarHaloTexture, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
    }),
    [],
  );

  useEffect(() => () => haloTex.dispose(), [haloTex]);

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uOpen.value = openRef.current;
    if (grpRef.current) {
      grpRef.current.visible = openRef.current > 0.01;
      const s = 0.4 + openRef.current * 1.35;
      grpRef.current.scale.setScalar(s);
      grpRef.current.rotation.z = state.clock.elapsedTime * 0.24;
    }
  });

  return (
    <group ref={grpRef} position={[0, INNER_CENTER_Y - 0.05, -0.85]} visible={false}>
      <mesh renderOrder={20}>
        <planeGeometry args={[1.7, 1.7]} />
        <shaderMaterial
          ref={matRef}
          uniforms={uniforms}
          vertexShader={PORTAL_VERT}
          fragmentShader={PORTAL_FRAG}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <sprite scale={[2.6, 2.6, 1]} renderOrder={19}>
        <spriteMaterial
          map={haloTex}
          color="#FFD9A0"
          transparent
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* 主舞台：原版雪景球 + 相机状态机 + 星门穿越                             */
/* ------------------------------------------------------------------ */

function SnowGlobeWorld({ isMobile }: { isMobile: boolean }) {
  const { nodes } = useGLTF(GLOBE_GLB_URL);
  const epicTex = useTexture(EPIC_URL);
  const { camera, gl } = useThree();

  const globeGlassRef = useRef<THREE.Mesh>(null);
  const globeBaseRef = useRef<THREE.Mesh>(null);
  const innerWorldRef = useRef<THREE.Mesh>(null);
  const innerMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const groupRef = useRef<THREE.Group>(null);

  const phase = usePrologueStore((s) => s.phase);
  const portalOpenRef = useRef(0);
  const insideAgeRef = useRef(0);
  const warpAgeRef = useRef(0);
  const diveAgeRef = useRef(0);
  const yawRef = useRef(0);
  const dragRef = useRef<{ active: boolean; lastX: number; moved: boolean }>({
    active: false,
    lastX: 0,
    moved: false,
  });
  const prevPhaseRef = useRef(phase);

  epicTex.colorSpace = THREE.SRGBColorSpace;

  // 原版相机初始位（App.js: position [0,0,5]）
  useLayoutEffect(() => {
    camera.position.set(0, 0, 5);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = 65;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(0, INNER_CENTER_Y - 0.1, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // diving：复刻原版 gsap power3.inOut 1.8s 推进（z:5→0.1，穿过球心）
  useEffect(() => {
    if (phase !== 'diving') return;
    diveAgeRef.current = 0;
    const tween = gsap.to(camera.position, {
      z: 0.1,
      x: 0.1,
      y: INNER_CENTER_Y,
      ease: 'power3.inOut',
      duration: DIVE_DURATION,
    });
    return () => {
      tween.kill();
    };
  }, [phase, camera]);

  // 球外轻滑赏球 + 轻点触发俯冲（拖动超过 12px 不算点击）
  useEffect(() => {
    const dom = gl.domElement;
    const onDown = (e: PointerEvent) => {
      if (usePrologueStore.getState().phase !== 'outside') return;
      dragRef.current = { active: true, lastX: e.clientX, moved: false };
    };
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d.active) return;
      const dx = e.clientX - d.lastX;
      d.lastX = e.clientX;
      if (Math.abs(dx) > 1) {
        if (Math.abs(dx) > 3) d.moved = true;
        yawRef.current += dx * 0.005;
      }
    };
    const onUp = () => {
      const d = dragRef.current;
      if (!d.active) return;
      d.active = false;
      if (!d.moved && usePrologueStore.getState().phase === 'outside') {
        // 首次交互解锁移动端音频，进岛即有冬日 BGM
        startGlobalAmbient('christmas');
        playStarSparkleChime(false);
        usePrologueStore.getState().beginDive();
      }
    };
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [gl]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const ct = state.clock.elapsedTime;
    const store = usePrologueStore.getState();
    const cur = store.phase;
    const persp = camera instanceof THREE.PerspectiveCamera ? camera : null;

    if (cur !== prevPhaseRef.current) {
      prevPhaseRef.current = cur;
      if (cur === 'inside') insideAgeRef.current = 0;
      if (cur === 'warping') warpAgeRef.current = 0;
    }

    // 球外：原版 autoRotate 0.8 + 用户轻滑偏航叠加 + 呼吸浮动
    if (groupRef.current) {
      if (cur === 'outside') {
        yawRef.current += dt * 0.08; // ≈ 原版 autoRotateSpeed 0.8
        groupRef.current.rotation.y = yawRef.current;
        groupRef.current.position.y = GLOBE_POS[1] + Math.sin(ct * 0.8) * 0.03;
      }
    }

    // 相机注视点平滑（outside 看球心，inside 看祝福字与星门方向）
    if (cur === 'outside') {
      camera.lookAt(0, INNER_CENTER_Y - 0.1, 0);
      if (persp && Math.abs(persp.fov - 65) > 0.05) {
        persp.fov = THREE.MathUtils.damp(persp.fov, 65, 6, dt);
        persp.updateProjectionMatrix();
      }
    }

    if (cur === 'diving') {
      diveAgeRef.current += dt;
      const u = Math.min(1, diveAgeRef.current / DIVE_DURATION);
      camera.lookAt(0, INNER_CENTER_Y, -2);
      // FOV 65 → 95 随俯冲展开（原版超广角拉伸感）
      if (persp) {
        persp.fov = THREE.MathUtils.lerp(65, 95, u * u);
        persp.updateProjectionMatrix();
      }
      // 穿玻璃瞬间的「涟漪化开」由 transmission 材质参数短暂扰动实现
      const glassMat = globeGlassRef.current?.material as
        | (THREE.MeshPhysicalMaterial & { thickness: number; chromaticAberration: number })
        | undefined;
      if (glassMat && typeof glassMat.chromaticAberration === 'number') {
        const pierce = Math.exp(-Math.pow((u - 0.62) * 6.0, 2.0));
        glassMat.thickness = 0.9 + pierce * 2.4;
        glassMat.chromaticAberration = 0.06 + pierce * 0.5;
      }
      if (u >= 1) store.setPhase('inside');
    }

    if (cur === 'inside') {
      insideAgeRef.current += dt;
      const age = insideAgeRef.current;
      // 相机在球内轻微呼吸漂移，注视祝福语
      camera.position.x = 0.1 + Math.sin(ct * 0.5) * 0.02;
      camera.position.y = INNER_CENTER_Y + Math.cos(ct * 0.42) * 0.015;
      camera.lookAt(0, INNER_CENTER_Y + 0.6, -2.5);
      // 星门在驻留后半段渐亮
      portalOpenRef.current = THREE.MathUtils.damp(
        portalOpenRef.current,
        age > INSIDE_HOLD * 0.45 ? 1 : 0,
        2.6,
        dt,
      );
      if (age >= INSIDE_HOLD) store.setPhase('warping');
    }

    if (cur === 'warping') {
      warpAgeRef.current += dt;
      const u = Math.min(1, warpAgeRef.current / WARP_DURATION);
      const eased = u * u * u;
      portalOpenRef.current = 1;
      // 加速冲向星门（z: 0.1 → -0.85），FOV 95 → 118 超光速拉伸
      camera.position.z = THREE.MathUtils.lerp(0.1, -0.82, eased);
      camera.position.y = INNER_CENTER_Y - 0.05 * eased;
      camera.lookAt(0, INNER_CENTER_Y - 0.05, -3);
      if (persp) {
        persp.fov = THREE.MathUtils.lerp(95, 118, eased);
        persp.updateProjectionMatrix();
      }
      if (u >= 1) store.finish();
    }

    // 球内世界贴图亮度：球外灰暗（透过玻璃看是微缩景观），球内全亮（原版逻辑）
    if (innerMatRef.current) {
      const insideish = cur === 'inside' || cur === 'warping';
      easing.dampC(innerMatRef.current.color, insideish ? 'white' : 'grey', 0.25, dt);
    }

    // 玻璃与底座在完全入球后隐藏（原版 insideMesh 逻辑）
    const fullyInside = cur === 'inside' || cur === 'warping';
    if (globeGlassRef.current) globeGlassRef.current.visible = !fullyInside;
    if (globeBaseRef.current) globeBaseRef.current.visible = !fullyInside;
  });

  const glassGeometry = (
    nodes as Record<string, { geometry?: THREE.BufferGeometry }>
  ).build_scenebuild_sceneSnow_Scene_Snow_Globe___Default1_0?.geometry;
  const baseGeometry = (
    nodes as Record<string, { geometry?: THREE.BufferGeometry }>
  ).build_scenebuild_sceneSnow_Scene_blinn1_0?.geometry;

  return (
    <>
      <color attach="background" args={['#014259']} />
      <ambientLight intensity={6.9} />

      {/* 原版 HDR 环境 + 三盏 Lightformer（EXR 加载失败时 Lightformer 兜底仍成立） */}
      <Suspense fallback={null}>
        <Environment files={HDR_URL} resolution={isMobile ? 256 : 512}>
          <group rotation={[0, 0, 1]}>
            <Lightformer
              form="circle"
              intensity={2.5}
              position={[0, 10, -10]}
              scale={20}
              onUpdate={(self) => self.lookAt(0, 0, 0)}
            />
            <Lightformer
              intensity={0.9}
              onUpdate={(self) => self.lookAt(0, 0, 0)}
              position={[-5, 1, -1]}
              rotation-y={Math.PI / 2}
              scale={[50, 10, 1]}
            />
            <Lightformer
              intensity={0.1}
              onUpdate={(self) => self.lookAt(0, 0, 0)}
              position={[10, 1, 0]}
              rotation-y={-Math.PI / 2}
              scale={[50, 10, 1]}
            />
          </group>
        </Environment>
      </Suspense>

      <group ref={groupRef} position={GLOBE_POS} scale={GLOBE_SCALE} dispose={null}>
        {/* 玻璃球体：原版 MeshTransmissionMaterial 参数，移动端降采样 */}
        {glassGeometry ? (
          <mesh ref={globeGlassRef} castShadow receiveShadow geometry={glassGeometry}>
            <MeshTransmissionMaterial
              backsideThickness={8}
              samples={isMobile ? 2 : 4}
              resolution={isMobile ? 256 : 512}
              thickness={0.9}
              anisotropicBlur={0.8}
              ior={1.8}
              iridescence={0.5}
              iridescenceIOR={1}
              iridescenceThicknessRange={[0, 1400]}
              clearcoat={1}
              roughness={0.2}
              envMapIntensity={0.7}
              metalness={0.3}
              chromaticAberration={0.06}
            />
          </mesh>
        ) : null}

        {/* 金属底座 + 球内雪花（原版结构） */}
        {baseGeometry ? (
          <mesh ref={globeBaseRef} castShadow receiveShadow geometry={baseGeometry}>
            <meshPhysicalMaterial
              metalness={0.2}
              roughness={0.2}
              color="grey"
              envMapIntensity={2}
            />
            <SnowFlakes count={isMobile ? 1200 : 2000} />
          </mesh>
        ) : null}
      </group>

      {/* 球内 epic 全景世界（独立于缩放组，世界坐标与原版换算一致：球心 y=0.25, 半径 1.125） */}
      <mesh ref={innerWorldRef} position={[0, INNER_CENTER_Y, 0]}>
        <sphereGeometry args={[1.125, 32, 24]} />
        <meshStandardMaterial
          ref={innerMatRef}
          map={epicTex}
          side={THREE.BackSide}
          envMapIntensity={3}
          color="grey"
        />
      </mesh>

      {/* 球内烟花（原版着色器，入球后显示） */}
      {(phase === 'inside' || phase === 'warping') ? <PrologueFireworks /> : null}

      {/* 球内祝福花体字 + 星门（入球后显示） */}
      {(phase === 'inside' || phase === 'warping') ? (
        <group position={[0, INNER_CENTER_Y, 0]}>
          <InnerBlessingTexts />
        </group>
      ) : null}
      <StarGate openRef={portalOpenRef} />
    </>
  );
}

export default function PrologueStage3D({ isMobile }: { isMobile: boolean }) {
  return (
    <Suspense fallback={null}>
      <SnowGlobeWorld isMobile={isMobile} />
    </Suspense>
  );
}

useGLTF.preload(GLOBE_GLB_URL);
