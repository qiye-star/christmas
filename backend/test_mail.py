"""命令行一键测试 QQ 邮箱 SMTP 鎏金星夜回信模板（FastAPI 后端复用同一发送逻辑）。"""

from __future__ import annotations

import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.config import get_settings
from backend.mail_service import get_mail_status, send_postbox_reply_email_sync


def main() -> int:
    cfg = get_settings()
    status = get_mail_status()
    print("[极光邮筒 FastAPI 邮件自检] 当前配置状态:", json.dumps(status, ensure_ascii=False))

    if not status["configured"]:
        print(
            "\n尚未配置 QQ 邮箱 SMTP！请先复制 .env.example 为 .env 并填入：\n"
            "  SMTP_USER=你的QQ邮箱@qq.com\n"
            "  SMTP_PASS=QQ邮箱16位SMTP授权码\n"
            "  MAIL_TO=接收回信的QQ邮箱@qq.com\n"
        )
        return 1

    result = send_postbox_reply_email_sync(
        message=(
            "这是一封来自「午夜微缩星境 · 极光邮筒 (FastAPI)」的测试回信。\n"
            "当你看到这封带着烫金边框与红蜡徽章的星夜信纸时，说明 QQ 邮箱 SMTP 已彻底连通！\n"
            "2027 一起去吃火锅吧 ✦"
        ),
        sender_name=f"{cfg.recipient_name}（测试信使）",
        mood_label="🎆 跨年许愿",
        client_ip="cli-test",
        bypass_rate_limit=True,
    )
    print("[极光邮筒 FastAPI 邮件自检] 发送结果:", json.dumps(result, ensure_ascii=False))
    return 0 if result.get("sent") else 1


if __name__ == "__main__":
    raise SystemExit(main())
