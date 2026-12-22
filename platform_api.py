"""Persistent community API for Reimflow. Standard library only; no payment integration.

The existing rhyme engine remains independent. Accounts and uploads live in the
already mounted SQLite/data volume. Never trust client-side points or roles.
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import sqlite3
from email.message import EmailMessage
import threading
import sys
import time
from contextlib import contextmanager
from email.parser import BytesParser
from email.policy import default as email_policy
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import urlparse
import style_intelligence
import ecosystem

DATABASE = os.getenv("REIMFLOW_DB", "/var/lib/reimflow/reimflow.sqlite3")
MEDIA_DIR = Path(os.getenv("REIMFLOW_MEDIA_DIR", str(Path(DATABASE).parent / "media")))
MAX_AUDIO = 12 * 1024 * 1024
MAX_BODY = MAX_AUDIO + 1024 * 1024
SESSION_AGE = 30 * 24 * 3600
SMTP_HOST=os.getenv("REIMFLOW_SMTP_HOST","").strip()
SMTP_PORT=int(os.getenv("REIMFLOW_SMTP_PORT","587"))
SMTP_USER=os.getenv("REIMFLOW_SMTP_USER","").strip()
SMTP_PASSWORD=os.getenv("REIMFLOW_SMTP_PASSWORD","")
SMTP_FROM=os.getenv("REIMFLOW_SMTP_FROM","").strip()
PUBLIC_URL="https://reimflow.smarbiz.sbs"
USERNAME = re.compile(r"^[a-z0-9_.]{3,24}$")
EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")
limiter = {}
limiter_lock = threading.Lock()


@contextmanager
def connection():
    Path(DATABASE).parent.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DATABASE, timeout=15)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    c.execute("PRAGMA busy_timeout=15000")
    try:
        yield c
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()


def initialize():
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    with connection() as c:
        c.execute("PRAGMA journal_mode=WAL")
        c.executescript("""
        CREATE TABLE IF NOT EXISTS rf_users (
            id INTEGER PRIMARY KEY,
            username TEXT NOT NULL UNIQUE,
            email TEXT NOT NULL UNIQUE,
            display_name TEXT NOT NULL,
            bio TEXT NOT NULL DEFAULT '',
            persona TEXT NOT NULL DEFAULT 'rapper',
            role TEXT NOT NULL DEFAULT 'member',
            email_verified INTEGER NOT NULL DEFAULT 0,
            password_hash TEXT NOT NULL,
            points INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rf_tokens (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            kind TEXT NOT NULL,
            expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rf_sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rf_submissions (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            source TEXT NOT NULL,
            target TEXT NOT NULL,
            category TEXT NOT NULL,
            syllables TEXT NOT NULL,
            pronunciation TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rf_reviews (
            submission_id INTEGER NOT NULL REFERENCES rf_submissions(id) ON DELETE CASCADE,
            reviewer_id INTEGER REFERENCES rf_users(id) ON DELETE SET NULL,
            decision TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            PRIMARY KEY(submission_id, reviewer_id)
        );
        CREATE TABLE IF NOT EXISTS rf_beats (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            kind TEXT NOT NULL,
            bpm INTEGER NOT NULL,
            license TEXT NOT NULL,
            stored_name TEXT NOT NULL UNIQUE,
            mime TEXT NOT NULL,
            bytes INTEGER NOT NULL,
            hidden INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rf_favorites (
            user_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            word TEXT NOT NULL,
            PRIMARY KEY(user_id, word)
        );
        CREATE TABLE IF NOT EXISTS rf_scores (
            user_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            bpm INTEGER NOT NULL,
            mode TEXT NOT NULL,
            best INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY(user_id,bpm,mode)
        );
        CREATE TABLE IF NOT EXISTS rf_reports (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            kind TEXT NOT NULL, content_id INTEGER NOT NULL,
            reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS rf_blocks (
            blocker_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            blocked_id INTEGER NOT NULL REFERENCES rf_users(id) ON DELETE CASCADE,
            PRIMARY KEY(blocker_id,blocked_id)
        );
        CREATE INDEX IF NOT EXISTS rf_tokens_user ON rf_tokens(user_id);
        CREATE INDEX IF NOT EXISTS rf_submissions_created ON rf_submissions(created_at DESC);
        CREATE INDEX IF NOT EXISTS rf_beats_created ON rf_beats(created_at DESC);
        """)
        columns=[r["name"] for r in c.execute("PRAGMA table_info(rf_users)")]
        if "email_verified" not in columns:
            c.execute("ALTER TABLE rf_users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0")
        ecosystem.initialize(c)
    style_intelligence.connect(DATABASE).close()


def password_hash(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    hashed = hashlib.pbkdf2_hmac("sha256", password.encode("utf8"), salt, 600000)
    return salt.hex() + ":" + hashed.hex()


def verify_password(password, saved):
    try:
        salt, expected = saved.split(":", 1)
        got = password_hash(password, bytes.fromhex(salt)).split(":", 1)[1]
        return hmac.compare_digest(got, expected)
    except (ValueError, TypeError):
        return False


def request_allowed(h, kind, limit, window):
    ip = h.headers.get("X-Real-IP") or h.client_address[0]
    key = (ip, kind)
    now = time.time()
    with limiter_lock:
        attempts = [v for v in limiter.get(key, []) if now-v < window]
        if len(attempts) >= limit:
            limiter[key] = attempts
            return False
        attempts.append(now)
        limiter[key] = attempts
        if len(limiter) > 20000:
            limiter.clear()
        return True


def respond(h, status, payload, cookie=None):
    body = json.dumps(payload, ensure_ascii=False).encode("utf8")
    h.send_response(status)
    h.send_header("Content-Type", "application/json; charset=utf-8")
    h.send_header("Content-Length", str(len(body)))
    h.send_header("Cache-Control", "no-store")
    h.send_header("X-Content-Type-Options", "nosniff")
    if cookie:
        h.send_header("Set-Cookie", cookie)
    h.end_headers()
    h.wfile.write(body)


def cookie_header(token, max_age=SESSION_AGE):
    dev_origin=os.getenv("REIMFLOW_DEV_ORIGIN","")
    secure="" if dev_origin.startswith(("http://127.0.0.1:","http://localhost:")) else "Secure; "
    return ("rf_session=" + token + "; Path=/api/platform; HttpOnly; "+secure+
            "SameSite=Lax; Max-Age=" + str(max_age))


def current_user(h):
    try:
        cookie = SimpleCookie()
        cookie.load(h.headers.get("Cookie", ""))
        token = cookie["rf_session"].value
        if len(token) != 64:
            return None
        token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
        with connection() as c:
            row = c.execute("""SELECT u.id,u.username,u.email,u.display_name,u.bio,
                u.persona,u.role,u.points,u.email_verified FROM rf_sessions s
                JOIN rf_users u ON u.id=s.user_id
                WHERE s.token_hash=? AND s.expires_at>?""",
                (token_hash, int(time.time()))).fetchone()
        return dict(row) if row else None
    except (KeyError, ValueError):
        return None


def require_user(h):
    user = current_user(h)
    if not user:
        respond(h, 401, {"error": "AUTH_REQUIRED", "message": "Bitte zuerst anmelden."})
    return user


def read_json(h, cap=32768):
    try:
        length = int(h.headers.get("Content-Length", "0"))
    except ValueError:
        raise ValueError("Ungültige Daten.")
    if length < 2 or length > cap:
        raise ValueError("Ungültige Eingabegröße.")
    data = json.loads(h.rfile.read(length).decode("utf8"))
    if not isinstance(data, dict):
        raise ValueError("Ungültiges JSON Objekt.")
    return data


def new_session(user_id):
    token = secrets.token_hex(32)
    with connection() as c:
        c.execute("DELETE FROM rf_sessions WHERE expires_at<?", (int(time.time()),))
        c.execute("INSERT INTO rf_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)",
                  (hashlib.sha256(token.encode()).hexdigest(), user_id,
                   int(time.time()) + SESSION_AGE))
    return token


def trim(value, cap):
    return str(value if value is not None else "").strip()[:cap]


def view_user(user):
    if not user:
        return None
    return {k: user[k] for k in
            ("id", "username", "display_name", "bio", "persona", "role", "points", "email_verified")}


def bootstrap(h):
    user = current_user(h)
    with connection() as c:
        uid = user["id"] if user else -1
        preference = c.execute("SELECT theme FROM rf_ec_preferences WHERE user_id=?", (uid,)).fetchone()
        feed = [dict(row) for row in c.execute("""
          SELECT s.id,s.source,s.target,s.category,s.syllables,s.pronunciation,
                 s.status,s.created_at,u.username,u.display_name,u.id AS author_id
          FROM rf_submissions s JOIN rf_users u ON u.id=s.user_id
          WHERE (s.status='accepted' OR s.user_id=?)
            AND NOT EXISTS (SELECT 1 FROM rf_blocks bl WHERE bl.blocker_id=? AND bl.blocked_id=s.user_id)
            ORDER BY s.created_at DESC LIMIT 60""", (uid,uid))]
        beats = [dict(row) for row in c.execute("""
          SELECT b.id,b.title,b.kind,b.bpm,b.license,b.bytes,b.created_at,b.hidden,
                 u.username,u.display_name,u.id AS author_id
          FROM rf_beats b JOIN rf_users u ON u.id=b.user_id
          WHERE (b.hidden=0 OR b.user_id=?)
           AND NOT EXISTS (SELECT 1 FROM rf_blocks bl WHERE bl.blocker_id=? AND bl.blocked_id=b.user_id)
           ORDER BY b.created_at DESC LIMIT 60""", (uid,uid))]
        leaders = [dict(row) for row in c.execute("""
          SELECT id,username,display_name,points FROM rf_users
          WHERE points>0 AND id NOT IN (SELECT blocked_id FROM rf_blocks WHERE blocker_id=?)
           ORDER BY points DESC,id ASC LIMIT 10""", (uid,))]
        favorites, scores, mine, queue, blocked, reports, pending_beats, members = [], [], [], [], [], [], [], []
        total_accepted, total_beats, rank = 0, 0, None
        if user:
            uid = user["id"]
            total_accepted=c.execute("SELECT COUNT(*) FROM rf_submissions WHERE user_id=? AND status='accepted'",(uid,)).fetchone()[0]
            total_beats=c.execute("SELECT COUNT(*) FROM rf_beats WHERE user_id=?",(uid,)).fetchone()[0]
            rank=c.execute("SELECT COUNT(*)+1 FROM rf_users WHERE points>? OR (points=? AND id<?)",(user["points"],user["points"],uid)).fetchone()[0]
            favorites = [r["word"] for r in c.execute(
                "SELECT word FROM rf_favorites WHERE user_id=? LIMIT 400", (uid,))]
            scores = [dict(r) for r in c.execute(
                "SELECT bpm,mode,best FROM rf_scores WHERE user_id=?", (uid,))]
            mine = [dict(r) for r in c.execute(
                "SELECT id,source,target,status FROM rf_submissions WHERE user_id=? ORDER BY id DESC LIMIT 10",(uid,))]
            blocked = [dict(r) for r in c.execute("""SELECT u.id,u.username,u.display_name FROM rf_blocks b
                JOIN rf_users u ON u.id=b.blocked_id WHERE b.blocker_id=?""",(uid,))]
            if user["role"] == "admin":
                reports = [dict(r) for r in c.execute("""SELECT r.id,r.kind,r.content_id,r.reason,r.status,u.username
                    FROM rf_reports r JOIN rf_users u ON u.id=r.user_id WHERE r.status='open' ORDER BY r.id DESC LIMIT 100""")]
                pending_beats = [dict(r) for r in c.execute("""SELECT b.id,b.title,b.kind,b.license,b.bpm,
                    u.username,u.display_name FROM rf_beats b JOIN rf_users u ON u.id=b.user_id
                    WHERE b.hidden=1 ORDER BY b.id DESC LIMIT 100""")]
                members = [dict(r) for r in c.execute("""SELECT id,username,display_name,role FROM rf_users
                    ORDER BY id DESC LIMIT 100""")]
            if user["role"] in ("tester", "admin"):
                queue = [dict(r) for r in c.execute("""
                   SELECT s.id,s.source,s.target,s.category,s.syllables,
                     s.pronunciation,s.created_at,u.username,u.display_name,u.id AS author_id
                   FROM rf_submissions s JOIN rf_users u ON u.id=s.user_id
                   WHERE s.status='pending' ORDER BY s.created_at LIMIT 60""")]
    respond(h, 200, {"ok": True, "user": view_user(user), "feed": feed,
                     "queue": queue, "beats": beats, "leaders": leaders,
                     "theme": preference[0] if preference else None,
                     "favorites": favorites, "scores": scores, "mine": mine,
                     "blocked":blocked, "reports":reports, "pending_beats":pending_beats,
                     "members":members, "total_accepted":total_accepted,
                     "total_beats":total_beats,"rank":rank,"payments_enabled": False,
                     "email_enabled":bool(SMTP_HOST and SMTP_FROM)})



def mail_enabled():
    return bool(SMTP_HOST and SMTP_FROM)

def send_mail(to, subject, content):
    if not mail_enabled():
        return False
    message=EmailMessage()
    message["From"]=SMTP_FROM
    message["To"]=to
    message["Subject"]=subject
    message.set_content(content)
    try:
        if SMTP_PORT==465:
            client=smtplib.SMTP_SSL(SMTP_HOST,SMTP_PORT,timeout=12)
        else:
            client=smtplib.SMTP(SMTP_HOST,SMTP_PORT,timeout=12)
        with client:
            if SMTP_PORT!=465: client.starttls()
            if SMTP_USER:client.login(SMTP_USER,SMTP_PASSWORD)
            client.send_message(message)
        return True
    except Exception as exc:
        print("Reimflow email delivery failed:",type(exc).__name__,flush=True)
        return False

def issue_mail_token(user_id, kind, email):
    token=secrets.token_urlsafe(32)
    ttl=24*3600 if kind=="verify" else 3600
    with connection() as c:
        c.execute("DELETE FROM rf_tokens WHERE user_id=? AND kind=?",(user_id,kind))
        c.execute("INSERT INTO rf_tokens(token_hash,user_id,kind,expires_at) VALUES(?,?,?,?)",
                  (hashlib.sha256(token.encode()).hexdigest(),user_id,kind,int(time.time())+ttl))
    link=PUBLIC_URL+"/?"+("verify" if kind=="verify" else "reset")+"="+token
    title="Reimflow E-Mail bestätigen" if kind=="verify" else "Reimflow Passwort zurücksetzen"
    description="Bestätige deine E-Mail" if kind=="verify" else "Setze dein Passwort zurück"
    return send_mail(email,title,description+": "+link+"\n\nWenn du das nicht angefordert hast, ignoriere diese Nachricht.")

def consume_mail_token(token, kind, new_password=None):
    if not isinstance(token,str) or len(token)>100 or len(token)<32:
        return False
    hashed=hashlib.sha256(token.encode()).hexdigest()
    with connection() as c:
        row=c.execute("SELECT user_id FROM rf_tokens WHERE token_hash=? AND kind=? AND expires_at>?",
                      (hashed,kind,int(time.time()))).fetchone()
        if not row:return False
        uid=row["user_id"]
        c.execute("DELETE FROM rf_tokens WHERE token_hash=?",(hashed,))
        if kind=="verify":c.execute("UPDATE rf_users SET email_verified=1 WHERE id=?",(uid,))
        else:
            c.execute("UPDATE rf_users SET password_hash=? WHERE id=?",
                      (password_hash(new_password),uid))
            c.execute("DELETE FROM rf_sessions WHERE user_id=?",(uid,))
    return True

def read_audio(h):
    typ = h.headers.get("Content-Type", "")
    if not typ.startswith("multipart/form-data;") or "boundary=" not in typ:
        raise ValueError("Audio Datei erforderlich.")
    try:
        size = int(h.headers.get("Content-Length", "0"))
    except ValueError:
        raise ValueError("Ungültige Dateigröße.")
    if size < 100 or size > MAX_BODY:
        raise ValueError("Audio maximal 12 MB.")
    msg = BytesParser(policy=email_policy).parsebytes(
        ("Content-Type: " + typ + "\r\nMIME-Version: 1.0\r\n\r\n").encode() + h.rfile.read(size))
    if not msg.is_multipart():
        raise ValueError("Ungültiger Dateiupload.")
    fields = {}
    sound = None
    for part in msg.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if not name:
            continue
        raw = part.get_payload(decode=True) or b""
        if name == "audio":
            sound = raw
        elif len(raw) < 1024:
            fields[name] = raw.decode("utf8", errors="replace").strip()
    if not sound or len(sound) > MAX_AUDIO:
        raise ValueError("Audio maximal 12 MB.")
    mime, suffix = audio_type(sound)
    return fields, sound, mime, suffix


def audio_type(sound):
    if sound.startswith(b"ID3") or sound[:1] == b"\xff" and sound[1:2] in (b"\xfb", b"\xf3", b"\xf2"):
        mime, suffix = "audio/mpeg", ".mp3"
    elif sound[:4] == b"RIFF" and sound[8:12] == b"WAVE":
        mime, suffix = "audio/wav", ".wav"
    elif sound[:4] == b"OggS":
        mime, suffix = "audio/ogg", ".ogg"
    elif sound[:4] == b"fLaC":
        mime, suffix = "audio/flac", ".flac"
    elif sound[4:8] == b"ftyp":
        mime, suffix = "audio/mp4", ".m4a"
    else:
        raise ValueError("Erlaubte Formate: MP3, WAV, OGG, FLAC, M4A.")
    return mime, suffix


def send_audio(h, beat_id):
    actor = current_user(h)
    with connection() as c:
        beat = c.execute("""SELECT stored_name,mime,bytes FROM rf_beats
            WHERE id=? AND (hidden=0 OR user_id=? OR ?='admin')""",
                         (beat_id, actor["id"] if actor else -1, actor["role"] if actor else "")).fetchone()
    if not beat:
        respond(h, 404, {"error": "NOT_FOUND"})
        return
    file = MEDIA_DIR / beat["stored_name"]
    try:
        stream = file.open("rb")
    except FileNotFoundError:
        respond(h, 404, {"error": "MISSING_AUDIO"})
        return
    attachment = None
    if "download=1" in urlparse(h.path).query.split("&"):
        attachment = "reimflow-beat-" + str(beat_id) + file.suffix
    with stream:
        stream_media(h, stream, os.fstat(stream.fileno()).st_size, beat["mime"], attachment)


def stream_media(h, stream, size, mime, attachment=None):
    start, end = 0, size - 1
    range_header = h.headers.get("Range", "")
    if range_header:
        match = re.fullmatch(r"bytes=(\d{0,14})-(\d{0,14})", range_header)
        if match and (match.group(1) or match.group(2)):
            if match.group(1):
                start = int(match.group(1))
                if match.group(2):
                    end = min(int(match.group(2)), end)
            else:
                start = max(0, size - int(match.group(2)))
        if not match or not (match.group(1) or match.group(2)) or start > end:
            h.send_response(416)
            h.send_header("Content-Range", "bytes */" + str(size))
            h.send_header("Content-Length", "0")
            h.send_header("Cache-Control", "private, no-store")
            h.end_headers()
            return
    h.send_response(206 if range_header else 200)
    h.send_header("Content-Type", mime)
    h.send_header("Content-Length", str(end - start + 1))
    h.send_header("Accept-Ranges", "bytes")
    h.send_header("Cache-Control", "private, no-store")
    if attachment:
        h.send_header("Content-Disposition", 'attachment; filename="' + attachment + '"')
    h.send_header("X-Content-Type-Options", "nosniff")
    if range_header:
        h.send_header("Content-Range", f"bytes {start}-{end}/{size}")
    h.end_headers()
    try:
        stream.seek(start)
        remaining = end - start + 1
        while remaining:
            chunk = stream.read(min(65536, remaining))
            if not chunk:
                break
            h.wfile.write(chunk)
            remaining -= len(chunk)
    except (BrokenPipeError, ConnectionResetError):
        pass


def handle(h):
    path = urlparse(h.path).path
    if not path.startswith("/api/platform/"):
        return False
    is_ecosystem = path.startswith("/api/platform/ec/")
    if path == "/api/platform/arena" and h.command == "GET":
        import arena
        arena.handle(h, DATABASE)
        return True
    if h.command == "GET":
        if is_ecosystem:
            ecosystem.handle(h, sys.modules[__name__], path)
        elif path == "/api/platform/bootstrap":
            bootstrap(h)
        elif path == "/api/platform/export":
            user = require_user(h)
            if user:
                with connection() as c:
                    personal = dict(c.execute("SELECT username,email,display_name,bio,persona,points,created_at FROM rf_users WHERE id=?", (user["id"],)).fetchone())
                    personal["submissions"]=[dict(row) for row in c.execute("SELECT source,target,category,syllables,pronunciation,status,created_at FROM rf_submissions WHERE user_id=?", (user["id"],))]
                    personal["beats"]=[dict(row) for row in c.execute("SELECT id,title,kind,bpm,license,created_at FROM rf_beats WHERE user_id=?", (user["id"],))]
                    personal["favorites"]=[row["word"] for row in c.execute("SELECT word FROM rf_favorites WHERE user_id=?", (user["id"],))]
                    personal["scores"]=[dict(row) for row in c.execute("SELECT bpm,mode,best FROM rf_scores WHERE user_id=?", (user["id"],))]
                    personal["ecosystem"] = {
                        "projects": [dict(row) for row in c.execute("SELECT id,title,verse,hook,bpm,beat_id,updated FROM rf_ec_projects WHERE scope=0 AND owner=?", (user["id"],))],
                        "notes": [dict(row) for row in c.execute("SELECT word,note FROM rf_ec_notes WHERE scope=0 AND owner=?", (user["id"],))],
                        "progress": [row[0] for row in c.execute("SELECT lesson_id FROM rf_ec_progress WHERE scope=0 AND owner=?", (user["id"],))],
                    }
                    personal["rhyme_feedback"]=[dict(row) for row in c.execute("SELECT query_hash,word,vote,updated_at FROM rf_rhyme_feedback WHERE user_id=?", (user["id"],))]
                respond(h,200,{"ok":True,"export":personal})
        elif re.fullmatch(r"/api/platform/media/\d+", path):
            send_audio(h, int(path.rsplit("/", 1)[1]))
        else:
            respond(h, 404, {"error": "NOT_FOUND"})
        return True
    if h.command != "POST":
        respond(h, 405, {"error": "METHOD_NOT_ALLOWED"})
        return True
    # Mandatory non-simple header prevents cookie-based cross-site form CSRF.
    # CORS is intentionally not enabled.
    if h.headers.get("X-Reimflow-Client") != "1":
        respond(h, 403, {"error": "CLIENT_HEADER_REQUIRED"})
        return True
    origin = h.headers.get("Origin", "")
    host = h.headers.get("Host", "")
    if origin and origin != "https://" + host and not (
        os.getenv("REIMFLOW_DEV_ORIGIN", "") and
        origin == os.getenv("REIMFLOW_DEV_ORIGIN", "")):
        respond(h, 403, {"error": "ORIGIN_REJECTED"})
        return True
    kind = path.rsplit("/", 1)[-1]
    if not request_allowed(h, "platform", 80, 60):
        respond(h, 429, {"error": "RATE_LIMIT"})
        return True
    try:
        if path == "/api/platform/arena":
            import arena
            arena.handle(h, DATABASE)
            return True
        if is_ecosystem:
            ecosystem.handle(h, sys.modules[__name__], path)
            return True
        if kind == "register":
            if not request_allowed(h, "register", 5, 3600):
                respond(h, 429, {"error": "TOO_MANY_SIGNUPS"})
                return True
            data = read_json(h)
            username = trim(data.get("username"), 24).lower()
            email = trim(data.get("email"), 254).lower()
            password = str(data.get("password") or "")
            persona = data.get("persona", "rapper")
            if (not USERNAME.fullmatch(username) or not EMAIL.fullmatch(email)
                    or len(password) < 12 or len(password) > 128
                    or persona not in ("rapper", "producer")):
                respond(h, 400, {"error": "INVALID_REGISTRATION",
                                 "message": "Nutzername, E-Mail oder Passwort ungültig (mindestens 12 Zeichen)."})
                return True
            hashed = password_hash(password)
            with connection() as c:
                try:
                    cursor = c.execute("""INSERT INTO rf_users
                        (username,email,display_name,persona,password_hash,created_at)
                        VALUES(?,?,?,?,?,?)""",
                        (username, email, username, persona, hashed, int(time.time())))
                    uid = cursor.lastrowid
                except sqlite3.IntegrityError:
                    respond(h, 409, {"error": "ACCOUNT_EXISTS",
                                     "message": "Nutzername oder E-Mail ist bereits vergeben."})
                    return True
            if mail_enabled():
                issue_mail_token(uid,"verify",email)
            respond(h, 201, {"ok": True,"verification_required":mail_enabled()}, cookie_header(new_session(uid)))
            return True
        if kind == "login":
            if not request_allowed(h, "login", 15, 900):
                respond(h, 429, {"error": "LOGIN_RATE_LIMIT"})
                return True
            data = read_json(h)
            identity = trim(data.get("identity"), 254).lower()
            password = str(data.get("password") or "")
            with connection() as c:
                row = c.execute("SELECT id,password_hash FROM rf_users WHERE username=? OR email=?",
                                (identity, identity)).fetchone()
            if not row or not verify_password(password, row["password_hash"]):
                respond(h, 401, {"error": "BAD_CREDENTIALS",
                                 "message": "Anmeldedaten nicht korrekt."})
                return True
            respond(h, 200, {"ok": True}, cookie_header(new_session(row["id"])))
            return True
        if kind == "request-reset":
            if not request_allowed(h,"reset-request",5,3600):
                respond(h,429,{"error":"RATE_LIMIT"})
                return True
            d=read_json(h)
            identity=trim(d.get("identity"),254).lower()
            if mail_enabled():
                with connection() as c:
                    row=c.execute("SELECT id,email FROM rf_users WHERE username=? OR email=?",(identity,identity)).fetchone()
                if row:issue_mail_token(row["id"],"reset",row["email"])
            respond(h,200,{"ok":True,"message":"Falls ein Konto existiert, erhält es eine Nachricht."})
            return True
        if kind == "reset-password":
            if not request_allowed(h,"reset",8,3600):
                respond(h,429,{"error":"RATE_LIMIT"})
                return True
            d=read_json(h)
            password=str(d.get("new_password") or "")
            if len(password)<12 or len(password)>128:
                raise ValueError("Ungültiges Passwort.")
            if not consume_mail_token(d.get("token"),"reset",password):
                respond(h,400,{"error":"INVALID_OR_EXPIRED_TOKEN"})
                return True
            respond(h,200,{"ok":True})
            return True
        if kind == "verify-email":
            d=read_json(h)
            if not consume_mail_token(d.get("token"),"verify"):
                respond(h,400,{"error":"INVALID_OR_EXPIRED_TOKEN"})
                return True
            respond(h,200,{"ok":True})
            return True
        if kind == "logout":
            try:
                cookie = SimpleCookie()
                cookie.load(h.headers.get("Cookie", ""))
                token = cookie["rf_session"].value
                with connection() as c:
                    c.execute("DELETE FROM rf_sessions WHERE token_hash=?",
                              (hashlib.sha256(token.encode()).hexdigest(),))
            except (KeyError, ValueError):
                pass
            respond(h, 200, {"ok": True}, cookie_header("", 0))
            return True
        user = require_user(h)
        if not user:
            return True
        uid = user["id"]
        if kind=="request-verify":
            if not mail_enabled():
                respond(h,503,{"error":"EMAIL_NOT_CONFIGURED"})
                return True
            with connection() as c:
                row=c.execute("SELECT email,email_verified FROM rf_users WHERE id=?",(uid,)).fetchone()
            if not row["email_verified"] and request_allowed(h,"verify-"+str(uid),3,3600):
                issue_mail_token(uid,"verify",row["email"])
            respond(h,200,{"ok":True})
            return True
        if mail_enabled() and not user["email_verified"] and kind not in ("profile","password","delete-account"):
            respond(h,403,{"error":"EMAIL_NOT_VERIFIED","message":"Bitte zuerst deine E-Mail bestätigen."})
            return True
        if kind == "profile":
            data = read_json(h)
            name = trim(data.get("display_name"), 48)
            bio = trim(data.get("bio"), 500)
            persona = data.get("persona", user["persona"])
            if not name or persona not in ("rapper", "producer"):
                raise ValueError("Profilangaben unvollständig.")
            with connection() as c:
                c.execute("UPDATE rf_users SET display_name=?,bio=?,persona=? WHERE id=?",
                          (name, bio, persona, uid))
            respond(h, 200, {"ok": True})
        elif kind == "password":
            data = read_json(h)
            new = str(data.get("new_password") or "")
            if len(new) < 12 or len(new) > 128:
                raise ValueError("Passwort muss mindestens 12 Zeichen haben.")
            with connection() as c:
                old = c.execute("SELECT password_hash FROM rf_users WHERE id=?", (uid,)).fetchone()
                if not old or not verify_password(str(data.get("current_password") or ""), old[0]):
                    respond(h, 403, {"error": "WRONG_PASSWORD"})
                    return True
                c.execute("UPDATE rf_users SET password_hash=? WHERE id=?", (password_hash(new), uid))
                c.execute("DELETE FROM rf_sessions WHERE user_id=?", (uid,))
            respond(h, 200, {"ok": True}, cookie_header("", 0))
        elif kind == "delete-account":
            data = read_json(h)
            with connection() as c:
                saved = c.execute("SELECT password_hash FROM rf_users WHERE id=?", (uid,)).fetchone()
                if not saved or not verify_password(str(data.get("password") or ""), saved[0]):
                    respond(h, 403, {"error": "WRONG_PASSWORD"})
                    return True
                files = [r[0] for r in c.execute("SELECT stored_name FROM rf_beats WHERE user_id=?", (uid,))]
                ecosystem_files = ecosystem.remove_user(c, uid)
                c.execute("DELETE FROM rf_users WHERE id=?", (uid,))
            for name in ecosystem_files:
                ecosystem.media_path(sys.modules[__name__], name).unlink(missing_ok=True)
            for name in files:
                (MEDIA_DIR / name).unlink(missing_ok=True)
            respond(h, 200, {"ok": True}, cookie_header("", 0))
        elif kind == "submissions":
            if not request_allowed(h, "submission-" + str(uid), 15, 3600):
                respond(h, 429, {"error": "SUBMISSION_RATE_LIMIT"})
                return True
            d = read_json(h)
            source, target = trim(d.get("source"), 90), trim(d.get("target"), 90)
            category = d.get("category")
            syllables = str(d.get("syllables"))
            pronunciation = trim(d.get("pronunciation"), 90)
            if (len(source) < 2 or len(target) < 2 or
                category not in ("Nomen", "Adjektiv", "Verb", "Umgangssprache", "Sonstiges") or
                syllables not in ("1", "2", "3", "4+") or source.casefold() == target.casefold()):
                raise ValueError("Bitte gültige Reimwörter und Filter angeben.")
            with connection() as c:
                c.execute("""INSERT INTO rf_submissions
                    (user_id,source,target,category,syllables,pronunciation,created_at)
                    VALUES(?,?,?,?,?,?,?)""",
                    (uid, source, target, category, syllables, pronunciation, int(time.time())))
            respond(h, 201, {"ok": True, "message": "Beitrag wartet auf Prüfung."})
        elif kind == "review":
            if user["role"] not in ("tester", "admin"):
                respond(h, 403, {"error": "TESTER_REQUIRED"})
                return True
            d = read_json(h)
            sid, decision = int(d.get("id", 0)), d.get("decision")
            if decision not in ("accepted", "rejected"):
                raise ValueError("Ungültiges Prüfergebnis.")
            with connection() as c:
                row = c.execute("SELECT user_id,status FROM rf_submissions WHERE id=?", (sid,)).fetchone()
                if not row:
                    respond(h, 404, {"error": "NOT_FOUND"})
                    return True
                if row["user_id"] == uid:
                    respond(h, 403, {"error": "SELF_REVIEW_FORBIDDEN"})
                    return True
                changed = c.execute("UPDATE rf_submissions SET status=? WHERE id=? AND status='pending'",
                                    (decision, sid)).rowcount
                if not changed:
                    respond(h, 409, {"error": "ALREADY_REVIEWED"})
                    return True
                c.execute("INSERT INTO rf_reviews(submission_id,reviewer_id,decision,created_at) VALUES(?,?,?,?)",
                          (sid,uid,decision,int(time.time())))
                c.execute("UPDATE rf_users SET points=points+? WHERE id=?", (10 if decision=="accepted" else 0,row["user_id"]))
                c.execute("UPDATE rf_users SET points=points+2 WHERE id=?", (uid,))
            respond(h, 200, {"ok": True})
        elif kind == "rhyme-feedback":
            if not request_allowed(h, "rhyme-feedback-" + str(uid), 25, 3600):
                respond(h,429,{"error":"FEEDBACK_RATE_LIMIT"})
                return True
            d=read_json(h)
            query, word = trim(d.get("query"),120), trim(d.get("word"),90)
            vote=d.get("vote")
            if not query or not word or type(vote) is not int or vote not in (-1,1):
                raise ValueError("Ungueltige Bewertung")
            with connection() as c:
                style_intelligence.record_feedback(c,user_id=uid,query=query,word=word,vote=vote)
            respond(h,200,{"ok":True,"message":"Danke! Deine Bewertung hilft uns, die Reimvorschläge zu verbessern."})
        elif kind == "favorites":
            d = read_json(h)
            word = trim(d.get("word"), 90)
            if not word:
                raise ValueError("Wort fehlt.")
            with connection() as c:
                if d.get("remove"):
                    c.execute("DELETE FROM rf_favorites WHERE user_id=? AND word=?", (uid,word))
                else:
                    c.execute("INSERT OR IGNORE INTO rf_favorites(user_id,word) VALUES(?,?)", (uid,word))
            respond(h, 200, {"ok": True})
        elif kind == "scores":
            d = read_json(h)
            score, bpm, mode = int(d.get("score", -1)), int(d.get("bpm", 0)), d.get("mode")
            if not 0 <= score <= 100 or bpm not in (80,92,110,140) or mode not in ("tap","mic"):
                raise ValueError("Ungültiges Spielergebnis.")
            # Client results are unverified. Store only personal best, not competitive points.
            with connection() as c:
                c.execute("""INSERT INTO rf_scores(user_id,bpm,mode,best,updated_at)
                    VALUES(?,?,?,?,?) ON CONFLICT(user_id,bpm,mode)
                    DO UPDATE SET best=MAX(best,excluded.best),updated_at=excluded.updated_at""",
                    (uid,bpm,mode,score,int(time.time())))
            respond(h, 200, {"ok": True})
        elif kind == "beats":
            if not request_allowed(h, "uploads-" + str(uid), 8, 3600):
                respond(h, 429, {"error": "UPLOAD_LIMIT"})
                return True
            fields, audio, mime, ext = read_audio(h)
            title = trim(fields.get("title"), 80)
            kind_value = fields.get("kind")
            license_value = fields.get("license")
            try:
                bpm = int(fields.get("bpm", "0"))
            except ValueError:
                bpm = 0
            if (not title or kind_value not in ("Beat","Sample")
                    or license_value not in ("Free Use","Non Commercial","Commercial License")
                    or not 40 <= bpm <= 240 or fields.get("rights") != "yes"):
                raise ValueError("Titel, BPM, Lizenz und Rechtebestätigung sind erforderlich.")
            with connection() as c:
                used=c.execute("SELECT COUNT(*),COALESCE(SUM(bytes),0) FROM rf_beats WHERE user_id=?",(uid,)).fetchone()
            if used[0]>=25 or used[1]+len(audio)>200*1024*1024:
                respond(h,409,{"error":"STORAGE_QUOTA","message":"Uploadlimit erreicht (25 Dateien, 200 MB). Bitte alte Dateien löschen."})
                return True
            stored = secrets.token_hex(24) + ext
            file = MEDIA_DIR / stored
            try:
                with file.open("xb") as stream:
                    stream.write(audio)
                with connection() as c:
                    c.execute("""INSERT INTO rf_beats
                        (user_id,title,kind,bpm,license,stored_name,mime,bytes,created_at)
                        VALUES(?,?,?,?,?,?,?,?,?)""",
                        (uid,title,kind_value,bpm,license_value,stored,mime,len(audio),int(time.time())))
                    c.execute("UPDATE rf_beats SET hidden=1 WHERE stored_name=?", (stored,))
            except Exception:
                file.unlink(missing_ok=True)
                raise
            respond(h, 201, {"ok": True})
        elif kind == "delete-beat":
            d = read_json(h)
            bid = int(d.get("id", 0))
            with connection() as c:
                row = c.execute("SELECT user_id,stored_name FROM rf_beats WHERE id=?", (bid,)).fetchone()
                if not row or (row["user_id"] != uid and user["role"] != "admin"):
                    respond(h, 404, {"error": "NOT_FOUND"})
                    return True
                c.execute("DELETE FROM rf_beats WHERE id=?", (bid,))
            (MEDIA_DIR / row["stored_name"]).unlink(missing_ok=True)
            respond(h, 200, {"ok": True})
        elif kind == "block-user":
            d = read_json(h)
            target = int(d.get("user_id",0))
            if target <= 0 or target == uid:
                raise ValueError("Ungültiges Konto.")
            with connection() as c:
                found = c.execute("SELECT 1 FROM rf_users WHERE id=?", (target,)).fetchone()
                if not found:
                    respond(h,404,{"error":"NOT_FOUND"})
                    return True
                if d.get("remove"):
                    c.execute("DELETE FROM rf_blocks WHERE blocker_id=? AND blocked_id=?", (uid,target))
                else:
                    c.execute("INSERT OR IGNORE INTO rf_blocks(blocker_id,blocked_id) VALUES(?,?)",(uid,target))
            respond(h,200,{"ok":True})
        elif kind == "set-tester":
            if user["role"] != "admin":
                respond(h,403,{"error":"ADMIN_REQUIRED"})
                return True
            d=read_json(h)
            target=int(d.get("user_id",0))
            role=d.get("role")
            if role not in ("member","tester") or target<=0 or target==uid:
                raise ValueError("Ungültige Rollenzuweisung.")
            with connection() as c:
                changed=c.execute("UPDATE rf_users SET role=? WHERE id=? AND role IN ('member','tester')",(role,target)).rowcount
            if not changed:
                respond(h,404,{"error":"NOT_FOUND"})
                return True
            respond(h,200,{"ok":True})
        elif kind == "report":
            d = read_json(h)
            category, reason = d.get("kind"), trim(d.get("reason"), 500)
            object_id = int(d.get("id", 0))
            if category not in ("beat", "submission") or not reason or object_id <= 0:
                raise ValueError("Meldung unvollständig.")
            with connection() as c:
                c.execute("""INSERT INTO rf_reports(user_id,kind,content_id,reason,created_at)
                             VALUES(?,?,?,?,?)""", (uid,category,object_id,reason,int(time.time())))
            respond(h, 201, {"ok": True})
        elif kind == "moderate":
            if user["role"] != "admin":
                respond(h, 403, {"error": "ADMIN_REQUIRED"})
                return True
            d = read_json(h)
            category, object_id = d.get("kind"), int(d.get("id", 0))
            with connection() as c:
                decision=d.get("decision","hide")
                if decision not in ("hide","approve"):
                    raise ValueError("Ungültige Moderation.")
                if category == "beat":
                    c.execute("UPDATE rf_beats SET hidden=? WHERE id=?", (0 if decision=="approve" else 1,object_id))
                elif category == "submission":
                    c.execute("UPDATE rf_submissions SET status=? WHERE id=?", ("accepted" if decision=="approve" else "rejected",object_id))
                else:
                    raise ValueError("Unbekannter Inhalt.")
                c.execute("UPDATE rf_reports SET status='resolved' WHERE kind=? AND content_id=?", (category,object_id))
            respond(h, 200, {"ok": True})
        else:
            respond(h, 404, {"error": "NOT_FOUND"})
    except (ValueError, TypeError, json.JSONDecodeError):
        respond(h, 400, {"error": "BAD_INPUT", "message": "Bitte Eingaben prüfen."})
    except sqlite3.Error:
        respond(h, 503, {"error": "DB_UNAVAILABLE", "message": "Datenbank vorübergehend nicht erreichbar."})
    except Exception as exc:
        print("platform error:", type(exc).__name__, flush=True)
        respond(h, 500, {"error": "INTERNAL_ERROR"})
    return True


if __name__ == "__main__":
    initialize()
    print("Platform database is ready:", DATABASE)

