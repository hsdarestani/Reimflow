from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import json,arena,tempfile
class TestHost(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path=='/api/arena':return arena.handle(self,path)
        super().do_GET()
    def read_json(self):return json.loads(self.rfile.read(int(self.headers['content-length'])))
    def do_POST(self):arena.handle(self,path)
    def send_json(self,status,p):
        self.send_response(status);self.end_headers();self.wfile.write(json.dumps(p).encode())
with tempfile.TemporaryDirectory() as folder:
    path=folder+'/arena.sqlite'
    ThreadingHTTPServer(('127.0.0.1',8129),TestHost).serve_forever()
