"""ReimFlow Arena pilot. Separate tables, anonymous browser sessions, no public feed."""
import hashlib, secrets, sqlite3, re, time, unicodedata, json
from http.cookies import SimpleCookie
from contextlib import closing
from urllib.parse import urlsplit
import rhyme_lexicon as lex

ROUNDS=[
 ("Pirelli Zero","Michelin Pilot","Ein kleines Büro","Sag Zero wie „Ziro“. Versuch, alle fünf Vokale zu treffen."),
 ("Beton","Mikrofon","Auf dem Balkon","Ein Wort oder eine kurze Phrase. Was passt zu deinem Flow?"),
 ("In der Nacht","Wieder wach","Alles gut gemacht","Finde ein Ende für die nächste Zeile. Die letzten Silben zählen zuerst.")
]
def setup(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS arena_entries(
      id INTEGER PRIMARY KEY, rnd INTEGER, participant TEXT, answer TEXT, folded TEXT,
      consent INTEGER, created INTEGER, state TEXT DEFAULT 'game',
      UNIQUE(rnd,participant), UNIQUE(rnd,folded));
    CREATE TABLE IF NOT EXISTS arena_votes(
      rnd INTEGER, participant TEXT, a INTEGER,b INTEGER, sound INTEGER, creative INTEGER,
      UNIQUE(rnd,participant));
    CREATE TABLE IF NOT EXISTS arena_flags(id INTEGER,participant TEXT, UNIQUE(id,participant));
    """)

def evaluate(prompt,answer):
    def sounds(s):
        variants,_=lex.pronunciation_info(s)
        return [lex.vowel_chain(p) for p in variants if p]
    a,b=sounds(prompt),sounds(answer)
    if not a or not b:return None
    n,x,y=max((lex.matching_end(i,j),i,j) for i in a for j in b)
    return dict(count=n,target=x,answer=y)

def run(db,user,data):
    action=data.get("action","view")
    rnd=data.get("round",0)
    if type(rnd)!=int or not 0<=rnd<len(ROUNDS):raise ValueError
    prompt,example,alt,hint=ROUNDS[rnd]
    if action in ("submit","practice"):
        answer=" ".join(unicodedata.normalize("NFC",str(data.get("answer",""))).split())
        if not 2<=len(answer)<=60 or not re.fullmatch(r"[\w äöüÄÖÜß’'!?,-]+",answer) or not any(c.isalpha() for c in answer):
            return 400,{"error":"Bitte 2–60 Zeichen ohne Links oder Sonderzeichen eingeben."}
        if answer.casefold()==prompt.casefold():return 400,{"error":"Probier einen eigenen Reim."}
        if action=="practice":return 200,dict(answer=answer,match=evaluate(prompt,answer))
        if data.get("battle") is not True:raise ValueError
        try:
            db.execute("INSERT INTO arena_entries(rnd,participant,answer,folded,consent,created) VALUES(?,?,?,?,?,?)",
                       (rnd,user,answer,answer.casefold(),int(data.get("reuse") is True),int(time.time())))
        except sqlite3.IntegrityError:
            return 409,{"error":"Schon eingereicht. Versuch eine neue Idee oder lade die Runde neu."}
    elif action=="erase":
        db.execute("DELETE FROM arena_votes WHERE participant=? OR a IN (SELECT id FROM arena_entries WHERE participant=?) OR b IN (SELECT id FROM arena_entries WHERE participant=?)",(user,user,user))
        db.execute("DELETE FROM arena_flags WHERE participant=? OR id IN (SELECT id FROM arena_entries WHERE participant=?)",(user,user))
        db.execute("DELETE FROM arena_entries WHERE participant=?",(user,))
    elif action not in ("view","vote","report"):raise ValueError
    mine=db.execute("SELECT rnd,answer,consent FROM arena_entries WHERE participant=?",(user,)).fetchall()
    votes=db.execute("SELECT rnd FROM arena_votes WHERE participant=? AND sound IS NOT NULL",(user,)).fetchall()
    out=dict(round=rnd,prompt=prompt,hint=hint,done=[x[0] for x in mine],voted=[x[0] for x in votes])
    own=next((x for x in mine if x[0]==rnd),None)
    if not own:
        if action in ("vote","report"):raise ValueError
        return 200,out
    out.update(answer=own[1],reuse=bool(own[2]),example=example,match=evaluate(prompt,own[1]))
    def pair():
        return db.execute("SELECT a,b,sound FROM arena_votes WHERE rnd=? AND participant=?",(rnd,user)).fetchone()
    def entry(i):
        if i<0:return [example,alt,"Am Telefon" if rnd==1 else "Die Stadt erwacht" if rnd==2 else "Kino im Büro"][-i-1]
        r=db.execute("SELECT answer FROM arena_entries WHERE id=? AND rnd=? AND participant<>? AND state='game'",(i,rnd,user)).fetchone()
        return r[0] if r else None
    v=pair()
    if action in ("vote","report"):
        if not v or v[2]!=None or data.get("pair")!=list(v[:2]):raise ValueError
        if action=="report":
            if data.get("index") not in (0,1):raise ValueError
            i=v[data["index"]]
            if i<1:raise ValueError
            db.execute("INSERT OR IGNORE INTO arena_flags VALUES(?,?)",(i,user))
            db.execute("UPDATE arena_entries SET state='review' WHERE id=?",(i,))
        else:
            s,k=data.get("sound"),data.get("creative")
            if s not in (0,1) or k not in (0,1) or not all(entry(i) for i in v[:2]):raise ValueError
            db.execute("UPDATE arena_votes SET sound=?,creative=? WHERE rnd=? AND participant=?",(v[s],v[k],rnd,user))
            out["voted"].append(rnd)
            v=pair()
    if v and v[2]!=None:
        out["practice"]=max(v[:2])<0
        return 200,out
    if v and not all(entry(i) for i in v[:2]):
        db.execute("DELETE FROM arena_votes WHERE rnd=? AND participant=?",(rnd,user))
        v=None
    if not v:
        ids=[r[0] for r in db.execute("""SELECT e.id FROM arena_entries e LEFT JOIN arena_votes v
        ON (v.a=e.id OR v.b=e.id) AND v.sound IS NOT NULL WHERE e.rnd=? AND e.participant<>?
        AND e.state='game' GROUP BY e.id ORDER BY count(v.sound),random() LIMIT 2""",(rnd,user))]
        for i in [-1,-2,-3]:
            if len(ids)==2:break
            if entry(i).casefold() not in [own[1].casefold()]+[entry(j).casefold() for j in ids]:ids.append(i)
        secrets.SystemRandom().shuffle(ids)
        db.execute("INSERT INTO arena_votes VALUES(?,?,?,?,NULL,NULL)",(rnd,user,*ids))
        v=pair()
    out.update(pair=list(v[:2]),options=[entry(i) for i in v[:2]],practice=max(v[:2])<0)
    return 200,out

def handle(h,path):
    try:
        if h.command=="POST":
            if h.headers.get("Content-Type","").split(";")[0]!="application/json" or h.headers.get("X-Arena")!="1" or h.headers.get("Sec-Fetch-Site","same-origin")!="same-origin":raise ValueError
            data=h.read_json()
        else:data={}
        jar=SimpleCookie(h.headers.get("Cookie",""))
        token=jar["__Host-arena"].value if "__Host-arena" in jar else ""
        if not re.fullmatch("[a-f0-9]{64}",token):
            if h.command=="POST":return h.send_json(403,{"error":"Bitte Cookies aktivieren und neu laden."})
            token=secrets.token_hex(32)
        user=hashlib.sha256(token.encode()).hexdigest()
        with closing(sqlite3.connect(path,timeout=5)) as db:
            setup(db)
            db.execute("BEGIN IMMEDIATE")
            status,payload=run(db,user,data)
            db.commit()
        if h.command=="GET":
            h.send_response(200)
            h.send_header("Set-Cookie","__Host-arena="+token+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000")
            h.send_header("Cache-Control","no-store")
            h.send_header("Content-Type","application/json")
            body=json.dumps(payload).encode()
            h.send_header("Content-Length",str(len(body)))
            h.end_headers()
            h.wfile.write(body)
        else:h.send_json(status,payload)
    except (ValueError,TypeError,KeyError,AttributeError,IndexError):
        h.send_json(400,{"error":"Runde hat sich geändert. Bitte neu laden."})
    except sqlite3.Error:
        h.send_json(503,{"error":"Arena kurz belegt. Bitte noch einmal versuchen."})
