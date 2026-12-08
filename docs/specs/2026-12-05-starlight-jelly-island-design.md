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
- **资产与媒体混合策略**:
  - **手办级 `.glb` + 程序化无缝降级**：允许并通过 `ModelSlot` 统一加载 `public/models/*.glb`（Draco 压缩，单模型 `<= 800KB`）以突破纯几何体建模上限；当某个 `.glb` 尚未放入或加载失败时，自动平滑回退到精雕程序化几何体，保证任何时刻页面零白屏。
  - **Remotion 短片 + AI 视觉素材**：通过独立 `video/` Remotion 工程复用 `src/config/giftConfig.ts` 数据，渲染高清 MP4 彩蛋短片至 `public/videos/`；同时允许调用 AI 图片/视频生成模型产出拍立得插画底图、纪念明信片背景或贴图素材（存入 `public/assets/`，缺失时回退 CSS/Canvas 渲染）。
- **分期交付**:
  1. **Look-Dev 视觉底座阶段**（`T-01`–`T-06`，已完成）：基础果冻海盒、三层群岛结构与多层视角切换；
  2. **Look-Dev v3 视觉精修与活体升级阶段**（`T-12`–`T-15`）：1:1 移植 `island-jelly` 实时物理波动果冻海、FBM 极光、六角冰晶雪花、`ModelSlot` `.glb` 手办管线、灵动主角跟班与三层隐藏彩蛋；
  3. **完整地标、Remotion 短片与交付阶段**（`T-07`–`T-11`、`T-16`）：接入 4,500 粒子圣诞树、其余六大地标、Remotion 专属视频、八音盒合成器、全量移动端验收与最终个人素材替换。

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

### 2.2 真·立体果冻海与连续海床契约（复刻 `nano-sun99/island-jelly` 方案）
放弃不透明平铺水盘；整组场景构建于一块**圆角方形立体果冻水盒**（`BLOCK_SIZE = 26.0`、`BLOCK_RADIUS = 2.4`、`BLOCK_BOTTOM = -4.8`，确保四座群岛坐标均处于水盒安全边界内）内，由**连续海底地形网格 + 顶面水体 + 水柱侧壁 + 玻璃亮边 + 地层侧壁**五层共同构成：

1. **连续海床与岛丘网格 (`TerrainMesh`)**：
   - 将四座岛屿与海底坡面统一采样为连续极坐标高细分网格（`RINGS >= 100, SEGS >= 200`），通过地形高度图 `DataTexture (uTerrain)` 供水面与焦散读取水深 `depth = uWaterLevel - groundY`。
   - 开启 `castShadow` 与 `receiveShadow`（`PCFSoftShadowMap` 2048×2048），配合程序化生成的 `PMREMGenerator` 环境反射贴图（`scene.environment`），赋予水面与雪坡高光反射。
2. **真透明顶面果冻海 (`NearSea` Shader + `seaSim` 实时波动方程)**：
   - **1:1 复刻 `island-jelly` 物理高度场 (`seaSim`)**：在 CPU 维护 `160×160` 2D 浅水波动方程缓冲（`h`, `hNext`, `v: Float32Array`），每帧阻尼求解并上传 `DataTexture (uHeight)`；支持**手指/鼠标在海面直接拖曳搅动真实 Q 弹水波**，波浪遇岛岸与圆角玻璃壁真实反射叠加，并惊散附近水底光鱼与水母；
   - **水深透明度**：`alpha` 随水深从浅水 `0.10` 渐变为深水 `0.44`（叠加菲涅尔反射提升边缘至 `0.85`），直接透视水下的冰雪海床与海底生态；
   - **玻璃高光与天空反射**：采用 `F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0)` 混合天空反射，叠加 `pow(max(dot(N, H), 0.0), 260.0) * 2.4` 锐利果冻镜面高光与细腻岸线泡沫噪声；
   - **双模式过渡**：支持 `uAtmosphereMix` 在圣诞冰青与跨年粉金间平滑渐变。
3. **海床焦散与水柱侧壁 (`Caustics` + `WaterWall` + `BlockRim`)**：
   - **水下焦散**：贴合水下海床坡面的 `AdditiveBlending` 动态焦散光网；
   - **立体水柱侧壁 (`WaterWall`)**：沿圆角方形外框向下贴合海床高度的半透明水体立面，直接展示“果冻厚度切面”；
   - **上下玻璃亮边 (`BlockRim`)**：`ExtrudeGeometry` 圆角框配合 `MeshPhysicalMaterial`（`clearcoat: 1, roughness: 0.16, transparent: true`），形成标志性的果冻切块轮廓。
