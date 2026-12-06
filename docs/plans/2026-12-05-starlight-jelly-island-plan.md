# 任务清单：果冻海圣诞跨年微缩群岛

本清单为 [2026-12-05-starlight-jelly-island-design.md](../specs/2026-12-05-starlight-jelly-island-design.md) 的执行索引。状态符号：`[ ]` 未开始、`[x]` 已完成、`[!]` 阻塞（须关联 `docs/questions.md` 中的 `Q-nnn`）。

## 第一阶段：工程底座与 Look-Dev 3D 视觉舞台

- [x] T-01 初始化工程骨架、R3F 依赖与移动端视口 · [2026-12-05-starlight-jelly-island-design.md §1](../specs/2026-12-05-starlight-jelly-island-design.md#1-架构决策与技术栈选型) · 2h
  验收：运行 `npx tsc --noEmit` 与 `npm run build` 零报错，确认 `index.html` 已配置 `viewport-fit=cover` 与安全区样式。
- [x] T-02 实现单文件配置中心与 Zustand 持久化状态 · [2026-12-05-starlight-jelly-island-design.md §5](../specs/2026-12-05-starlight-jelly-island-design.md#5-单文件个性化配置与状态存储契约) · 2h
  验收：运行 `npm test` 验证 `giftConfig` 结构完整、密信暗号/跨年解锁规则、愿望与兑换券 `localStorage` 读写及错误码契约全部通过。
- [x] T-03 实现三层群岛路径图 BFS 寻路与阻断算法 · [2026-12-05-starlight-jelly-island-design.md §3](../specs/2026-12-05-starlight-jelly-island-design.md#3-路径图寻路与运镜契约) · 2h
  验收：运行 `npm test` 验证 9 节点连通性、阶梯插值轨迹生成，以及 `bridgeRotated=false` 时访问 `observatory` 正确返回 `blockedByBridge: true`。
- [ ] T-04 复刻果冻海立体水盒、海底焦散与双模式极光天空 · [2026-12-05-starlight-jelly-island-design.md §2](../specs/2026-12-05-starlight-jelly-island-design.md#2-视觉系统与果冻海群岛契约) · 3h
  验收：浏览器预览可见真透明水深渐变的圆角方形果冻水盒、立体水柱侧壁、玻璃亮边、海底动态焦散、游动光鱼与圣诞/跨年色彩切换，无 Shader 编译错误。
- [ ] T-05 构建三层立体群岛、精雕建筑松树与底部悬浮晶洞 · [2026-12-05-starlight-jelly-island-design.md §2](../specs/2026-12-05-starlight-jelly-island-design.md#2-视觉系统与果冻海群岛契约) · 4h
  验收：具备“地表雪岛—海中生态—底部晶洞与冰岩分层切面”三层完整结构；开启 PMREM 环境反射与软阴影，松树与木屋/石阶具备多层细节且无粗糙棱角；`tsc` 与 `build` 通过。
- [ ] T-06 优化小旅人寻路与多层自由运镜及视角快捷切换 · [2026-12-05-starlight-jelly-island-design.md §3](../specs/2026-12-05-starlight-jelly-island-design.md#3-路径图寻路与运镜契约) · 2h
  验收：手机端可顺畅拖拽至侧面透视海底或下探底部晶洞；顶部提供全景/海底/晶洞视角层快捷切换；点击地标小人沿台阶走位并触发特写运镜。

## 第二阶段：7 大地标、交互彩蛋与验收交付

- [ ] T-07 实现螺旋粒子圣诞树、磁力交互与 3D 照片星环 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 3h
  验收：树体粒子数在预算内且支持长按树顶星星触发“星云散落—重聚”特效；小人靠近时产生粒子闪烁响应，3D 拍立得星环稳定公转。
- [ ] T-08 实现其余六大地标 3D 景观、烟花引擎与环绕星光列车 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 4h
  验收：木屋烟圈与彩灯、玻璃扭蛋机、萌宠奶茶角、冰湖孔明灯、红金邮筒、顶层倒计时拱门与点屏 3D 烟花（含 `HAPPY 2027` 爆裂）均在场景可见并可触发。
- [ ] T-09 实现 Web Audio 八音盒合成器与七大惊喜弹窗及海报导出 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 4h
  验收：点击音频浮标可听到内置八音盒旋律且 `audioLevel` 驱动树体律动；7 个地标弹窗均可正常交互、扭蛋可导出 PNG 海报、愿望与核销状态刷新不丢失。
- [ ] T-10 实现移动端兼容兜底、WebGL 降级与全量构建测试 · [2026-12-05-starlight-jelly-island-design.md §6](../specs/2026-12-05-starlight-jelly-island-design.md#6-移动端兼容性能预算与降级策略) · 2h
  验收：`npx tsc --noEmit`、`npm test`、`npm run build` 全绿；在 `390×844` 与 `768×1024` 视口实测无 Console 报错且模拟 `webglcontextlost` 时降级入口可用。
- [!] T-11 注入真实个人素材并完成上线前终验（阻塞于 [Q-001](../questions.md#q-001)） · [2026-12-05-starlight-jelly-island-design.md §5](../specs/2026-12-05-starlight-jelly-island-design.md#5-单文件个性化配置与状态存储契约) · 1h
  验收：用户确认或替换 `src/config/giftConfig.ts` 中的昵称、喜好标签、合照、语音与密信暗号后，移动端完整走查一遍确认无误。
