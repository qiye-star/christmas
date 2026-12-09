"""SQLAlchemy 2.0 ORM 数据表定义：统一托管星岛探索、心愿灯、邮筒回信与扭蛋图鉴全量数据。"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import BigInteger, Boolean, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class IslandProfileModel(Base):
    """主岛探索进度、核销券、密信解锁、海底漂流瓶与全局静音偏好（单例行 id=1）。"""

    __tablename__ = "island_profile"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    visited_landmarks_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    redeemed_coupon_ids_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    secret_unlocked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    hidden_bottle_found: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    sound_muted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utc_now, onupdate=_utc_now, nullable=False
    )


class WishLanternModel(Base):
    """冰湖祈愿孔明灯表。"""

    __tablename__ = "wish_lanterns"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    author: Mapped[str] = mapped_column(String(64), nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    color: Mapped[str] = mapped_column(String(32), nullable=False)
    seed: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False)


class PostboxReplyModel(Base):
    """极光邮筒给 2027 的回信表。"""

    __tablename__ = "postbox_replies"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    sender_name: Mapped[str] = mapped_column(String(64), default="小满", nullable=False)
    mood_label: Mapped[str] = mapped_column(String(64), default="✨ 悄悄话", nullable=False)
    email_sent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False)


class GachaProgressModel(Base):
    """圣诞星愿扭蛋机收集进度与保底计数（单例行 id=1）。"""

    __tablename__ = "gacha_progress"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    collected_ids_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    pity_counter: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_spins: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    grand_unlocked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utc_now, onupdate=_utc_now, nullable=False
    )


class GachaHistoryModel(Base):
    """每次扭蛋抽卡记录明细表。"""

    __tablename__ = "gacha_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    fortune_id: Mapped[str] = mapped_column(String(80), nullable=False)
    rarity: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[int] = mapped_column(BigInteger, nullable=False)
