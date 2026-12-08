import { act, render, screen, waitFor } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_MANIFEST, MODEL_SLOT_IDS } from '../../config/modelManifest';
import type { ModelSlotId } from '../../config/modelManifest';
import ModelSlot, { clearModelProbeCache, probeModelAvailable } from './ModelSlot';

const useGLTFMock = vi.fn();

vi.mock('@react-three/drei', () => ({
  useGLTF: (...args: unknown[]) => useGLTFMock(...args),
}));

function makeHeaders(entries: Record<string, string>): Headers {
  return new Headers(entries);
}

function getUnexpectedConsoleCalls(spy: ReturnType<typeof vi.spyOn>): unknown[][] {
  return spy.mock.calls.filter(
    (args) =>
      !(
        typeof args[0] === 'string' &&
        args[0].includes('is unrecognized in this browser') &&
        (args[1] === 'group' || args[1] === 'primitive')
      ),
  );
}

describe('§7.1 MODEL_MANIFEST 契约', () => {
  it('完整声明 6 个手办槽位、合法路径与世界目标高度', () => {
    const expectedIds: ModelSlotId[] = [
      'traveler',
      'cabin',
      'pet',
      'gacha',
      'postbox',
      'pine',
    ];

    expect(Object.keys(MODEL_MANIFEST).sort()).toEqual([...expectedIds].sort());
    expect(MODEL_SLOT_IDS).toEqual(expectedIds);

    const expectedHeights: Record<ModelSlotId, number> = {
      traveler: 1.05,
      cabin: 2.3,
      pet: 1.0,
      gacha: 1.65,
      postbox: 1.35,
      pine: 2.6,
    };

    for (const id of expectedIds) {
      const spec = MODEL_MANIFEST[id];
      expect(spec.id).toBe(id);
      expect(spec.url).toBe(`/models/${id}.glb`);
      expect(spec.targetHeight).toBe(expectedHeights[id]);
      expect(spec.targetHeight).toBeGreaterThan(0);
      expect(Number.isFinite(spec.yOffset)).toBe(true);
      expect(Number.isFinite(spec.rotationY)).toBe(true);
      expect(typeof spec.castShadow).toBe('boolean');
      expect(typeof spec.receiveShadow).toBe('boolean');
    }
  });
});

