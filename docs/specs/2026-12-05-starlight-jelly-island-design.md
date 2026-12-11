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
- **导航大地图 + 全屏独立剧场架构（Hub-to-Scene）**:
  - 3D 果冻海群岛定位为**浪漫导航大地图（Hub）**，只承载高质量手办地标、丝滑物理果冻海与主角走位；
  - 当主角走到目标地标并进入该地点时，通过 `0.6s` 镜头俯冲与星光散景转场，全屏加载该地点的独立沉浸剧场（`activeScene: LandmarkId | null`）；
  - **后台休眠零销毁**：进入全屏剧场期间，3D 大地图 `<Canvas>` 自动切为 `frameloop="demand"` 停止逐帧渲染（保留 WebGL 上下文），使全屏剧场独享 100% 移动端 GPU 算力，点击「← 返回果冻星岛」可在 `0ms` 内无损恢复大地图现场。
- **资产与媒体混合策略**:
  - **手办级 `.glb` + 精雕程序化混合**：已通过混元生 3D Pro 3.0 产出并压缩（Draco + WebP 512，均 `<= 250KB`）5 个核心手办（`traveler`/`cabin`/`pet`/`gacha`/`postbox`）并本地化 `/draco/` 解码器；雪松因混元额度已用尽，采用高精度扇贝瓣状黏土风程序化雕塑网格（或 CC0 `.glb`）实现统一画风。
  - **Remotion 短片 + AI 视觉素材**：通过独立 `video/` Remotion 工程复用 `src/config/giftConfig.ts` 数据，渲染高清 MP4 彩蛋短片至 `public/videos/`。
- **分期交付**:
  1. **Look-Dev 视觉底座与 v3 精修阶段**（`T-01`–`T-06`、`T-12`–`T-14`，已完成）；
  2. **果冻海终极打磨与全屏圣诞树样板阶段**（`T-15`、`T-17`、`T-07`）：完成 140×140 丝滑波浪拍岸水溅果冻海、精雕海底生态、黏土精雕松树、3D Hub 休眠切换架构及纯净光束螺旋生长全屏圣诞树剧场；
  3. **其余六大全屏剧场、Remotion 短片与交付阶段**（`T-08`–`T-11`、`T-16`）：依次交付木屋、扭蛋、冰湖、萌宠、邮筒、跨年烟花全屏剧场及 Remotion 短片与终验。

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
| `jellyDeep` | `#0B5E86` | `#2E1E6B` |
| `jellyShallow` | `#2CE2D4` | `#FF6FB5` |
| `jellySss` | `#B8FFF4` | `#FFD1E8` |
| `warmAccent` | `#FFB347` | `#FFD875` |

### 2.2 真·立体果冻海与连续海床契约（复刻 `nano-sun99/island-jelly` 方案）
放弃不透明平铺水盘；整组场景构建于一块**圆角方形立体果冻水盒**（`BLOCK_SIZE = 26.0`、`BLOCK_RADIUS = 2.4`、`BLOCK_BOTTOM = -4.8`，确保四座群岛坐标均处于水盒安全边界内）内，由**连续海底地形网格 + 顶面水体 + 水柱侧壁 + 玻璃亮边 + 地层侧壁**五层共同构成：

1. **连续海床与岛丘网格 (`TerrainMesh`)**：
   - 将四座岛屿与海底坡面统一采样为连续极坐标高细分网格（`RINGS >= 100, SEGS >= 200`），通过地形高度图 `DataTexture (uTerrain)` 供水面与焦散读取水深 `depth = uWaterLevel - groundY`。
   - 开启 `castShadow` 与 `receiveShadow`（`PCFSoftShadowMap` 2048×2048），配合程序化生成的 `PMREMGenerator` 环境反射贴图（`scene.environment`），赋予水面与雪坡高光反射。
