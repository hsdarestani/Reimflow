"""Reimflow Academy, Creative Studio and sandbox marketplace."""
import functools
import hashlib
import io
import math
import random
import re
import secrets
import sqlite3
import time
import wave
from array import array
from contextlib import contextmanager
from email.parser import BytesParser
from email.policy import default
from http.cookies import SimpleCookie
from urllib.parse import urlsplit

THEMES = ("original", "studio", "pro")
DEMO = {
    "fan": (-1, "Mira Takt", "Lernt Flow und Storytelling."),
    "creator": (-2, "Nachtzeile", "Schreibt Geschichten aus der Nachtschicht."),
    "producer": (-3, "Kiesel Audio", "Dusty Drums und warme Basslinien."),
    "admin": (-4, "Reimflow Redaktion", "Moderiert diesen Präsentationsbereich."),
}
LICENSES = {
    "free": ("Kostenlos", "Demo-Kondition: private Übung mit Urheberangabe."),
    "basic": ("Basic Lease", "Demo-Kondition: nicht exklusiv für einen Track."),
    "premium": ("Premium Lease", "Demo-Kondition: nicht exklusiv für einen Track und dessen Videofassung."),
    "exclusive": ("Exklusiv", "Beendet weitere Demo-Verkäufe. Bestehende Demo-Lizenzen bleiben bestehen."),
}
COURSES = [
    ("Fundament", "anfänger", "Setze Reime bewusst und bleib im Takt.", [
        ("Endreime mit Wirkung", "Setze das Reimwort auf die letzte betonte Silbe. Lies „Ich höre, wie die Stadt erwacht / mein Fenster gibt den Blick frei auf die Nacht“ laut. Hör auf den Klang ab dem betonten Vokal.", "Schreibe vier Zeilen mit zwei verschiedenen Paarreimen."),
        ("Flow und Rhythmus", "Klopfe bei 84 BPM vier gleichmäßige Schläge. Sprich zuerst eine kurze Zeile pro Takt. Beginne beim zweiten Durchgang auf Schlag zwei. Lass Platz zum Atmen.", "Schreibe vier Zeilen, die du mit zwei unterschiedlichen Einsätzen rappen kannst."),
    ]),
    ("Erzähl deine Szene", "mittelstufe", "Hörbare Bilder, Mehrsilber und eine Hook mit Perspektive.", [
        ("Mehrsilbige Reime", "Achte auf Vokalfolge und Betonung. „kalte Tage“ und „alte Frage“ teilen mehrere hörbare Teile. Sprich beide Phrasen, bevor du sie einsetzt.", "Schreibe vier Zeilen mit zwei mehrsilbigen Reimpaaren."),
        ("Songwriting und Storytelling", "Wähle einen Ort, einen Gegenstand und eine Entscheidung. Beginne mitten in einer Handlung. Wiederhole in der Hook den Gedanken, der nach dem letzten Takt bleiben soll.", "Schreibe vier konkrete Zeilen und eine kurze Hook."),
    ]),
    ("Auftritt und Aufnahme", "fortgeschritten", "Überarbeite Punchlines und bring deinen Part ans Mikrofon.", [
        ("Punchlines und Wortspiele", "Lass die ersten Zeilen eine Erwartung aufbauen. Drehe erst am Schluss die Bedeutung eines Wortes. Lies den Aufbau ohne Betonung vor: Die Wendung sollte trotzdem verständlich sein.", "Schreibe vier Zeilen, deren letzte Zeile eine Doppeldeutigkeit auflöst."),
        ("Recording und Performance", "Nimm zwei Takes bei gleicher Lautstärke auf. Setze im ersten Take markante Akzente und lass im zweiten mehr Pausen. Vergleiche Verständlichkeit, Konsonanten und Timing.", "Schreibe vier Zeilen und teste sie mit der Aufnahmefunktion im Studio."),
    ]),
    ("Masterclass: Der zweite Take", "fortgeschritten", "Exklusiver Workshop der Reimflow Redaktion.", [
        ("Dynamik und Präsenz", "Lass im ersten Take die Stimme dicht am Beat. Wähle im zweiten nur zwei Wörter pro Zeile für deutliche Akzente. Höre beide Takes ohne Beat und markiere freie Stellen für Betonungen.", "Schreibe vier Zeilen, markiere die Akzente und nimm zwei Varianten auf."),
    ]),
]


