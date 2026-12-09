"""环境变量与 QQ 邮箱 SMTP 配置加载器（零第三方依赖，支持 Python 3.8+）。"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = Path(__file__).resolve().parent


def _parse_env_file(path: Path) -> Dict[str, str]:
    values: Dict[str, str] = {}
    if not path.is_file():
        return values
    try:
        content = path.read_text(encoding="utf-8")
    except OSError:
        return values

    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1]
        if key:
            values[key] = val
    return values


def load_env_files() -> None:
    """按优先级加载项目根目录及 backend/ 下的 .env / .env.local（不覆盖已注入的环境变量）。"""
    merged: Dict[str, str] = {}
    for candidate in (
        PROJECT_ROOT / ".env",
        PROJECT_ROOT / ".env.local",
        BACKEND_DIR / ".env",
        BACKEND_DIR / ".env.local",
    ):
        merged.update(_parse_env_file(candidate))

    for key, val in merged.items():
        if key not in os.environ or not os.environ[key].strip():
            os.environ[key] = val


@dataclass(frozen=True)
class MailSettings:
    recipient_name: str
    sender_name: str
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_pass: str
    mail_to: str
    mail_from_name: str
    api_host: str
    api_port: int
    cors_origins: List[str]

    @property
    def configured(self) -> bool:
        return bool(self.smtp_user and self.smtp_pass and self.mail_to)

    @property
    def missing_fields(self) -> List[str]:
        missing: List[str] = []
        if not self.smtp_user:
            missing.append("SMTP_USER")
        if not self.smtp_pass:
            missing.append("SMTP_PASS")
        if not self.mail_to:
            missing.append("MAIL_TO")
        return missing


def get_settings() -> MailSettings:
    load_env_files()

    recipient_name = (os.environ.get("RECIPIENT_NAME") or "星境旅人").strip()[:32] or "星境旅人"
    sender_name = (os.environ.get("SENDER_NAME") or "星境守灯人").strip()[:32] or "星境守灯人"

    smtp_host = (os.environ.get("SMTP_HOST") or "smtp.qq.com").strip()
    try:
        smtp_port = int((os.environ.get("SMTP_PORT") or "465").strip())
    except ValueError:
        smtp_port = 465

    smtp_user = (os.environ.get("SMTP_USER") or "").strip()
    smtp_pass = (os.environ.get("SMTP_PASS") or "").strip()
    mail_to = (os.environ.get("MAIL_TO") or smtp_user).strip()
    mail_from_name = (os.environ.get("MAIL_FROM_NAME") or "午夜微缩星境 · 极光邮筒").strip()

    api_host = (os.environ.get("API_HOST") or "0.0.0.0").strip()
    try:
        api_port = int((os.environ.get("API_PORT") or "8000").strip())
    except ValueError:
        api_port = 8000

    raw_origins = (
        os.environ.get("CORS_ORIGINS")
        or "http://localhost:5173,http://127.0.0.1:5173,https://a.sunliang.cyou,http://a.sunliang.cyou"
    )
    cors_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

    return MailSettings(
        recipient_name=recipient_name,
        sender_name=sender_name,
        smtp_host=smtp_host,
        smtp_port=smtp_port,
        smtp_user=smtp_user,
        smtp_pass=smtp_pass,
        mail_to=mail_to,
        mail_from_name=mail_from_name,
        api_host=api_host,
        api_port=api_port,
        cors_origins=cors_origins,
    )
