# 未决问题台账（questions.md）

本文件记录尚待用户确认的事项；用户答复后须同步更新对应 `spec` 并解除 `plans/` 中任务的 `[!]` 阻塞状态。

## Q-001：最终赠礼前的真实个人化素材确认
- **状态**: 待确认（不影响前序阶段开发与演示版运行，仅阻塞上线前终验任务）
- **影响范围**:
  - Spec: [2026-12-05-starlight-jelly-island-design.md §5](./specs/2026-12-05-starlight-jelly-island-design.md#5-单文件个性化配置与状态存储契约)
  - Plan: [T-11](./plans/2026-12-05-starlight-jelly-island-plan.md)
- **问题描述**: 网站上线交付给收礼人前，需要确认 `src/config/giftConfig.ts` 中以下真实内容（开发期间统一使用内置高质量中文示例数据运行，并据此渲染演示版 Remotion 短片）：
  1. 她的昵称与专属欢迎语；
  2. 萌宠类型（`'cat'` 或 `'shiba'`）与专属饮品/喜好标签；
  3. 拍立得合照图片、聊天金句或语音祝福文件（如有）；
  4. 时光邮筒里《2027 零点密信》的暗号问题与标准答案列表。

## Q-002：AI 3D 精雕 `.glb` 手办模型资产包来源与导入
- **状态**: 待确认（不阻塞 `T-12`～`T-14`、`T-07`～`T-10`、`T-16` 开发，仅阻塞 `T-15` 替换真实 `.glb` 模型）
- **影响范围**:
  - Spec: [2026-12-05-starlight-jelly-island-design.md §7](./specs/2026-12-05-starlight-jelly-island-design.md#7-外部-3d-模型管线与-remotion-视频--ai-视觉素材契约)
  - Plan: [T-15](./plans/2026-12-05-starlight-jelly-island-plan.md)
- **问题描述**: `ModelSlot` 已支持 `public/models/` 下 6 个手办级 `.glb` 槽位（`traveler.glb`、`cabin.glb`、`pet.glb`、`gacha.glb`、`postbox.glb`、`pine.glb`）。请确认以下哪种方式提供 `.glb`：
  1. **由你在混元 3D / Tripo3D / Meshy 生成后放入 `public/models/`**（推荐统一提示词关键词：`盲盒潮玩黏土手办风格，圆润Q版，暖冬柔和PBR材质，干净无底板，低面数游戏优化，正面站立`）：
     - `traveler.glb`：穿酒红毛绒斗篷、戴白色绒球毛线帽、系米色围巾、右手提暖黄小灯笼的可爱冬日小女孩盲盒手办；
     - `cabin.glb`：屋顶覆盖厚厚圆润积雪、原木墙面、透出暖橘色十字格子窗、带小烟囱与木门廊的童话微缩木屋；
     - `pet.glb`：圆滚滚毛茸茸的布偶猫（或柴犬）抱着一杯粉色珍珠奶茶的可爱黏土摆件；
     - `gacha.glb`：透明水晶圆顶里装满马卡龙色扭蛋球的奶油红金复古迷你扭蛋机；
     - `postbox.glb`：顶部积雪、带金色皇冠花纹与信件插槽的英伦复古红色小邮筒；
  2. **或授权直接由代理从免费 CC0 开源资产库（如 Poly Pizza / Kenney / Quaternius）挑选兼容风格的 `.glb` 自动导入装配**。
