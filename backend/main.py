"""午夜微缩星境 · 极光邮筒 FastAPI 后端服务。

启动方式：
  py -3.12 -m uvicorn backend.main:app --reload --port 8000
  或
  python -m uvicorn backend.main:app --reload --port 8000
"""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

from .config import get_settings
from .mail_service import get_mail_status, send_postbox_reply_email_sync
from .schemas import HealthResponse, MailStatusResponse, ReplyEmailRequest, ReplyEmailResponse

settings = get_settings()

app = FastAPI(
    title="午夜微缩星境 · 极光邮筒 API",
    description="为 3D 极光邮筒回信提供 QQ 邮箱 SMTP (SSL/465) 鎏金星夜信纸投递服务。",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=HealthResponse, tags=["System"])
async def health_check() -> HealthResponse:
    cfg = get_settings()
    return HealthResponse(ok=True, service="starlight-postbox-fastapi", mailConfigured=cfg.configured)


@app.get("/api/postbox/mail-status", response_model=MailStatusResponse, tags=["Postbox"])
async def postbox_mail_status() -> MailStatusResponse:
    status_data = get_mail_status()
    return MailStatusResponse(**status_data)


@app.post("/api/postbox/reply-email", response_model=ReplyEmailResponse, tags=["Postbox"])
async def postbox_send_reply_email(payload: ReplyEmailRequest, request: Request) -> ReplyEmailResponse:
    forwarded_for = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    client_ip = forwarded_for or (request.client.host if request.client else "local")

    result = await run_in_threadpool(
        send_postbox_reply_email_sync,
        payload.message,
        payload.senderName,
        payload.moodLabel,
        client_ip,
    )
    return ReplyEmailResponse(**result)


if __name__ == "__main__":
    import uvicorn

    cfg = get_settings()
    uvicorn.run("backend.main:app", host=cfg.api_host, port=cfg.api_port, reload=False)
