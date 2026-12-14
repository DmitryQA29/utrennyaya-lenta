#!/usr/bin/env python3
"""Проверка pool.json перед коммитом. Ненулевой код выхода - коммитить нельзя."""
import json, re, sys, pathlib
pool = json.loads((pathlib.Path(__file__).resolve().parent.parent / "pool.json").read_text(encoding="utf-8"))["pool"]
errors = []
ids = [p["id"] for p in pool]
if len(ids) != len(set(ids)):
    errors.append("повторяются id")
new = [p for p in pool if p.get("added")]
for p in pool:
    if not p.get("tag") or not p.get("parts"):
        errors.append(p["id"] + ": нет темы или текста")
    for t in p["parts"]:
        if len(t) > 500:
            errors.append("%s: часть длиннее 500 знаков (%d)" % (p["id"], len(t)))
for p in new:
    text = "\n".join(p["parts"])
    for m in re.findall(r"(?i)гештальт|\bэто не \w+|в профиле|мне как|мои\w* клиент\w*", text):
        errors.append("%s: запрещённый оборот «%s»" % (p["id"], m))
    if not 5 <= len(p["parts"]) <= 7:
        errors.append(p["id"] + ": нужно 5-7 частей")
last = [p for p in new if p["added"] == max(x["added"] for x in new)] if new else []
q = sum("?" in p["parts"][0].split(".")[0] for p in last)
if last and q > max(1, len(last) // 5):
    errors.append("слишком много начал с вопроса: %d из %d" % (q, len(last)))
print("\n".join(errors) or "ok: %d постов" % len(pool))
sys.exit(1 if errors else 0)
