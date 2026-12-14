#!/usr/bin/env python3
"""Утренняя рассылка: бот присылает Диме напоминание и кнопку «Открыть ленту».
Секреты берутся из переменных окружения: BOT_TOKEN, CHAT_ID, APP_URL (никогда не хранить в коде)."""
import json, os, urllib.request

token, chat, app = os.environ["BOT_TOKEN"], os.environ["CHAT_ID"], os.environ["APP_URL"]
lines = ["<b>Доброе утро, Дима.</b> Посты на сегодня ждут в ленте."]
body = {"chat_id": chat, "text": "\n".join(lines), "parse_mode": "HTML",
        "reply_markup": {"inline_keyboard": [[{"text": "Открыть ленту", "web_app": {"url": app}}]]}}
req = urllib.request.Request(f"https://api.telegram.org/bot{token}/sendMessage",
                             data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
print(urllib.request.urlopen(req, timeout=30).status)
