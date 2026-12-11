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

## 第一阶段精修（Look-Dev v3/v4）：丝滑涌浪溅射果冻海、手办资产、精雕雪松与海底生态

- [x] T-12 1:1 移植 `island-jelly` 160×160 实时波动方程果冻海、FBM 极光光幕与六角冰晶雪花 · [2026-12-05-starlight-jelly-island-design.md §2](../specs/2026-12-05-starlight-jelly-island-design.md#2-视觉系统与果冻海群岛契约) · 3h
  验收：手指/鼠标在果冻海面拖曳可掀起真实物理反射波纹并惊散海底鱼群；极光呈现柔和域扭曲 FBM 褶皱并附弯月银河；雪花为 4 种高清六角冰晶旋转贴图；零 Shader 报错且 `tsc/build` 通过。
- [x] T-13 建立 `ModelSlot` `.glb` 手办模型管线与自动归一化降级底座 · [2026-12-05-starlight-jelly-island-design.md §7](../specs/2026-12-05-starlight-jelly-island-design.md#7-外部-3d-模型管线与-remotion-视频--ai-视觉素材契约) · 2h
  验收：创建 `src/config/modelManifest.ts` 与 `ModelSlot`（含本地 `/draco/` 加载、包围盒高度归一化、阴影挂接与失败静默降级），运行 `npm test` 验证缺失/损坏模型优雅回退且无未捕获异常。
- [x] T-14 升级灵动主角（雪精灵跟班/待机动作/吐槽气泡）、全岛微互动与三层隐藏寻宝彩蛋 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 3h
  验收：首次入场播放 2s 魔盒俯冲运镜；主角带发光雪精灵跟班且静止 3s 触发待机哈气、点击弹吐槽气泡；戳松树落雪、戳烟囱冒爱心烟圈、海底可点漂流瓶、晶洞星核可切极光爆发/流星雨。
- [x] T-15 完成 5 个混元 Pro 手办朝向调优及无额度精雕雪松替换 · [2026-12-05-starlight-jelly-island-design.md §7](../specs/2026-12-05-starlight-jelly-island-design.md#7-外部-3d-模型管线与-remotion-视频--ai-视觉素材契约) · 2h
  验收：5 个混元 Pro `.glb` 压缩手办（单文件 `<= 250KB`）朝向正面、贴地无穿帮；雪松全面替换为精致扇贝瓣状黏土风雕塑雪松，与盲盒手办画风统一。
- [x] T-17 终极优化果冻海波纹、拍岸浪花水溅、宝石级通透色阶与精雕海底动植物 · [2026-12-05-starlight-jelly-island-design.md §2](../specs/2026-12-05-starlight-jelly-island-design.md#2-视觉系统与果冻海群岛契约) · 4h
  验收：水面 140×140 丝滑高斯涟漪无锯齿、具 3 组 Gerstner 涌浪与拍岸白沫及抛物线溅射水珠、宝石级浅清深蓝透明色阶；海底可见分枝鹿角珊瑚、丝带海草、发光珍珠贝、流线摆尾鱼群、彩虹呼吸水母、星光小鳐鱼及海面浮冰小企鹅，点击水面带轻柔水滴音效。

## 第二阶段：3D 导航切全屏剧场、Remotion 短片与完整交付

- [x] T-07 构建 3D 导航休眠切全屏框架与「光束螺旋生长」纯净代码圣诞树剧场 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 3h
  验收：3D 大地图仅保留精致微缩水晶圣诞树；小人抵达圣诞树后丝滑切入全屏独立剧场（后台 3D Canvas 自动休眠 `frameloop="demand"`），完整演绎“底部光束螺旋冲顶 → 绽放金色五角星 → 树叶粒子层层生长（无照片）”配竖琴/星铃音效，支持重播、3 套配色切换与无损返回星岛。
- [x] T-08 实现其余六大全屏独立剧场交互、烟花引擎与高空星光小火车 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 4h
  验收：大地图补齐高空星光小火车；木屋、扭蛋、冰湖孔明灯、萌宠兑换券、火漆拆信邮筒、跨年倒计时点屏烟花（含 `HAPPY 2027` 粒子字）均支持全屏沉浸体验与无损返回。
- [ ] T-16 搭建 `video/` Remotion 短片工程并渲染 2026 回忆与 2027 跨年专属短片及 AI 视觉素材 · [2026-12-05-starlight-jelly-island-design.md §7](../specs/2026-12-05-starlight-jelly-island-design.md#7-外部-3d-模型管线与-remotion-视频--ai-视觉素材契约) · 3h
  验收：执行 Remotion 渲染脚本成功产出 H.264 竖屏 `public/videos/memories-2026.mp4` 与 `public/videos/finale-2027.mp4` 并接入木屋放映机与跨年终章。
- [ ] T-09 实现全局 Web Audio 八音盒与环境音效系统及海报/7+1 纪念明信片导出 · [2026-12-05-starlight-jelly-island-design.md §4](../specs/2026-12-05-starlight-jelly-island-design.md#4-7-大地标-3d-表现与交互契约) · 3h
  验收：音频跨 3D 大地图与全屏剧场平滑衔接（海浪/八音盒/壁炉/烟花声）；扭蛋运势海报与集齐 7+1 登岛纪念明信片均可一键导出 PNG。
- [ ] T-10 实现移动端兼容兜底、WebGL 降级与全量构建测试 · [2026-12-05-starlight-jelly-island-design.md §6](../specs/2026-12-05-starlight-jelly-island-design.md#6-移动端兼容性能预算与降级策略) · 2h
  验收：`npx tsc --noEmit`、`npm test`、`npm run build` 全绿；在 `390×844` 与 `768×1024` 视口实测全链路零 Console 报错且模拟 `webglcontextlost` 时降级入口可用。
- [!] T-11 注入真实个人素材并完成上线前终验（阻塞于 [Q-001](../questions.md#q-001)） · [2026-12-05-starlight-jelly-island-design.md §5](../specs/2026-12-05-starlight-jelly-island-design.md#5-单文件个性化配置与状态存储契约) · 1h
  验收：用户确认或替换 `src/config/giftConfig.ts` 中的昵称、喜好标签、合照、语音与密信暗号并重渲染 Remotion 短片后，移动端完整走查一遍确认无误。

## 第三阶段：水晶球序幕、触控回归修复与压轴祝词（2026-12-11）

- [ ] T-18 下载 CC-BY/MIT 水晶球资产并实现序幕状态机与球外赏球 · [2026-12-05-starlight-jelly-island-design.md §8](../specs/2026-12-05-starlight-jelly-island-design.md#8-水晶球序幕与穿球入境过渡契约) · 2h
  验收：`public/globe/` 含 4 项资产且页脚可见 MMKH (CC-BY) 与 Anderson Mancini (MIT) 署名；首页出现原版水晶球（玻璃折射虹彩 + 球内雪景 + 自动缓旋），`?v=gacha3d` 直达时不出现序幕；`npx tsc --noEmit` 零报错。
- [ ] T-19 实现「穿球入境」三段式过渡并无缝交棒主岛开场 · [2026-12-05-starlight-jelly-island-design.md §8](../specs/2026-12-05-starlight-jelly-island-design.md#8-水晶球序幕与穿球入境过渡契约) · 2h
  验收：点击水晶球依次演绎 1.8s 破玻璃俯冲（FOV 65→95）→ 1.7s 球内烟花与花体祝福 → 1.25s 星门穿越暖金白纱 → 主岛 2.0s 高空俯冲，全程零 Console 报错、无黑屏/白屏断帧；首次点击同时解锁移动端 BGM。
- [ ] T-20 修复手机端剧场返岛拖拽锁死与偶发整屏白闪 · [2026-12-05-starlight-jelly-island-design.md §9](../specs/2026-12-05-starlight-jelly-island-design.md#9-触控回归与闪屏治理契约) · 2h
  验收：`390×844` 实机进圣诞树剧场后点「返回果冻星岛」，立即可单指拖拽旋转主岛（连续 3 次往返均通过）；粒子近相机淡出生效，剧场切换幕为深色星纱，连续切换 10 次无整屏白闪。
- [ ] T-21 圣诞树粒子瀑布阶段树后星尘挥毫书写 Merry Christmas · [2026-12-05-starlight-jelly-island-design.md §10](../specs/2026-12-05-starlight-jelly-island-design.md#10-圣诞树merry-christmas花体书写契约) · 2h
  验收：圣诞树剧场 5.6–7.4s 树后可见花体字从左至右书写显影并带金色笔锋光斑，7.4s 后扫金定格且副标含动态收件人字段；切换 3 套主题字色跟随，星海绽放时淡出；`npm run build` 通过。
