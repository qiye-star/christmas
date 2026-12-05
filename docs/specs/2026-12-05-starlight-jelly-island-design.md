# 实现设计规范：果冻海圣诞跨年微缩群岛（Starlight Jelly Island）

- **关联立项**: [2026-12-05-starlight-jelly-island-charter.md](../charter/2026-12-05-starlight-jelly-island-charter.md)
- **发布日期**: 2026-12-05
- **文档原则**: 仅记录已确定的架构决策、选型原因与字段级契约；章节编号一经发布固定不变。

---

## §1 架构决策与技术栈选型

### 1.1 技术栈决策与原因
- **工程框架**: `Vite 6` + `React 18` + `TypeScript`
  - **原因**: React 18 与 `@react-three/fiber@8`、`@react-three/drei@9`、`@react-three/postprocessing@2` 生态兼容性最稳定，避免 React 19 peerDependency 冲突与移动端水合问题。
- **3D 渲染层**: `three` + `@react-three/fiber` + `@react-three/drei` + `@react-three/postprocessing` + `postprocessing`
  - **原因**: 通过声明式组件组合果冻海 Shader、粒子圣诞树、多岛地形与同一条 Bloom 后期管线，防止多份原生 Three.js 场景拼装时出现 WebGLRenderer 冲突或坐标不统一。
- **UI 与动效层**: `tailwindcss` + `framer-motion` + `lucide-react` + `html-to-image`
  - **原因**: 移动端抽屉卡片手势平滑，支持将 2027 运势签 DOM 海报无服务端导出为 PNG 保存到手机相册。
- **状态与音频**: `zustand` + 原生 `Web Audio API`
  - **原因**: `zustand` 轻量支持 `localStorage` 持久化与高频 3D 渲染帧无重渲染读取（`useIslandStore.getState()`）；内置 Web Audio 八音盒合成器确保未配置外部 MP3 时零资源失败。
- **测试工具**: `vitest` + `@testing-library/react` + `jsdom`
  - **原因**: 直接覆盖 BFS 寻路、旋转桥阻断、密信时间与暗号解锁、状态持久化与配置契约校验。

### 1.2 资产与分期交付决策
- **零外部建模文件**: 严禁依赖外部 `.glb`/`.gltf` 模型或外部纹理图片；所有岛屿、木屋、萌宠、圣诞树、旅人、烟花、果冻海均通过 Three.js 基础几何体组合、细分曲面顶点着色与自定义 GLSL Shader 实现，确保无网络跨域/404 风险。
- **两段式交付**:
  1. **Look-Dev 视觉底座阶段**（对应计划 `T-01`–`T-06`、`T-07`）：优先交付可运行的「果冻海 + 4 座精雕群岛 + 粒子圣诞树 + 提灯小人寻路 + 旋转水晶桥」3D 预览舞台；
  2. **彩蛋与交互完善阶段**（对应计划 `T-08`–`T-11`）：在 3D 质感达标后接入全部 7 大交互弹窗、Web Audio 八音盒、海报导出与真机适配验收。

---

## §2 视觉系统与果冻海群岛契约

### 2.1 双模式色彩 Token 契约
定义全局氛围状态 `AtmosphereMode = 'christmas' | 'newyear'`，环境光、天空盒、果冻海颜色与粒子辉光均随该枚举平滑插值（`mix` 系数 `uAtmosphereMix: 0.0 -> 1.0`）：

| 视觉通道 | `'christmas'`（平安夜极光） | `'newyear'`（跨年零点夜） |
| :--- | :--- | :--- |
| `skyTop` | `#090E23` | `#060814` |
| `skyHorizon` | `#161D42` | `#1B1438` |
| `auroraPrimary` | `#4FFFB0` | `#FFD875` |
| `auroraSecondary` | `#B388FF` | `#FF7EB3` |
| `jellyDeep` | `#0E3B5E` | `#1E1848` |
| `jellyShallow` | `#39E5C9` | `#FF8EC7` |
| `jellySss` | `#9EFFEB` | `#FFE494` |
| `warmAccent` | `#FFB347` | `#FFD875` |

### 2.2 果冻海（`JellySea`）Shader 契约
整组微缩群岛坐落于一块半径 `18`、厚度 `2.4`、圆角边缘或圆形水盆边界的立体水体中，顶面采用高细分网格（`PlaneGeometry` / `CircleGeometry` 分段 `>= 96`）配合自定义 `ShaderMaterial`（或 `onBeforeCompile` 扩展物理材质）：