def initialize(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS rf_ec_demos (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT UNIQUE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rf_ec_preferences (
        user_id INTEGER PRIMARY KEY REFERENCES rf_users(id) ON DELETE CASCADE, theme TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rf_ec_courses (
        id INTEGER PRIMARY KEY, scope INTEGER NOT NULL, title TEXT NOT NULL, level TEXT NOT NULL, description TEXT NOT NULL, access TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rf_ec_lessons (
        id INTEGER PRIMARY KEY, course_id INTEGER NOT NULL REFERENCES rf_ec_courses(id) ON DELETE CASCADE,
        title TEXT NOT NULL, content TEXT NOT NULL, exercise TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rf_ec_course_editorial (
        course_id INTEGER PRIMARY KEY REFERENCES rf_ec_courses(id) ON DELETE CASCADE,
        instructor_name TEXT NOT NULL, instructor_bio TEXT NOT NULL, outcomes TEXT NOT NULL,
        cover_url TEXT NOT NULL, trailer_url TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rf_ec_lesson_video (
        lesson_id INTEGER PRIMARY KEY REFERENCES rf_ec_lessons(id) ON DELETE CASCADE,
        recording_url TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rf_ec_enrollments (
        scope INTEGER NOT NULL, owner INTEGER NOT NULL, course_id INTEGER NOT NULL REFERENCES rf_ec_courses(id) ON DELETE CASCADE,
        PRIMARY KEY(scope,owner,course_id));
    CREATE TABLE IF NOT EXISTS rf_ec_progress (
        scope INTEGER NOT NULL, owner INTEGER NOT NULL, lesson_id INTEGER NOT NULL REFERENCES rf_ec_lessons(id) ON DELETE CASCADE,
        PRIMARY KEY(scope,owner,lesson_id));
    CREATE TABLE IF NOT EXISTS rf_ec_beats (
        id INTEGER PRIMARY KEY, scope INTEGER NOT NULL, owner INTEGER NOT NULL, title TEXT NOT NULL, bpm INTEGER NOT NULL,
        musical_key TEXT NOT NULL, genre TEXT NOT NULL, mood TEXT NOT NULL, description TEXT NOT NULL,
        master TEXT NOT NULL, preview TEXT NOT NULL, cover TEXT NOT NULL, status TEXT NOT NULL, access TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS rf_ec_beats_scope ON rf_ec_beats(scope,status,id);
    CREATE TABLE IF NOT EXISTS rf_ec_licenses (
        beat_id INTEGER NOT NULL REFERENCES rf_ec_beats(id) ON DELETE CASCADE,
        tier TEXT NOT NULL, cents INTEGER NOT NULL, PRIMARY KEY(beat_id,tier));
    CREATE TABLE IF NOT EXISTS rf_ec_orders (
        id INTEGER PRIMARY KEY, scope INTEGER NOT NULL, buyer INTEGER NOT NULL, beat_id INTEGER NOT NULL REFERENCES rf_ec_beats(id),
        tier TEXT NOT NULL, cents INTEGER NOT NULL, commission INTEGER NOT NULL, terms TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active', created INTEGER NOT NULL, dispute TEXT NOT NULL DEFAULT '');
    CREATE UNIQUE INDEX IF NOT EXISTS rf_ec_active_order ON rf_ec_orders(scope,buyer,beat_id,tier) WHERE status!='refunded';
    CREATE TABLE IF NOT EXISTS rf_ec_bookmarks (
        scope INTEGER NOT NULL, owner INTEGER NOT NULL, beat_id INTEGER NOT NULL REFERENCES rf_ec_beats(id) ON DELETE CASCADE,
        PRIMARY KEY(scope,owner,beat_id));
    CREATE INDEX IF NOT EXISTS rf_ec_bookmarks_beat ON rf_ec_bookmarks(beat_id);
    CREATE TABLE IF NOT EXISTS rf_ec_projects (
        id INTEGER PRIMARY KEY, scope INTEGER NOT NULL, owner INTEGER NOT NULL, title TEXT NOT NULL,
        verse TEXT NOT NULL, hook TEXT NOT NULL, bpm INTEGER NOT NULL,
        beat_id INTEGER REFERENCES rf_ec_beats(id) ON DELETE SET NULL, recording TEXT, updated INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS rf_ec_projects_owner ON rf_ec_projects(scope,owner,id);
    CREATE TABLE IF NOT EXISTS rf_ec_notes (
        scope INTEGER NOT NULL, owner INTEGER NOT NULL, word TEXT NOT NULL, note TEXT NOT NULL, PRIMARY KEY(scope,owner,word));
    CREATE TABLE IF NOT EXISTS rf_ec_challenges (
        id INTEGER PRIMARY KEY, scope INTEGER NOT NULL, title TEXT NOT NULL, brief TEXT NOT NULL, week INTEGER NOT NULL,
        event_type TEXT NOT NULL DEFAULT 'weekly');
    CREATE TABLE IF NOT EXISTS rf_ec_work (
        id INTEGER PRIMARY KEY, scope INTEGER NOT NULL, owner INTEGER NOT NULL,
        challenge_id INTEGER REFERENCES rf_ec_challenges(id) ON DELETE CASCADE,
        title TEXT NOT NULL, text TEXT NOT NULL, recording TEXT, status TEXT NOT NULL, feedback TEXT NOT NULL DEFAULT '');
    CREATE UNIQUE INDEX IF NOT EXISTS rf_ec_one_challenge_entry ON rf_ec_work(scope,owner,challenge_id);
    CREATE TABLE IF NOT EXISTS rf_ec_reports (
        id INTEGER PRIMARY KEY, scope INTEGER NOT NULL, owner INTEGER NOT NULL, beat_id INTEGER NOT NULL REFERENCES rf_ec_beats(id),
        reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open');
    CREATE TABLE IF NOT EXISTS rf_ec_memberships (
        scope INTEGER NOT NULL, owner INTEGER NOT NULL, access TEXT NOT NULL DEFAULT 'free', verified INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(scope,owner));
    CREATE TABLE IF NOT EXISTS rf_ec_live_classes (
        id INTEGER PRIMARY KEY, scope INTEGER NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
        starts INTEGER NOT NULL, duration INTEGER NOT NULL, seats INTEGER NOT NULL, cents INTEGER NOT NULL,
        join_url TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'scheduled');
    CREATE INDEX IF NOT EXISTS rf_ec_live_schedule ON rf_ec_live_classes(scope, starts);
    CREATE TABLE IF NOT EXISTS rf_ec_live_bookings (
        class_id INTEGER NOT NULL REFERENCES rf_ec_live_classes(id) ON DELETE CASCADE,
        owner INTEGER NOT NULL, cents INTEGER NOT NULL, created INTEGER NOT NULL,
        PRIMARY KEY(class_id,owner));
    CREATE TABLE IF NOT EXISTS rf_ec_live_chat (
        id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL REFERENCES rf_ec_live_classes(id) ON DELETE CASCADE,
        owner INTEGER NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS rf_ec_live_chat_class ON rf_ec_live_chat(class_id,id DESC);
    CREATE TABLE IF NOT EXISTS rf_ec_settings (
        scope INTEGER PRIMARY KEY, commission INTEGER NOT NULL, benefit TEXT NOT NULL, mentorship INTEGER NOT NULL);
    """)
    c.execute("BEGIN IMMEDIATE")
    for table, field, definition in (
        ("orders","dispute","TEXT NOT NULL DEFAULT ''"),("challenges","event_type","TEXT NOT NULL DEFAULT 'weekly'"),
    ):
        if field not in {row["name"] for row in c.execute(f"PRAGMA table_info(rf_ec_{table})")}:
            c.execute(f"ALTER TABLE rf_ec_{table} ADD COLUMN {field} {definition}")
    seed_curriculum(c, 0)
    seed_challenge(c, 0)


def seed_curriculum(c, scope):
    if not c.execute("SELECT 1 FROM rf_ec_courses WHERE scope=?", (scope,)).fetchone():
        for title, level, desc, lessons in COURSES:
            cid = c.execute("INSERT INTO rf_ec_courses (scope,title,level,description,access) VALUES(?,?,?,?,?)",
                            (scope, title, level, desc, "exclusive" if title.startswith("Masterclass") else "free")).lastrowid
            c.executemany("INSERT INTO rf_ec_lessons (course_id,title,content,exercise) VALUES(?,?,?,?)",
                          [(cid, *lesson) for lesson in lessons])
    c.execute("""INSERT OR IGNORE INTO rf_ec_course_editorial
                 SELECT id,'Reimflow Redaktion','','','','' FROM rf_ec_courses
                 WHERE scope=? AND title=? AND description=?""", (scope,COURSES[-1][0],COURSES[-1][2]))
    c.execute("INSERT OR IGNORE INTO rf_ec_settings VALUES(?,15,?,0)",
              (scope, "Exklusive Masterclasses, kuratierte Beats und Feedback von der Redaktion."))


def week_start(now=None):
    days = int(time.time() if now is None else now) // 86400
    return days - (days + 3) % 7


def seed_challenge(c, scope):
    week = week_start()
    options = [
        ("Vier Takte, eine Szene", "Wähle einen Ort und ein Geräusch. Erzähle in vier Zeilen, was sich verändert."),
        ("Der späte Reim", "Schreibe vier Zeilen und setze das zweite Reimpaar mitten in die letzte Zeile."),
        ("Perspektivwechsel", "Schreib zwei Zeilen aus deiner Sicht und zwei aus der Sicht eines Gegenstands."),
        ("Die Pause spricht", "Schreib vier Takte mit einer vollen Pause. Nutze sie vor der letzten Wendung."),
    ]
    title, brief = options[(week + 3) // 7 % len(options)]
    c.execute("""INSERT INTO rf_ec_challenges(scope,title,brief,week) SELECT ?,?,?,?
                 WHERE NOT EXISTS (SELECT 1 FROM rf_ec_challenges WHERE scope=? AND week=?)""",
              (scope, title, brief, week, scope, week))


def seed_live_demo(c, scope):
    if c.execute("SELECT 1 FROM rf_ec_live_classes WHERE scope=?",(scope,)).fetchone():
        return
    now = int(time.time())
    c.execute("""INSERT INTO rf_ec_live_classes(scope,title,description,starts,duration,seats,cents)
                 VALUES(?,?,?,?,?,?,?)""",
              (scope,"Live-Workshop: Flow im Takt",
               "Übe Betonung und Pausen in vier Takten. Im Demo-Klassenraum kannst du Fragen schreiben und als Demo-Admin antworten.",
               now+60,45,20,1900))
    c.execute("""INSERT INTO rf_ec_live_classes(scope,title,description,starts,duration,seats,cents)
                 VALUES(?,?,?,?,?,?,?)""",
              (scope,"Sprechstunde: Deine erste Hook","Bring eine Hook mit und hole dir Feedback zur Struktur.",
               now+7*86400,30,12,0))


def seed_demo(c, scope):
    seed_live_demo(c,scope)
    seed_curriculum(c, scope)
    seed_challenge(c, scope)
    c.execute("""INSERT INTO rf_ec_challenges(scope,title,brief,week,event_type) VALUES(?,?,?,?, 'competition')""",
              (scope,"Open Mic: Nachtlinien","Bring eine Nachtszene in vier Takten auf den Punkt. Die Redaktion hebt ausgewählte Beiträge im Creator Hub hervor.",week_start()))
    c.execute("INSERT INTO rf_ec_memberships VALUES(?, -2, 'exclusive', 0), (?, -3, 'premium', 1)", (scope, scope))
    for title,bpm,key,genre,mood,kind,access in (
        ("Kopfsteinpflaster", 88, "D-Moll", "Boom Bap", "Warm", "dust", "free"),
        ("Fenster nach Norden", 138, "F-Moll", "Trap", "Düster", "north", "free"),
        ("Blaue Stunde", 104, "A-Moll", "Lo-Fi", "Ruhig", "blue", "exclusive"),
    ):
        bid = c.execute("""INSERT INTO rf_ec_beats(scope,owner,title,bpm,musical_key,genre,mood,description,master,preview,cover,status,access)
            VALUES(?,-3,?,?,?,?,?,? ,?,?,'','published',?)""",
            (scope,title,bpm,key,genre,mood,"Originaler, synthetisch produzierter Präsentationsbeat.",kind,kind,access)).lastrowid
        c.executemany("INSERT INTO rf_ec_licenses VALUES(?,?,?)",
                      [(bid, tier, cents) for tier,cents in zip(LICENSES, (0, 1900, 3900, 12900))])
    bid = c.execute("SELECT MIN(id) FROM rf_ec_beats WHERE scope=?", (scope,)).fetchone()[0]
    c.execute("""INSERT INTO rf_ec_projects(scope,owner,title,verse,hook,bpm,beat_id,updated)
                 VALUES(?,-2,'Nachtschicht',?,?,88,?,?)""",
              (scope, "Die Bahn ist leer, der Regen zeichnet Linien\nIch zähl die Fenster, meine Stadt zieht leis vorüber",
               "Ich seh noch Licht, wenn alle Straßen schweigen", bid, int(time.time())))
    cid, lesson = c.execute("""SELECT course_id,l.id FROM rf_ec_lessons l JOIN rf_ec_courses c ON c.id=l.course_id
                              WHERE c.scope=? ORDER BY l.id LIMIT 1""", (scope,)).fetchone()
    c.execute("INSERT INTO rf_ec_enrollments VALUES(?,-1,?)", (scope, cid))
    c.execute("INSERT INTO rf_ec_progress VALUES(?,-1,?)", (scope, lesson))
    c.execute("""INSERT INTO rf_ec_orders(scope,buyer,beat_id,tier,cents,commission,terms,created)
                 VALUES(?,-2,?,'basic',1900,285,?,?)""", (scope,bid,LICENSES["basic"][1],int(time.time())))
    c.execute("""INSERT INTO rf_ec_work(scope,owner,title,text,status,feedback)
                 VALUES(?,-2,'Ein Licht bleibt an',?,'featured','Starker Einstieg über das Geräusch der Bahn.')""",
              (scope, "Das letzte Gleis erzählt vom ersten Licht.\nIch trag den Beat nach Haus, er trägt auch mich."))


def demo_cookie(value, h, age=7200):
    secure = "" if h.headers.get("Host","").startswith(("localhost:", "127.0.0.1:")) else "Secure; "
    return "rf_demo=" + value + "; Path=/api/platform/ec; HttpOnly; " + secure + "SameSite=Lax; Max-Age=" + str(age)


def actor(h, p):
    cookies = SimpleCookie()
    try:
        cookies.load(h.headers.get("Cookie", ""))
        token, role = cookies["rf_demo"].value.split(".", 1)
        if role in DEMO and re.fullmatch(r"[a-f0-9]{64}", token):
            with p.connection() as c:
                row = c.execute("SELECT id FROM rf_ec_demos WHERE token=? AND expires>?",
                                (hashlib.sha256(token.encode()).hexdigest(), int(time.time()))).fetchone()
            if row:
                uid, name, bio = DEMO[role]
                return row[0], {"id":uid, "display_name":name, "username":role, "bio":bio, "role":role,
                                "persona":"producer" if role=="producer" else "rapper", "email_verified":1}, token
    except (KeyError, ValueError):
        pass
    return 0, p.current_user(h), None


def rows(c, sql, args=()):
    return [dict(row) for row in c.execute(sql, args)]


def membership(c, scope, uid):
    row = c.execute("SELECT access,verified FROM rf_ec_memberships WHERE scope=? AND owner=?", (scope,uid)).fetchone()
    return dict(row) if row else {"access":"free", "verified":0}


def access_allowed(access, own):
    return ("free","premium","exclusive").index(own) >= ("free","premium","exclusive").index(access)


def author(c, scope, uid):
    if scope:
        return next(({"display_name":name,"bio":bio,"username":role}
                     for role,(actor_id,name,bio) in DEMO.items() if actor_id==uid), {})
    row = c.execute("SELECT display_name,bio,username FROM rf_users WHERE id=?", (uid,)).fetchone()
    return dict(row) if row else {}


def settings(c, scope):
    return dict(c.execute("SELECT commission,benefit,mentorship FROM rf_ec_settings WHERE scope=?", (scope,)).fetchone())


def courses(c, scope, uid, access, is_admin):
    data = rows(c, """SELECT course.*, editor.instructor_name, editor.instructor_bio, editor.outcomes,
                            editor.cover_url, editor.trailer_url
                       FROM rf_ec_courses course LEFT JOIN rf_ec_course_editorial editor ON editor.course_id=course.id
                       WHERE course.scope=? ORDER BY course.id""", (scope,))
    for course in data:
        course["locked"] = not (is_admin or access_allowed(course["access"],access))
        course["enrolled"] = bool(c.execute("SELECT 1 FROM rf_ec_enrollments WHERE scope=? AND owner=? AND course_id=?",
                                           (scope,uid,course["id"])).fetchone())
        fields = "l.id,l.title" if course["locked"] else "l.id,l.title,l.content,l.exercise"
        can_watch = not course["locked"] and (course["enrolled"] or is_admin)
        course["lessons"] = rows(c, f"""SELECT {fields},
            CASE WHEN ? THEN v.recording_url ELSE NULL END AS recording_url,
            EXISTS(SELECT 1 FROM rf_ec_progress p WHERE p.scope=? AND p.owner=? AND p.lesson_id=l.id) AS completed
            FROM rf_ec_lessons l LEFT JOIN rf_ec_lesson_video v ON v.lesson_id=l.id
            WHERE l.course_id=? ORDER BY l.id""", (can_watch,scope,uid,course["id"]))
    return data


def catalog(c, scope, uid, access):
    beats = rows(c, """SELECT id,owner,title,bpm,musical_key,genre,mood,description,status,access,
            cover<>'' AS has_cover,
            EXISTS(SELECT 1 FROM rf_ec_bookmarks WHERE scope=? AND owner=? AND beat_id=b.id) AS favorite,
            EXISTS(SELECT 1 FROM rf_ec_orders WHERE scope=? AND beat_id=b.id AND tier='exclusive' AND status!='refunded') AS sold
            FROM rf_ec_beats b WHERE scope=? AND (status='published' OR owner=?)
            AND (?<>0 OR NOT EXISTS(SELECT 1 FROM rf_blocks WHERE blocker_id=? AND blocked_id=b.owner))
            ORDER BY b.id DESC LIMIT 150""", (scope,uid,scope,scope,uid,scope,uid))
    for beat in beats:
        count = c.execute("SELECT COUNT(*) FROM rf_ec_bookmarks WHERE beat_id=?", (beat["id"],)).fetchone()[0]
        if count >= 3:
            beat["favorite_count"] = count
        beat["producer"] = author(c,scope,beat["owner"])
        beat["verified"] = membership(c,scope,beat["owner"])["verified"]
        beat["locked"] = not access_allowed(beat["access"],access) and beat["owner"] != uid
        beat["licenses"] = rows(c, "SELECT tier,cents FROM rf_ec_licenses WHERE beat_id=? ORDER BY cents,tier", (beat["id"],))
    return beats


def snapshot(c, scope, user):
    uid = user["id"] if user else 0
    is_admin = bool(user and user["role"]=="admin")
    own = membership(c,scope,uid)
    work = rows(c, """SELECT id,owner,challenge_id,title,text,status,recording IS NOT NULL AS has_recording,
                    CASE WHEN owner=? THEN feedback ELSE '' END AS feedback
                    FROM rf_ec_work WHERE scope=? AND (status IN ('published','featured') OR owner=?)
                    AND (?<>0 OR NOT EXISTS(SELECT 1 FROM rf_blocks WHERE blocker_id=? AND blocked_id=owner))
                    ORDER BY status='featured' DESC,id DESC LIMIT 80""", (uid,scope,uid,scope,uid))
    for item in work:
        item["author"] = author(c,scope,item["owner"])
    leaders = rows(c, """SELECT owner,COUNT(*) * 25 AS xp FROM rf_ec_progress WHERE scope=?
                         AND (?<>0 OR NOT EXISTS(SELECT 1 FROM rf_blocks WHERE blocker_id=? AND blocked_id=owner))
                         GROUP BY owner ORDER BY xp DESC,owner LIMIT 10""", (scope,scope,uid))
    for item in leaders:
        item["author"] = author(c,scope,item["owner"])
    project_data = rows(c, """SELECT id,title,verse,hook,bpm,beat_id,recording IS NOT NULL AS has_recording,updated
                             FROM rf_ec_projects WHERE scope=? AND owner=? ORDER BY updated DESC,id DESC""", (scope,uid))
    orders = rows(c, """SELECT o.id,o.buyer,o.tier,o.cents,o.commission,o.status,o.terms,b.title,b.owner,o.created,
                              CASE WHEN o.buyer=? OR ? THEN o.dispute ELSE '' END AS dispute
                         FROM rf_ec_orders o JOIN rf_ec_beats b ON b.id=o.beat_id
                         WHERE o.scope=? AND (o.buyer=? OR b.owner=? OR ?) ORDER BY o.id DESC LIMIT 200""",
                  (uid,is_admin,scope,uid,uid,is_admin))
    moderation = {}
    if is_admin:
        moderation = {
            "beats": rows(c, """SELECT id,title,status,owner FROM rf_ec_beats WHERE scope=? ORDER BY id DESC LIMIT 100""", (scope,)),
            "work": rows(c, """SELECT id,title,text,status,recording IS NOT NULL AS has_recording,feedback FROM rf_ec_work
                               WHERE scope=? ORDER BY id DESC LIMIT 100""", (scope,)),
            "reports": rows(c, "SELECT id,beat_id,reason,status FROM rf_ec_reports WHERE scope=? ORDER BY id DESC LIMIT 100", (scope,)),
            "members": ([{"id":entry[0],"display_name":entry[1]} for entry in DEMO.values() if entry[0]!=uid] if scope else
                        rows(c, "SELECT id,display_name FROM rf_users ORDER BY id DESC LIMIT 100")),
        }
    completed = c.execute("SELECT COUNT(*) FROM rf_ec_progress WHERE scope=? AND owner=?", (scope,uid)).fetchone()[0]
    return {"ok":True,"demo":bool(scope),"user":user and {k:user[k] for k in ("id","username","display_name","persona","role")},
            "membership":own,"settings":settings(c,scope),"courses":courses(c,scope,uid,own["access"],is_admin),
            "live_classes":live_catalog(c,scope,uid,is_admin),
            "beats":catalog(c,scope,uid,own["access"]),"projects":project_data,
            "notes":rows(c,"SELECT word,note FROM rf_ec_notes WHERE scope=? AND owner=? ORDER BY word",(scope,uid)),
            "challenges":rows(c,"SELECT id,title,brief,week,event_type FROM rf_ec_challenges WHERE scope=? ORDER BY week DESC,id DESC LIMIT 12",(scope,)),
            "work":work,"orders":orders,"leaders":leaders,"moderation":moderation,"completed":completed,
            "xp":completed*25,"level":1+completed//4,
            "licenses":{key:{"title":value[0],"terms":value[1]} for key,value in LICENSES.items()}}


class Problem(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def found(row):
    if row is None:
        raise Problem(404, "Eintrag nicht gefunden.")
    return row


def allowed(condition, message="Dafür fehlt dir die Berechtigung."):
    if not condition:
        raise Problem(403, message)


def choice(value, options):
    if value not in options:
        raise ValueError("Ungültige Auswahl.")
    return value


def integer(value, low, high):
    number = int(value)
    if not low <= number <= high:
        raise ValueError(f"Wert muss zwischen {low} und {high} liegen.")
    return number


def content(data, key, limit, required=True):
    val = data.get(key,"")
    if not isinstance(val,str) or len(val) > limit or (required and not val.strip()):
        raise ValueError(f"Eingabe „{key}“ prüfen (maximal {limit} Zeichen).")
    return val.strip()


def entity(c, table, scope, value):
    return found(c.execute(f"SELECT * FROM rf_ec_{table} WHERE scope=? AND id=?", (scope,int(value))).fetchone())


def permitted_beat(c, scope, uid, beat, own, is_admin):
    blocked = not scope and uid and c.execute("SELECT 1 FROM rf_blocks WHERE blocker_id=? AND blocked_id=?",
                                              (uid,beat["owner"])).fetchone()
    if not (is_admin or beat["owner"] == uid or
            (beat["status"] == "published" and not blocked and access_allowed(beat["access"],own["access"]))):
        raise Problem(404,"Beat nicht verfügbar.")


def licenses(data):
    tiers = []
    for tier in LICENSES:
        if data.get(tier) not in (None,""):
            cents = integer(data[tier], 0 if tier=="free" else 1, 200000)
            if tier == "free" and cents != 0:
                raise ValueError("Die kostenlose Lizenz kostet 0.")
            tiers.append((tier,cents))
    if not tiers:
        raise ValueError("Wähle mindestens eine Lizenz.")
    return tiers


def beat_details(d):
    return (content(d,"title",80), integer(d.get("bpm"),40,240), content(d,"musical_key",24),
            content(d,"genre",48), content(d,"mood",48), content(d,"description",700,False),
            choice(d.get("access","free"), ("free","premium","exclusive")))


def order(c, scope, uid, d, access):
    beat = entity(c,"beats",scope,d.get("id"))
    tier = choice(d.get("tier"), LICENSES)
    if beat["owner"]==uid or beat["status"]!="published" or not access_allowed(beat["access"],access):
        raise Problem(403, "Diese Lizenz ist für dein Konto nicht verfügbar.")
    prior = c.execute("SELECT id FROM rf_ec_orders WHERE scope=? AND buyer=? AND beat_id=? AND tier=? AND status!='refunded'",
                      (scope,uid,beat["id"],tier)).fetchone()
    if prior:
        return {"id":prior[0]}
    if c.execute("SELECT 1 FROM rf_ec_orders WHERE beat_id=? AND tier='exclusive' AND status!='refunded'", (beat["id"],)).fetchone():
        raise Problem(409,"Für diesen Beat ist bereits eine exklusive Lizenz vergeben.")
    price = found(c.execute("SELECT cents FROM rf_ec_licenses WHERE beat_id=? AND tier=?", (beat["id"],tier)).fetchone())[0]
    if integer(d.get("cents"),0,200000) != price or d.get("accept") is not True:
        raise Problem(409,"Bitte bestätige Preis und Demo-Lizenz erneut.")
    commission = (price * settings(c,scope)["commission"] + 50) // 100
    key = c.execute("""INSERT INTO rf_ec_orders(scope,buyer,beat_id,tier,cents,commission,terms,created)
                       VALUES(?,?,?,?,?,?,?,?)""", (scope,uid,beat["id"],tier,price,commission,LICENSES[tier][1],int(time.time()))).lastrowid
    return {"id":key}


def text_feedback(d, p):
    import rhyme_lexicon
    verse = content(d,"text",6000)
    lines = [line.strip() for line in verse.splitlines() if line.strip()][:32]
    words = [re.findall(r"[\wäöüßÄÖÜ]+", line) for line in lines]
    counts = [sum(max(1,len(re.findall(r"[aeiouyäöü]+",w.lower()))) for w in parts) for parts in words]
    pairs = []
    if len(words) >= 2:
        endings = [parts[-1] for parts in words if parts]
        for a,b in list(zip(endings[::2],endings[1::2]))[:4]:
            ipa, source = rhyme_lexicon.pronunciation_info(a)
            other, _ = rhyme_lexicon.pronunciation_info(b)
            if not (ipa and other):
                continue
            candidates = rhyme_lexicon.retrieve_variants(a,ipa,source,limit=15)
            match = next((r["word"] for r in candidates if r["word"].casefold()==b.casefold()),None)
            pairs.append({"lines":[a,b],"verified_match":bool(match),
                          "suggestions":[r["word"] for r in candidates[:4]]})
    return {"syllables":counts,"pairs":pairs}


def file_upload(h, p):
    typ = h.headers.get("Content-Type","")
    size = integer(h.headers.get("Content-Length","0"),100,p.MAX_BODY)
    if not typ.startswith("multipart/form-data;") or "boundary=" not in typ:
        raise ValueError("Datei erforderlich.")
    message = BytesParser(policy=default).parsebytes(
        ("Content-Type: " + typ + "\r\nMIME-Version: 1.0\r\n\r\n").encode() + h.rfile.read(size))
    if not message.is_multipart():
        raise ValueError("Ungültiger Upload.")
    fields, files = {}, {}
    for part in message.iter_parts():
        name = part.get_param("name",header="content-disposition")
        raw = part.get_payload(decode=True) or b""
        if name in fields or name in files:
            raise ValueError("Mehrfacher Upload eines Feldes.")
        if name in ("master","preview","cover","recording") and raw:
            files[name] = raw
        elif name and not part.get_filename() and len(raw)<=4096:
            fields[name] = raw.decode("utf8").strip()
    return fields, files


def media_path(p, name):
    return p.MEDIA_DIR / ("ecosystem-" + name)


def save_file(p, bucket, raw, suffix):
    name = secrets.token_hex(24) + suffix
    target = media_path(p,name)
    bucket.append(target)
    with target.open("xb") as f:
        f.write(raw)
    return name


@contextmanager
def write_transaction(p):
    files = []
    try:
        with p.connection() as c:
            c.execute("BEGIN IMMEDIATE")
            yield c, files
    except Exception:
        for path in files:
            path.unlink(missing_ok=True)
        raise


def own_files(c, scope, uid):
    ids = []
    for table, fields in (("beats", "master,preview,cover"),("projects","recording"),("work","recording")):
        where = "scope=?" if uid is None else "scope=? AND owner=?"
        for row in c.execute(f"SELECT {fields} FROM rf_ec_{table} WHERE {where}", (scope,) if uid is None else (scope,uid)):
            ids.extend(value for value in row if value and "." in value)
    return ids


def remove_scope(c, scope):
    files = own_files(c,scope,None)
    for table in ("orders","reports","bookmarks","work","projects","beats","challenges","courses",
                  "memberships","settings","notes"):
        c.execute(f"DELETE FROM rf_ec_{table} WHERE scope=?",(scope,))
    c.execute("DELETE FROM rf_ec_live_classes WHERE scope=?",(scope,))
    c.execute("DELETE FROM rf_ec_demos WHERE id=?", (scope,))
    return files


def remove_user(c, uid):
    for table in ("live_bookings","live_chat"):
        c.execute(f"DELETE FROM rf_ec_{table} WHERE owner=? AND class_id IN (SELECT id FROM rf_ec_live_classes WHERE scope=0)", (uid,))
    files = [r[0] for r in c.execute(
        "SELECT recording FROM rf_ec_projects WHERE scope=0 AND owner=? AND recording IS NOT NULL", (uid,))]
    files += [r[0] for r in c.execute(
        "SELECT recording FROM rf_ec_work WHERE scope=0 AND owner=? AND recording IS NOT NULL", (uid,))]
    # Keep licensed media available to other buyers. Remove it from discovery and unlink the seller.
    c.execute("""UPDATE rf_ec_beats SET status='withdrawn',owner=0
        WHERE scope=0 AND owner=? AND id IN (
          SELECT beat_id FROM rf_ec_orders WHERE scope=0 AND status IN ('active','disputed') AND buyer<>?)
        """,(uid,uid))
    for row in c.execute("SELECT master,preview,cover FROM rf_ec_beats WHERE scope=0 AND owner=?",(uid,)):
        files.extend(name for name in row if name)
    c.execute("DELETE FROM rf_ec_orders WHERE scope=0 AND buyer=?",(uid,))
    for table in ("orders","reports"):
        c.execute(f"DELETE FROM rf_ec_{table} WHERE scope=0 AND beat_id IN (SELECT id FROM rf_ec_beats WHERE scope=0 AND owner=?)",(uid,))
    for table in ("reports","bookmarks","work","projects","beats","memberships","notes","progress","enrollments"):
        c.execute(f"DELETE FROM rf_ec_{table} WHERE scope=0 AND owner=?",(uid,))
    return files


def demo_action(h, p, route, scope, token, d):
    if route == "demo-exit":
        p.respond(h,200,{"ok":True},demo_cookie("",h,0))
        return
    role = choice(d.get("role","fan"),DEMO)
    if not token:
        if not p.request_allowed(h,"ecosystem-demo",12,3600):
            raise Problem(429,"Zu viele Präsentationssitzungen.")
        token = secrets.token_hex(32)
        with p.connection() as c:
            c.execute("BEGIN IMMEDIATE")
            expired = rows(c,"SELECT id FROM rf_ec_demos WHERE expires<=? LIMIT 20",(int(time.time()),))
            files = [name for row in expired for name in remove_scope(c,row["id"])]
            scope = c.execute("INSERT INTO rf_ec_demos(token,expires) VALUES(?,?)",
                              (hashlib.sha256(token.encode()).hexdigest(),int(time.time())+7200)).lastrowid
            seed_demo(c,scope)
        for name in files:
            media_path(p,name).unlink(missing_ok=True)
    p.respond(h,200,{"ok":True},demo_cookie(token+"."+role,h))


def live_status(row, now):
    if row["status"]=="cancelled":
        return "cancelled"
    if now >= row["starts"]+row["duration"]*60:
        return "ended"
    if now >= row["starts"]-600:
        return "open"
    return "scheduled"


def live_catalog(c, scope, uid, is_admin):
    now = int(time.time())
    classes = rows(c, """SELECT cl.id,cl.title,cl.description,cl.starts,cl.duration,cl.seats,cl.cents,cl.status,
                              slot.cents AS booked_cents,
                              (SELECT COUNT(*) FROM rf_ec_live_bookings WHERE class_id=cl.id) AS booked_seats
                         FROM rf_ec_live_classes cl LEFT JOIN rf_ec_live_bookings slot
                            ON slot.class_id=cl.id AND slot.owner=?
                         WHERE cl.scope=? AND (? OR slot.owner IS NOT NULL OR
                               (cl.status='scheduled' AND cl.starts+cl.duration*60>?))
                         ORDER BY cl.starts,cl.id LIMIT 100""", (uid,scope,is_admin,now))
    for item in classes:
        item["state"] = live_status(item,now)
    return classes


def participant_class(c, scope, user, cid, now):
    if not user:
        raise Problem(401,"Melde dich für den Klassenraum an.")
    row = entity(c,"live_classes",scope,cid)
    if user["role"]!="admin" and not c.execute("SELECT 1 FROM rf_ec_live_bookings WHERE class_id=? AND owner=?",
                                               (row["id"],user["id"])).fetchone():
        raise Problem(403,"Reserviere zuerst einen Platz für diesen Termin.")
    status = live_status(row,now)
    if status!="open":
        message = {"scheduled":"Der Raum öffnet zehn Minuten vor Beginn.",
                   "cancelled":"Dieser Termin wurde abgesagt.",
                   "ended":"Dieser Termin ist beendet."}
        raise Problem(409,message[status])
    return row


def class_room(c, scope, user, cid):
    row = participant_class(c,scope,user,cid,int(time.time()))
    messages = rows(c,"""SELECT id,owner,body,created FROM rf_ec_live_chat WHERE class_id=?
                         ORDER BY id DESC LIMIT 50""",(row["id"],))
    for item in messages:
        item["name"] = author(c,scope,item["owner"]).get("display_name","Reimflow")
        item.pop("owner")
    return {"ok":True,"title":row["title"],"join_url":row["join_url"],"messages":list(reversed(messages))}


def live_admin(c, scope, route, d):
    if route=="admin-live-cancel":
        row = entity(c,"live_classes",scope,d.get("id"))
        c.execute("UPDATE rf_ec_live_classes SET status='cancelled' WHERE id=?",(row["id"],))
        return {}
    if route!="admin-live-class":
        raise Problem(404,"Aktion nicht gefunden.")
    now = int(time.time())
    title = content(d,"title",100)
    description = content(d,"description",1500)
    starts = integer(d.get("starts"),1,now+366*86400)
    duration = integer(d.get("duration"),10,240)
    seats = integer(d.get("seats"),1,500)
    cents = integer(d.get("cents"),0,200000)
    url = content(d,"join_url",1000,False)
    if url:
        try:
            link = urlsplit(url)
            host = link.hostname or ""
            paths = {"meet.google.com":r"/[a-z]{3}-[a-z]{4}-[a-z]{3}",
                     "teams.microsoft.com":r"/l/meetup-join/.+",
                     "meet.jit.si":r"/[^/]+"}
            rule = paths.get(host)
            if host=="zoom.us" or host.endswith(".zoom.us"):
                rule = r"/(?:j|my)/[^/]+"
            supported = (not any(ch.isspace() or ord(ch)<32 for ch in url) and link.scheme=="https" and
                         not link.username and not link.password and link.port in (None,443) and
                         rule and re.fullmatch(rule,link.path.rstrip("/")))
        except ValueError:
            supported = False
        if not supported:
            raise Problem(400,"Verwende einen HTTPS-Teilnahmelink von Zoom, Google Meet, Teams oder Jitsi.")
    if not scope and not url:
        raise Problem(400,"Hinterlege einen Video-Teilnahmelink für den Termin.")
    values = (title,description,starts,duration,seats,cents,url)
    if d.get("id"):
        row = entity(c,"live_classes",scope,d["id"])
        if row["status"]=="cancelled" or live_status(row,now)=="ended":
            raise Problem(409,"Abgesagte und beendete Termine können nicht bearbeitet werden.")
        reserved = c.execute("SELECT COUNT(*) FROM rf_ec_live_bookings WHERE class_id=?",(row["id"],)).fetchone()[0]
        if seats<reserved:
            raise Problem(409,"Die Platzzahl darf gebuchte Plätze nicht unterschreiten.")
        if reserved and (starts!=row["starts"] or duration!=row["duration"]):
            raise Problem(409,"Sage den bestehenden Termin ab und erstelle einen Ersatztermin.")
        c.execute("""UPDATE rf_ec_live_classes SET title=?,description=?,starts=?,duration=?,seats=?,cents=?,join_url=?
                     WHERE id=?""",(*values,row["id"]))
        return {"id":row["id"]}
    if starts<now:
        raise Problem(400,"Wähle einen zukünftigen Beginn.")
    if c.execute("SELECT COUNT(*) FROM rf_ec_live_classes WHERE scope=? AND starts>=?",(scope,now)).fetchone()[0]>=100:
        raise Problem(409,"Zu viele geplante Termine.")
    cid = c.execute("""INSERT INTO rf_ec_live_classes(scope,title,description,starts,duration,seats,cents,join_url)
                       VALUES(?,?,?,?,?,?,?,?)""",(scope,*values)).lastrowid
    return {"id":cid}


def book_class(c, scope, uid, d):
    now = int(time.time())
    row = entity(c,"live_classes",scope,d.get("id"))
    cid = row["id"]
    if live_status(row,now) in ("cancelled","ended"):
        raise Problem(409,"Dieser Termin kann nicht mehr gebucht werden.")
    existing = c.execute("SELECT 1 FROM rf_ec_live_bookings WHERE class_id=? AND owner=?",(cid,uid)).fetchone()
    if existing:
        return {"id":cid}
    confirmed_price = integer(d.get("cents"),0,200000)
    if confirmed_price!=row["cents"] or d.get("accept") is not True:
        raise Problem(409,"Bestätige die aktuellen Buchungsdaten.")
    used = c.execute("SELECT COUNT(*) FROM rf_ec_live_bookings WHERE class_id=?",(cid,)).fetchone()[0]
    if used>=row["seats"]:
        raise Problem(409,"Alle Plätze für diesen Termin sind vergeben.")
    c.execute("INSERT INTO rf_ec_live_bookings VALUES(?,?,?,?)",(cid,uid,confirmed_price,now))
    return {"id":cid}


def update(c, p, written, discard, scope, user, route, d, uploads):
    uid = user["id"]
    is_admin = user["role"] == "admin"
    own = membership(c,scope,uid)
    result = {}
    if route == "live-book":
        return book_class(c,scope,uid,d)
    if route == "live-message":
        room = participant_class(c,scope,user,d.get("id"),int(time.time()))
        c.execute("INSERT INTO rf_ec_live_chat(class_id,owner,body,created) VALUES(?,?,?,?)",
                  (room["id"],uid,content(d,"body",600),int(time.time())))
        return {}
    if route == "project":
        bid = int(d.get("beat_id") or 0) or None
        if bid:
            permitted_beat(c,scope,uid,entity(c,"beats",scope,bid),own,is_admin)
        values = (content(d,"title",100),content(d,"verse",8000,False),content(d,"hook",4000,False),
                  integer(d.get("bpm"),40,240),bid,int(time.time()))
        if d.get("id"):
            changed = c.execute("""UPDATE rf_ec_projects SET title=?,verse=?,hook=?,bpm=?,beat_id=?,updated=?
                                WHERE scope=? AND owner=? AND id=?""", (*values,scope,uid,int(d["id"]))).rowcount
            if not changed:
                raise Problem(404,"Projekt nicht gefunden.")
            result["id"] = int(d["id"])
        else:
            if c.execute("SELECT COUNT(*) FROM rf_ec_projects WHERE scope=? AND owner=?", (scope,uid)).fetchone()[0]>=50:
                raise Problem(409,"Du kannst bis zu 50 Projekte speichern.")
            result["id"] = c.execute("""INSERT INTO rf_ec_projects(title,verse,hook,bpm,beat_id,updated,scope,owner)
                                        VALUES(?,?,?,?,?,?,?,?)""",(*values,scope,uid)).lastrowid
    elif route in ("project-delete","recording"):
        project = entity(c,"projects",scope,d.get("id"))
        if project["owner"] != uid:
            raise Problem(404,"Projekt nicht gefunden.")
        if project["recording"]:
            discard.append(project["recording"])
        if route == "project-delete":
            c.execute("DELETE FROM rf_ec_projects WHERE id=?",(project["id"],))
        else:
            raw = uploads.get("recording",b"") if uploads else b""
            if not (44 < len(raw) <= 1200000 and raw[:4]==b"RIFF" and raw[8:12]==b"WAVE"):
                raise ValueError("Speichere eine WAV-Aufnahme von maximal 36 Sekunden.")
            name = save_file(p,written,raw,".wav")
            c.execute("UPDATE rf_ec_projects SET recording=? WHERE id=?",(name,project["id"]))
    elif route == "note":
        word = content(d,"word",90)
        if d.get("remove") is True:
            c.execute("DELETE FROM rf_ec_notes WHERE scope=? AND owner=? AND word=?",(scope,uid,word))
        else:
            if c.execute("SELECT COUNT(*) FROM rf_ec_notes WHERE scope=? AND owner=?", (scope,uid)).fetchone()[0]>=400:
                if not c.execute("SELECT 1 FROM rf_ec_notes WHERE scope=? AND owner=? AND word=?", (scope,uid,word)).fetchone():
                    raise Problem(409,"Dein Reimheft ist voll.")
            c.execute("""INSERT INTO rf_ec_notes VALUES(?,?,?,?) ON CONFLICT(scope,owner,word)
                         DO UPDATE SET note=excluded.note""",(scope,uid,word,content(d,"note",500,False)))
    elif route in ("enroll","complete"):
        cid = int(d.get("course_id"))
        course = entity(c,"courses",scope,cid)
        allowed(is_admin or access_allowed(course["access"],own["access"]), "Dieser Kurs braucht einen freigeschalteten Zugang.")
        if route=="enroll":
            c.execute("INSERT OR IGNORE INTO rf_ec_enrollments VALUES(?,?,?)",(scope,uid,cid))
        else:
            allowed(c.execute("SELECT 1 FROM rf_ec_enrollments WHERE scope=? AND owner=? AND course_id=?",
                              (scope,uid,cid)).fetchone(), "Melde dich zuerst für diesen Kurs an.")
            lesson = found(c.execute("SELECT id FROM rf_ec_lessons WHERE id=? AND course_id=?", (int(d.get("lesson_id")),cid)).fetchone())
            if len(content(d,"answer",6000).split()) < 4:
                raise ValueError("Schreibe mindestens vier Wörter in deine Antwort.")
            c.execute("INSERT OR IGNORE INTO rf_ec_progress VALUES(?,?,?)",(scope,uid,lesson[0]))
    elif route in ("listing","listing-edit","listing-withdraw"):
        allowed(user["persona"]=="producer", "Wähle im Profil die Rolle Producer.")
        if route=="listing":
            if c.execute("SELECT COUNT(*) FROM rf_ec_beats WHERE scope=? AND owner=?", (scope,uid)).fetchone()[0]>=25:
                raise Problem(409,"Uploadlimit erreicht.")
            details, tiers = beat_details(d), licenses(d)
            if d.get("rights")!="yes":
                raise ValueError("Bestätige deine Rechte an Audio und Cover.")
            master, preview, cover = (uploads.get(k,b"") for k in ("master","preview","cover"))
            if not (0 < len(preview) <= min(2*1024*1024,len(master)-1) and len(master)<=p.MAX_AUDIO):
                raise ValueError("Lade eine separate, kürzere Hörprobe (maximal 2 MB) und einen Master hoch.")
            if preview in master or preview==master:
                raise ValueError("Die Hörprobe braucht eine separate Audiodatei.")
            cover_name = ""
            if cover:
                if len(cover)>512*1024:
                    raise ValueError("Cover maximal 512 KB.")
                if cover[:8]==b"\x89PNG\r\n\x1a\n":
                    suffix=".png"
                elif cover[:3]==b"\xff\xd8\xff":
                    suffix=".jpg"
                else:
                    raise ValueError("Cover als JPG oder PNG auswählen.")
                cover_name = save_file(p,written,cover,suffix)
            master_name = save_file(p,written,master,p.audio_type(master)[1])
            preview_name = save_file(p,written,preview,p.audio_type(preview)[1])
            bid = c.execute("""INSERT INTO rf_ec_beats(scope,owner,title,bpm,musical_key,genre,mood,description,access,master,preview,cover,status)
                               VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'pending')""",
                            (scope,uid,*details,master_name,preview_name,cover_name)).lastrowid
            c.executemany("INSERT INTO rf_ec_licenses VALUES(?,?,?)",[(bid,*tier) for tier in tiers])
            result["id"] = bid
        else:
            bid = int(d.get("id"))
            beat = entity(c,"beats",scope,bid)
            allowed(beat["owner"]==uid)
            if route=="listing-withdraw":
                c.execute("UPDATE rf_ec_beats SET status='withdrawn' WHERE id=?",(bid,))
            else:
                details, tiers = beat_details(d), licenses(d)
                c.execute("""UPDATE rf_ec_beats SET title=?,bpm=?,musical_key=?,genre=?,mood=?,description=?,access=?,status='pending' WHERE id=?""",
                          (*details,bid))
                c.execute("DELETE FROM rf_ec_licenses WHERE beat_id=?",(bid,))
                c.executemany("INSERT INTO rf_ec_licenses VALUES(?,?,?)",[(bid,*tier) for tier in tiers])
    elif route in ("bookmark","purchase","copyright"):
        beat = entity(c,"beats",scope,d.get("id"))
        if route!="copyright" or beat["status"]!="published":
            permitted_beat(c,scope,uid,beat,own,is_admin)
        if route=="bookmark":
            if d.get("remove") is True:
                c.execute("DELETE FROM rf_ec_bookmarks WHERE scope=? AND owner=? AND beat_id=?",(scope,uid,beat["id"]))
            else:
                c.execute("INSERT OR IGNORE INTO rf_ec_bookmarks VALUES(?,?,?)",(scope,uid,beat["id"]))
        elif route=="purchase":
            result = order(c,scope,uid,d,own["access"])
        else:
            c.execute("INSERT INTO rf_ec_reports(scope,owner,beat_id,reason) VALUES(?,?,?,?)",
                      (scope,uid,beat["id"],content(d,"reason",500)))
    elif route == "dispute":
        receipt = entity(c,"orders",scope,d.get("id"))
        allowed(receipt["buyer"]==uid)
        changed = c.execute("UPDATE rf_ec_orders SET status='disputed',dispute=? WHERE id=? AND status='active'",
                            (content(d,"reason",500),receipt["id"])).rowcount
        if not changed:
            raise Problem(409,"Für diese Bestellung läuft bereits eine Klärung oder Erstattung.")
    elif route == "submit-work":
        challenge_id = int(d.get("challenge_id") or 0) or None
        if challenge_id and entity(c,"challenges",scope,challenge_id)["week"]!=week_start():
            raise Problem(409,"Diese Wochen-Challenge ist abgeschlossen.")
        if c.execute("SELECT COUNT(*) FROM rf_ec_work WHERE scope=? AND owner=?", (scope,uid)).fetchone()[0]>=30:
            raise Problem(409,"Einreichungslimit erreicht.")
        title, verse = content(d,"title",100),content(d,"text",9000,False)
        recording = None
        if d.get("project_id"):
            project = entity(c,"projects",scope,d["project_id"])
            allowed(project["owner"]==uid)
            if project["recording"] and d.get("share_recording") is True:
                source = media_path(p,project["recording"]).read_bytes()
                recording = save_file(p,written,source,".wav")
        if (not verse and not recording) or d.get("consent") is not True:
            raise ValueError("Füge eine eigene Aufnahme oder einen eigenen Text hinzu und bestätige die Freigabe.")
        if challenge_id and c.execute("SELECT 1 FROM rf_ec_work WHERE scope=? AND owner=? AND challenge_id=?",
                                     (scope,uid,challenge_id)).fetchone():
            raise Problem(409,"Du hast für diese Challenge bereits etwas eingereicht.")
        c.execute("""INSERT INTO rf_ec_work(scope,owner,challenge_id,title,text,recording,status)
                     VALUES(?,?,?,?,?,?,'pending')""",(scope,uid,challenge_id,title,verse,recording))
    elif route == "work-withdraw":
        work = entity(c,"work",scope,d.get("id"))
        allowed(work["owner"]==uid)
        c.execute("DELETE FROM rf_ec_work WHERE id=?",(work["id"],))
        if work["recording"]:
            discard.append(work["recording"])
    elif route.startswith("admin-"):
        allowed(is_admin)
        return admin(c,scope,uid,route,d)
    else:
        raise Problem(404,"Aktion nicht gefunden.")
    return result


def media_url(data, key):
    url = content(data,key,1000,False)
    if not url:
        return ""
    link = urlsplit(url)
    if (link.scheme != "https" or not link.hostname or link.username or link.password or
            link.port not in (None,443) or any(ch.isspace() or ord(ch)<32 for ch in url) or "\\" in url):
        raise Problem(400,"Verwende einen gültigen HTTPS-Link für das Kursmedium.")
    return url


def admin(c, scope, uid, route, d):
    if route in ("admin-live-class","admin-live-cancel"):
        return live_admin(c,scope,route,d)
    if route == "admin-course":
        values = (content(d,"title",100),choice(d.get("level"),("anfänger","mittelstufe","fortgeschritten")),
                  content(d,"description",1000),choice(d.get("access"),("free","premium","exclusive")))
        if d.get("id"):
            item = entity(c,"courses",scope,d["id"])
            cid = item["id"]
            c.execute("UPDATE rf_ec_courses SET title=?,level=?,description=?,access=? WHERE id=?",(*values,cid))
        else:
            cid = c.execute("INSERT INTO rf_ec_courses(scope,title,level,description,access) VALUES(?,?,?,?,?)",
                            (scope,*values)).lastrowid
        if any(key in d for key in ("instructor_name","instructor_bio","outcomes","cover_url","trailer_url")):
            c.execute("""INSERT INTO rf_ec_course_editorial VALUES(?,?,?,?,?,?)
                         ON CONFLICT(course_id) DO UPDATE SET instructor_name=excluded.instructor_name,
                         instructor_bio=excluded.instructor_bio,outcomes=excluded.outcomes,
                         cover_url=excluded.cover_url,trailer_url=excluded.trailer_url""",
                      (cid,content(d,"instructor_name",100,False),content(d,"instructor_bio",1000,False),
                       content(d,"outcomes",1200,False),media_url(d,"cover_url"),media_url(d,"trailer_url")))
    elif route == "admin-lesson":
        course = entity(c,"courses",scope,d.get("course_id"))
        values = (content(d,"title",100),content(d,"content",8000),content(d,"exercise",2000))
        if d.get("id"):
            lesson = found(c.execute("SELECT id FROM rf_ec_lessons WHERE id=? AND course_id=?",
                                     (int(d["id"]),course["id"])).fetchone())
            lid = lesson[0]
            c.execute("UPDATE rf_ec_lessons SET title=?,content=?,exercise=? WHERE id=?",(*values,lid))
        else:
            lid = c.execute("INSERT INTO rf_ec_lessons(course_id,title,content,exercise) VALUES(?,?,?,?)",
                            (course["id"],*values)).lastrowid
        if "recording_url" in d:
            c.execute("""INSERT INTO rf_ec_lesson_video VALUES(?,?)
                         ON CONFLICT(lesson_id) DO UPDATE SET recording_url=excluded.recording_url""",
                      (lid,media_url(d,"recording_url")))
    elif route == "admin-challenge":
        c.execute("INSERT INTO rf_ec_challenges(scope,title,brief,week,event_type) VALUES(?,?,?,?,?)",
                  (scope,content(d,"title",100),content(d,"brief",1300),week_start(),
                   choice(d.get("event_type","weekly"),("weekly","competition"))))
    elif route == "admin-beat":
        beat = entity(c,"beats",scope,d.get("id"))
        status = choice(d.get("status"),("published","rejected","withdrawn"))
        c.execute("UPDATE rf_ec_beats SET status=? WHERE id=?",(status,beat["id"]))
    elif route == "admin-work":
        work = entity(c,"work",scope,d.get("id"))
        status = choice(d.get("status"),("published","rejected","featured","pending"))
        c.execute("UPDATE rf_ec_work SET status=?,feedback=? WHERE id=?",
                  (status,content(d,"feedback",1000,False),work["id"]))
    elif route == "admin-report":
        report = entity(c,"reports",scope,d.get("id"))
        status = choice(d.get("status"),("resolved","open"))
        c.execute("UPDATE rf_ec_reports SET status=? WHERE id=?",(status,report["id"]))
    elif route == "admin-order":
        receipt = entity(c,"orders",scope,d.get("id"))
        if receipt["status"]=="refunded":
            raise Problem(409,"Diese Demo-Bestellung wurde bereits erstattet.")
        status = choice(d.get("status"),("refunded","active"))
        c.execute("UPDATE rf_ec_orders SET status=? WHERE id=?",(status,receipt["id"]))
    elif route == "admin-member":
        member = int(d.get("id"))
        if scope:
            allowed(member in {entry[0] for entry in DEMO.values()})
        else:
            found(c.execute("SELECT 1 FROM rf_users WHERE id=?",(member,)).fetchone())
        c.execute("""INSERT INTO rf_ec_memberships VALUES(?,?,?,?) ON CONFLICT(scope,owner)
                     DO UPDATE SET access=excluded.access,verified=excluded.verified""",
                  (scope,member,choice(d.get("access"),("free","premium","exclusive")),int(d.get("verified") is True)))
    elif route == "admin-settings":
        c.execute("UPDATE rf_ec_settings SET commission=?,benefit=?,mentorship=? WHERE scope=?",
                  (integer(d.get("commission"),0,50),content(d,"benefit",500),int(d.get("mentorship") is True),scope))
    else:
        raise Problem(404,"Aktion nicht gefunden.")
    return {}


@functools.lru_cache(maxsize=6)
def demo_audio(name, master):
    tempo, root, swing = {"dust":(88,73.42,0.07),"north":(138,87.31,0.04),"blue":(104,55.0,0.11)}[name]
    rate = 16000
    beat = 60 / tempo
    duration = beat * (16 if master else 8)
    rng = random.Random(name)
    pcm = array("h")
    for i in range(round(duration*rate)):
        t = i/rate
        count = int(t/beat)
        phase = t-count*beat
        off = (phase-beat*(0.5+swing)) % (beat*(0.5+swing))
        noise = rng.uniform(-1,1)
        kick = math.sin(2*math.pi*(49*phase+2*(1-math.exp(-phase*24)))) * math.exp(-phase*18)
        snare = noise*math.exp(-phase*35) if count%4 in (1,3) else 0
        hat = noise*(math.exp(-off*85)+0.4*math.exp(-phase*65))
        note = root*(1,1.19,1.33,1.12)[(count//4)%4]
        bass = math.sin(2*math.pi*note*phase)*math.exp(-phase*2.7)*min(1,phase*80)
        keys = sum(math.sin(2*math.pi*note*part*t) for part in (2,2.38,3)) * math.exp(-phase*5)*min(1,phase*70)
        gain = min(1,t*70,(duration-t)*10)
        value = gain*(kick*(0.41 if count%4 in (0,2) else 0.1)+snare*0.25+hat*0.12+bass*0.24+keys*0.055)
        pcm.append(round(max(-1,min(1,value))*32767))
    stream = io.BytesIO()
    with wave.open(stream,"wb") as file:
        file.setparams((1,2,rate,0,"NONE","not compressed"))
        file.writeframes(pcm.tobytes())
    return stream.getvalue()


def media(h,p,path,scope,user):
    method,key = path.split("/")
    uid = user["id"] if user else 0
    is_admin = bool(user and user["role"]=="admin")
    with p.connection() as c:
        if method=="download":
            receipt = entity(c,"orders",scope,key)
            if receipt["buyer"]!=uid or receipt["status"]=="refunded":
                raise Problem(404,"Download nicht verfügbar.")
            row = entity(c,"beats",scope,receipt["beat_id"])
            name, attach = row["master"], f"reimflow-beat-{row['id']}"
        elif method in ("preview","cover"):
            row = entity(c,"beats",scope,key)
            permitted_beat(c,scope,uid,row,membership(c,scope,uid),is_admin)
            name, attach = row[method], None
        elif method=="recording":
            row = entity(c,"projects",scope,key)
            if uid!=row["owner"]:
                raise Problem(404,"Aufnahme nicht gefunden.")
            name, attach = row["recording"], None
        else:
            row = entity(c,"work",scope,key)
            blocked = not scope and uid and c.execute("SELECT 1 FROM rf_blocks WHERE blocker_id=? AND blocked_id=?",
                                                      (uid,row["owner"])).fetchone()
            if uid!=row["owner"] and not is_admin and (blocked or row["status"] not in ("published","featured")):
                raise Problem(404,"Aufnahme nicht gefunden.")
            name, attach = row["recording"], None
    if not name:
        raise Problem(404,"Datei nicht gefunden.")
    if name in ("dust","north","blue") and scope:
        payload = demo_audio(name,method=="download")
        p.stream_media(h,io.BytesIO(payload),len(payload),"audio/wav", attach+".wav" if attach else None)
        return
    filename = media_path(p,name)
    mime = {
        ".wav":"audio/wav",".mp3":"audio/mpeg",".ogg":"audio/ogg",".m4a":"audio/mp4",
        ".flac":"audio/flac",".png":"image/png",".jpg":"image/jpeg",
    }[filename.suffix]
    try:
        stream = filename.open("rb")
    except FileNotFoundError:
        raise Problem(404,"Datei nicht gefunden.") from None
    with stream:
        p.stream_media(h,stream,filename.stat().st_size,mime,attach+filename.suffix if attach else None)


def handle(h,p,path):
    route = path.removeprefix("/api/platform/ec/")
    scope,user,token = actor(h,p)
    try:
        if h.command=="GET":
            if route=="snapshot":
                with p.connection() as c:
                    if not c.execute("SELECT 1 FROM rf_ec_challenges WHERE scope=? AND week=?",(scope,week_start())).fetchone():
                        seed_challenge(c,scope)
                    if scope and not c.execute("SELECT 1 FROM rf_ec_live_classes WHERE scope=?",(scope,)).fetchone():
                        if not c.in_transaction:
                            c.execute("BEGIN IMMEDIATE")
                        seed_live_demo(c,scope)
                    data = snapshot(c,scope,user)
                p.respond(h,200,data)
            elif re.fullmatch(r"classroom/[0-9]+",route):
                with p.connection() as c:
                    payload = class_room(c,scope,user,route.split("/")[1])
                p.respond(h,200,payload)
            elif re.fullmatch(r"admin-class/[0-9]+",route):
                allowed(bool(user and user["role"]=="admin"))
                with p.connection() as c:
                    row = entity(c,"live_classes",scope,route.split("/")[1])
                p.respond(h,200,{"ok":True,"class":dict(row)})
            elif re.fullmatch(r"(download|preview|cover|recording|performance)/[0-9]+",route):
                media(h,p,route,scope,user)
            else:
                raise Problem(404,"Eintrag nicht gefunden.")
            return
        uploads = None
        if route in ("listing","recording"):
            allowed(bool(user))
            allowed(not p.mail_enabled() or user["email_verified"], "Bitte bestätige zuerst deine E-Mail.")
            allowed(p.request_allowed(h,"ecosystem-upload",12,3600),"Uploadlimit erreicht.")
            d,uploads = file_upload(h,p)
        else:
            d = p.read_json(h, cap=65536)
        if route in ("demo","demo-exit"):
            demo_action(h,p,route,scope,token,d)
            return
        if route=="theme":
            live_user = p.require_user(h)
            if live_user:
                with p.connection() as c:
                    c.execute("""INSERT INTO rf_ec_preferences VALUES(?,?) ON CONFLICT(user_id)
                                 DO UPDATE SET theme=excluded.theme""",(live_user["id"],choice(d.get("theme"),THEMES)))
                p.respond(h,200,{"ok":True})
            return
        if not user:
            raise Problem(401,"Bitte zuerst anmelden.")
        if route=="feedback":
            if not p.request_allowed(h,"ecosystem-feedback",30,60):
                raise Problem(429,"Bitte warte einen Moment.")
            p.respond(h,200,{"ok":True,**text_feedback(d,p)})
            return
        allowed(not p.mail_enabled() or user["email_verified"],"Bitte bestätige zuerst deine E-Mail.")
        if route=="live-message" and not p.request_allowed(h,f"live-chat-{scope}-{user['id']}",12,60):
            raise Problem(429,"Bitte warte einen Moment, bevor du erneut schreibst.")
        discard = []
        with write_transaction(p) as (c,written):
            result = update(c,p,written,discard,scope,user,route,d,uploads)
        for name in discard:
            media_path(p,name).unlink(missing_ok=True)
        p.respond(h,200,{"ok":True,**result})
    except Problem as exc:
        p.respond(h,exc.status,{"error":"ACTION_REJECTED","message":str(exc)})
    except (ValueError,TypeError) as exc:
        message = str(exc) if isinstance(exc, ValueError) and str(exc).startswith(("Bitte","Ungültig","Eingabe","Wert","Die ","Lade","Bestätige","Cover","Wähle","Datei","Audio","Erlaubte","Speichere","Mehrfacher","Schreibe","Füge")) else "Bitte prüfe deine Eingaben."
        p.respond(h,400,{"error":"BAD_INPUT","message":message})
    except sqlite3.Error:
        p.respond(h,503,{"error":"DB_UNAVAILABLE","message":"Vorübergehend nicht verfügbar."})
