"""
UMaT Thesis Checker — backend

Backed by Postgres (designed for Neon: https://neon.tech). Locally, set
DATABASE_URL to the same Neon connection string you'll use in production —
Neon is a cloud database, so there's no separate "local" database needed.

Run locally with: python app.py
Run in production with: gunicorn app:app   (see README.md)
"""
import os
import secrets
import hmac
import hashlib
from datetime import datetime, timezone

import requests
import psycopg2
import psycopg2.extras
from flask import Flask, request, jsonify
from flask_cors import CORS

# ---------------------------------------------------------------------------
# Config — change these before you deploy for real students
# ---------------------------------------------------------------------------
ADMIN_PASSPHRASE = os.environ.get("ADMIN_PASSPHRASE", "change-me-before-launch")
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")  # get one at console.anthropic.com
DATABASE_URL = os.environ.get("DATABASE_URL", "")  # your Neon connection string

# Paystack — get these from your Paystack dashboard (see README.md)
PAYSTACK_SECRET_KEY = os.environ.get("PAYSTACK_SECRET_KEY", "")
FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:5173")

# One-time payment: pay once, get one auto-generated code, good for a fixed
# number of full-document reviews. No recurring billing, no Paystack Plan
# needed — just a plain transaction, which is also faster for the student
# than the extra authorization steps Paystack's subscription flow requires.
PAYSTACK_AMOUNT_PESEWAS = int(os.environ.get("PAYSTACK_AMOUNT_PESEWAS", "1500"))  # 1500 = GHS 15.00
REVIEWS_PER_CODE = int(os.environ.get("REVIEWS_PER_CODE", "2"))

GUIDE_NOTES = (
    "UMaT requires the Harvard citation system throughout: in-text as (Surname, Year), "
    "with 'et al.' for more than three authors, and a single alphabetically-ordered "
    "References list at the end (a separate Bibliography is explicitly NOT permitted). "
    "Abstracts must be no more than 250 words (project report/MSc/MPhil) or 500 words "
    "(PhD). Headers and footers are not allowed except the page number in the footer. "
    "Body text should be 1.5 or double spaced, justified, not right-justified, with no "
    "paragraph indentation. Recommended fonts are Times New Roman, CG Times, Arial, "
    "Tahoma or Courier, 12pt body text. Figures and tables are numbered by chapter "
    "(e.g. Table 2.1, Figure 3.2). Writing should favour the active voice, avoid jargon "
    "and empty phrases, avoid sentences over ~25 words and paragraphs over ~100 words, "
    "and use British English spelling consistently."
)

app = Flask(__name__)
CORS(app)  # allow the deployed frontend (different origin) to call this API


# ---------------------------------------------------------------------------
# Database helpers (Postgres via psycopg2)
# ---------------------------------------------------------------------------
def get_db():
    if not DATABASE_URL:
        raise RuntimeError(
            "DATABASE_URL is not set. Set it to your Neon connection string "
            "(both locally and on Render) — see README.md."
        )
    conn = psycopg2.connect(DATABASE_URL, cursor_factory=psycopg2.extras.RealDictCursor)
    return conn


def execute(conn, sql, params=()):
    """Runs a query and returns the cursor, so callers can chain
    .fetchone() / .fetchall() the same way sqlite3's conn.execute() worked."""
    cur = conn.cursor()
    cur.execute(sql.replace("?", "%s"), params)
    return cur


def ensure_column(conn, table, column, coltype):
    """Adds a column to an existing table if it's missing — protects against
    a database created by an earlier version of this app that predates a
    newer column, without needing to wipe any data."""
    cur = execute(
        conn,
        "SELECT column_name FROM information_schema.columns WHERE table_name = ? AND column_name = ?",
        (table, column),
    )
    if not cur.fetchone():
        execute(conn, f"ALTER TABLE {table} ADD COLUMN {column} {coltype}")


def init_db():
    conn = get_db()
    execute(conn, """
        CREATE TABLE IF NOT EXISTS codes (
            code TEXT PRIMARY KEY,
            status TEXT NOT NULL DEFAULT 'available',
            used_by TEXT,
            used_at TEXT
        )
    """)
    execute(conn, """
        CREATE TABLE IF NOT EXISTS students (
            student_id TEXT PRIMARY KEY,
            unlocked INTEGER NOT NULL DEFAULT 0,
            unlocked_at TEXT
        )
    """)
    execute(conn, """
        CREATE TABLE IF NOT EXISTS subscriptions (
            student_id TEXT PRIMARY KEY,
            email TEXT,
            plan_type TEXT,
            status TEXT NOT NULL DEFAULT 'pending',
            last_reference TEXT,
            updated_at TEXT
        )
    """)
    execute(conn, """
        CREATE TABLE IF NOT EXISTS review_usage (
            student_id TEXT PRIMARY KEY,
            count INTEGER NOT NULL DEFAULT 0
        )
    """)
    execute(conn, """
        CREATE TABLE IF NOT EXISTS feedback (
            id SERIAL PRIMARY KEY,
            name TEXT,
            email TEXT,
            message TEXT NOT NULL,
            created_at TEXT
        )
    """)
    ensure_column(conn, "subscriptions", "plan_type", "TEXT")
    conn.commit()
    conn.close()


