/**
 * `.glb` 手办模型安全加载槽位（spec §7.1）。
 *
 * - 先以模块级缓存探针 `probeModelAvailable(url)` 检测资源是否为真实二进制 `.glb`，
 *   避免 Vite 开发服务器对缺失静态文件返回 `200 text/html` 导致 GLTFLoader 报错；
 * - 确认存在后再挂载开启 Draco 解码的 `useGLTF(spec.url, true)`；
 * - 自动按 `THREE.Box3` 统一缩放至 `spec.targetHeight`、贴地对齐到 `spec.yOffset`、
 *   应用 `spec.rotationY` 并为所有 `THREE.Mesh` 子节点配置阴影；
 * - 缺失或加载失败时静默回退 `fallback` 并通过 `onLoadFailed` 上报 `'MODEL_LOAD_FAILED'`。
 */

import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { MODEL_MANIFEST } from '../../config/modelManifest';
import type { ModelAssetSpec, ModelSlotId } from '../../config/modelManifest';

export interface ModelSlotProps {
  id: ModelSlotId;
  fallback: ReactNode;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  onLoadFailed?: (id: ModelSlotId, code: 'MODEL_LOAD_FAILED') => void;
}

const GLB_MAGIC_BYTES = [0x67, 0x6c, 0x54, 0x46] as const; // "glTF"
const modelProbeCache = new Map<string, Promise<boolean>>();

export function clearModelProbeCache(): void {
  modelProbeCache.clear();
}

function isNonBinaryContentType(contentType: string): boolean {
  return (
    contentType.includes('text/html') ||
    contentType.includes('text/plain') ||
    contentType.includes('application/json') ||
    contentType.includes('application/xml')
  );
}

function hasGlbMagicHeader(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === GLB_MAGIC_BYTES[0] &&
    bytes[1] === GLB_MAGIC_BYTES[1] &&
    bytes[2] === GLB_MAGIC_BYTES[2] &&
    bytes[3] === GLB_MAGIC_BYTES[3]
  );
}

async function readMagicBytes(response: Response): Promise<boolean> {
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const collected = new Uint8Array(4);
    let offset = 0;
    try {
      while (offset < 4) {
        const { done, value } = await reader.read();
        if (done || !value) {
          break;
        }
        const take = Math.min(4 - offset, value.byteLength);
        collected.set(value.subarray(0, take), offset);
        offset += take;
      }
      return offset === 4 && hasGlbMagicHeader(collected);
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  if (typeof response.arrayBuffer === 'function') {
    const buffer = await response.arrayBuffer();
    return hasGlbMagicHeader(new Uint8Array(buffer));
  }

  return false;
}

async function probeViaRangeGet(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-3' },
    });
    if (!response.ok || response.status === 204) {
      return false;
    }
    const contentType = response.headers?.get?.('content-type')?.toLowerCase() ?? '';
    if (isNonBinaryContentType(contentType)) {
      return false;
    }
    return await readMagicBytes(response);
  } catch {
    return false;
  }
}

async function executeModelProbe(url: string): Promise<boolean> {
  if (typeof fetch !== 'function') {
    return false;
  }

  try {
    const headResponse = await fetch(url, { method: 'HEAD' });
    if (headResponse.status === 405 || headResponse.status === 501) {
      return await probeViaRangeGet(url);
    }
    if (!headResponse.ok || headResponse.status === 204) {
      return false;
    }

    const contentType = headResponse.headers?.get?.('content-type')?.toLowerCase() ?? '';
    if (isNonBinaryContentType(contentType)) {
      return false;
    }
    if (contentType.length > 0) {
      return true;
    }

    // 服务端 HEAD 未返回 Content-Type 时，改用 Range GET 校验 "glTF" 文件魔数。
    return await probeViaRangeGet(url);
  } catch {
    return false;
  }
}

/**
 * 探测静态 `.glb` 模型是否存在且并非 Vite SPA 的 `text/html` 回退页。
 * 结果按 URL 在模块级缓存，避免同一模型多实例重复发探测请求。
 */
export function probeModelAvailable(url: string): Promise<boolean> {
  const cached = modelProbeCache.get(url);
  if (cached) {
    return cached;
  }

  const pending = executeModelProbe(url);
  modelProbeCache.set(url, pending);
  return pending;
}

interface ModelErrorBoundaryProps {
  fallback: ReactNode;
  onError: () => void;
  children: ReactNode;
}

interface ModelErrorBoundaryState {
  hasError: boolean;
}

class ModelErrorBoundary extends Component<ModelErrorBoundaryProps, ModelErrorBoundaryState> {
  state: ModelErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ModelErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function LoadedModel({ spec }: { spec: ModelAssetSpec }) {
  const gltf = useGLTF(spec.url, '/draco/');

  const normalized = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    cloned.traverse((child) => {
      if (child instanceof THREE.Mesh || (child as THREE.Mesh).isMesh) {
        child.castShadow = spec.castShadow;
        child.receiveShadow = spec.receiveShadow;
      }
    });
    cloned.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const safeHeight = size.y > 1e-5 && Number.isFinite(size.y) ? size.y : 1;
    const uniformScale = spec.targetHeight / safeHeight;
    const xShift = Number.isFinite(center.x) ? -center.x * uniformScale : 0;
    const yShift = Number.isFinite(box.min.y)
      ? spec.yOffset - box.min.y * uniformScale
      : spec.yOffset;
    const zShift = Number.isFinite(center.z) ? -center.z * uniformScale : 0;

    return { cloned, uniformScale, xShift, yShift, zShift };
  }, [gltf.scene, spec.castShadow, spec.receiveShadow, spec.targetHeight, spec.yOffset]);

  return (
    <group
      position={[normalized.xShift, normalized.yShift, normalized.zShift]}
      rotation={[0, spec.rotationY, 0]}
      scale={normalized.uniformScale}
    >
      <primitive object={normalized.cloned} />
    </group>
  );
}

export default function ModelSlot({
  id,
  fallback,
  position,
  rotation,
  scale,
  onLoadFailed,
}: ModelSlotProps) {
  const spec = MODEL_MANIFEST[id];
  const onLoadFailedRef = useRef(onLoadFailed);
  onLoadFailedRef.current = onLoadFailed;

  const [probeStatus, setProbeStatus] = useState<'pending' | 'ready' | 'unavailable'>('pending');
  const [runtimeFailed, setRuntimeFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setProbeStatus('pending');
    setRuntimeFailed(false);

    void probeModelAvailable(spec.url).then((available) => {
      if (cancelled) {
        return;
      }
      if (available) {
        setProbeStatus('ready');
      } else {
        setProbeStatus('unavailable');
        onLoadFailedRef.current?.(id, 'MODEL_LOAD_FAILED');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [id, spec.url]);

  const handleRuntimeError = useCallback(() => {
    setRuntimeFailed(true);
    onLoadFailedRef.current?.(id, 'MODEL_LOAD_FAILED');
  }, [id]);

  const shouldMountLoader = probeStatus === 'ready' && !runtimeFailed;

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {shouldMountLoader ? (
        <ModelErrorBoundary key={spec.url} fallback={fallback} onError={handleRuntimeError}>
          <Suspense fallback={fallback}>
            <LoadedModel spec={spec} />
          </Suspense>
        </ModelErrorBoundary>
      ) : (
        fallback
      )}
    </group>
  );
}