2. **丝滑物理果冻海 (`NearSea` Shader + `140×140` 网格 + `seaSim` 平滑波动 + 拍岸水花溅射)**：
   - **丝滑高斯波纹与 9 邻域法线**：顶面细分升级至 `140×140`，`seaSim` 注入改为柔和圆润高斯核与二次弹性回弹，片元/顶点法线采用 9 邻域平滑滤波，彻底消除点击后波纹的锯齿和碎裂高光；支持手机端智能手势区分（轻点/开阔海面慢划搅水，空中或岛上划动旋转镜头）并触发清脆水滴音效；
   - **三层 Gerstner 涌浪 + 拍岸白沫 + 物理水花溅射**：叠加 3 组温柔涌浪起伏与波峰珍珠白沫；浅滩岸线（`depth < 0.45`）呈现周期性推岸退潮蕾丝白沫；沿岛岸与栈道柱布置 `InstancedMesh` 物理抛物线水珠粒子系统，涌浪拍岸或用户搅波触岸时真实腾起晶莹溅射水珠；
   - **宝石级三段通透色阶**：极浅岸滩 `alpha: 0.06–0.14` 冰透薄荷青 `#B8FFF4` → 中水蒂芙尼青绿 `#2CE2D4` → 深水星海琉璃蓝 `#0B5E86`（跨年切蜜桃粉晶 → 玫瑰琉璃 → 暮夜星紫），配合提亮的珍珠冰沙海床实现极致透亮果冻感。
3. **海床焦散、水柱侧壁与精雕海底生态 (`Caustics` + `WaterWall` + `UnderwaterLife`)**：
   - **水下焦散与立体侧壁**：贴合海床的高对比度 `AdditiveBlending` 动态焦散、半透明 `WaterWall` 与 `clearcoat` 上下圆角 `BlockRim`；
   - **精雕海底动植物与浮冰**：多分支圆润发光鹿角珊瑚与球簇海葵、随水流摇曳的半透明丝带海草、微张发光珍珠贝壳、成群流线摆尾游动的发光鱼群、带彩虹薄膜（`iridescence`）与呼吸收缩伞盖的透明水母、深水区扇翼滑翔的**发光星光小鳐鱼**，以及海面上随波摇晃的 2 块晶莹小浮冰（附挥手迷你小企鹅）。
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
| `tree` | 3D 大地图仅展示精巧克制的微缩发光水晶圣诞树信标（已探索后底部常亮暖金星环）；抵达后触发镜头俯冲并切入全屏剧场 | `ChristmasTreeScene`（**全屏独立沉浸剧场，完全去除照片环**）：演绎三阶段从无到有生长动画——**Phase 1（0–1.8s）底部发光光束拖尾螺旋冲顶 + 上行竖琴琶音 → Phase 2（1.8–2.5s）顶点绽放璀璨金色五角星 + 叮咚星铃 → Phase 3（2.5–4.8s）周围翡翠金树叶粒子与彩灯丝带层层绽放出现**；支持单指 360° 欣赏、重播生长动画、切换 3 套配色主题与轻触树身涟漪 |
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

## §8 水晶球序幕与「穿球入境」过渡契约

### 8.1 决策与资产许可
- **决定**：正常访问首页时，先展示复刻 `ektogamat/christmas-threejs`（MIT）的 3D 圣诞水晶球序幕，点击后穿越水晶球进入果冻星岛；`?v=<theater>3d` 直达剧场时跳过序幕。
- **原因**：用户明确要求「整体和开源项目一样，细节可稍作修改」；原版 `.splat` 高斯泼溅世界（LumaWorld）体积大且移动端兼容性差，予以剔除，其余资产与技术 1:1 保留。
- **资产清单与许可**（落盘于 `public/globe/`）：

| 文件 | 来源 | 许可 | 用途 |
| :--- | :--- | :--- | :--- |
| `snowglobe-transformed.glb`（653 KB） | Sketchfab 作者 MMKH | CC-BY-4.0（页脚与 README 署名） | 玻璃球体 + 金属底座几何 |
| `epic.jpg`（380 KB） | Blockade Labs（原仓库） | MIT 仓库内资产 | 球内全景世界贴图 |
| `background_hdr.exr`（450 KB） | 原仓库 | MIT | 环境反射光照 |
| `DancingScript-VariableFont_wght.ttf`（130 KB） | Google Fonts | OFL | 球内祝福与圣诞树花体字 |

