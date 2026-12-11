#!/usr/bin/env python3
"""Утренняя рассылка: бот присылает Диме посты на сегодня и кнопку «Открыть ленту».
Секреты берутся из переменных окружения: BOT_TOKEN, CHAT_ID, APP_URL (никогда не хранить в коде)."""
import json, os, urllib.request, pathlib

token, chat, app = os.environ["BOT_TOKEN"], os.environ["CHAT_ID"], os.environ["APP_URL"]
data = json.loads((pathlib.Path(__file__).parent.parent / "posts.json").read_text(encoding="utf-8"))
lines = ["<b>Доброе утро, Дима.</b> План на сегодня:\n"]
for p in data["posts"]:
    hook = p["hooks"][0].replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    lines.append(f"<b>{p['t']}</b>  {p['tag']}\n{hook}\n")
lines.append("Открой ленту, поправь и запусти день.")
body = {"chat_id": chat, "text": "\n".join(lines), "parse_mode": "HTML",
        "reply_markup": {"inline_keyboard": [[{"text": "Открыть ленту", "web_app": {"url": app}}]]}}
req = urllib.request.Request(f"https://api.telegram.org/bot{token}/sendMessage",
                             data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
print(urllib.request.urlopen(req, timeout=30).status)
