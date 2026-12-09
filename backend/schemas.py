"""极光邮筒 FastAPI Pydantic 请求与响应数据模型。"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field


class ReplyEmailRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1200, description="回信正文内容")
    senderName: str = Field(default="小满", max_length=32, description="落款署名")
    moodLabel: str = Field(default="✨ 悄悄话", max_length=32, description="心情邮戳标签")


class ReplyEmailResponse(BaseModel):
    ok: bool
    sent: bool
    configured: bool
    reason: Optional[str] = None
    messageId: Optional[str] = None
    missing: Optional[List[str]] = None
    error: Optional[str] = None


class MailStatusResponse(BaseModel):
    ok: bool = True
    configured: bool
    host: str
    port: int
    recipientMasked: Optional[str] = None
    missing: List[str] = Field(default_factory=list)


class HealthResponse(BaseModel):
    ok: bool = True
    service: str = "starlight-postbox-fastapi"
    mailConfigured: bool
