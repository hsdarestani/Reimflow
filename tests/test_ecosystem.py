import http.client
import json
import tempfile
import threading
import unittest
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

import ecosystem
import platform_api as platform


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        platform.handle(self)

    def do_POST(self):
        platform.handle(self)

    def log_message(self, *_):
        pass


class EcosystemTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        for key, value in (("DATABASE",str(Path(self.temp.name)/"test.sqlite")),("MEDIA_DIR",Path(self.temp.name)/"media"),("SMTP_HOST","")):
            edit = patch.object(platform,key,value)
            edit.start()
            self.addCleanup(edit.stop)
        platform.limiter.clear()
        platform.initialize()
        self.server = ThreadingHTTPServer(("127.0.0.1",0),Handler)
        thread = threading.Thread(target=self.server.serve_forever,daemon=True)
        thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, route, payload=None, cookie="", expected=200, multipart=None, extra=None):
        headers = {"Cookie":cookie,"X-Reimflow-Client":"1",**(extra or {})}
        body = None
        if payload is not None:
            headers["Content-Type"]="application/json"
            body=json.dumps(payload).encode()
        elif multipart:
            headers["Content-Type"]="multipart/form-data; boundary=RF"
            body=multipart
        with_socket = http.client.HTTPConnection("127.0.0.1",self.server.server_port,timeout=10)
        try:
            with_socket.request("POST" if body is not None else "GET","/api/platform/"+route,body,headers)
            response = with_socket.getresponse()
            content = response.read()
            self.assertEqual(response.status,expected,content[:300])
            result = json.loads(content) if "json" in (response.getheader("Content-Type") or "") else content
            return result, SimpleCookie(response.getheader("Set-Cookie") or ""), response.getheader("Cache-Control")
        finally:
            with_socket.close()

    def register(self, name, persona="rapper"):
        _,cookie,_ = self.request("register",{"username":name,"email":name+"@example.invalid","password":"Secure-demo-password99","persona":persona},expected=201)
        return "rf_session="+cookie["rf_session"].value

    def demo(self, role, cookie=""):
        _,result,_ = self.request("ec/demo",{"role":role},cookie)
        return "rf_demo="+result["rf_demo"].value

    def data(self, cookie=""):
        return self.request("ec/snapshot",cookie=cookie)[0]

    def test_academy_and_project_owner_preferences(self):
        alice,bob = self.register("academyfan"),self.register("otherfan")
        courses = self.data(alice)["courses"]
        course = courses[0]
        self.assertNotIn("content",courses[-1]["lessons"][0])
        self.request("ec/enroll",{"course_id":course["id"]},alice)
        lesson = {"course_id":course["id"],"lesson_id":course["lessons"][0]["id"],"answer":"Diese Stadt bleibt heute wach"}
        for _ in range(2):
            self.request("ec/complete",lesson,alice)
        self.assertEqual(self.data(alice)["xp"],25)
        self.request("ec/enroll",{"course_id":courses[-1]["id"]},alice,403)
        project = {"title":"Private Strophe","verse":"Fluss und Schluss","hook":"","bpm":92}
        pid = self.request("ec/project",project,alice)[0]["id"]
        self.assertEqual(self.data(bob)["projects"],[])
        self.request("ec/project",{**project,"id":pid},bob,404)
        self.request("ec/recording/"+str(pid),cookie=bob,expected=404)
        self.request("ec/admin-settings",{"commission":24},bob,403)
        self.request("ec/theme",{"theme":"pro"},alice)
        self.assertEqual(self.request("bootstrap",cookie=alice)[0]["theme"],"pro")
        self.assertIsNone(self.request("bootstrap",cookie=bob)[0]["theme"])
        self.request("ec/feedback",{"text":"Der Fluss\nDer Schluss"},alice)
        self.request("ec/project-delete",{"id":pid},alice)
        self.assertEqual(self.data(alice)["projects"],[])

    def test_academy_media_visibility(self):
        admin = self.demo("admin")
        fan = self.demo("fan",admin)
        other = self.demo("fan")
        original = next(item for item in self.data(fan)["courses"] if not item["enrolled"] and not item["locked"])
        self.request("ec/admin-course", {
            "id":original["id"], "title":original["title"], "level":original["level"],
            "description":original["description"], "access":original["access"],
            "instructor_name":"Redaktion", "outcomes":"Reimtechnik üben",
            "trailer_url":"https://media.example.invalid/trailer.mp4"
        },admin)
        lesson = original["lessons"][0]
        recording = "https://media.example.invalid/private/lesson"
        edit = {"id":lesson["id"],"course_id":original["id"],"title":lesson["title"],
                "content":lesson["content"],"exercise":lesson["exercise"]}
        self.request("ec/admin-lesson",{**edit,"recording_url":"javascript:alert(1)"},admin,400)
        self.request("ec/admin-lesson",{**edit,"recording_url":recording},admin)
        def course(cookie):
            return next(item for item in self.data(cookie)["courses"] if item["id"]==original["id"])
        self.assertEqual(course(fan)["instructor_name"],"Redaktion")
        self.assertTrue(course(fan)["trailer_url"].endswith("/trailer.mp4"))
        self.assertIsNone(course(fan)["lessons"][0]["recording_url"])
        self.assertEqual(course(admin)["lessons"][0]["recording_url"],recording)
        self.assertFalse(any(item["id"]==original["id"] for item in self.data(other)["courses"]))
        self.request("ec/enroll",{"course_id":original["id"]},fan)
        self.assertEqual(course(fan)["lessons"][0]["recording_url"],recording)

    def test_sandbox_license_and_upload_isolation(self):
        fan = self.demo("fan")
        producer = self.demo("producer",fan)
        admin = self.demo("admin",fan)
        outsider = self.demo("fan")
        fields={"title":"Testbeat","bpm":"88","musical_key":"D-Moll","genre":"Boom Bap","mood":"Warm",
                "description":"Eigener Demo-Beat","access":"free","rights":"yes","basic":"1900","exclusive":"4900"}
        pieces = [b'--RF\r\nContent-Disposition: form-data; name="'+key.encode()+b'"\r\n\r\n'+value.encode()+b'\r\n'
                  for key,value in fields.items()]
        for name,kind,full in (("master","dust",True),("preview","north",False)):
            pieces.append(b'--RF\r\nContent-Disposition: form-data; name="'+name.encode()+b'"; filename="beat.wav"\r\n'
                          b'Content-Type: audio/wav\r\n\r\n'+ecosystem.demo_audio(kind,full)+b'\r\n')
        bid = self.request("ec/listing",cookie=producer,multipart=b"".join(pieces)+b"--RF--\r\n")[0]["id"]
        self.request(f"ec/preview/{bid}",cookie=fan,expected=404)
        self.request("ec/admin-beat",{"id":bid,"status":"published"},fan,403)
        self.request("ec/admin-beat",{"id":bid,"status":"published"},admin)
        preview,_,control = self.request(f"ec/preview/{bid}",cookie=fan,expected=206,extra={"Range":"bytes=0-43"})
        self.assertTrue(preview.startswith(b"RIFF"))
        self.assertEqual(control,"private, no-store")
        self.request(f"ec/preview/{bid}",cookie=outsider,expected=404)
        self.request(f"ec/preview/{bid}",expected=404)
        payload={"id":bid,"tier":"exclusive","cents":4900,"accept":True}
        receipt = self.request("ec/purchase",payload,fan)[0]["id"]
        self.assertEqual(receipt,self.request("ec/purchase",payload,fan)[0]["id"])
        creator = self.demo("creator",fan)
        self.request("ec/purchase",{**payload,"tier":"basic","cents":1900},creator,409)
        self.request(f"ec/download/{receipt}",cookie=creator,expected=404)
        self.request(f"ec/download/{receipt}",expected=404)
        master,_,_ = self.request(f"ec/download/{receipt}",cookie=fan)
        self.assertEqual(master,ecosystem.demo_audio("dust",True))
        self.request("ec/dispute",{"id":receipt,"reason":"Die Demo-Lizenz muss geprüft werden."},fan)
        self.request("ec/admin-order",{"id":receipt,"status":"refunded"},admin)
        self.request(f"ec/download/{receipt}",cookie=fan,expected=404)

    def test_challenge_moderation_and_demo_admin_boundary(self):
        creator = self.demo("creator")
        admin = self.demo("admin",creator)
        fan = self.demo("fan",creator)
        current = self.data(creator)["challenges"][0]["id"]
        self.request("ec/submit-work",{"title":"Eigene Performance","challenge_id":current,"text":"Wolken und Worte","consent":True},creator)
        item = next(x for x in self.data(creator)["work"] if x["title"]=="Eigene Performance")
        self.assertFalse(any(x["id"]==item["id"] for x in self.data(fan)["work"]))
        self.request("ec/admin-work",{"id":item["id"],"status":"featured","feedback":"Saubere Betonung."},admin)
        public = next(x for x in self.data(fan)["work"] if x["id"]==item["id"])
        self.assertEqual(public["feedback"],"")
        self.assertEqual(next(x for x in self.data(creator)["work"] if x["id"]==item["id"])["feedback"],"Saubere Betonung.")
        self.assertEqual(self.data()["work"],[])
        self.request("moderate",{"kind":"beat","id":1},admin,401)
        self.request("ec/work-withdraw",{"id":item["id"]},fan,403)

    def test_live_class_sandbox_capacity_and_private_video_link(self):
        from time import time
        fan = self.demo("fan")
        admin = self.demo("admin",fan)
        creator = self.demo("creator",fan)
        external = self.demo("fan")
        url = "https://meet.google.com/abc-defg-hij"
        values = {"title":"Live Flow", "description":"Vortrag und Übungen für vier Takte.",
                  "starts":int(time())+120,"duration":30,"seats":1,"cents":2500,"join_url":url}
        self.assertEqual(len(self.data(fan)["live_classes"]),2)
        self.request("ec/admin-live-class",values,fan,403)
        self.request("ec/admin-live-class",{**values,"join_url":"https://meet.google.com.evil.example/abc-defg-hij"},admin,400)
        self.request("ec/admin-live-class",{**values,"join_url":"https://zoom.us/s/1001"},admin,400)
        cid = self.request("ec/admin-live-class",values,admin)[0]["id"]
        room = "ec/classroom/"+str(cid)
        self.request(room,expected=401)
        self.request(room,cookie=fan,expected=403)
        self.request(room,cookie=external,expected=404)
        self.assertTrue(all("join_url" not in row for row in self.data(fan)["live_classes"]))
        self.request("ec/admin-class/"+str(cid),cookie=fan,expected=403)
        self.assertEqual(self.request("ec/admin-class/"+str(cid),cookie=admin)[0]["class"]["join_url"],url)
        book = {"id":cid,"cents":2500,"accept":True}
        self.request("ec/live-book",{**book,"cents":1},fan,409)
        self.request("ec/live-book",book,fan)
        self.request("ec/live-book",book,fan)
        self.request("ec/live-book",book,creator,409)
        payload,_,cache = self.request(room,cookie=fan)
        self.assertEqual(payload["join_url"],url)
        self.assertEqual(cache,"no-store")
        self.request("ec/live-message",{"id":cid,"body":"Frage zum Reim im zweiten Takt."},fan)
        chat,_,_ = self.request(room,cookie=admin)
        self.assertEqual(chat["messages"][0]["body"],"Frage zum Reim im zweiten Takt.")
        self.assertNotIn("owner",chat["messages"][0])
        self.request("ec/admin-live-cancel",{"id":cid},admin)
        self.request(room,cookie=fan,expected=409)
        self.request("ec/live-message",{"id":cid,"body":"Kann ich noch teilnehmen?"},fan,409)
        scheduled = self.request("ec/admin-live-class",{**values,"starts":int(time())+3600},admin)[0]["id"]
        self.request("ec/live-book",{**book,"id":scheduled},fan)
        self.request("ec/classroom/"+str(scheduled),cookie=fan,expected=409)
