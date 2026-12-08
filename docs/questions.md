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
- **状态**: 已解决（2026-12-08）
- **影响范围**:
  - Spec: [2026-12-05-starlight-jelly-island-design.md §7](./specs/2026-12-05-starlight-jelly-island-design.md#7-外部-3d-模型管线与-remotion-视频--ai-视觉素材契约)
  - Plan: [T-15](./plans/2026-12-05-starlight-jelly-island-plan.md)
- **结论**: 已通过腾讯混元生 3D 专业版（Pro 3.0）生成并经 Draco + WebP 512 压缩落盘 5 个核心盲盒手办（`traveler.glb` / `cabin.glb` / `pet.glb` / `gacha.glb` / `postbox.glb`，均 `<= 250KB`）；因混元额度已耗尽，`pine` 改用高精度扇贝瓣状黏土风程序化雕塑雪松替代，`T-15` 阻塞已解除。
