import { describe, expect, it } from 'vitest';
import {
  LANDMARK_IDS,
  PATH_EDGES,
  PATH_NODES,
  findPath,
  getEdgeKey,
  getEdgeWaypoints,
} from './pathGraph';
import type { NodeId } from './pathGraph';

const ALL_NODE_IDS = Object.keys(PATH_NODES) as NodeId[];

function isDirectEdge(a: NodeId, b: NodeId): boolean {
  return PATH_EDGES.some(
    ([from, to]) => (from === a && to === b) || (from === b && to === a),
  );
}

describe('§3.1 路径节点表与连通拓扑', () => {
  it('包含 7 个地标与 2 个过渡点，共 9 个节点', () => {
    expect(ALL_NODE_IDS).toHaveLength(9);
    expect(LANDMARK_IDS).toHaveLength(7);

    for (const id of LANDMARK_IDS) {
      expect(PATH_NODES[id].isLandmark).toBe(true);
      expect(PATH_NODES[id].label.length).toBeGreaterThan(0);
    }

    expect(PATH_NODES.stairs_low_mid.isLandmark).toBe(false);
    expect(PATH_NODES.bridge_pivot.isLandmark).toBe(false);
  });

  it('固定坐标与 spec §3.1 完全一致', () => {
    expect(PATH_NODES.postbox.position).toEqual([0, 0.2, 8.8]);
    expect(PATH_NODES.gacha.position).toEqual([6.2, 0.2, 5.8]);
    expect(PATH_NODES.lake.position).toEqual([8.4, 0.2, -0.8]);
    expect(PATH_NODES.stairs_low_mid.position).toEqual([0, 1.1, 4.6]);
    expect(PATH_NODES.tree.position).toEqual([0, 2.2, 0.2]);
    expect(PATH_NODES.cabin.position).toEqual([-6.6, 2.2, 1.4]);
    expect(PATH_NODES.pet.position).toEqual([-5.4, 2.2, -4.8]);
    expect(PATH_NODES.bridge_pivot.position).toEqual([0, 3.2, -4.8]);
    expect(PATH_NODES.observatory.position).toEqual([0, 4.8, -10.2]);
  });

  it('包含 spec 规定的 9 条无向边', () => {
    // getEdgeKey 会把两端按字典序排列，因此这里的期望值同样使用规范化后的顺序。
    const expectedEdges = [
      'gacha<->postbox',
      'gacha<->lake',
      'postbox<->stairs_low_mid',
      'stairs_low_mid<->tree',
      'cabin<->tree',
      'cabin<->pet',
      'pet<->tree',
      'bridge_pivot<->tree',
      'bridge_pivot<->observatory',
    ];

    const actualEdges = PATH_EDGES.map(([a, b]) => getEdgeKey(a, b)).sort();
    expect(actualEdges).toEqual(expectedEdges.sort());
  });

  it('旋转桥放行时，任意两节点互相可达且路径每一跳都是合法边', () => {
    for (const from of ALL_NODE_IDS) {
      for (const to of ALL_NODE_IDS) {
        const result = findPath(from, to, true);
        expect(result.reachable, `${from} -> ${to} 应可达`).toBe(true);
        expect(result.blockedByBridge).toBe(false);
        expect(result.nodePath[0]).toBe(from);
        expect(result.nodePath[result.nodePath.length - 1]).toBe(to);

        for (let index = 1; index < result.nodePath.length; index += 1) {
          expect(
            isDirectEdge(result.nodePath[index - 1], result.nodePath[index]),
            `${result.nodePath[index - 1]} -> ${result.nodePath[index]} 不是合法边`,
          ).toBe(true);
        }
      }
    }
  });

  it('每条直连边都返回两端节点组成的 2 节点路径', () => {
    for (const [a, b] of PATH_EDGES) {
      const forward = findPath(a, b, true);
      expect(forward.reachable).toBe(true);
      expect(forward.nodePath).toEqual([a, b]);

      const backward = findPath(b, a, true);
      expect(backward.reachable).toBe(true);
      expect(backward.nodePath).toEqual([b, a]);
    }
  });
});

