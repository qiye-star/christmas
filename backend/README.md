# 极光邮筒 FastAPI 后端 (`backend/`)

前后端目录完全分离：
- **前端**：`src/`（React + Three.js + Vite，默认端口 `5173`，已通过 `vite.config.ts` 将 `/api/*` 自动代理到 FastAPI `8000` 端口）
- **后端**：`backend/`（Python FastAPI + 标准库 `smtplib` SSL/465，零额外 SMTP 依赖）

## 1. 配置 QQ 邮箱 SMTP

1. 登录 QQ 邮箱网页版 → **设置** → **账号** → **POP3/IMAP/SMTP/Exchange/CardDAV/CalDAV服务** → 开启 **POP3/SMTP 服务**，生成 **16 位授权码**（不是 QQ 登录密码）。
2. 在项目根目录复制 `.env.example` 为 `.env`（`.env` 已被 `.gitignore` 忽略，绝不会提交到仓库）：

```env
SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_USER=你的QQ邮箱@qq.com
SMTP_PASS=你的16位SMTP授权码
MAIL_TO=接收回信的QQ邮箱@qq.com
MAIL_FROM_NAME=午夜微缩星境 · 极光邮筒
API_PORT=8000
```

## 2. 启动与测试

```bash
# 安装依赖（若本地未安装 fastapi / uvicorn）
py -3.12 -m pip install -r backend/requirements.txt

# 启动 FastAPI 后端（支持 Swagger 文档：http://127.0.0.1:8000/docs）
npm run server
# 或直接运行：py -3.12 -m uvicorn backend.main:app --reload --port 8000

# 一键命令行发一封真实测试邮件验证模板效果
npm run test:mail
```

## 3. 接口一览

- `GET /api/health`：健康检查与 SMTP 配置状态
- `GET /api/postbox/mail-status`：查询 QQ 邮箱配置是否就绪（返回脱敏收件人）
- `POST /api/postbox/reply-email`：发送鎏金星夜祝福信纸 HTML 邮件（未配置 `.env` 时自动安全降级，不阻塞前端 3D 投递动画与本地保存）