4. **高精度极光与六角冰晶雪花契约**：
   - **极光 (`AuroraSky`)**：废弃单调正弦条纹，改用**多层域扭曲 FBM（Domain-Warped FBM）垂直光幕 Shader** + 柔和弯月 + 银河繁星背景；
   - **雪花 (`SnowParticles`)**：通过离屏 Canvas 程序化绘制 **4 种高清六角冰晶雪花精灵贴图**（`CanvasTexture`），结合 3D 慢速自转、景深大小层次与微闪高光，禁止退化为单调圆形白点。

### 2.3 三层立体空间架构与精雕微缩建模
场景沿垂直方向明确划分为 **上、中、下三层**，确保任何俯仰角度都有可观赏的立体纵深：

- **上层 · 地表圣诞跨年群岛（`y >= 0.0`）**：
  - 4 座从海床自然隆起的圆润雪岛，表面植被与建筑告别粗陋棱角：松树采用**5 层错落圆润树冠 + 垂雪边 + 树干**；木屋配备**斜顶厚雪垂檐、木梁结构、十字格暖光窗、门廊灯笼与烟囱烟圈**；石阶两侧加装**矮木桩与暖光小串灯**。
- **中层 · 果冻海内部秘境（`-4.6 <= y < 0.0`）**：
  - 透过透明水面与水柱侧壁可直接观察到：发光冰晶珊瑚丛、水下漂浮气泡粒子、以及沿海底缓坡环绕游动的迷你发光光鱼群（Instanced/Shader 游动轨迹）。
- **下层 · 冰岩地质切面与悬浮晶洞底座（`y <= -4.8`）**：
  - **冰岩分层侧壁 (`IceSoilWall`)**：圆角方形侧面按深度呈现「表层积雪 → 冰蓝冻土 → 闪耀星砂矿脉 → 深海玄武岩」层理纹理；
  - **底部悬浮晶洞 (`UndersideCavern`)**：方块底盖下方悬挂倒置发光水晶簇、中心悬浮旋转星核与环绕软云朵环，彻底消除仰视底部时的空洞黑屏。

### 2.4 常驻活体背景与粒子预算
- **多层空中动效**：高空环绕飞行的星光列车光轨（`y = 6.2`）、中空飘雪与星尘、低空贴海漂浮的荧光云雾环。
- **性能上限契约**：全场景总三角形数控制 `<= 75,000`；雪花粒子数 `<= 1,000`；圣诞树主粒子数 `<= 4,500`；Selective Bloom 设置 `luminanceThreshold={0.88}`、`mipmapBlur={true}`，避免高光果冻水面过曝发糊。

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

