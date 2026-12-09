"""午夜微缩星境 FastAPI Pydantic 请求与响应数据模型（含 SQLite 全量状态契约）。"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field


class ReplyEmailRequest(BaseModel):
    replyId: Optional[str] = Field(default=None, max_length=80, description="关联回信 ID（用于同步更新 SQLite）")
    message: str = Field(..., min_length=1, max_length=1200, description="回信正文内容")
    senderName: Optional[str] = Field(default=None, max_length=32, description="落款署名（留空默认取 RECIPIENT_NAME）")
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
    service: str = "starlight-island-fastapi-sqlite"
    database: str = "sqlite+sqlalchemy"
    mailConfigured: bool
    counts: dict = Field(default_factory=dict)


# ---------- SQLite 全量持久化状态契约 ----------


class WishLanternDTO(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    author: str = Field(..., min_length=1, max_length=64)
    text: str = Field(..., min_length=1, max_length=500)
    color: str = Field(..., min_length=1, max_length=32)
    createdAt: int
    seed: int = 1


class PostboxReplyDTO(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    text: str = Field(..., min_length=1, max_length=1200)
    senderName: Optional[str] = Field(default=None, max_length=64)
    moodLabel: Optional[str] = Field(default="✨ 悄悄话", max_length=64)
    emailSent: bool = False
    createdAt: int


class IslandProfileDTO(BaseModel):
    visitedLandmarks: List[str] = Field(default_factory=list)
    redeemedCouponIds: List[str] = Field(default_factory=list)
    secretUnlocked: bool = False
    hiddenBottleFound: bool = False
    soundMuted: bool = False


class IslandProfilePatchRequest(BaseModel):
    visitedLandmarks: Optional[List[str]] = None
    redeemedCouponIds: Optional[List[str]] = None
    secretUnlocked: Optional[bool] = None
    hiddenBottleFound: Optional[bool] = None
    soundMuted: Optional[bool] = None


class GachaProgressDTO(BaseModel):
    collectedIds: List[str] = Field(default_factory=list)
    pityCounter: int = 0
    totalSpins: int = 0
    grandUnlocked: bool = False


class GachaSpinRecordRequest(BaseModel):
    fortuneId: str = Field(..., min_length=1, max_length=80)
    rarity: str = Field(..., min_length=1, max_length=16)
    title: str = Field(..., min_length=1, max_length=120)
    collectedIds: List[str] = Field(default_factory=list)
    pityCounter: int = 0
    totalSpins: int = 1
    grandUnlocked: bool = False
    createdAt: int


class ProfileNamesDTO(BaseModel):
    recipientName: str
    senderName: str


class BootstrapStateResponse(BaseModel):
    ok: bool = True
    profileNames: ProfileNamesDTO
    island: IslandProfileDTO
    wishes: List[WishLanternDTO] = Field(default_factory=list)
    postboxReplies: List[PostboxReplyDTO] = Field(default_factory=list)
    gacha: GachaProgressDTO
