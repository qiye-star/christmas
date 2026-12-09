"""SQLAlchemy 2.0 + SQLite 数据库引擎与会话管理。"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import BACKEND_DIR, load_env_files

load_env_files()

DATA_DIR = BACKEND_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_DB_PATH = DATA_DIR / "starlight_island.db"
DATABASE_URL = (os.environ.get("DATABASE_URL") or f"sqlite:///{DEFAULT_DB_PATH.as_posix()}").strip()

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    future=True,
)

SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """初始化全部 SQLite 数据表（幂等安全）。"""
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