### 3.3 多层自由运镜契约（`CameraRig`）
- **全景模式**: `OrbitControls` 禁用平移（`enablePan={false}`），放宽俯仰角度（`minPolarAngle={0.28}`、`maxPolarAngle={1.92}`，允许略微下探欣赏果冻切面、海底生态与底部晶洞），`minDistance={8}`、`maxDistance={46}`；提供更顺滑的触摸阻尼（`dampingFactor={0.055}`、`rotateSpeed={0.72}`）。
- **多层视角快捷切换（`CameraLayerPreset`）**:
  ```ts
  export type CameraLayerPreset = 'overview' | 'underwater' | 'underside';
  export const CAMERA_LAYER_PRESETS: Record<CameraLayerPreset, { cameraPos: [number, number, number]; targetPos: [number, number, number] }> = {
    overview: { cameraPos: [17.5, 13.5, 18.5], targetPos: [0, 1.2, -0.8] },
    underwater: { cameraPos: [15.8, 1.15, 13.8], targetPos: [2.0, -1.6, 0.5] },
    underside: { cameraPos: [16.5, -5.8, 16.5], targetPos: [0, -5.2, -0.5] },
  };
  ```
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
| `cabin` | 圆润雪顶木屋 + 暖橘窗口 + 烟囱烟圈（点击烟囱追加爱心烟圈）+ 晃动彩灯串 | `CabinMemoriesModal`：黑胶唱片机（切歌并驱动全岛粒子随 `audioLevel` 律动）+ **Remotion 友情年度高光放映机**（支持保存 MP4）+ 可翻面拍立得卡 + 语音波形播放器 |
| `gacha` | 玻璃折射穹顶 + 内部弹跳彩色扭蛋球 | `GachaFortuneModal`：手机摇一摇（iOS 授权 + 按钮兜底）抽 2027 运势签 + `html-to-image` 导出 PNG 海报 |
| `pet` | 程序化/手办 `.glb` Q 版猫/柴犬 + 冒热气粉色奶茶杯 + 迷你行星；点击跳跃并冒出 3D 爱心音符 | `PetCouponsModal`：好友专属实体兑换券卡包，支持盖章核销动画与持久化 |
| `lake` | 果冻海东岸栈道 + 暖光纸灯笼 + 漂浮发光小纸船；新放飞愿望实时生成上升 3D 孔明灯 | `LakeWishModal`：输入 2027 愿望放飞并持久化至本地，下次打开仍漂浮于夜空 |
| `observatory` | 可旋转水晶星桥 + 3D 发光 `2027` 倒计时拱门 + 点击天空发射 3D 粒子烟花 | `ObservatoryHud`：实时倒计时 + 提前体验零点开关 + 点屏放烟花与 `HAPPY 2027` 文字烟花 + **Remotion 跨年片尾彩蛋短片触发** |

### 4.1 角色生命力、全岛微互动与三层隐藏彩蛋契约
1. **灵动主角与雪精灵跟班 (`Traveler`)**：
   - 主角身旁伴随一只悬浮绕飞的**发光小雪精灵/星团跟班**；
   - 静止 `>= 3s` 后自动进入待机动作（左右张望、轻晃灯笼、周期性呼出柔和白气粒子）；
   - 点击主角自身弹出随机搞笑友情吐槽气泡（数据源 `giftConfig.travelerQuips`）。
2. **全岛可戳微互动**：
   - 拖曳果冻海面掀波浪时，距离波源 `< 4.0` 的海底光鱼与发光水母加速四散避让；
   - 点击任意雪松触发树冠弹性抖动并飘落雪粉粒子；
   - 点击木屋烟囱额外喷出 3 个爱心/星形发光烟圈。
3. **三层立体隐藏寻宝与开场/集章仪式**：
   - **入场运镜**：首次进入执行 `2.0s` 俯冲展开魔盒入场动画；
   - **中层海底隐藏彩蛋（`hiddenBottle`）**：在东岸海底珊瑚旁放置一只发光漂流瓶，切至「🫧 透视海底」点击可解锁隐藏冷笑话/隐藏免单奶茶券（持久化键 `starlight_island_bottle_v1`）；
   - **下层晶洞星核气象开关（`weatherCore`）**：切至「🔮 晶洞底座」点击中心旋转星核，在 `'normal' | 'aurora_burst' | 'meteor_shower'` 三种全岛天象特效间循环切换；
   - **集章纪念明信片**：探索完 7 大地标 + 1 枚海底漂流瓶后解锁可导出的**「2027 登岛纪念明信片」**。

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
  travelerQuips: string[];
  hiddenBottle: {
    title: string;
    message: string;
    bonusCouponTitle: string;
  };
  videos: {
    memoriesUrl: string; // 默认 "/videos/memories-2026.mp4"
    finaleUrl: string;   // 默认 "/videos/finale-2027.mp4"
  };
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
  - `'EXPORT_FAILED'`：海报 PNG 导出异常时提示长按卡片截图兜底；
  - `'MODEL_LOAD_FAILED'`：`.glb` 模型加载失败时静默回退程序化模型并记录诊断码；
  - `'VIDEO_LOAD_FAILED'`：Remotion MP4 短片未生成或播放失败时自动切换为同款动态 Canvas/CSS 幻灯片放映兜底。

---

## §6 移动端兼容、性能预算与降级策略

