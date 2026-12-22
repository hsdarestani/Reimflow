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
from datetime import datetime, timezone
from functools import lru_cache

# The first three ids stay stable for existing pilot participants.
DECK={
 3:("battle","Großstadtlicht","Aus deiner Sicht","Was morgen verspricht","Zwei Reime, ein Publikum. Schreib deinen Konter."),
 4:("battle","Letzter Zug","Im Blindflug","Nie genug","Hol dir die Stimmen für Klang und Kreativität."),
 5:("battle","Freier Fall","Überall","Widerhall","Zwei Silben oder mehr. Bleib im Takt."),
 6:("finish","Die Stadt schläft ein, ich bleibe wach","Und zähl die Sterne auf dem Dach","Die Stille macht die Stimmen flach","Schreib die nächste Zeile. Reime auf das Ende."),
 7:("finish","Mein letzter Euro fährt im Kreis","Die ganze Stadt kennt seinen Preis","Ich zahl mit Träumen und mit Schweiß","Antworte mit einer eigenen Zeile."),
 8:("finish","Der Morgen riecht nach kaltem Rauch","Die Nacht fährt mir noch durch den Bauch","Der erste Bus erwacht jetzt auch","Erzähl die Geschichte weiter."),
 9:("ai","Schall und Rauch","Ein kalter Hauch","Im freien Lauf","Schreib eine menschliche Antwort für ein späteres Duell."),
 10:("ai","Neonlicht","Du siehst mich nicht","Mein zweites Gesicht","Reime, damit andere Mensch und KI vergleichen können."),
 11:("ai","Kalter Wind","Wo wir zu Hause sind","Die Zeit verrinnt","Finde einen Reim, der nach dir klingt.")
}
# Prewritten AI lines. Never present these as community contributions.
AI_LINES={9:["Der Asphalt atmet meinen letzten Hauch","Ein letzter Funke tief im Bauch"],10:["Die Stadt trägt heute mein Gesicht","Im Regen bricht das Gegenlicht"],11:["Wo selbst die letzten Träume blind sind","Ein Schatten, der im Licht verschwimmt"]}
HARD=[
 ("Lamborghini Aventador","Schwarzes Tor","Mein Motor"),
 ("Champions League","Ein schwerer Sieg","Die Stadt im Krieg"),
 ("Alexanderplatz","Ein letzter Satz","Mein größter Schatz"),
 ("Schmetterling","Am Ring","Als der Regen fing"),
 ("Dubai Schokolade","Parade","Auf der Promenade"),
 ("Bahnhofsvorplatz","Wortschatz","Ersatz"),
 ("Kopfhörerkabel","Ein Stück aus der Fabel","Auf der Gabel"),
 ("Nachtschichtzulage","Ich stelle die Frage","Einsam durch die Tage")]
DAILY=[("Kiez","Paradies","Wie es hieß"),("Strom","Im Dom","Nach Rom"),("Zeit","Bereit","Zu weit"),("Fenster","Gespenster","Dezember"),("Papier","Bei dir","Revier"),("Asphalt","Eiskalt","Widerhall"),("Regen","Entgegen","Auf alten Wegen"),("Mikrofon","Auf dem Thron","Beton"),("Laut","Vertraut","Gänsehaut"),("Augenblick","Zurück","Mein Glück"),("Bass","Aus Glas","Ich geb Gas"),("Vision","Illusion","Station")]
@lru_cache(maxsize=1)
def hard():
    def coverage(row):
        try:return len(lex.retrieve(row[0],lex.pronunciation(row[0].split()[-1]),limit=20))
        except (sqlite3.Error,ValueError):return 20
    return sorted(range(len(HARD)),key=lambda i:coverage(HARD[i]))[:3]

