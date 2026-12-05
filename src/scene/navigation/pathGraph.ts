/**
 * 三层群岛路径图与 BFS 寻路（spec §3）。
 *
 * 节点固定为 7 个地标 + 2 个过渡点：
 * - Tier 1：南岸入口浅滩（postbox / gacha / lake）
 * - Tier 2：中央圣诞树岛与西翼萌宠岛（tree / cabin / pet）
 * - Tier 3：北崖观景台（observatory，经水晶星桥 bridge_pivot 连接）
 */

export type LandmarkId =
  | 'postbox'
  | 'gacha'
  | 'lake'
  | 'tree'
  | 'cabin'
  | 'pet'
  | 'observatory';

export type NodeId = LandmarkId | 'stairs_low_mid' | 'bridge_pivot';

export type Waypoint = [number, number, number];

export interface PathNode {
  id: NodeId;
  position: [number, number, number];
  isLandmark: boolean;
  label: string;
  tier: 1 | 2 | 3;
}

export interface PathResult {
  reachable: boolean;
  blockedByBridge: boolean;
  nodePath: NodeId[];
  waypoints: [number, number, number][];
}

/** §3.1 路径节点表：坐标与 spec 完全一致。 */
export const PATH_NODES: Record<NodeId, PathNode> = {
  postbox: {
    id: 'postbox',
    position: [0, 0.2, 8.8],
    isLandmark: true,
    label: '红金时光邮筒',
    tier: 1,
  },
  gacha: {
    id: 'gacha',
    position: [6.2, 0.2, 5.8],
    isLandmark: true,
    label: '星愿扭蛋台',
    tier: 1,
  },
  lake: {
    id: 'lake',
    position: [8.4, 0.2, -0.8],
    isLandmark: true,
    label: '冰湖祈愿码头',
    tier: 1,
  },
  stairs_low_mid: {
    id: 'stairs_low_mid',
    position: [0, 1.1, 4.6],
    isLandmark: false,
    label: '白雪石阶·下段',
    tier: 1,
  },
  tree: {
    id: 'tree',
    position: [0, 2.2, 0.2],
    isLandmark: true,
    label: '粒子圣诞树',
    tier: 2,
  },
  cabin: {
    id: 'cabin',
    position: [-6.6, 2.2, 1.4],
    isLandmark: true,
    label: '暖炉童话屋',
    tier: 2,
  },
  pet: {
    id: 'pet',
    position: [-5.4, 2.2, -4.8],
    isLandmark: true,
    label: '萌宠奶茶角',
    tier: 2,
  },
  bridge_pivot: {
    id: 'bridge_pivot',
    position: [0, 3.2, -4.8],
    isLandmark: false,
    label: '水晶星桥·转轴',
    tier: 2,
  },
  observatory: {
    id: 'observatory',
    position: [0, 4.8, -10.2],
    isLandmark: true,
    label: '跨年星穹台',
    tier: 3,
  },
};

export const LANDMARK_IDS: LandmarkId[] = [
  'postbox',
  'gacha',
  'lake',
  'tree',
  'cabin',
  'pet',
  'observatory',
];

/** §3.1 连通拓扑（无向边）。bridge_pivot <-> observatory 受旋转机关控制。 */
export const PATH_EDGES: ReadonlyArray<readonly [NodeId, NodeId]> = [
  ['postbox', 'gacha'],
  ['gacha', 'lake'],
  ['postbox', 'stairs_low_mid'],
  ['stairs_low_mid', 'tree'],
  ['tree', 'cabin'],
  ['cabin', 'pet'],
  ['tree', 'pet'],
  ['tree', 'bridge_pivot'],
  ['bridge_pivot', 'observatory'],
];

export const BRIDGE_EDGE: readonly [NodeId, NodeId] = ['bridge_pivot', 'observatory'];

/** 规范化无向边键：两端按字典序排列，保证正反查询一致。 */
export function getEdgeKey(a: NodeId, b: NodeId): string {
  return [a, b].sort().join('<->');
}

/**
 * §3.2 每条边可配置的阶梯中间插值点。
 * 键内方向始终从字典序较小的节点指向较大节点；反向行走时自动倒序。
 */