describe('§3.2 阶梯插值轨迹', () => {
  it('postbox -> tree 的 Y 轴严格递进，并覆盖上下两段台阶', () => {
    const result = findPath('postbox', 'tree', true);

    expect(result.reachable).toBe(true);
    expect(result.nodePath).toEqual(['postbox', 'stairs_low_mid', 'tree']);
    expect(result.waypoints.length).toBeGreaterThan(result.nodePath.length + 1);

    const ys = result.waypoints.map((point) => point[1]);
    for (let index = 1; index < ys.length; index += 1) {
      expect(ys[index]).toBeGreaterThan(ys[index - 1]);
    }

    expect(result.waypoints[0]).toEqual(PATH_NODES.postbox.position);
    expect(result.waypoints[result.waypoints.length - 1]).toEqual(PATH_NODES.tree.position);
  });

  it('tree -> postbox 反向行走时 Y 轴严格下降', () => {
    const result = findPath('tree', 'postbox', true);
    const ys = result.waypoints.map((point) => point[1]);

    for (let index = 1; index < ys.length; index += 1) {
      expect(ys[index]).toBeLessThan(ys[index - 1]);
    }

    expect(result.waypoints[0]).toEqual(PATH_NODES.tree.position);
    expect(result.waypoints[result.waypoints.length - 1]).toEqual(PATH_NODES.postbox.position);
  });

  it('bridge_pivot -> observatory 在桥放行后呈现逐级爬升轨迹', () => {
    const result = findPath('bridge_pivot', 'observatory', true);

    expect(result.reachable).toBe(true);
    expect(result.nodePath).toEqual(['bridge_pivot', 'observatory']);
    expect(result.waypoints.length).toBeGreaterThan(2);

    const ys = result.waypoints.map((point) => point[1]);
    for (let index = 1; index < ys.length; index += 1) {
      expect(ys[index]).toBeGreaterThan(ys[index - 1]);
    }

    expect(result.waypoints[0]).toEqual(PATH_NODES.bridge_pivot.position);
    expect(result.waypoints[result.waypoints.length - 1]).toEqual(
      PATH_NODES.observatory.position,
    );
  });

  it('同一条边的中间点按行走方向自动倒序', () => {
    const forward = getEdgeWaypoints('postbox', 'stairs_low_mid');
    const backward = getEdgeWaypoints('stairs_low_mid', 'postbox');

    expect(forward.length).toBeGreaterThan(0);
    expect(backward).toEqual([...forward].reverse());
  });

  it('查找自身时返回原地路径与单点轨迹', () => {
    const result = findPath('tree', 'tree', false);

    expect(result.reachable).toBe(true);
    expect(result.blockedByBridge).toBe(false);
    expect(result.nodePath).toEqual(['tree']);
    expect(result.waypoints).toEqual([PATH_NODES.tree.position]);
  });
});

describe('§3.2 旋转水晶星桥阻断', () => {
  it('bridgeRotated=false 时前往 observatory 返回阻断并停在 bridge_pivot', () => {
    const result = findPath('postbox', 'observatory', false);

    expect(result.reachable).toBe(false);
    expect(result.blockedByBridge).toBe(true);
    expect(result.nodePath).not.toContain('observatory');
    expect(result.nodePath[result.nodePath.length - 1]).toBe('bridge_pivot');
    expect(result.waypoints[result.waypoints.length - 1]).toEqual(
      PATH_NODES.bridge_pivot.position,
    );
  });

  it('已在 bridge_pivot 时保持原地等待旋转齿轮', () => {
    const result = findPath('bridge_pivot', 'observatory', false);

    expect(result.reachable).toBe(false);
    expect(result.blockedByBridge).toBe(true);
    expect(result.nodePath).toEqual(['bridge_pivot']);
    expect(result.waypoints).toEqual([PATH_NODES.bridge_pivot.position]);
  });

  it('从 observatory 出发且桥未旋转时同样被阻断，原地等待', () => {
    const result = findPath('observatory', 'tree', false);

    expect(result.reachable).toBe(false);
    expect(result.blockedByBridge).toBe(true);
    expect(result.nodePath).toEqual(['observatory']);
    expect(result.waypoints).toEqual([PATH_NODES.observatory.position]);
  });

  it('bridgeRotated=true 时 postbox -> observatory 正常放行', () => {
    const result = findPath('postbox', 'observatory', true);

    expect(result.reachable).toBe(true);
    expect(result.blockedByBridge).toBe(false);
    expect(result.nodePath).toContain('bridge_pivot');
    expect(result.nodePath[result.nodePath.length - 1]).toBe('observatory');
    expect(result.waypoints[result.waypoints.length - 1]).toEqual(
      PATH_NODES.observatory.position,
    );
  });

  it('未旋转桥不影响桥南侧任意节点之间的通行', () => {
    const result = findPath('gacha', 'pet', false);

    expect(result.reachable).toBe(true);
    expect(result.blockedByBridge).toBe(false);
    expect(result.nodePath[0]).toBe('gacha');
    expect(result.nodePath[result.nodePath.length - 1]).toBe('pet');
  });
});