### 8.2 序幕状态机契约（`src/scenes/prologueStore.ts`）
```ts
type ProloguePhase = 'outside' | 'diving' | 'inside' | 'warping' | 'done';
interface PrologueState {
  phase: ProloguePhase;      // 初始 'outside'
  skipped: boolean;          // ?v=xxx 直达时置 true 且 phase='done'
  beginDive(): void;         // 仅 phase==='outside' && !skipped 时生效
  setPhase(p: ProloguePhase): void;
  skip(): void;              // hubRuntime.paused=false; skipped=true; phase='done'
  finish(): void;            // hubRuntime.paused=false; phase='done'（交棒主岛开场）
}
```
- 阶段时长契约：`diving` 1.8s（gsap `power3.inOut`，相机 `[0,0,5]→[0.1,0.25,0.1]`，FOV `65→95`）→ `inside` 驻留 1.7s（烟花 + 祝福字 + 星门在 45% 后渐亮）→ `warping` 1.25s（相机 z `0.1→-0.82` 三次方加速冲入星门，FOV `95→118`）→ `done`。
- 白纱转场：`warping` 开始后 520ms 暖金白纱升起（0.62s easeIn）；`done` 后 420ms 白纱在主岛 2.0s 高空俯冲开场中褪去（1.15s easeOut）。
- 序幕激活期间 `hubRuntime.paused=true` 且主岛群组 `visible=false`（显存常驻不销毁）；`PrologueOverlay` 的启程按钮与球面轻点均调用 `startGlobalAmbient('christmas')` 借首次交互解锁移动端音频。
- 球外互动：自动缓旋（≈原版 autoRotate 0.8）+ 水平拖拽偏航；拖拽位移 > 12px 不触发 `beginDive`。

### 8.3 移动端降档契约
- `window.innerWidth < 768` 判定移动端：`MeshTransmissionMaterial` `samples 4→2`、`resolution 512→256`；雪花 `2000→1200`；`Environment resolution 512→256`；烟花着色器粒子循环 `64→48`。
- 玻璃穿透瞬间（`diving` 进度 62% 附近）`thickness 0.9→3.3`、`chromaticAberration 0.06→0.56` 高斯脉冲扰动后回落，模拟「涟漪化开」。

## §9 触控回归与闪屏治理契约

### 9.1 手机端剧场返岛拖拽锁死修复
- **根因**：`ChristmasTreeStage3D` 的第二个 `<OrbitControls makeDefault>` 卸载时，three-stdlib `dispose()` 将 `gl.domElement.style.touchAction` 清空，手机浏览器接管滑动并派发 `pointercancel`，主岛 OrbitControls 失效。
- **契约**：
  1. `CameraRig` 在 `paused` 由 `true→false`（返岛）时同步执行 `gl.domElement.style.touchAction='none'` 并 `controls.update()`；
  2. `CameraRig` 捕获阶段 `pointerdown/wheel` 监听的 `useEffect` 依赖数组补齐 `paused`，回撤运镜期间用户首次触摸立即中断回撤并交还控制权；
  3. 全局 CSS `canvas { touch-action: none }` 维持不变，作为第二道防线。

### 9.2 闪屏（偶发整屏白闪）治理
- **根因**：`AdditiveBlending` 雪花/星尘粒子漂移到距相机 < 1.2m 时被透视放大为巨型高亮片，经 Bloom `mipmapBlur` 扩散成整屏白闪；剧场切换时亮粉过渡幕与 `toneMappingExposure` 跳变叠加。
- **契约**：
  1. 各剧场粒子着色器统一加入近相机淡出：`alpha *= smoothstep(0.35, 1.2, -mvPosition.z)`，并钳制单粒子 HDR 亮度上限；
  2. `sceneTransitioning` 过渡幕改为深午夜暗星纱（中心透明、边缘 `rgba(6,8,20,0.9)`），替换原亮粉白渐变；
  3. 剧场舞台的 `toneMappingExposure` 在挂载首帧一次性设置，卸载时还原，禁止逐帧写入。

## §10 圣诞树「Merry Christmas」花体书写契约

- **决定**：在圣诞树剧场 `PHASE3`（4.8–8.2s 粒子瀑布成型）期间，于树身后方浮现 `Merry Christmas` 花体字与副标。
- **空间契约**：文字组位于 `[0, 2.6, -6.5]`（树后 6.5m），`Billboard` 始终面向相机；竖屏 `fontSize 1.05 / maxWidth 8.2`，横屏 `fontSize 1.3 / maxWidth 11`；副标 `✦ 2026 → 2027 · To {recipientName} ✦` 使用 `useProfileNamesStore` 动态字段。
- **动效契约**：5.6–7.4s 通过 troika `Text` 的 `fillOpacity` + 自定义 `clipRect`（从左至右 0→1）模拟星尘挥毫书写，笔锋前缘挂一枚金色光斑 sprite；7.4–8.2s 全字扫过一道香槟金高光（`outlineWidth` 脉冲 + 光斑横扫）；字体复用 `public/globe/DancingScript-VariableFont_wght.ttf`。
- **主题联动**：字色取 `TREE_THEMES[themeId].ribbonGold`，切换主题时 0.6s 阻尼过渡；`scattered`（星海绽放）时文字 `fillOpacity` 淡出至 0.15，回归后恢复。