describe('probeModelAvailable 静态资源探测', () => {
  beforeEach(() => {
    clearModelProbeCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearModelProbeCache();
  });

  it('404 与 Vite text/html 回退页均返回 false，二进制 glb 返回 true', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        headers: makeHeaders({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: makeHeaders({ 'content-type': 'text/html; charset=utf-8' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: makeHeaders({ 'content-type': 'model/gltf-binary' }),
      });

    vi.stubGlobal('fetch', fetchMock);

    await expect(probeModelAvailable('/models/missing-404.glb')).resolves.toBe(false);
    await expect(probeModelAvailable('/models/vite-html.glb')).resolves.toBe(false);
    await expect(probeModelAvailable('/models/valid.glb')).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('相同 URL 在模块级缓存探针结果，避免重复请求', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: makeHeaders({ 'content-type': 'model/gltf-binary' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      probeModelAvailable('/models/cached.glb'),
      probeModelAvailable('/models/cached.glb'),
    ]);
    const third = await probeModelAvailable('/models/cached.glb');

    expect(first).toBe(true);
    expect(second).toBe(true);
    expect(third).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/models/cached.glb', { method: 'HEAD' });
  });

  it('HEAD 返回 405 时自动降级为 Range GET 校验 glTF 魔数', async () => {
    const glbBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46]).buffer;
    const htmlBytes = new Uint8Array([0x3c, 0x21, 0x44, 0x4f]).buffer;

    const fetchMock = vi
      .fn()
      // 第一次：HEAD 405 -> GET Range 返回 glTF 魔数
      .mockResolvedValueOnce({ ok: false, status: 405, headers: makeHeaders({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 206,
        headers: makeHeaders({ 'content-type': 'application/octet-stream' }),
        arrayBuffer: async () => glbBytes,
      })
      // 第二次：HEAD 405 -> GET Range 返回非 glTF 字节
      .mockResolvedValueOnce({ ok: false, status: 405, headers: makeHeaders({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: makeHeaders({}),
        arrayBuffer: async () => htmlBytes,
      });

    vi.stubGlobal('fetch', fetchMock);

    await expect(probeModelAvailable('/models/range-ok.glb')).resolves.toBe(true);
    await expect(probeModelAvailable('/models/range-bad.glb')).resolves.toBe(false);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/models/range-ok.glb', {
      method: 'GET',
      headers: { Range: 'bytes=0-3' },
    });
  });
});

describe('<ModelSlot /> 渲染与降级契约', () => {
  beforeEach(() => {
    clearModelProbeCache();
    useGLTFMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearModelProbeCache();
  });

  it('当 fetch 返回 404 时静默渲染 fallback 并触发 onLoadFailed', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: makeHeaders({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onLoadFailed = vi.fn();

    render(
      <ModelSlot
        id="traveler"
        fallback={<span data-testid="fallback-traveler">procedural-traveler</span>}
        onLoadFailed={onLoadFailed}
      />,
    );

    expect(screen.getByTestId('fallback-traveler')).toBeInTheDocument();

    await waitFor(() => {
      expect(onLoadFailed).toHaveBeenCalledTimes(1);
      expect(onLoadFailed).toHaveBeenCalledWith('traveler', 'MODEL_LOAD_FAILED');
    });

    expect(screen.getByTestId('fallback-traveler')).toBeInTheDocument();
    expect(useGLTFMock).not.toHaveBeenCalled();
    expect(getUnexpectedConsoleCalls(errorSpy)).toEqual([]);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('当 Vite dev 返回 200 text/html 时不挂载 GLTFLoader，零报错回退 fallback 并触发 onLoadFailed', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: makeHeaders({ 'content-type': 'text/html; charset=utf-8' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onLoadFailed = vi.fn();

    render(
      <ModelSlot
        id="cabin"
        fallback={<span data-testid="fallback-cabin">procedural-cabin</span>}
        onLoadFailed={onLoadFailed}
      />,
    );

    await waitFor(() => {
      expect(onLoadFailed).toHaveBeenCalledTimes(1);
      expect(onLoadFailed).toHaveBeenCalledWith('cabin', 'MODEL_LOAD_FAILED');
    });

    expect(screen.getByTestId('fallback-cabin')).toBeInTheDocument();
    expect(useGLTFMock).not.toHaveBeenCalled();
    expect(getUnexpectedConsoleCalls(errorSpy)).toEqual([]);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('当 fetch 网络异常时安全回退 fallback 并触发 onLoadFailed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const onLoadFailed = vi.fn();

    render(
      <ModelSlot
        id="postbox"
        fallback={<span data-testid="fallback-postbox">procedural-postbox</span>}
        onLoadFailed={onLoadFailed}
      />,
    );

    await waitFor(() => {
      expect(onLoadFailed).toHaveBeenCalledWith('postbox', 'MODEL_LOAD_FAILED');
    });
    expect(screen.getByTestId('fallback-postbox')).toBeInTheDocument();
    expect(useGLTFMock).not.toHaveBeenCalled();
  });

  it('当探测通过但 useGLTF 抛出异常时由局部 ErrorBoundary 兜底回退 fallback', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: makeHeaders({ 'content-type': 'model/gltf-binary' }),
      }),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    useGLTFMock.mockImplementation(() => {
      throw new Error('corrupt glb binary');
    });

    const onLoadFailed = vi.fn();

    render(
      <ModelSlot
        id="gacha"
        fallback={<span data-testid="fallback-gacha">procedural-gacha</span>}
        onLoadFailed={onLoadFailed}
      />,
    );

    await waitFor(() => {
      expect(onLoadFailed).toHaveBeenCalledWith('gacha', 'MODEL_LOAD_FAILED');
    });
    expect(useGLTFMock).toHaveBeenCalledWith('/models/gacha.glb', '/draco/');
    expect(screen.getByTestId('fallback-gacha')).toBeInTheDocument();
  });

  it('当有效 .glb 存在时开启 Draco 加载，克隆场景并按 targetHeight 与 yOffset 归一化对齐', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: makeHeaders({ 'content-type': 'model/gltf-binary' }),
      }),
    );

    // 构造高度 2.0、底面位于 y = -1.0 的模拟模型
    const sourceScene = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 2, 1),
      new THREE.MeshStandardMaterial(),
    );
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    sourceScene.add(mesh);

    const clonedScene = new THREE.Group();
    const clonedMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 2, 1),
      new THREE.MeshStandardMaterial(),
    );
    clonedMesh.castShadow = false;
    clonedMesh.receiveShadow = false;
    clonedScene.add(clonedMesh);
    const cloneSpy = vi.spyOn(sourceScene, 'clone').mockReturnValue(clonedScene);

    useGLTFMock.mockReturnValue({ scene: sourceScene });

    const onLoadFailed = vi.fn();

    const { container } = render(
      <ModelSlot
        id="pet"
        fallback={<span data-testid="fallback-pet">procedural-pet</span>}
        onLoadFailed={onLoadFailed}
      />,
    );

    await waitFor(() => {
      expect(useGLTFMock).toHaveBeenCalledWith('/models/pet.glb', '/draco/');
    });
    await act(async () => {});

    expect(cloneSpy).toHaveBeenCalledWith(true);
    expect(clonedMesh.castShadow).toBe(true);
    expect(clonedMesh.receiveShadow).toBe(true);
    expect(onLoadFailed).not.toHaveBeenCalled();
    expect(screen.queryByTestId('fallback-pet')).not.toBeInTheDocument();

    // pet targetHeight = 1.0, 原始高度 = 2.0 => uniformScale = 0.5, minY = -1.0 => yShift = 0.5
    const groups = container.querySelectorAll('group');
    expect(groups.length).toBe(2);
    const normalizedGroup = groups[1];
    expect(normalizedGroup.getAttribute('scale')).toBe('0.5');
    expect(normalizedGroup.getAttribute('position')).toBe('0,0.5,0');
    expect(normalizedGroup.getAttribute('rotation')).toBe(`0,${Math.PI},0`);
  });

  it('将外层 position / rotation / scale 透传到容器 group', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        headers: makeHeaders({}),
      }),
    );

    const { container } = render(
      <ModelSlot
        id="pine"
        position={[1, 2, 3]}
        rotation={[0, 1.5, 0]}
        scale={1.25}
        fallback={<span data-testid="fallback-pine">procedural-pine</span>}
      />,
    );

    await act(async () => {});

    const outerGroup = container.querySelector('group');
    expect(outerGroup).not.toBeNull();
    expect(outerGroup?.getAttribute('position')).toBe('1,2,3');
    expect(outerGroup?.getAttribute('rotation')).toBe('0,1.5,0');
    expect(outerGroup?.getAttribute('scale')).toBe('1.25');
  });
});