- **Uniforms 字段契约**:
  - `uTime: float` — 连续运行秒数，驱动双层 Gerstner/指数正弦波起伏；
  - `uAtmosphereMix: float` — `0.0`（圣诞）至 `1.0`（跨年）色彩平滑插值；
  - `uDeepColor: vec3`、`uShallowColor: vec3`、`uSssColor: vec3` — 深度渐变与波峰次表面散射（SSS）荧光色；
  - `uFoamColor: vec3` — 岛屿海岸交界线与波尖浪花色（默认 `#E6FFFA`）；
  - `uLightDir: vec3` — 归一化主逆光方向，用于计算波峰透光 SSS；
  - `uRippleOrigin: vec2`、`uRippleTime: float` — 当旅人走近东岸或用户点击海面时触发的扩散波纹中心与时间戳；
  - `uIslandCenters[4]: vec3`（`x, z, radius`）— 用于在片元着色器中计算海岸浅水区亮度提升与柔和浪花环（Shore Foam）。
- **视觉质量红线**: 波峰须具备明显的**菲涅尔边缘高光**（`pow(1.0 - max(dot(N, V), 0.0), 3.0)`）与**次表面透光感**（`pow(clamp(dot(V, -uLightDir), 0.0, 1.0), 3.5)`），透明度 `alpha` 处于 `0.78–0.92` 区间，水面下方须可见发光海底星砂粒子层以体现果冻体积感。

### 2.3 四座圆润微缩群岛空间布局（告别粗糙棱角）
拒绝低面数尖锐块体；所有岛基采用**高分段圆润坡面**（`LatheGeometry` 或多层倒角细分网格 + 顶点色渐变：顶部洁白积雪 `#F1F5FA` 柔和过渡到中层冰蓝岩壁 `#465B7E` 与水下暗礁 `#1A2542`）：

1. **南岸·入口浅滩岛（Tier 1，`y = 0.0`）**：含雪拱门、红金时光邮筒（`postbox`），以曲折木栈道分别连向东岸扭蛋平台（`gacha`）与冰湖祈愿码头（`lake`）。
2. **中央·粒子圣诞树主岛（Tier 2，`y = 2.0`）**：高耸螺旋粒子圣诞树（`tree`）+ 环绕 3D 拍立得照片星环 + 底部礼盒堆；南侧通过宽阔白雪石阶连接南岸入口岛。
3. **西翼·暖炉童话与萌宠岛（Tier 2，`y = 2.0`）**：圆润雪坡上坐落北欧 A 字暖光木屋（`cabin`，烟囱飘 3D 烟圈、屋檐挂暖光灯串），旁侧雪篱笆草坪为萌宠与粉色奶茶花园（`pet`）；通过木拱桥连接中央主岛。
4. **北崖·跨年星穹观景岛（Tier 3，`y = 4.6`）**：由一座**可旋转 90° 的半透明水晶星桥**（`bridge_pivot`）连接中央主岛北侧，岛上设发光 3D 倒计时拱门与烟花发射台（`observatory`）。

### 2.4 常驻活体背景与粒子预算
- **星光列车光轨**：沿半径 `16.5`、高度 `5.8` 的椭圆轨道绕群岛缓慢环飞，带尾迹粒子。
- **性能上限契约**：全场景总三角形数控制 `<= 45,000`；雪花粒子数 `<= 1,200`；圣诞树主粒子数 `<= 4,500`；Selective Bloom 设置 `luminanceThreshold={0.85}`、`mipmapBlur={true}`，禁止全屏泛白过曝。

---

## §3 路径图寻路与运镜契约

### 3.1 路径节点表（`PathNode`）
文件位置：`src/scene/navigation/pathGraph.ts`。每个节点字段类型如下：
```ts
export type LandmarkId =
  | 'postbox'
  | 'gacha'
  | 'lake'
  | 'tree'
  | 'cabin'
  | 'pet'
  | 'observatory';

export type NodeId = LandmarkId | 'stairs_low_mid' | 'bridge_pivot';

export interface PathNode {
  id: NodeId;
  position: [number, number, number];
  isLandmark: boolean;
  label: string;
  tier: 1 | 2 | 3;
}
```
固定坐标与连通拓扑：
- `postbox` `[0, 0.2, 8.8]`（Tier 1，出生点）↔ `gacha` `[6.2, 0.2, 5.8]` ↔ `lake` `[8.4, 0.2, -0.8]`
- `postbox` ↔ `stairs_low_mid` `[0, 1.1, 4.6]` ↔ `tree` `[0, 2.2, 0.2]`（Tier 2）
- `tree` ↔ `cabin` `[-6.6, 2.2, 1.4]` ↔ `pet` `[-5.4, 2.2, -4.8]`（同时 `tree` ↔ `pet` 直连）
- `tree` ↔ `bridge_pivot` `[0, 3.2, -4.8]` ↔ `observatory` `[0, 4.8, -10.2]`（Tier 3）