def reset_review_usage(conn, student_id):
    """Called whenever a student's payment succeeds — a fresh billing period
    means a fresh allowance of full-document reviews."""
    execute(
        conn,
        "INSERT INTO review_usage (student_id, count) VALUES (?, 0) "
        "ON CONFLICT(student_id) DO UPDATE SET count = 0",
        (student_id,),
    )


def issue_code_for_payment(conn, student_id):
    """Generates a fresh single-use code, marks it used by this student
    immediately, unlocks them, and resets their review allowance — all in
    one go, right when a payment succeeds. Returns the code so it can be
    shown to the student (e.g. so they can also use it on another device)."""
    code = secrets.token_hex(4).upper()
    now = datetime.now(timezone.utc).isoformat()
    execute(
        conn,
        "INSERT INTO codes (code, status, used_by, used_at) VALUES (?, 'used', ?, ?)",
        (code, student_id, now),
    )
    execute(
        conn,
        """
        INSERT INTO students (student_id, unlocked, unlocked_at) VALUES (?, 1, ?)
        ON CONFLICT(student_id) DO UPDATE SET unlocked = 1, unlocked_at = excluded.unlocked_at
        """,
        (student_id, now),
    )
    reset_review_usage(conn, student_id)
    return code


def get_review_limit(conn, student_id):
    return REVIEWS_PER_CODE


def require_admin(payload):
    return payload.get("passphrase") == ADMIN_PASSPHRASE


# ---------------------------------------------------------------------------
# Student-facing endpoints
# ---------------------------------------------------------------------------
@app.route("/api/status", methods=["GET"])
def status():
    """Is this student (identified by an id the frontend keeps in
    localStorage) currently premium-unlocked?"""
    student_id = request.args.get("student_id", "")
    if not student_id:
        return jsonify({"unlocked": False})
    conn = get_db()
    row = execute(conn, "SELECT unlocked FROM students WHERE student_id = ?", (student_id,)).fetchone()
    conn.close()
    return jsonify({"unlocked": bool(row and row["unlocked"])})


@app.route("/api/reviews/remaining", methods=["GET"])
def reviews_remaining():
    """How many full-document writing reviews this student has left in
    their current billing period, so the frontend can show it."""
    student_id = request.args.get("student_id", "")
    if not student_id:
        return jsonify({"ok": False, "error": "Missing student_id"}), 400
    conn = get_db()
    limit = get_review_limit(conn, student_id)
    row = execute(conn, "SELECT count FROM review_usage WHERE student_id = ?", (student_id,)).fetchone()
    used = row["count"] if row else 0
    conn.close()
    return jsonify({"ok": True, "used": used, "limit": limit, "remaining": max(0, limit - used)})


@app.route("/api/redeem", methods=["POST"])
def redeem():
    """Redeem a single-use access code, unlocking premium for this student."""
    data = request.get_json(force=True) or {}
    student_id = (data.get("student_id") or "").strip()
    code = (data.get("code") or "").strip().upper()
    if not student_id or not code:
        return jsonify({"ok": False, "error": "Missing student_id or code"}), 400

    conn = get_db()
    row = execute(conn, "SELECT status FROM codes WHERE code = ?", (code,)).fetchone()

    if not row or row["status"] != "available":
        conn.close()
        return jsonify({"ok": False, "error": "That code isn't valid or was already used."}), 400

    now = datetime.now(timezone.utc).isoformat()
    execute(conn, "UPDATE codes SET status = 'used', used_by = ?, used_at = ? WHERE code = ?", (student_id, now, code))
    execute(
        conn,
        """
        INSERT INTO students (student_id, unlocked, unlocked_at) VALUES (?, 1, ?)
        ON CONFLICT(student_id) DO UPDATE SET unlocked = 1, unlocked_at = excluded.unlocked_at
        """,
        (student_id, now),
    )
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "unlocked": True})


