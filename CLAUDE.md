# CLAUDE.md — 项目开发与文档协作指南

本项目是一个面向**手机与平板触屏优先**的「圣诞 + 跨年」专属互动 3D 网站（送给好朋友，基调温暖治愈、有趣无暧昧压力）。

## 核心文档入口（强制先读）
开始任何任务前，必须先阅读以下文档并严格遵守其中规范：
1. `docs/AGENTS.md` — 文档目录维护规则（每完成任务须同步更新 `docs/plans/` 勾选与 `docs/plans/README.md` 统计，中文回复与文档）
2. `docs/specs/2026-12-05-starlight-jelly-island-design.md` — 正式实现设计规范（含 §1–§7 字段级契约、果冻海 `seaSim` 物理波动方程、FBM 极光、六角雪晶、`.glb` `ModelSlot` 与 Remotion 视频契约）
3. `docs/plans/2026-12-05-starlight-jelly-island-plan.md` — 当前可执行任务清单

## 不可妥协的工程与视觉标准
1. **原版物理果冻海 + 精致大气渲染**：
   - 必须 1:1 复刻 `nano-sun99/island-jelly` 的 `160×160` 实时 2D 浅水波动方程（`seaSim` + `uHeight` DataTexture），支持指针拖曳搅动真实反弹水波，配合连续海床深度透明、动态焦散、水柱侧壁与 `clearcoat` 玻璃亮边；
   - 极光必须使用域扭曲 FBM 流动光幕 + 弯月银河，禁止粗糙正弦条纹；雪花必须使用 4 种离屏 Canvas 生成的高清六角冰晶旋转贴图，禁止单调白点；
   - 保持上/中/下三层立体魔盒结构、PMREM 环境反射与 `2048×2048` 软阴影。
2. **`.glb` 手办管线 + 程序化降级 + Remotion 短片**：
   - 核心主角与地标通过 `ModelSlot`（`src/config/modelManifest.ts`）加载 `public/models/*.glb`（Draco 压缩，自动按包围盒归一化高度与挂阴影），缺失或失败时静默降级至精雕程序化模型；
   - 在独立 `video/` 目录下使用 Remotion 复用 `giftConfig.ts` 数据渲染 `public/videos/memories-2026.mp4` 与 `public/videos/finale-2027.mp4`，视频缺失时自动降级为动效幻灯片。
3. **活体交互与三层寻宝**：
   - 主角配发光雪精灵跟班、3s 待机动作/呼气与点击吐槽气泡；支持戳树落雪、戳烟囱冒爱心烟圈、搅海惊鱼；
   - 中层海底藏有发光漂流瓶彩蛋、下层晶洞星核可切换全岛气象爆发；集齐 7+1 解锁可导出纪念明信片。
4. **单文件配置与移动端兜底**：
   - 个性化内容全部收口于 `src/config/giftConfig.ts`；
   - `Canvas` 限制 `dpr={[1, 2]}`，内置 Web Audio 八音盒合成器兜底（首次手势解锁），提供 WebGL 异常降级卡片视图与无陀螺仪摇一摇按钮兜底。

## 执行节奏
优先按任务清单推进 **第一阶段精修（`T-12` ~ `T-14`）**，验收通过后再推进 **第二阶段（`T-07`, `T-08`, `T-16`, `T-09`, `T-10`）**；每完成任务在验收通过后同提交勾选清单并同步更新 `docs/plans/README.md`。
