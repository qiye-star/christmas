"""午夜微缩星境 · FastAPI + SQLAlchemy (SQLite) 全量数据与 QQ 邮箱后端服务。

启动方式：
  npm run server
  或 py -3.12 -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
"""

from __future__ import annotations

import json
import time
from typing import List

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from .config import get_settings
from .database import get_db, init_db
from .mail_service import get_mail_status, send_postbox_reply_email_sync
from .models import (
    GachaHistoryModel,
    GachaProgressModel,
    IslandProfileModel,
    PostboxReplyModel,
    WishLanternModel,
)
from .schemas import (
    BootstrapStateResponse,
    GachaProgressDTO,
    GachaSpinRecordRequest,
    HealthResponse,
    IslandProfileDTO,
    IslandProfilePatchRequest,
    MailStatusResponse,
    PostboxReplyDTO,
    ProfileNamesDTO,
    ReplyEmailRequest,
    ReplyEmailResponse,
    WishLanternDTO,
)

settings = get_settings()
init_db()

app = FastAPI(
    title="午夜微缩星境 · FastAPI + SQLite (SQLAlchemy) 后端",
    description="统一托管星岛探索、冰湖心愿灯、邮筒回信、扭蛋图鉴 SQLite 数据及 QQ 邮箱 SMTP 投递。",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _loads_str_list(raw: str) -> List[str]:
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(item) for item in parsed]
    except Exception:  # noqa: BLE001
        pass
    return []


def _get_or_create_island_profile(db: Session) -> IslandProfileModel:
    profile = db.get(IslandProfileModel, 1)
    if profile is None:
        profile = IslandProfileModel(id=1)
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


def _get_or_create_gacha_progress(db: Session) -> GachaProgressModel:
    progress = db.get(GachaProgressModel, 1)
    if progress is None:
        progress = GachaProgressModel(id=1)
        db.add(progress)
        db.commit()
        db.refresh(progress)
    return progress


@app.get("/api/health", response_model=HealthResponse, tags=["System"])
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    cfg = get_settings()
    wish_count = db.scalar(select(func.count()).select_from(WishLanternModel)) or 0
    reply_count = db.scalar(select(func.count()).select_from(PostboxReplyModel)) or 0
    gacha_spins = db.scalar(select(func.count()).select_from(GachaHistoryModel)) or 0
    return HealthResponse(
        ok=True,
        service="starlight-island-fastapi-sqlite",
        database="sqlite+sqlalchemy",
        mailConfigured=cfg.configured,
        counts={
            "wishes": int(wish_count),
            "postboxReplies": int(reply_count),
            "gachaHistory": int(gacha_spins),
        },
    )


# ------------------------------------------------------------------ #
# 全量 SQLite 状态读写接口                                              #
# ------------------------------------------------------------------ #


@app.get("/api/state/bootstrap", response_model=BootstrapStateResponse, tags=["State"])
def get_bootstrap_state(db: Session = Depends(get_db)) -> BootstrapStateResponse:
    profile = _get_or_create_island_profile(db)
    gacha = _get_or_create_gacha_progress(db)

    wishes_rows = db.scalars(
        select(WishLanternModel).order_by(WishLanternModel.created_at.asc())
    ).all()
    reply_rows = db.scalars(
        select(PostboxReplyModel).order_by(PostboxReplyModel.created_at.desc()).limit(50)
    ).all()

    cfg = get_settings()
    return BootstrapStateResponse(
        ok=True,
        profileNames=ProfileNamesDTO(
            recipientName=cfg.recipient_name,
            senderName=cfg.sender_name,
        ),
        island=IslandProfileDTO(
            visitedLandmarks=_loads_str_list(profile.visited_landmarks_json),
            redeemedCouponIds=_loads_str_list(profile.redeemed_coupon_ids_json),
            secretUnlocked=profile.secret_unlocked,
            hiddenBottleFound=profile.hidden_bottle_found,
            soundMuted=profile.sound_muted,
        ),
        wishes=[
            WishLanternDTO(
                id=row.id,
                author=row.author,
                text=row.text,
                color=row.color,
                createdAt=row.created_at,
                seed=row.seed,
            )
            for row in wishes_rows
        ],
        postboxReplies=[
            PostboxReplyDTO(
                id=row.id,
                text=row.text,
                senderName=row.sender_name,
                moodLabel=row.mood_label,
                emailSent=row.email_sent,
                createdAt=row.created_at,
            )
            for row in reply_rows
        ],
        gacha=GachaProgressDTO(
            collectedIds=_loads_str_list(gacha.collected_ids_json),
            pityCounter=gacha.pity_counter,
            totalSpins=gacha.total_spins,
            grandUnlocked=gacha.grand_unlocked,
        ),
    )