# ---------------------------------------------------------------------------
# Admin endpoints — every request must include the correct passphrase
# ---------------------------------------------------------------------------
@app.route("/api/admin/login", methods=["POST"])
def admin_login():
    data = request.get_json(force=True) or {}
    return jsonify({"ok": require_admin(data)})


@app.route("/api/admin/codes/count", methods=["POST"])
def admin_codes_count():
    data = request.get_json(force=True) or {}
    if not require_admin(data):
        return jsonify({"ok": False, "error": "Wrong passphrase"}), 401
    conn = get_db()
    count = execute(conn, "SELECT COUNT(*) AS n FROM codes WHERE status = 'available'").fetchone()["n"]
    conn.close()
    return jsonify({"ok": True, "count": count})


@app.route("/api/admin/codes/generate", methods=["POST"])
def admin_codes_generate():
    """Generate N fresh single-use codes and add them straight to the pool."""
    data = request.get_json(force=True) or {}
    if not require_admin(data):
        return jsonify({"ok": False, "error": "Wrong passphrase"}), 401
    n = int(data.get("n", 10))
    n = max(1, min(n, 200))

    conn = get_db()
    new_codes = []
    for _ in range(n):
        code = secrets.token_hex(4).upper()  # e.g. "A1B2C3D4"
        execute(conn, "INSERT INTO codes (code, status) VALUES (?, 'available') ON CONFLICT (code) DO NOTHING", (code,))
        new_codes.append(code)
    conn.commit()
    count = execute(conn, "SELECT COUNT(*) AS n FROM codes WHERE status = 'available'").fetchone()["n"]
    conn.close()
    return jsonify({"ok": True, "codes": new_codes, "count": count})


@app.route("/api/admin/codes/add", methods=["POST"])
def admin_codes_add():
    """Add a batch of specific codes (e.g. pasted from elsewhere) to the pool."""
    data = request.get_json(force=True) or {}
    if not require_admin(data):
        return jsonify({"ok": False, "error": "Wrong passphrase"}), 401
    codes = [c.strip().upper() for c in data.get("codes", []) if c.strip()]

    conn = get_db()
    for code in codes:
        execute(conn, "INSERT INTO codes (code, status) VALUES (?, 'available') ON CONFLICT (code) DO NOTHING", (code,))
    conn.commit()
    count = execute(conn, "SELECT COUNT(*) AS n FROM codes WHERE status = 'available'").fetchone()["n"]
    conn.close()
    return jsonify({"ok": True, "count": count})


@app.route("/api/writing-analysis", methods=["POST"])
def writing_analysis():
    """Server-side proxy to Claude. Keeps the API key off the client and
    refuses to run for students who haven't unlocked premium — even if
    someone calls this endpoint directly, bypassing the frontend gate."""
    data = request.get_json(force=True) or {}
    student_id = (data.get("student_id") or "").strip()
    text = data.get("text") or ""
    if not student_id or not text:
        return jsonify({"ok": False, "error": "Missing student_id or text"}), 400

    conn = get_db()
    row = execute(conn, "SELECT unlocked FROM students WHERE student_id = ?", (student_id,)).fetchone()
    if not row or not row["unlocked"]:
        conn.close()
        return jsonify({"ok": False, "error": "Premium not unlocked"}), 403

    limit = get_review_limit(conn, student_id)
    usage_row = execute(conn, "SELECT count FROM review_usage WHERE student_id = ?", (student_id,)).fetchone()
    used = usage_row["count"] if usage_row else 0
    if used >= limit:
        conn.close()
        return jsonify({
            "ok": False,
            "limit_reached": True,
            "used": used,
            "limit": limit,
            "error": f"You've used all {limit} full reviews included in your current plan for this billing period.",
        }), 429
    conn.close()

    if not ANTHROPIC_API_KEY:
        return jsonify({"ok": False, "error": "Server is missing ANTHROPIC_API_KEY"}), 500

    # Full document, not a sample — cap only as a safety net against
    # extreme outliers (this is roughly 45k tokens, well within context).
    full_text = text.strip()
    if len(full_text) > 180000:
        full_text = full_text[:180000]

    system_prompt = (
        "You are an academic writing reviewer for an engineering thesis at the "
        "University of Mines and Technology (UMaT), Ghana. You are given the FULL "
        "text of a student's thesis. Read through the entire thing — introduction, "
        "every chapter, and conclusion — and review it thoroughly for grammar, "
        "clarity, academic tone, and citation-style consistency, judged against "
        f"UMaT's own thesis format guide: {GUIDE_NOTES} "
        "Respond with ONLY valid JSON, no markdown fences, no preamble, in exactly "
        "this shape:\n"
        '{"score": <integer 1-10>, "summary": "<two or three sentence overall '
        'impression covering strengths and weaknesses>", "citationStyleNote": '
        '"<one or two sentences on citation style consistency across the whole '
        'document>", "issues": [{"severity": "error|warning|suggestion", '
        '"category": "grammar|clarity|consistency|academic-tone", "excerpt": '
        '"<a short phrase, 4-15 words, COPIED EXACTLY VERBATIM character-for-'
        'character from the thesis text — this is used to locate the passage, so '
        'it must match the original exactly, no paraphrasing>", "issue": "<what is '
        'wrong, one short phrase>", "fix": "<what the student should have written '
        'or done instead, specific and short>"}]}\n'
        "Be thorough — this is a full review, not a quick skim. Aim to surface "
        "every meaningful problem across the whole document, not just the first "
        "few pages, up to about 40 issues. Prioritise the most useful, specific "
        "issues over vague or repetitive ones. Each excerpt MUST be an exact "
        "substring of the provided text."
    )

    try:
        resp = requests.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": "claude-sonnet-5",
                "max_tokens": 8000,
                "system": system_prompt,
                "messages": [{"role": "user", "content": f"Full thesis text:\n\n{full_text}"}],
            },
            timeout=180,
        )
        resp.raise_for_status()
        payload = resp.json()
        text_block = "".join(b.get("text", "") for b in payload.get("content", []))
        cleaned = text_block.replace("```json", "").replace("```", "").strip()

        conn = get_db()
        execute(
            conn,
            "INSERT INTO review_usage (student_id, count) VALUES (?, 1) "
            "ON CONFLICT(student_id) DO UPDATE SET count = review_usage.count + 1",
            (student_id,),
        )
        conn.commit()
        conn.close()

        return jsonify({"ok": True, "report": cleaned})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 502


