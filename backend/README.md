# 午夜微缩星境 · FastAPI + SQLAlchemy (SQLite) 后端 (`backend/`)

前后端严格分目录：
- **前端**：`src/`（React + Three.js + Vite，默认端口 `5173`，通过 `vite.config.ts` 将 `/api/*` 自动代理到 FastAPI `8000` 端口）
- **后端**：`backend/`（Python FastAPI + **SQLAlchemy 2.0 ORM + SQLite** + 标准库 `smtplib` QQ 邮箱 SSL/465）

## 1. SQLite 数据库表结构 (`backend/data/starlight_island.db`)

由 [models.py](file:///e:/workspace/跨年圣诞/backend/models.py) 自动建表维护：
1. `island_profile`：主岛已探索地标、已核销兑换券、零点密信解锁、海底漂流瓶发现与全局静音状态；
2. `wish_lanterns`：冰湖祈愿孔明灯列表；
3. `postbox_replies`：极光邮筒给 2027 的回信（含落款、心情邮戳与 QQ 邮箱投递状态）；
4. `gacha_progress`：圣诞星愿扭蛋机图鉴收集进度、SSR 保底计数与 10/10 隐藏签解锁态；
5. `gacha_history`：每一次扭蛋抽卡记录明细。

可通过 `.env` 中的 `DATABASE_URL` 自定义数据库路径（默认 `sqlite:///backend/data/starlight_island.db`）。

## 2. 启动与测试

```bash
# 安装后端依赖
py -3.12 -m pip install -r backend/requirements.txt

# 启动 FastAPI 后端（Swagger 文档：http://127.0.0.1:8000/docs）
npm run server

# 一键命令行测试 QQ 邮箱 SMTP 鎏金信纸模板
npm run test:mail
```

## 3. 核心接口

- `GET /api/health`：服务健康检查、数据库引擎与各表实时计数
- `GET /api/state/bootstrap`：应用启动一次性拉取全量 SQLite 持久化状态
- `PATCH /api/state/island`：增量更新主岛探索进度、核销券、密信解锁与声音偏好
- `POST /api/state/wishes` / `DELETE /api/state/wishes/{wish_id}`：冰湖心愿灯增删
- `POST /api/state/replies`：极光邮筒回信落库
- `POST /api/state/gacha/spin`：记录一次扭蛋抽卡并更新图鉴进度
- `GET /api/postbox/mail-status` & `POST /api/postbox/reply-email`：QQ 邮箱 SMTP 状态查询与鎏金信纸发送
