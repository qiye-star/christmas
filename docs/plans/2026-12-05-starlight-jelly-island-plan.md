# 任务清单：果冻海圣诞跨年微缩群岛

本清单为 [2026-12-05-starlight-jelly-island-design.md](../specs/2026-12-05-starlight-jelly-island-design.md) 的执行索引。状态符号：`[ ]` 未开始、`[x]` 已完成、`[!]` 阻塞（须关联 `docs/questions.md` 中的 `Q-nnn`）。

## 第一阶段：工程底座与 Look-Dev 3D 视觉舞台

- [x] T-01 初始化工程骨架、R3F 依赖与移动端视口 · [2026-12-05-starlight-jelly-island-design.md §1](../specs/2026-12-05-starlight-jelly-island-design.md#1-架构决策与技术栈选型) · 2h
  验收：运行 `npx tsc --noEmit` 与 `npm run build` 零报错，确认 `index.html` 已配置 `viewport-fit=cover` 与安全区样式。
- [x] T-02 实现单文件配置中心与 Zustand 持久化状态 · [2026-12-05-starlight-jelly-island-design.md §5](../specs/2026-12-05-starlight-jelly-island-design.md#5-单文件个性化配置与状态存储契约) · 2h
  验收：运行 `npm test` 验证 `giftConfig` 结构完整、密信暗号/跨年解锁规则、愿望与兑换券 `localStorage` 读写及错误码契约全部通过。
- [x] T-03 实现三层群岛路径图 BFS 寻路与阻断算法 · [2026-12-05-starlight-jelly-island-design.md §3](../specs/2026-12-05-starlight-jelly-island-design.md#3-路径图寻路与运镜契约) · 2h
  验收：运行 `npm test` 验证 9 节点连通性、阶梯插值轨迹生成，以及 `bridgeRotated=false` 时访问 `observatory` 正确返回 `blockedByBridge: true`。
- [x] T-04 复刻果冻海立体水盒、海底焦散与双模式极光天空 · [2026-12-05-starlight-jelly-island-design.md §2](../specs/2026-12-05-starlight-jelly-island-design.md#2-视觉系统与果冻海群岛契约) · 3h
  验收：浏览器预览可见真透明水深渐变的圆角方形果冻水盒、立体水柱侧壁、玻璃亮边、海底动态焦散、游动光鱼与圣诞/跨年色彩切换，无 Shader 编译错误。
- [x] T-05 构建三层立体群岛、精雕建筑松树与底部悬浮晶洞 · [2026-12-05-starlight-jelly-island-design.md §2](../specs/2026-12-05-starlight-jelly-island-design.md#2-视觉系统与果冻海群岛契约) · 4h
  验收：具备“地表雪岛—海中生态—底部晶洞与冰岩分层切面”三层完整结构；开启 PMREM 环境反射与软阴影，松树与木屋/石阶具备多层细节且无粗糙棱角；`tsc` 与 `build` 通过。
- [x] T-06 优化小旅人寻路与多层自由运镜及视角快捷切换 · [2026-12-05-starlight-jelly-island-design.md §3](../specs/2026-12-05-starlight-jelly-island-design.md#3-路径图寻路与运镜契约) · 2h
  验收：手机端可顺畅拖拽至侧面透视海底或下探底部晶洞；顶部提供全景/海底/晶洞视角层快捷切换；点击地标小人沿台阶走位并触发特写运镜。

## 第一阶段精修（Look-Dev v3）：原版物理果冻海、极光雪晶、`.glb` 资产管线与活体彩蛋

- [ ] T-12 1:1 移植 `island-jelly` 160×160 实时波动方程果冻海、FBM 极光光幕与六角冰晶雪花 · [2026-12-05-starlight-jelly-island-design.md §2](../specs/2026-12-05-starlight-jelly-island-design.md#2-视觉系统与果冻海群岛契约) · 3h
  验收：手指/鼠标在果冻海面拖曳可掀起真实物理反射波纹并惊散海底鱼群；极光呈现柔和域扭曲 FBM 褶皱并附弯月银河；雪花为 4 种高清六角冰晶旋转贴图；零 Shader 报错且 `tsc/build` 通过。
- [ ] T-13 建立 `ModelSlot` `.glb` 手办模型管线与自动归一化降级底座 · [2026-12-05-starlight-jelly-island-design.md §7](../specs/2026-12-05-starlight-jelly-island-design.md#7-外部-3d-模型管线与-remotion-视频--ai-视觉素材契约) · 2h
  验收：创建 `src/config/modelManifest.ts` 与 `ModelSlot`（含 Draco 加载、包围盒高度归一化、阴影挂接与失败静默降级），运行 `npm test` 验证缺失/损坏模型优雅回退且无未捕获异常。
- [ ] T-14 升级灵动主角（雪精灵跟班/待机动作/吐槽气泡）、全岛微互动与三层隐藏寻宝彩蛋 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 3h
  验收：首次入场播放 2s 魔盒俯冲运镜；主角带发光雪精灵跟班且静止 3s 触发待机哈气、点击弹吐槽气泡；戳松树落雪、戳烟囱冒爱心烟圈、海底可点漂流瓶、晶洞星核可切极光爆发/流星雨。
- [!] T-15 接入 AI 3D 精雕 `.glb` 手办资产包（阻塞于 [Q-002](../questions.md#q-002)） · [2026-12-05-starlight-jelly-island-design.md §7](../specs/2026-12-05-starlight-jelly-island-design.md#7-外部-3d-模型管线与-remotion-视频--ai-视觉素材契约) · 2h
  验收：`public/models/` 放入主角/木屋/萌宠/扭蛋机/邮筒/松树压缩 `.glb`（单文件 `<= 800KB`）后，在手机视口下全部正常渲染、贴地对齐且帧率稳定。

## 第二阶段：7 大地标、Remotion 短片、完整交互弹窗与交付

- [ ] T-07 实现螺旋粒子圣诞树、磁力交互与 3D 照片星环 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 3h
  验收：树体粒子数在预算内且支持长按树顶星星触发“星云散落—重聚”特效；小人靠近时产生粒子闪烁响应，3D 拍立得星环稳定公转。
- [ ] T-08 实现其余六大地标 3D 景观、烟花引擎与环绕星光列车 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 4h
  验收：木屋烟圈与彩灯、玻璃扭蛋机、萌宠奶茶角、冰湖孔明灯与小纸船、红金邮筒、顶层倒计时拱门、高空星光小火车与点屏 3D 烟花（含 `HAPPY 2027` 爆裂）均可见可触发。
- [ ] T-16 搭建 `video/` Remotion 短片工程并渲染 2026 回忆与 2027 跨年专属短片及 AI 视觉素材 · [2026-12-05-starlight-jelly-island-design.md §7](../specs/2026-12-05-starlight-jelly-island-design.md#7-外部-3d-模型管线与-remotion-视频--ai-视觉素材契约) · 3h
  验收：执行 Remotion 渲染脚本成功产出 H.264 竖屏 `public/videos/memories-2026.mp4` 与 `public/videos/finale-2027.mp4`；可选调用图片生成模型产出 `public/assets/` 拍立得与明信片插画底图（服务不可用时以高清程序化 Canvas 底图兜底）。
- [ ] T-09 实现 Web Audio 八音盒合成器、七大惊喜弹窗（含 Remotion 放映机）与明信片/海报导出 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 4h
  验收：点击音频浮标播放内置八音盒并驱动树体律动；7 个地标弹窗与木屋/跨年 Remotion 短片正常播放（缺失自动降级幻灯片）；扭蛋海报与 7+1 集章纪念明信片均可导出 PNG，愿望与核销状态持久化。
- [ ] T-10 实现移动端兼容兜底、WebGL 降级与全量构建测试 · [2026-12-05-starlight-jelly-island-design.md §6](../specs/2026-12-05-starlight-jelly-island-design.md#6-移动端兼容性能预算与降级策略) · 2h
  验收：`npx tsc --noEmit`、`npm test`、`npm run build` 全绿；在 `390×844` 与 `768×1024` 视口实测无 Console 报错且模拟 `webglcontextlost` 时降级入口可用。
- [!] T-11 注入真实个人素材并完成上线前终验（阻塞于 [Q-001](../questions.md#q-001)） · [2026-12-05-starlight-jelly-island-design.md §5](../specs/2026-12-05-starlight-jelly-island-design.md#5-单文件个性化配置与状态存储契约) · 1h
  验收：用户确认或替换 `src/config/giftConfig.ts` 中的昵称、喜好标签、合照、语音与密信暗号并重渲染 Remotion 短片后，移动端完整走查一遍确认无误。