### 3.2 寻路与机关阻断契约
- `findPath(from: NodeId, to: NodeId, bridgeRotated: boolean): PathResult`
  ```ts
  export interface PathResult {
    reachable: boolean;
    blockedByBridge: boolean;
    nodePath: NodeId[];
    waypoints: [number, number, number][];
  }
  ```
- 当 `to === 'observatory'` 且 `bridgeRotated === false` 时：
  - 阻断边 `bridge_pivot <-> observatory`；
  - 返回 `reachable: false`、`blockedByBridge: true`，并将 `nodePath` 计算至 `bridge_pivot`（或已在 `bridge_pivot` 时保持原地），由 UI 提示用户点击旋转星桥齿轮。
- 每条边支持配置中间阶梯插值点（`edgeWaypoints`），使小人在跨越 `postbox -> stairs_low_mid -> tree` 与 `bridge_pivot -> observatory` 时呈现真实逐级攀爬 Y 轴轨迹，并产生存在时间 `2.5s` 的金色发光脚印粒子；沿途路灯在距离旅人 `< 2.8` 单位时平滑点亮。

### 3.3 两段式运镜契约（`CameraRig`）
- **全景模式**: `OrbitControls` 禁用平移（`enablePan={false}`），`minPolarAngle={0.38}`、`maxPolarAngle={1.25}`、`minDistance={10}`、`maxDistance={32}`；默认机位 `position: [15.5, 13.0, 16.5]`、`target: [0, 1.6, 0]`。
- **地标聚焦映射表**: `Record<LandmarkId, { cameraPos: [number, number, number]; targetPos: [number, number, number] }>`：
  - `tree`: 低角度仰拍机位 `cameraPos: [4.2, 2.7, 5.4]`、`targetPos: [0, 4.4, 0]`；
  - `observatory`: 平视星空烟花机位 `cameraPos: [0, 6.0, -6.2]`、`targetPos: [0, 7.6, -24]`；
  - 其余 5 个地标均配置对应特写构图机位，切换过渡采用帧率无关指数阻尼 `THREE.MathUtils.damp`，关闭弹窗或主动拖拽时平滑退回控制权。

---

## §4 7 大地标 3D 表现与交互契约

| 地标 ID | 3D 场景视觉与机关演出 | 交互浮层组件与核心功能 |
| :--- | :--- | :--- |
| `postbox` | 红金雪帽邮筒 + 顶部脉冲未读灯 | `PostboxLettersModal`：展示普通总结信 + 带时间/暗号双重解锁的跨年密信 |
| `tree` | 双螺旋 4,500 粒子树 + 实例化挂饰球 + 3D 拍立得照片星环；靠近触发粒子引力波纹；长按树顶大星触发“星云炸裂 → 重聚成树” | `TreeQuotesModal`：展示挂饰金句气泡、开关 3D 环绕照片星环、触发星云变身 |
| `cabin` | 圆润雪顶木屋 + 暖橘窗口 + 烟囱烟圈 + 晃动彩灯串 | `CabinMemoriesModal`：黑胶唱片机（切歌并驱动全岛粒子随 `audioLevel` 律动）+ 可翻面拍立得卡 + 语音波形播放器 |
| `gacha` | 玻璃折射穹顶 + 内部弹跳彩色扭蛋球 | `GachaFortuneModal`：手机摇一摇（iOS 授权 + 按钮兜底）抽 2027 运势签 + `html-to-image` 导出 PNG 海报 |
| `pet` | 程序化 Q 版猫/柴犬 + 冒热气粉色奶茶杯 + 迷你行星；点击跳跃并冒出 3D 爱心音符 | `PetCouponsModal`：好友专属实体兑换券卡包，支持盖章核销动画与持久化 |
| `lake` | 果冻海东岸栈道 + 暖光纸灯笼 + 踏岸冰晶涟漪；新放飞愿望实时生成上升 3D 孔明灯 | `LakeWishModal`：输入 2027 愿望放飞并持久化至本地，下次打开仍漂浮于夜空 |
| `observatory` | 可旋转水晶星桥 + 3D 发光 `2027` 倒计时拱门 + 点击天空发射 3D 粒子烟花 | `ObservatoryHud`：实时倒计时 + 提前体验零点开关 + 点屏放烟花与 `HAPPY 2027` 文字烟花 |

---

## §5 单文件个性化配置与状态存储契约

