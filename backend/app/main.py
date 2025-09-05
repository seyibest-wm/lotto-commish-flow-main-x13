# app/main.py
from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from datetime import date, datetime
import os, psycopg

from .db import get_conn
from .ghana_map import GHANA_GAME_BY_WEEKDAY
from .scraper import fetch_ghana_for_date
from .storage import upsert_rows

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_URL = os.getenv("SCRAPE_BASE_URL", "https://agenttool.premierlottong.com/agenttools")
INTERNAL_KEY = os.getenv("INTERNAL_KEY", "dev-internal-key")  # set in .env for cron protection

@app.get("/health")
def health():
    return {"ok": True, "ts": datetime.utcnow().isoformat()}

@app.get("/net-sales")
def net_sales_for_day(d: date, user_id: str):
    # TEMP: open read API for frontend test; later enforce JWT user_id
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute("""
            select sub_agent_id, net_sales
            from daily_net_sales
            where user_id = %s and sale_date = %s
            order by sub_agent_id
        """, (user_id, d))
        return [{"sub_agent_id": sa, "net_sales": float(ns)} for sa, ns in cur.fetchall()]

# ----------- On-demand refresh for ONE user & ONE date (quick to test) -----------
class RefreshOnceBody(BaseModel):
    user_id: str
    username: str
    password: str
    date: date

@app.post("/refresh-once")
def refresh_once(body: RefreshOnceBody):
    # 1) Pick Ghana game for that weekday
    wd = body.date.weekday()  # Mon=0..Sun=6
    if wd not in GHANA_GAME_BY_WEEKDAY:
        raise HTTPException(400, f"Weekday {wd} not mapped to a Ghana game.")

    game = GHANA_GAME_BY_WEEKDAY[wd]  # { id, name }

    # 2) Scrape
    result = fetch_ghana_for_date(
        base_url=BASE_URL,
        game_id=game["id"],
        when=body.date,
        username=body.username,
        password=body.password
    )
    rows = result["rows"]

    # 3) Upsert
    with get_conn() as conn:
        upsert_rows(conn, body.user_id, body.date, game["id"], game["name"], rows)

    return {"ok": True, "date": str(body.date), "game": game, "rows": len(rows)}

# ----------- Nightly hook (secure with header) -----------
class RefreshTodayBody(BaseModel):
    user_id: str
    username: str
    password: str

@app.post("/internal/refresh-today")
def internal_refresh_today(body: RefreshTodayBody, x_internal_key: str = Header(None)):
    if x_internal_key != INTERNAL_KEY:
        raise HTTPException(401, "Unauthorized")

    today = date.today()
    wd = today.weekday()
    if wd not in GHANA_GAME_BY_WEEKDAY:
        raise HTTPException(400, f"Weekday {wd} not mapped.")

    game = GHANA_GAME_BY_WEEKDAY[wd]
    result = fetch_ghana_for_date(
        base_url=BASE_URL,
        game_id=game["id"],
        when=today,
        username=body.username,
        password=body.password
    )
    rows = result["rows"]
    with get_conn() as conn:
        upsert_rows(conn, body.user_id, today, game["id"], game["name"], rows)

    return {"ok": True, "date": str(today), "game": game, "rows": len(rows)}