export const edgeWaypoints: Record<string, Waypoint[]> = {
  // postbox [0, 0.2, 8.8] -> stairs_low_mid [0, 1.1, 4.6]
  [getEdgeKey('postbox', 'stairs_low_mid')]: [
    [0, 0.42, 7.8],
    [0, 0.64, 6.9],
    [0, 0.86, 5.9],
  ],
  // stairs_low_mid [0, 1.1, 4.6] -> tree [0, 2.2, 0.2]
  [getEdgeKey('stairs_low_mid', 'tree')]: [
    [0, 1.35, 3.7],
    [0, 1.6, 2.9],
    [0, 1.85, 2.0],
    [0, 2.05, 1.1],
  ],
  // bridge_pivot [0, 3.2, -4.8] -> observatory [0, 4.8, -10.2]
  [getEdgeKey('bridge_pivot', 'observatory')]: [
    [0, 3.45, -5.7],
    [0, 3.75, -6.7],
    [0, 4.1, -7.7],
    [0, 4.45, -8.8],
    [0, 4.65, -9.6],
  ],
};

/** 邻接表：按 PATH_EDGES 声明顺序构建，保证 BFS 路径稳定可复现。 */
const adjacency = new Map<NodeId, NodeId[]>();
for (const id of Object.keys(PATH_NODES) as NodeId[]) {
  adjacency.set(id, []);
}
for (const [a, b] of PATH_EDGES) {
  adjacency.get(a)?.push(b);
  adjacency.get(b)?.push(a);
}

function getNodePosition(id: NodeId): Waypoint {
  return [...PATH_NODES[id].position] as Waypoint;
}

/** 取一条边的中间过渡点，并按照 a -> b 的行走方向排序。 */
export function getEdgeWaypoints(a: NodeId, b: NodeId): Waypoint[] {
  const canonical = edgeWaypoints[getEdgeKey(a, b)];
  if (!canonical || canonical.length === 0) {
    return [];
  }
  const sorted = [a, b].sort();
  return a === sorted[0] ? [...canonical] : [...canonical].reverse();
}

/** 把节点序列展开为含阶梯插值点的连续坐标轨迹。 */
export function buildWaypoints(nodePath: NodeId[]): Waypoint[] {
  if (nodePath.length === 0) {
    return [];
  }

  const result: Waypoint[] = [getNodePosition(nodePath[0])];
  for (let index = 1; index < nodePath.length; index += 1) {
    const previous = nodePath[index - 1];
    const current = nodePath[index];
    for (const midpoint of getEdgeWaypoints(previous, current)) {
      result.push(midpoint);
    }
    result.push(getNodePosition(current));
  }
  return result;
}

/**
 * 标准 BFS（边权一致，跳跃次数最少）。
 * blocked 中记录的边视为不可通行；不可达返回 null。
 */
function bfs(from: NodeId, to: NodeId, blocked: ReadonlySet<string>): NodeId[] | null {
  if (from === to) {
    return [from];
  }

  const queue: NodeId[] = [from];
  const previous = new Map<NodeId, NodeId | null>([[from, null]]);

  while (queue.length > 0) {
    const current = queue.shift() as NodeId;
    const neighbors = adjacency.get(current) ?? [];

    for (const neighbor of neighbors) {
      if (previous.has(neighbor)) {
        continue;
      }
      if (blocked.has(getEdgeKey(current, neighbor))) {
        continue;
      }

      previous.set(neighbor, current);
      if (neighbor === to) {
        const path: NodeId[] = [neighbor];
        let cursor: NodeId = neighbor;
        let parent = previous.get(cursor);
        while (parent != null) {
          path.unshift(parent);
          cursor = parent;
          parent = previous.get(cursor);
        }
        return path;
      }

      queue.push(neighbor);
    }
  }

  return null;
}

/**
 * §3.2 寻路与机关阻断。
 * bridgeRotated=false 时阻断 bridge_pivot <-> observatory：
 * - 目标为 observatory：返回可达 false，但给出抵达 bridge_pivot 的路径；
 * - 从 observatory 出发去别处：同样被桥阻断，原地等待。
 */
export function findPath(from: NodeId, to: NodeId, bridgeRotated: boolean): PathResult {
  if (from === to) {
    return {
      reachable: true,
      blockedByBridge: false,
      nodePath: [from],
      waypoints: [getNodePosition(from)],
    };
  }

  const blocked = new Set<string>();
  if (!bridgeRotated) {
    blocked.add(getEdgeKey(...BRIDGE_EDGE));
  }

  const blockedByBridge = !bridgeRotated && to === 'observatory';
  const target: NodeId = blockedByBridge ? 'bridge_pivot' : to;
  const nodePath = bfs(from, target, blocked);

  if (!nodePath) {
    if (!bridgeRotated && from === 'observatory') {
      return {
        reachable: false,
        blockedByBridge: true,
        nodePath: ['observatory'],
        waypoints: [getNodePosition('observatory')],
      };
    }

    return {
      reachable: false,
      blockedByBridge,
      nodePath: [],
      waypoints: [],
    };
  }

  return {
    reachable: !blockedByBridge,
    blockedByBridge,
    nodePath,
    waypoints: buildWaypoints(nodePath),
  };
}