1. **视口与触控**: `index.html` 配置 `viewport-fit=cover`、`user-scalable=no`；HUD 顶部与底部胶囊使用 `env(safe-area-inset-top)` 与 `env(safe-area-inset-bottom)` 留白；3D 画布设定 `touch-action: none` 避免滑动旋转时触发浏览器下拉刷新。
2. **渲染性能**: `<Canvas dpr={[1, 2]} gl={{ antialias: true, powerPreference: 'high-performance' }}>`，雪松林/雪花/挂饰使用 `InstancedMesh` 或单 Buffer `Points`。
3. **音频策略**: 页面初始化禁止自动创建发声上下文；首次点击浮标「🎵 开启冬日八音盒」或触碰树顶星星后初始化 `AudioContext`；若配置中的 `audioUrl` 加载失败（404/跨域），自动静默切换至内置 Web Audio 合成旋律。
4. **WebGL 降级兜底**: `WinterIslandCanvas` 外层包裹 React `ErrorBoundary` 并监听 `webglcontextlost` 事件；异常时展示带有 7 大地标直达按钮的毛玻璃卡片视图，保证任何手机都能阅读信件、抽签和看回忆。

---

## §7 外部 3D 模型管线与 Remotion 视频 / AI 视觉素材契约

### 7.1 `.glb` 手办模型清单与 `ModelSlot` 契约 (`src/config/modelManifest.ts`)
所有外部 3D 模型存放于 `public/models/`，经 Draco 压缩后单文件体积 `<= 800KB`，并在 `src/config/modelManifest.ts` 中统一声明：
```ts
export type ModelSlotId =
  | 'traveler'
  | 'cabin'
  | 'pet'
  | 'gacha'
  | 'postbox'
  | 'pine';

export interface ModelAssetSpec {
  id: ModelSlotId;
  url: string;           // 如 "/models/traveler.glb"
  targetHeight: number;  // 自动按包围盒归一化到的世界高度
  yOffset: number;       // 脚底贴地偏移微调
  rotationY: number;     // 初始朝向修正（弧度）
  castShadow: boolean;
  receiveShadow: boolean;
}
```
- `<ModelSlot id={...} fallback={<ProceduralFallback />} />`：通过 React `Suspense` + 独立局部 `ErrorBoundary` 异步探测并加载 `useGLTF(spec.url)`；加载后自动遍历网格启用阴影、匹配环境反射强度并按 `targetHeight` 归一化缩放。若文件不存在或抛出异常，触发 `'MODEL_LOAD_FAILED'` 诊断并零闪烁回退 `fallback`。
- 手办风格统一标准及 AI 3D 提示词台账见 [Q-002](../questions.md#q-002)。

### 7.2 Remotion 独立短片工程契约 (`video/`)
在仓库内设立独立子工程 `video/`（`remotion` + `@remotion/cli` + React 18），直接读取 `src/config/giftConfig.ts` 里的昵称、拍立得文案、回忆金句与运势数据，注册两个 1080×1920（9:16 手机竖屏，30fps）合成 Composition：
1. **`Memories2026`**（`450` 帧 / `15s`）→ 渲染输出至 `public/videos/memories-2026.mp4`：
   - 拍立得卡片入场弹性动画、暖雪前景粒子、年度友情金句节奏卡点与柔和渐变背景，挂载于 `🏡 暖炉木屋` 放映机中并支持一键下载。
2. **`Finale2027`**（`360` 帧 / `12s`）→ 渲染输出至 `public/videos/finale-2027.mp4`：
   - `3-2-1` 跨年星光倒数、绽放烟花粒子层、`HAPPY 2027 · 致 {nickname}` 片尾贺卡，挂载于 `🎆 跨年星穹台` 零点盛典触发。
- 视频文件均使用 H.264 (`yuv420p`) 编码且附带 `playsInline`、`muted` 默认属性，确保 iOS Safari 与微信内置浏览器内联丝滑播放；若浏览器或资源缺失，自动降级为内置 Framer Motion 幻灯片演出。

### 7.3 AI 图片 / 视频生成模型素材槽位契约 (`public/assets/`)
允许调用 AI 图片或视频生成模型为以下 3 处生成高质感定制素材（若后端生成服务暂不可用或素材未放入，自动使用高质量程序化 Canvas/SVG 兜底）：
- `public/assets/memories/*.png`：拍立得回忆插画卡片底图（对应 `giftConfig.memories[].imageUrl`）；
- `public/assets/postcard-bg.png`：2027 登岛纪念明信片与运势签海报背景纹理；
- `public/assets/sky-backdrop.png`：可选静态星云/远景辅助贴图。