### 5.1 配置契约 (`src/config/giftConfig.ts`)
所有文案、媒体与标签集中于单一导出对象 `giftConfig: GiftConfig`，并内置一套完整中文示例数据确保开箱即用：
```ts
export interface GiftConfig {
  recipient: {
    nickname: string;
    welcomeSubtitle: string;
  };
  newYearTargetIso: string; // 默认 "2027-01-01T00:00:00+08:00"
  treeQuotes: Array<{ id: string; tag: string; text: string; color: string }>;
  memories: Array<{
    id: string;
    imageUrl?: string;
    dateLabel: string;
    caption: string;
    backNote: string;
    gradient: [string, string];
  }>;
  playlist: Array<{
    id: string;
    title: string;
    artist: string;
    audioUrl?: string;
    synthPreset: 'jingle' | 'auld' | 'starlight';
  }>;
  voiceMessage: {
    title: string;
    durationLabel: string;
    audioUrl?: string;
    transcript: string;
  };
  fortunes: Array<{
    id: string;
    title: string;
    rarity: 'SSR' | 'SR' | 'R';
    poem: string;
    luckyItem: string;
    accentColor: string;
  }>;
  favoritePet: {
    animal: 'cat' | 'shiba';
    petName: string;
    drinkLabel: string;
    planetColor: string;
  };
  coupons: Array<{
    id: string;
    title: string;
    subtitle: string;
    emoji: string;
    validUntil: string;
  }>;
  letters: {
    openLetter: {
      title: string;
      paragraphs: string[];
      signature: string;
    };
    secretLetter: {
      title: string;
      riddleQuestion: string;
      acceptedAnswers: string[];
      hint: string;
      paragraphs: string[];
      signature: string;
    };
  };
  seedWishes: Array<{ id: string; author: string; text: string; color: string }>;
}
```

### 5.2 状态与本地存储契约 (`src/state/useIslandStore.ts`)
- **持久化存储键名**:
  - `starlight_island_wishes_v1`: `WishLantern[]`（`{ id: string; author: string; text: string; color: string; createdAt: number; seed: number }`）
  - `starlight_island_redeemed_v1`: `string[]`（已核销兑换券 `coupon.id` 列表）
  - `starlight_island_secret_v1`: `'1' | '0'`（密信手动暗号解锁标记）
  - `starlight_island_visited_v1`: `LandmarkId[]`（已探索地标集合）
- **密信解锁规则 (`isSecretLetterUnlocked`)**:
  - 返回 `true` 当且仅当：`secretUnlocked === true` 或 `demoMidnightMode === true` 或 `nowMs >= Date.parse(giftConfig.newYearTargetIso)`。
  - 暗号校验 `verifySecretAnswer(input, acceptedAnswers)`：对输入与候选答案均执行 `.trim().toLowerCase()` 后全等比对；若输入为空字符串直接返回 `{ ok: false, errorCode: 'SECRET_EMPTY' }`，不匹配返回 `{ ok: false, errorCode: 'SECRET_MISMATCH' }`。
- **错误码契约 (`AppErrorCode`)**:
  - `'WEBGL_UNSUPPORTED'`：设备不支持 WebGL 或发生未恢复 `webglcontextlost`，切换纯 UI 降级模式；
  - `'AUDIO_BLOCKED'`：浏览器自动播放受限，保留点击解锁浮标，不抛未捕获 Promise 异常；
  - `'MOTION_DENIED'`：iOS `DeviceMotionEvent` 权限被拒或无陀螺仪，隐藏摇一摇提示并保留点击抽奖；
  - `'SECRET_EMPTY' | 'SECRET_MISMATCH'`：密信暗号校验提示；
  - `'EXPORT_FAILED'`：海报 PNG 导出异常时提示长按卡片截图兜底。

---

## §6 移动端兼容、性能预算与降级策略

1. **视口与触控**: `index.html` 配置 `viewport-fit=cover`、`user-scalable=no`；HUD 顶部与底部胶囊使用 `env(safe-area-inset-top)` 与 `env(safe-area-inset-bottom)` 留白；3D 画布设定 `touch-action: none` 避免滑动旋转时触发浏览器下拉刷新。
2. **渲染性能**: `<Canvas dpr={[1, 2]} gl={{ antialias: true, powerPreference: 'high-performance' }}>`，雪松林/雪花/挂饰使用 `InstancedMesh` 或单 Buffer `Points`。
3. **音频策略**: 页面初始化禁止自动创建发声上下文；首次点击浮标「🎵 开启冬日八音盒」或触碰树顶星星后初始化 `AudioContext`；若配置中的 `audioUrl` 加载失败（404/跨域），自动静默切换至内置 Web Audio 合成旋律。
4. **WebGL 降级兜底**: `WinterIslandCanvas` 外层包裹 React `ErrorBoundary` 并监听 `webglcontextlost` 事件；异常时展示带有 7 大地标直达按钮的毛玻璃卡片视图，保证任何手机都能阅读信件、抽签和看回忆。