def day():
    return int(time.time()//86400)

def rounds(db):
    result={i:("artist",*r) for i,r in enumerate(ROUNDS)}
    result.update(DECK)
    for i in hard():
        result[20+i]=("hard",*HARD[i],"Wenig Auswahl im Wörterbuch. Überrasche uns mit einer Wortgruppe.")
    for d in (day(),day()-1):
        result[100000+d]=("daily",*DAILY[d%len(DAILY)],"Jeden Tag ein neuer Begriff. Wechsel um 00:00 UTC.")
    for i,m,p,ex,alt,h in db.execute("SELECT id,mode,prompt,example,alt,hint FROM arena_tasks ORDER BY id DESC LIMIT 50"):
        result[1000+i]=(m,p,ex,alt,h)
    return result

def extra_setup(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS arena_progress(uid TEXT,rnd INTEGER,d INTEGER,PRIMARY KEY(uid,rnd));
    CREATE INDEX IF NOT EXISTS arena_week ON arena_progress(d);
    CREATE TABLE IF NOT EXISTS arena_tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,mode TEXT,prompt TEXT,example TEXT,alt TEXT,hint TEXT);
    CREATE TABLE IF NOT EXISTS arena_meta(id INTEGER PRIMARY KEY,prompt TEXT,genre TEXT,chain TEXT,points INTEGER,version INTEGER);
    CREATE TABLE IF NOT EXISTS arena_players(uid TEXT PRIMARY KEY,public INTEGER,pro INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS arena_quiz(uid TEXT,rnd INTEGER,eid INTEGER,side INTEGER,guess INTEGER,choice INTEGER,PRIMARY KEY(uid,rnd));
    CREATE TABLE IF NOT EXISTS arena_uses(id INTEGER,uid TEXT,PRIMARY KEY(id,uid));
    CREATE INDEX IF NOT EXISTS arena_rnd ON arena_entries(rnd,state);
    CREATE INDEX IF NOT EXISTS arena_va ON arena_votes(a);
    CREATE INDEX IF NOT EXISTS arena_vb ON arena_votes(b);
    """)
def alias(key):
    return "MC-"+key[:6].upper()

def board(db,u):
    rows=db.execute("""WITH points AS (
        SELECT participant uid,coalesce(m.points,10)+CASE WHEN e.state='approved' THEN 20 ELSE 0 END pts
          FROM arena_entries e LEFT JOIN arena_meta m ON m.id=e.id WHERE state IN ('game','approved')
        UNION ALL SELECT participant,5 FROM arena_votes WHERE sound IS NOT NULL
        UNION ALL SELECT uid,10 FROM arena_quiz WHERE side=guess)
        SELECT p.uid,sum(pts),max(coalesce(public,0)) FROM points p LEFT JOIN arena_players s ON s.uid=p.uid
        WHERE public=1 OR p.uid=? GROUP BY p.uid ORDER BY 2 DESC,1""",(u,)).fetchall()
    mine=next((x for x in rows if x[0]==u),(u,0,0))
    return dict(xp=mine[1],name=alias(u),public=bool(db.execute("SELECT 1 FROM arena_players WHERE uid=? AND public=1",(u,)).fetchone()),
       pro=bool(db.execute("SELECT 1 FROM arena_players WHERE uid=? AND pro=1",(u,)).fetchone()),
       leaders=[[alias(k),v] for k,v,p in rows if p][:20])
def tally(db,eid):
    return db.execute("""SELECT count(*),coalesce(sum(sound=?),0),coalesce(sum(creative=?),0) FROM arena_votes
      WHERE (a=? OR b=?) AND sound IS NOT NULL""",(eid,)*4).fetchone()

CLASSICS={9:("Kaum einen Hauch","Goethe · Ein Gleiches"),10:("Ewig verlor’nes Lieb! Ich grolle nicht.","Heine · Ich grolle nicht"),11:("Wer reitet so spät durch Nacht und Wind?","Goethe · Erlkönig")}

def quiz(db,user,rnd,action,data):
    if rnd not in AI_LINES:return {}
    pick=db.execute("""SELECT q.eid,side,guess,choice,e.answer FROM arena_quiz q LEFT JOIN arena_entries e
       ON q.eid=e.id WHERE q.uid=? AND q.rnd=? AND (q.eid=-1 OR e.state IN ('game','approved'))""",(user,rnd)).fetchone()
    if not pick:
        if action=='guess':raise ValueError
        db.execute("DELETE FROM arena_quiz WHERE uid=? AND rnd=?",(user,rnd))
        pick=db.execute("""SELECT id,abs(random()%2),NULL,NULL,answer FROM arena_entries
        WHERE rnd=? AND participant<>? AND state IN ('game','approved') ORDER BY random() LIMIT 1""",(rnd,user)).fetchone()
        if not pick:pick=(-1,secrets.randbelow(2),None,None,None)
        db.execute("INSERT INTO arena_quiz VALUES(?,?,?,?,NULL,NULL)",(user,rnd,pick[0],pick[1]))
    eid,side,guess,choice,word=pick
    if eid==-1:word=CLASSICS[rnd][0]
    ai=next(x for x in AI_LINES[rnd] if x.casefold()!=word.casefold())
    if action=='guess':
        if guess is not None or data.get('choice') not in (0,1) or data.get('guess') not in (0,1):raise ValueError
        guess,choice=data['guess'],data['choice']
        db.execute("UPDATE arena_quiz SET guess=?,choice=? WHERE uid=? AND rnd=?",(guess,choice,user,rnd))
    return dict(quiz=dict(source=(CLASSICS[rnd][1] if eid==-1 else 'Community') if guess is not None else None,options=[word,ai] if side else [ai,word],guess=guess,side=side if guess!=None else None))

def manage(db,data):
    action=data['action']
    if action=='create':
        fields=[str(data[k]).strip() for k in ('prompt','example','alt','hint')]
        if not all(1<len(k)<=110 for k in fields) or len(set(fields[:3]))!=3:raise ValueError
        mode=data['mode']
        if mode not in ('artist','battle','finish'):raise ValueError
        if mode=='artist' and data.get('confirmed')!=True:raise ValueError
        db.execute("INSERT INTO arena_tasks(mode,prompt,example,alt,hint) VALUES(?,?,?,?,?)",(mode,*fields))
    if action=='review':
        eid=int(data['id'])
        dest=data.get('state')
        if dest not in ('game','approved','blocked'):raise ValueError
        if dest=='approved':
            row=db.execute("""SELECT 1 FROM arena_entries e JOIN arena_meta m ON e.id=m.id
             WHERE e.id=? AND e.consent=1 AND m.version=1 AND e.state IN ('game','approved')""",(eid,)).fetchone()
            if not row or tally(db,eid)[0]<5:return 409,dict(error='Erst Freigabe und fünf Bewertungen einholen.')
        db.execute("UPDATE arena_entries SET state=? WHERE id=?",(dest,eid))
    queue=[]
    for i,p,a,state,genre,chain,reuse in db.execute("""SELECT e.id,m.prompt,e.answer,e.state,m.genre,m.chain,e.consent FROM arena_entries e
        LEFT JOIN arena_meta m ON m.id=e.id WHERE state='review' OR (consent=1 AND state='game')
        ORDER BY state='review' DESC,e.created DESC LIMIT 100"""):
        queue.append(dict(id=i,prompt=p,answer=a,state=state,genre=genre,chain=chain,reuse=reuse,votes=tally(db,i)))
    stats=[db.execute("SELECT count(*) FROM "+t).fetchone()[0] for t in ('arena_entries','arena_uses')]
    stats.append(db.execute("SELECT count(*) FROM arena_players WHERE pro=1").fetchone()[0])
    return 200,dict(queue=queue,stats=stats)

def setup(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS arena_timer(uid TEXT,rnd INTEGER,start REAL,PRIMARY KEY(uid,rnd));
    CREATE TABLE IF NOT EXISTS arena_entries(
      id INTEGER PRIMARY KEY, rnd INTEGER, participant TEXT, answer TEXT, folded TEXT,
      consent INTEGER, created INTEGER, state TEXT DEFAULT 'game',
      UNIQUE(rnd,participant), UNIQUE(rnd,folded));
    CREATE TABLE IF NOT EXISTS arena_votes(
      rnd INTEGER, participant TEXT, a INTEGER,b INTEGER, sound INTEGER, creative INTEGER,
      UNIQUE(rnd,participant));
    CREATE TABLE IF NOT EXISTS arena_flags(id INTEGER,participant TEXT, UNIQUE(id,participant));
    """)

    extra_setup(db)
def evaluate(prompt,answer):
    def sounds(s):
        variants,_=lex.pronunciation_info(s)
        return [lex.vowel_chain(p) for p in variants if p]
    a,b=sounds(prompt),sounds(answer)
    if not a or not b:return None
    n,x,y=max((lex.matching_end(i,j),i,j) for i in a for j in b)
    return dict(count=n,target=x,answer=y)

def game(db,user,data,deck):
    action=data.get("action","view")
    rnd=data.get("round",0)
    if type(rnd)!=int or rnd not in deck:raise ValueError
    mode,prompt,example,alt,hint=deck[rnd]
    if action=='timer':
        if mode!='hard':raise ValueError
        db.execute("INSERT OR REPLACE INTO arena_timer VALUES(?,?,?)",(user,rnd,time.time()))
    elif action=='profile':
        db.execute("INSERT INTO arena_players VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET public=excluded.public,pro=excluded.pro",(user,int(data.get('public') is True),int(data.get('pro') is True)))
    elif action in ("submit","practice"):
        answer=" ".join(unicodedata.normalize("NFC",str(data.get("answer",""))).split())
        if not 2<=len(answer)<=60 or not re.fullmatch(r"[\w äöüÄÖÜß’'!?,-]+",answer) or not any(c.isalpha() for c in answer):
            return 400,{"error":"Bitte 2–60 Zeichen ohne Links oder Sonderzeichen eingeben."}
        if answer.casefold()==prompt.casefold():return 400,{"error":"Probier einen eigenen Reim."}
        if action=="practice":return 200,dict(answer=answer,match=evaluate(prompt,answer))
        if data.get("battle") is not True:raise ValueError
        try:
            cur=db.execute("INSERT INTO arena_entries(rnd,participant,answer,folded,consent,created) VALUES(?,?,?,?,?,?)",
                       (rnd,user,answer,answer.casefold(),int(data.get("reuse") is True),int(time.time())))
            genre=data.get('genre','Offen')
            if genre not in ('Offen','Drill','Trap','Battle','Boom Bap'):raise ValueError
            m=evaluate(prompt,answer) or {}
            bonus=0
            if mode=='hard' and m.get('count',0)>=2 and db.execute("SELECT 1 FROM arena_timer WHERE uid=? AND rnd=? AND start>=?",(user,rnd,time.time()-30)).fetchone():
                bonus=10
            db.execute("INSERT INTO arena_meta VALUES(?,?,?,?,?,1)",(cur.lastrowid,prompt,genre,json.dumps(m,ensure_ascii=False),10+bonus+min(5,m.get("count",0))*2))
        except sqlite3.IntegrityError:
            return 409,{"error":"Schon eingereicht. Versuch eine neue Idee oder lade die Runde neu."}
    elif action=="erase":
        db.execute("DELETE FROM arena_progress WHERE uid=?",(user,))
        db.execute("DELETE FROM arena_timer WHERE uid=?",(user,))
        db.execute("DELETE FROM arena_players WHERE uid=?",(user,))
        db.execute("DELETE FROM arena_quiz WHERE uid=? OR eid IN (SELECT id FROM arena_entries WHERE participant=?)",(user,user))
        db.execute("DELETE FROM arena_uses WHERE uid=? OR id IN (SELECT id FROM arena_entries WHERE participant=?)",(user,user))
        db.execute("DELETE FROM arena_meta WHERE id IN (SELECT id FROM arena_entries WHERE participant=?)",(user,))
        db.execute("DELETE FROM arena_votes WHERE participant=? OR a IN (SELECT id FROM arena_entries WHERE participant=?) OR b IN (SELECT id FROM arena_entries WHERE participant=?)",(user,user,user))
        db.execute("DELETE FROM arena_flags WHERE participant=? OR id IN (SELECT id FROM arena_entries WHERE participant=?)",(user,user))
        db.execute("DELETE FROM arena_entries WHERE participant=?",(user,))
    elif action not in ("view","vote","report","guess","judge"):raise ValueError
    mine=db.execute("SELECT rnd,answer,consent FROM arena_entries WHERE participant=?",(user,)).fetchall()
    votes=db.execute("SELECT rnd FROM arena_votes WHERE participant=? AND sound IS NOT NULL",(user,)).fetchall()
    out=dict(round=rnd,prompt=prompt,hint=hint,done=[x[0] for x in mine],voted=[x[0] for x in votes])
    own=next((x for x in mine if x[0]==rnd),None)
    if mode=='hard':
        t=db.execute("SELECT start FROM arena_timer WHERE uid=? AND rnd=?",(user,rnd)).fetchone()
        out['left']=max(0,t[0]+30-time.time()) if t else 0
        out['clue']=alt
    if own:
        entry_id=db.execute("SELECT id FROM arena_entries WHERE participant=? AND rnd=?",(user,rnd)).fetchone()[0]
        out['points']=(db.execute("SELECT points FROM arena_meta WHERE id=?",(entry_id,)).fetchone() or (10,))[0]
        out.update(answer=own[1],reuse=bool(own[2]),example=example,match=evaluate(prompt,own[1]),feedback=tally(db,entry_id))
    if mode=='ai':
        out['solved']=[x[0] for x in db.execute("SELECT rnd FROM arena_quiz WHERE uid=? AND guess IS NOT NULL",(user,))]
        out.update(quiz(db,user,rnd,action,data))
        if action=="guess":out["solved"].append(rnd)
        return 200,out
    if not own and mode!='battle' and action not in ('vote','report','judge'):return 200,out
    def pair():
        return db.execute("SELECT a,b,sound FROM arena_votes WHERE rnd=? AND participant=?",(rnd,user)).fetchone()
    def entry(i):
        if i<0:return [example,alt,"Am Telefon" if rnd==1 else "Die Stadt erwacht" if rnd==2 else "Kino im Büro"][-i-1]
        r=db.execute("SELECT answer FROM arena_entries WHERE id=? AND rnd=? AND participant<>? AND state IN ('game','approved')",(i,rnd,user)).fetchone()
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
        creative=db.execute("SELECT creative FROM arena_votes WHERE participant=? AND rnd=?",(user,rnd)).fetchone()[0]
        out['verdict']=[entry(v[2]),entry(creative)]
        return 200,out
    if v and not all(entry(i) for i in v[:2]):
        db.execute("DELETE FROM arena_votes WHERE rnd=? AND participant=?",(rnd,user))
        v=None
    if not v:
        ids=[r[0] for r in db.execute("""SELECT e.id FROM arena_entries e LEFT JOIN arena_votes v
        ON (v.a=e.id OR v.b=e.id) AND v.sound IS NOT NULL WHERE e.rnd=? AND e.participant<>?
        AND e.state IN ('game','approved') GROUP BY e.id ORDER BY count(v.sound),random() LIMIT 2""",(rnd,user))]
        for i in [-1,-2,-3]:
            if i==-1 and not own and mode=="artist":continue
            if len(ids)==2:break
            if entry(i).casefold() not in [own[1].casefold() if own else '']+[entry(j).casefold() for j in ids]:ids.append(i)
        secrets.SystemRandom().shuffle(ids)
        db.execute("INSERT INTO arena_votes VALUES(?,?,?,?,NULL,NULL)",(rnd,user,*ids))
        v=pair()
    out.update(pair=list(v[:2]),options=[entry(i) for i in v[:2]],practice=max(v[:2])<0)
    return 200,out

def progress(db,user,deck):
    done={v[0] for v in db.execute("SELECT rnd FROM arena_progress WHERE uid=?",(user,))}
    for sql,mode in [("SELECT rnd FROM arena_entries WHERE participant=? AND state IN ('game','approved')","write"),
                     ("SELECT rnd FROM arena_votes WHERE participant=? AND sound IS NOT NULL","battle"),
                     ("SELECT rnd FROM arena_quiz WHERE uid=? AND guess IS NOT NULL","ai")]:
        for (i,) in db.execute(sql,(user,)):
            if i in deck and (deck[i][0]==mode or mode=='write' and deck[i][0]!='ai'):done.add(i)
    return done

def season(db,user,result):
    now=day()
    week=now-(now+3)%7
    dates={d for d, in db.execute("SELECT DISTINCT d FROM arena_progress WHERE uid=?",(user,))}
    last=now if now in dates else now-1
    streak=0
    while last-streak in dates:streak+=1
    top=db.execute("""SELECT a.uid,count(distinct a.rnd) FROM arena_progress a JOIN arena_players p ON p.uid=a.uid
        WHERE p.public=1 AND a.d>=? GROUP BY a.uid ORDER BY 2 DESC,1 LIMIT 20""",(week,)).fetchall()
    result.update(streak=streak,weekly=[[alias(k),v] for k,v in top],
        today=db.execute("SELECT count(distinct rnd) FROM arena_progress WHERE uid=? AND d=?",(user,now)).fetchone()[0],
        wins=db.execute("SELECT count(*) FROM arena_quiz WHERE uid=? AND guess=side",(user,)).fetchone()[0])
    result['roundXP']=dict(db.execute("""SELECT rnd,sum(x) FROM (
      SELECT rnd,coalesce(points,10) x FROM arena_entries LEFT JOIN arena_meta USING(id) WHERE participant=? AND state IN ('game','approved')
      UNION ALL SELECT rnd,5 FROM arena_votes WHERE participant=? AND sound IS NOT NULL
      UNION ALL SELECT rnd,10 FROM arena_quiz WHERE uid=? AND guess=side) GROUP BY rnd""",(user,user,user)))
    result['aiRun']=0
    for correct, in db.execute("SELECT guess=side FROM arena_quiz WHERE uid=? AND guess IS NOT NULL ORDER BY rnd DESC",(user,)):
        if not correct:break
        result['aiRun']+=1

def run(db,user,data,admin=False):
    action=data.get("action","view")
    if action in ("manage","create","review"):
        if not admin:return 403,dict(error="Admin erforderlich.")
        return manage(db,data)
    if action=='search':
        db.create_function("fold",1,str.casefold)
        q=str(data.get("query",""))[:120].strip().casefold()
        rows=db.execute("""SELECT e.id,e.answer,m.genre FROM arena_entries e JOIN arena_meta m ON m.id=e.id
        WHERE state='approved' AND consent=1 AND version=1 AND fold(m.prompt)=? LIMIT 20""",(q,)).fetchall()
        return 200,dict(items=rows)
    if action=='use':
        db.execute("INSERT OR IGNORE INTO arena_uses SELECT id,? FROM arena_entries WHERE id=? AND state='approved' AND consent=1",(user,int(data['id'])))
        return 200,dict(ok=True)
    deck=rounds(db)
    if data.get('round')==999:data['round']=100000+day()
    if data.get('round')==100000+day()-1 and action=='submit':raise ValueError
    i=data.get('round',0)
    if type(i)!=int or i not in deck:raise ValueError
    m=deck[i][0]
    prior=progress(db,user,deck)
    if i<1000 and i not in prior and action!='erase':
        first=next((k for k in deck if k<1000 and deck[k][0]==m and k not in prior),i)
        if i!=first:
            if action!='view':return 409,dict(error='Schließe zuerst die vorige Runde ab.')
            data=dict(data,round=first)
            i=first
    status,result=game(db,user,data,deck)
    if status==200:
        if action=='practice' and m=='hard':
            t=db.execute("SELECT start FROM arena_timer WHERE uid=? AND rnd=?",(user,i)).fetchone()
            result['left']=max(0,t[0]+30-time.time()) if t else 0
        valid=action=='practice' and (result.get('match') or {}).get('count',0)>0 and m not in ('ai','battle')
        if valid or action=='guess' and m=='ai' or action=='vote' and m=='battle' or action=='submit' and m!='ai':
            db.execute("INSERT OR IGNORE INTO arena_progress VALUES(?,?,?)",(user,i,day()))
        result['completed']=sorted(progress(db,user,deck))
        season(db,user,result)
    if status==200 and action!='practice':
        result.update(board(db,user))
        result.update(admin=admin,deck=[[i,r[0],r[1]] for i,r in deck.items() if i!=100000+day()-1],day=day())
        result['mode']=deck[result['round']][0]
    return status,result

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
        if not isinstance(data,dict):raise ValueError
        admin=False
        if "rf_session" in h.headers.get("Cookie",""):
            import platform_api
            admin=(platform_api.current_user(h) or {}).get("role")=="admin"
        with closing(sqlite3.connect(path,timeout=5)) as db:
            setup(db)
            db.execute("BEGIN IMMEDIATE")
            status,payload=run(db,user,data,admin)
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


