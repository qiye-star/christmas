"""QQ 邮箱高定鎏金星夜祝福信纸 HTML + 纯文本邮件模板渲染器。

使用纯嵌套 <table> + 内联样式，确保 QQ 邮箱网页版、移动端 App、Foxmail 及 Apple Mail 完美还原排版。
"""

from __future__ import annotations

import html
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional

from .config import get_settings

BEIJING_TZ = timezone(timedelta(hours=8))


def format_beijing_time(dt: Optional[datetime] = None) -> str:
    now = dt.astimezone(BEIJING_TZ) if dt else datetime.now(BEIJING_TZ)
    return now.strftime("%Y.%m.%d %H:%M")


def _escape_paragraphs(message: str) -> str:
    paragraphs = [p.strip() for p in message.replace("\r\n", "\n").split("\n") if p.strip()]
    if not paragraphs:
        return ""
    blocks = []
    for p in paragraphs:
        safe = html.escape(p)
        blocks.append(
            f'<p style="margin:0 0 14px 0;font-size:15px;line-height:2.05;'
            f'color:#2a231c;letter-spacing:0.03em;word-break:break-word;">{safe}</p>'
        )
    return "".join(blocks)


def render_postbox_reply_email(
    message: str,
    sender_name: Optional[str] = None,
    mood_label: str = "✨ 悄悄话",
    sent_at: Optional[datetime] = None,
    receiver_name: Optional[str] = None,
) -> Dict[str, str]:
    cfg = get_settings()
    default_sender = cfg.recipient_name
    default_receiver = cfg.sender_name
    clean_sender = (sender_name or default_sender).strip()[:32] or default_sender
    clean_receiver = (receiver_name or default_receiver).strip()[:32] or default_receiver
    clean_mood = (mood_label or "✨ 悄悄话").strip()[:32] or "✨ 悄悄话"
    clean_message = message.strip()
    time_text = format_beijing_time(sent_at)

    safe_sender = html.escape(clean_sender)
    safe_receiver = html.escape(clean_receiver)
    safe_mood = html.escape(clean_mood)
    safe_time = html.escape(time_text)
    paragraphs_html = _escape_paragraphs(clean_message)

    subject = f"📮 极光邮筒新回信 · 来自 {clean_sender}（{clean_mood}）"

    plain_text = "\n".join(
        [
            "✦ 午夜微缩星境 · 极光邮筒 ✦",
            "──────────────────────────────",
            f"心情邮戳：{clean_mood}",
            f"投递时间：{time_text}（北京时间）",
            "",
            f"To：{clean_receiver}",
            "",
            clean_message,
            "",
            f"—— {clean_sender} · 投递于午夜微缩星境",
            "──────────────────────────────",
            "2026 → 2027 · Aurora Postbox Express",
        ]
    )

    html_body = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{html.escape(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#070d1f;font-family:'PingFang SC','Hiragino Sans GB','Microsoft YaHei',Georgia,serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#070d1f;background-image:linear-gradient(180deg,#060b1b 0%,#0f1a38 52%,#090f24 100%);padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;border-radius:18px;overflow:hidden;border:1px solid #3c4f7a;background-color:#0c1530;box-shadow:0 20px 60px rgba(0,0,0,0.55);">
          <!-- 顶部极光星穹鎏金页眉 -->
          <tr>
            <td style="padding:26px 28px 22px 28px;background-color:#0e1b3e;background-image:linear-gradient(135deg,#0d1b3f 0%,#1a2c59 48%,#2b1c40 100%);border-bottom:1px solid #c9a76a;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <div style="font-size:11px;letter-spacing:0.26em;color:#f4d48c;text-transform:uppercase;font-weight:bold;">
                      ✦ AURORA POSTBOX EXPRESS · 2026 → 2027
                    </div>
                    <div style="margin-top:8px;font-size:21px;font-weight:bold;color:#fff8eb;letter-spacing:0.06em;">
                      午夜微缩星境 · 收到一封极光回信
                    </div>
                  </td>
                  <td align="right" valign="middle" width="76">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:58px;height:58px;border-radius:50%;background-color:#8f1d32;border:2px solid #e7c582;">
                      <tr>
                        <td align="center" valign="middle" style="font-size:18px;line-height:1;color:#fff2cc;font-weight:bold;">
                          ✦
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 象牙棉纸鎏金内框信笺主体 -->
          <tr>
            <td style="padding:24px 20px 26px 20px;background-color:#0b132b;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#fdf8ee;border-radius:12px;border:1px solid #d9bf8e;">
                <tr>
                  <td style="padding:10px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px dashed #d3b582;border-radius:8px;background-color:#fffdf7;">
                      <tr>
                        <td style="padding:24px 24px 20px 24px;">
                          <!-- 左上角收信人 + 右上角心情邮戳 -->
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px;border-bottom:1px solid #eadbc0;padding-bottom:14px;">
                            <tr>
                              <td align="left" valign="bottom">
                                <div style="font-size:11px;letter-spacing:0.2em;color:#a07c48;text-transform:uppercase;">
                                  STARLIGHT STATIONERY
                                </div>
                                <div style="margin-top:5px;font-size:17px;font-weight:bold;color:#3b2718;">
                                  To：{safe_receiver}
                                </div>
                              </td>
                              <td align="right" valign="bottom">
                                <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:#f8edd8;border:1px solid #d5b47c;font-size:12px;color:#7a4f23;font-weight:bold;">
                                  {safe_mood}
                                </span>
                              </td>
                            </tr>
                          </table>

                          <!-- 信纸正文 -->
                          <div style="min-height:110px;padding:6px 2px 12px 2px;">
                            {paragraphs_html}
                          </div>

                          <!-- 右下角邮戳与落款 -->
                          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;border-top:1px solid #eadbc0;padding-top:16px;">
                            <tr>
                              <td align="left" valign="bottom">
                                <div style="display:inline-block;padding:6px 11px;border:1.5px dashed #b94a59;border-radius:8px;color:#9f3243;font-size:11px;letter-spacing:0.08em;line-height:1.45;">
                                  <strong>2027 星境 · 已投递</strong><br />
                                  <span>{safe_time}</span>
                                </div>
                              </td>
                              <td align="right" valign="bottom">
                                <div style="font-size:11px;letter-spacing:0.16em;color:#9d7b4c;text-transform:uppercase;">
                                  FROM AURORA ISLAND
                                </div>
                                <div style="margin-top:4px;font-size:16px;font-weight:bold;color:#4a2b1a;">
                                  —— {safe_sender}
                                </div>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 底部星境落款 -->
          <tr>
            <td align="center" style="padding:14px 24px 20px 24px;background-color:#090f24;border-top:1px solid #22325c;font-size:11px;line-height:1.7;color:#9fb2d8;letter-spacing:0.06em;">
              这封信穿过午夜果冻海与北极星极光，由「午夜微缩星境 · 极光邮筒」自动投递。<br />
              愿 2027 的每一次重逢，都像今晚一样闪闪发光 ✦
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""

    return {
        "subject": subject,
        "text": plain_text,
        "html": html_body,
    }