@app.patch("/api/state/island", response_model=IslandProfileDTO, tags=["State"])
def patch_island_profile(
    payload: IslandProfilePatchRequest,
    db: Session = Depends(get_db),
) -> IslandProfileDTO:
    profile = _get_or_create_island_profile(db)
    if payload.visitedLandmarks is not None:
        unique_visited = list(dict.fromkeys(payload.visitedLandmarks))
        profile.visited_landmarks_json = json.dumps(unique_visited, ensure_ascii=False)
    if payload.redeemedCouponIds is not None:
        unique_coupons = list(dict.fromkeys(payload.redeemedCouponIds))
        profile.redeemed_coupon_ids_json = json.dumps(unique_coupons, ensure_ascii=False)
    if payload.secretUnlocked is not None:
        profile.secret_unlocked = payload.secretUnlocked
    if payload.hiddenBottleFound is not None:
        profile.hidden_bottle_found = payload.hiddenBottleFound
    if payload.soundMuted is not None:
        profile.sound_muted = payload.soundMuted

    db.add(profile)
    db.commit()
    db.refresh(profile)

    return IslandProfileDTO(
        visitedLandmarks=_loads_str_list(profile.visited_landmarks_json),
        redeemedCouponIds=_loads_str_list(profile.redeemed_coupon_ids_json),
        secretUnlocked=profile.secret_unlocked,
        hiddenBottleFound=profile.hidden_bottle_found,
        soundMuted=profile.sound_muted,
    )


@app.post("/api/state/wishes", response_model=WishLanternDTO, tags=["State"])
def upsert_wish_lantern(
    payload: WishLanternDTO,
    db: Session = Depends(get_db),
) -> WishLanternDTO:
    existing = db.get(WishLanternModel, payload.id)
    if existing is None:
        row = WishLanternModel(
            id=payload.id,
            author=payload.author,
            text=payload.text,
            color=payload.color,
            seed=payload.seed,
            created_at=payload.createdAt,
        )
        db.add(row)
    else:
        existing.author = payload.author
        existing.text = payload.text
        existing.color = payload.color
        existing.seed = payload.seed
        existing.created_at = payload.createdAt
        db.add(existing)
    db.commit()
    return payload


@app.delete("/api/state/wishes/{wish_id}", tags=["State"])
def delete_wish_lantern(wish_id: str, db: Session = Depends(get_db)) -> dict:
    db.execute(delete(WishLanternModel).where(WishLanternModel.id == wish_id))
    db.commit()
    return {"ok": True, "deletedId": wish_id}


@app.post("/api/state/replies", response_model=PostboxReplyDTO, tags=["State"])
def upsert_postbox_reply(
    payload: PostboxReplyDTO,
    db: Session = Depends(get_db),
) -> PostboxReplyDTO:
    cfg = get_settings()
    resolved_sender = (payload.senderName or cfg.recipient_name).strip() or cfg.recipient_name
    existing = db.get(PostboxReplyModel, payload.id)
    if existing is None:
        row = PostboxReplyModel(
            id=payload.id,
            text=payload.text,
            sender_name=resolved_sender,
            mood_label=(payload.moodLabel or "✨ 悄悄话").strip() or "✨ 悄悄话",
            email_sent=payload.emailSent,
            created_at=payload.createdAt,
        )
        db.add(row)
    else:
        existing.text = payload.text
        existing.sender_name = resolved_sender
        existing.mood_label = (payload.moodLabel or "✨ 悄悄话").strip() or "✨ 悄悄话"
        existing.email_sent = payload.emailSent
        db.add(existing)
    db.commit()
    return payload