# ---------------------------------------------------------------------------
# Paystack — Mobile Money (MTN, Telecel, AirtelTigo) + card subscriptions
# ---------------------------------------------------------------------------
@app.route("/api/paystack/initialize", methods=["POST"])
def paystack_initialize():
    """Start a one-time payment checkout. Returns a Paystack-hosted URL
    where the student pays via MoMo or card — we never touch their payment
    details directly. On success, they're issued a code automatically (see
    /api/paystack/verify and the webhook below)."""
    data = request.get_json(force=True) or {}
    student_id = (data.get("student_id") or "").strip()
    email = (data.get("email") or "").strip()
    if not student_id or not email:
        return jsonify({"ok": False, "error": "Missing student_id or email"}), 400

    if not PAYSTACK_SECRET_KEY:
        return jsonify({"ok": False, "error": "Server is missing PAYSTACK_SECRET_KEY"}), 500

    try:
        resp = requests.post(
            "https://api.paystack.co/transaction/initialize",
            headers={"Authorization": f"Bearer {PAYSTACK_SECRET_KEY}", "Content-Type": "application/json"},
            json={
                "email": email,
                "amount": PAYSTACK_AMOUNT_PESEWAS,
                "currency": "GHS",
                "callback_url": FRONTEND_URL,
                "metadata": {"student_id": student_id},
            },
            timeout=30,
        )
        resp.raise_for_status()
        payload = resp.json()
        if not payload.get("status"):
            return jsonify({"ok": False, "error": payload.get("message", "Paystack error")}), 400

        reference = payload["data"]["reference"]
        now = datetime.now(timezone.utc).isoformat()
        conn = get_db()
        execute(
            conn,
            """
            INSERT INTO subscriptions (student_id, email, status, last_reference, updated_at)
            VALUES (?, ?, 'pending', ?, ?)
            ON CONFLICT(student_id) DO UPDATE SET
                email = excluded.email, last_reference = excluded.last_reference, updated_at = excluded.updated_at
            """,
            (student_id, email, reference, now),
        )
        conn.commit()
        conn.close()

        return jsonify({"ok": True, "authorization_url": payload["data"]["authorization_url"], "reference": reference})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 502


