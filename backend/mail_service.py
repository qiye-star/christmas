"""QQ 邮箱 SMTP (SSL/465) 邮件发送服务（Python 标准库 smtplib，零额外依赖）。"""

from __future__ import annotations

import smtplib
import ssl
import time
from email.header import Header
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr, formatdate, make_msgid
from typing import Dict, Optional

from .config import MailSettings, get_settings
from .email_template import render_postbox_reply_email

RATE_LIMIT_SECONDS = 8.0
_last_sent_by_ip: Dict[str, float] = {}


def mask_email(addr: str) -> Optional[str]:
    if not addr or "@" not in addr:
        return None
    name, domain = addr.split("@", 1)
    if len(name) <= 2:
        masked = f"{name[0]}***"
    else:
        masked = f"{name[:2]}***{name[-1]}"
    return f"{masked}@{domain}"


def get_mail_status(settings: Optional[MailSettings] = None) -> Dict[str, object]:
    cfg = settings or get_settings()
    return {
        "ok": True,
        "configured": cfg.configured,
        "host": cfg.smtp_host,
        "port": cfg.smtp_port,
        "recipientMasked": mask_email(cfg.mail_to) if cfg.configured else None,
        "missing": cfg.missing_fields,
    }


def _send_via_smtp_sync(
    cfg: MailSettings,
    subject: str,
    plain_text: str,
    html_body: str,
) -> str:
    msg = MIMEMultipart("alternative")
    msg["Subject"] = str(Header(subject, "utf-8"))
    msg["From"] = formataddr((str(Header(cfg.mail_from_name, "utf-8")), cfg.smtp_user))
    msg["To"] = cfg.mail_to
    msg["Date"] = formatdate(localtime=True)
    msg_id = make_msgid(domain="starlight-island.local")
    msg["Message-ID"] = msg_id

    msg.attach(MIMEText(plain_text, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    context = ssl.create_default_context()
    if cfg.smtp_port == 465:
        with smtplib.SMTP_SSL(cfg.smtp_host, cfg.smtp_port, timeout=15, context=context) as server:
            server.login(cfg.smtp_user, cfg.smtp_pass)
            server.sendmail(cfg.smtp_user, [cfg.mail_to], msg.as_string())
    else:
        with smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=15) as server:
            server.ehlo()
            server.starttls(context=context)
            server.ehlo()
            server.login(cfg.smtp_user, cfg.smtp_pass)
            server.sendmail(cfg.smtp_user, [cfg.mail_to], msg.as_string())

    return msg_id


def send_postbox_reply_email_sync(
    message: str,
    sender_name: Optional[str] = None,
    mood_label: str = "✨ 悄悄话",
    client_ip: str = "local",
    bypass_rate_limit: bool = False,
) -> Dict[str, object]:
    cfg = get_settings()
    resolved_sender = (sender_name or cfg.recipient_name).strip()[:32] or cfg.recipient_name

    if not cfg.configured:
        return {
            "ok": True,
            "sent": False,
            "configured": False,
            "reason": "QQ 邮箱 SMTP 尚未在 .env 中配置，回信已安全封存在本地邮筒。",
            "missing": cfg.missing_fields,
        }

    now = time.monotonic()
    if not bypass_rate_limit:
        last_ts = _last_sent_by_ip.get(client_ip, 0.0)
        if now - last_ts < RATE_LIMIT_SECONDS:
            wait_sec = max(1, int(RATE_LIMIT_SECONDS - (now - last_ts)) + 1)
            return {
                "ok": False,
                "sent": False,
                "configured": True,
                "reason": f"信使正在穿越极光，请 {wait_sec} 秒后再投递下一封回信。",
            }

    rendered = render_postbox_reply_email(
        message=message,
        sender_name=resolved_sender,
        mood_label=mood_label,
        receiver_name=cfg.sender_name,
    )

    try:
        message_id = _send_via_smtp_sync(
            cfg=cfg,
            subject=rendered["subject"],
            plain_text=rendered["text"],
            html_body=rendered["html"],
        )
        _last_sent_by_ip[client_ip] = time.monotonic()
        return {
            "ok": True,
            "sent": True,
            "configured": True,
            "messageId": message_id,
            "reason": "已通过 QQ 邮箱 SMTP 投递鎏金星夜祝福信纸。",
        }
    except smtplib.SMTPAuthenticationError:
        return {
            "ok": False,
            "sent": False,
            "configured": True,
            "reason": "QQ 邮箱授权码认证失败，请检查 .env 中的 SMTP_USER 与 16 位 SMTP_PASS 授权码。",
            "error": "SMTPAuthenticationError",
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "ok": False,
            "sent": False,
            "configured": True,
            "reason": "QQ 邮箱 SMTP 投递失败，回信已安全保存在本地邮筒。",
            "error": str(exc),
        }