@app.post("/api/state/gacha/spin", response_model=GachaProgressDTO, tags=["Gacha"])
def record_gacha_spin(
    payload: GachaSpinRecordRequest,
    db: Session = Depends(get_db),
) -> GachaProgressDTO:
    progress = _get_or_create_gacha_progress(db)
    unique_collected = list(dict.fromkeys(payload.collectedIds))
    progress.collected_ids_json = json.dumps(unique_collected, ensure_ascii=False)
    progress.pity_counter = max(0, payload.pityCounter)
    progress.total_spins = max(progress.total_spins + 1, payload.totalSpins)
    progress.grand_unlocked = progress.grand_unlocked or payload.grandUnlocked
    db.add(progress)

    history = GachaHistoryModel(
        fortune_id=payload.fortuneId,
        rarity=payload.rarity,
        title=payload.title,
        created_at=payload.createdAt,
    )
    db.add(history)
    db.commit()
    db.refresh(progress)

    return GachaProgressDTO(
        collectedIds=_loads_str_list(progress.collected_ids_json),
        pityCounter=progress.pity_counter,
        totalSpins=progress.total_spins,
        grandUnlocked=progress.grand_unlocked,
    )


@app.post("/api/state/reset", tags=["State"])
def reset_all_state(db: Session = Depends(get_db)) -> dict:
    db.execute(delete(WishLanternModel))
    db.execute(delete(PostboxReplyModel))
    db.execute(delete(GachaHistoryModel))
    profile = _get_or_create_island_profile(db)
    profile.visited_landmarks_json = "[]"
    profile.redeemed_coupon_ids_json = "[]"
    profile.secret_unlocked = False
    profile.hidden_bottle_found = False
    profile.sound_muted = False
    gacha = _get_or_create_gacha_progress(db)
    gacha.collected_ids_json = "[]"
    gacha.pity_counter = 0
    gacha.total_spins = 0
    gacha.grand_unlocked = False
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ #
# QQ 邮箱 SMTP 极光回信接口                                             #
# ------------------------------------------------------------------ #


@app.get("/api/postbox/mail-status", response_model=MailStatusResponse, tags=["Postbox"])
async def postbox_mail_status() -> MailStatusResponse:
    status_data = get_mail_status()
    return MailStatusResponse(**status_data)


@app.post("/api/postbox/reply-email", response_model=ReplyEmailResponse, tags=["Postbox"])
async def postbox_send_reply_email(
    payload: ReplyEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> ReplyEmailResponse:
    forwarded_for = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    client_ip = forwarded_for or (request.client.host if request.client else "local")

    cfg = get_settings()
    resolved_sender = (payload.senderName or cfg.recipient_name).strip() or cfg.recipient_name
    result = await run_in_threadpool(
        send_postbox_reply_email_sync,
        payload.message,
        resolved_sender,
        payload.moodLabel,
        client_ip,
    )

    # 同步将回信落库至 SQLite（或更新既有回信的 email_sent 状态）
    reply_id = payload.replyId or f"reply_{int(time.time() * 1000)}"
    existing = db.get(PostboxReplyModel, reply_id)
    if existing is None:
        db.add(
            PostboxReplyModel(
                id=reply_id,
                text=payload.message.strip(),
                sender_name=resolved_sender,
                mood_label=payload.moodLabel.strip() or "✨ 悄悄话",
                email_sent=bool(result.get("sent")),
                created_at=int(time.time() * 1000),
            )
        )
    else:
        existing.email_sent = bool(result.get("sent")) or existing.email_sent
        db.add(existing)
    db.commit()

    return ReplyEmailResponse(**result)


if __name__ == "__main__":
    import uvicorn

    cfg = get_settings()
    uvicorn.run("backend.main:app", host=cfg.api_host, port=cfg.api_port, reload=False)