@app.route("/api/paystack/verify", methods=["GET"])
def paystack_verify():
    """Called when the student lands back on the app after paying. Confirms
    the payment actually succeeded before issuing anything — never trust
    the redirect alone."""
    reference = request.args.get("reference", "")
    student_id = request.args.get("student_id", "")
    if not reference:
        return jsonify({"ok": False, "error": "Missing reference"}), 400
    if not PAYSTACK_SECRET_KEY:
        return jsonify({"ok": False, "error": "Server is missing PAYSTACK_SECRET_KEY"}), 500

    try:
        resp = requests.get(
            f"https://api.paystack.co/transaction/verify/{reference}",
            headers={"Authorization": f"Bearer {PAYSTACK_SECRET_KEY}"},
            timeout=30,
        )
        resp.raise_for_status()
        payload = resp.json()
        data = payload.get("data", {}) or {}
        success = bool(payload.get("status")) and data.get("status") == "success"

        sid = student_id or (data.get("metadata") or {}).get("student_id", "")
        now = datetime.now(timezone.utc).isoformat()

        if success and sid:
            conn = get_db()
            # Don't double-issue a code if this reference was already
            # processed (e.g. the student refreshed the page)
            existing = execute(conn, "SELECT status FROM subscriptions WHERE student_id = ? AND last_reference = ?", (sid, reference)).fetchone()
            if existing and existing["status"] == "active":
                conn.close()
                return jsonify({"ok": True, "unlocked": True, "already_processed": True})

            code = issue_code_for_payment(conn, sid)
            execute(conn, "UPDATE subscriptions SET status = 'active', updated_at = ? WHERE student_id = ?", (now, sid))
            conn.commit()
            conn.close()
            return jsonify({"ok": True, "unlocked": True, "code": code, "reviews": REVIEWS_PER_CODE})

        return jsonify({"ok": True, "unlocked": False, "status": data.get("status")})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 502


@app.route("/api/paystack/webhook", methods=["POST"])
def paystack_webhook():
    """Paystack calls this automatically when a payment succeeds — a backup
    to the verify-on-redirect flow above, in case a student closes the tab
    before being redirected back. Register this URL in Paystack's dashboard
    once deployed (see README.md) — it can't reach localhost."""
    signature = request.headers.get("x-paystack-signature", "")
    body = request.get_data()
    expected = hmac.new(PAYSTACK_SECRET_KEY.encode(), body, hashlib.sha512).hexdigest()
    if not PAYSTACK_SECRET_KEY or signature != expected:
        return "", 401

    event = request.get_json(force=True) or {}
    event_type = event.get("event", "")
    data = event.get("data", {}) or {}
    student_id = (data.get("metadata") or {}).get("student_id", "")
    reference = data.get("reference", "")

    if event_type == "charge.success" and student_id:
        conn = get_db()
        existing = execute(conn, "SELECT status FROM subscriptions WHERE student_id = ? AND last_reference = ?", (student_id, reference)).fetchone()
        if not existing or existing["status"] != "active":
            issue_code_for_payment(conn, student_id)
            execute(
                conn,
                "UPDATE subscriptions SET status = 'active', updated_at = ? WHERE student_id = ?",
                (datetime.now(timezone.utc).isoformat(), student_id),
            )
            conn.commit()
        conn.close()

    return jsonify({"received": True})


@app.route("/api/feedback", methods=["POST"])
def submit_feedback():
    """Anyone can leave feedback — no login required, this is a genuine
    public feedback channel, not a fake-testimonial generator."""
    data = request.get_json(force=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip()
    message = (data.get("message") or "").strip()
    if not message:
        return jsonify({"ok": False, "error": "Message is required"}), 400

    conn = get_db()
    execute(
        conn,
        "INSERT INTO feedback (name, email, message, created_at) VALUES (?, ?, ?, ?)",
        (name, email, message, datetime.now(timezone.utc).isoformat()),
    )
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.route("/api/admin/feedback", methods=["POST"])
def admin_feedback_list():
    """Lets you (the site owner) read submitted feedback — passphrase
    protected, same as the other admin endpoints."""
    data = request.get_json(force=True) or {}
    if not require_admin(data):
        return jsonify({"ok": False, "error": "Wrong passphrase"}), 401
    conn = get_db()
    rows = execute(conn, "SELECT id, name, email, message, created_at FROM feedback ORDER BY id DESC LIMIT 100").fetchall()
    conn.close()
    return jsonify({"ok": True, "feedback": [dict(r) for r in rows]})


@app.route("/api/health", methods=["GET"])
def health():
    """Simple endpoint to confirm the server (and DB connection) is alive —
    handy for checking a deployment worked."""
    try:
        conn = get_db()
        conn.close()
        return jsonify({"ok": True, "db": "connected"})
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500


# Runs whether started via `python app.py` locally or `gunicorn app:app` in
# production, since gunicorn imports this module without executing the
# `__main__` block below.
init_db()

if __name__ == "__main__":
    app.run(debug=True, port=5000)
