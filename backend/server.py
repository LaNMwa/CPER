"""Local Remote Judge integration prototype. No real UVa credentials accepted.
Start `python backend/server.py` (disabled production adapter), or --demo for synthetic tests.
"""
import argparse, json, secrets, time, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from http.cookies import SimpleCookie
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
MAX_BODY = 70000

class RemoteService:
    def __init__(self, demo=False, clock=time.monotonic):
        self.demo, self.clock = demo, clock
        self.sessions = {}
        self.lock = threading.RLock()
        catalog = json.loads((ROOT/'web/data/catalog.json').read_text())
        self.allowed = {str(p['number']) for p in catalog['problems'] if p['mapping'] != 'variant' and p['id'].startswith('uva:')}

    def session(self, sid):
        now = self.clock()
        with self.lock:
            self.sessions = {k:v for k,v in self.sessions.items() if now-v['created'] < 1800}
            if sid in self.sessions: return sid, self.sessions[sid]
            if len(self.sessions) >= 100: raise ValueError('session limit')
            sid = secrets.token_urlsafe(32)
            s = {'created':now,'csrf':secrets.token_urlsafe(24),'linked':False,'jobs':{},'last':-1000}
            self.sessions[sid] = s
            return sid,s

    def dispatch(self, method, path, s, data):
        with self.lock:
            if method == 'GET' and path == '/api/remote/status':
                return 200, {'mode':'demo' if self.demo else 'disabled','linked':s['linked'],'csrf':s['csrf'], 'jobs':[self.view(j) for j in s['jobs'].values()]}
            if not self.demo: return 503, {'error':'UVa adapter not authorized or configured; no credentials accepted.'}
            if method == 'POST' and path == '/api/remote/link':
                if data != {'demo':True}: return 400, {'error':'Only an explicitly synthetic demo account is supported.'}
                s['linked'] = True
                return 200, {'linked':True,'mode':'demo'}
            if method == 'POST' and path == '/api/remote/disconnect':
                if data != {}: return 400, {'error':'Invalid input'}
                s['linked']=False; s['jobs'].clear(); s['last']=-1000
                return 200, {'linked':False}
            if not s['linked']: return 401, {'error':'Connect the demo account first.'}
            if method == 'POST' and path == '/api/remote/submit':
                if set(data) != {'problem','source','language'}: return 400, {'error':'Invalid fields'}
                problem,source,language = data['problem'],data['source'],data['language']
                if not isinstance(problem,str) or problem not in self.allowed or not isinstance(source,str) or not source.strip() or len(source.encode('utf-8'))>65536 or language!='cpp11': return 400, {'error':'Invalid problem, code or language'}
                now=self.clock()
                if now-s['last']<3 or len(s['jobs'])>=30: return 429, {'error':'Demo quota exceeded; wait or reconnect.'}
                # Intentionally do not compile, forward, or retain source code.
                jid='demo-'+secrets.token_hex(12)
                job={'id':jid,'problem':problem,'created':now}
                s['jobs'][jid]=job;s['last']=now
                return 202,self.view(job)
            if method=='GET' and path.startswith('/api/remote/submissions/'):
                j=s['jobs'].get(path.rsplit('/',1)[-1]);return (200,self.view(j)) if j else (404,{'error':'Submission not found'})
            return 404, {'error':'Unknown endpoint'}

    def view(self,j):
        return {'id':j['id'],'problem':j['problem'],'status':'DEMO_COMPLETE' if self.clock()-j['created']>=2 else 'DEMO_PENDING','official':False,'mode':'demo'}

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=str(ROOT/'web'),**kw)
    def log_message(self,*args): pass
    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer');self.send_header('X-Frame-Options','DENY')
        super().end_headers()
    def json_response(self,status,data,sid=None):
        body=json.dumps(data,ensure_ascii=False).encode();self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(body)))
        if sid:self.send_header('Set-Cookie',f'cper_demo={sid}; HttpOnly; SameSite=Strict; Path=/api/remote; Max-Age=1800')
        self.end_headers();self.wfile.write(body)
    def api(self,method):
        host=self.headers.get('Host',''); allowed={f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}'}
        if host not in allowed:return self.json_response(403,{'error':'Local host only'})
        try:
            cookie=SimpleCookie(self.headers.get('Cookie',''));sid=cookie['cper_demo'].value if 'cper_demo' in cookie else None
            sid,s=self.server.service.session(sid)
        except (ValueError,TypeError):return self.json_response(503,{'error':'Session unavailable'})
        data={}
        if method=='POST':
            if self.headers.get('Origin')!='http://'+host or not secrets.compare_digest(self.headers.get('X-CPER-CSRF',''),s['csrf']):return self.json_response(403,{'error':'Invalid origin or CSRF token'})
            if self.headers.get_content_type()!='application/json':return self.json_response(415,{'error':'JSON required'})
            try:
                n=int(self.headers.get('Content-Length','0'))
                if n<0 or n>MAX_BODY:return self.json_response(413,{'error':'Request too large'})
                data=json.loads(self.rfile.read(n));
                if not isinstance(data,dict):raise ValueError()
            except (ValueError,UnicodeError):return self.json_response(400,{'error':'Invalid JSON'})
        try:status,result=self.server.service.dispatch(method,urlsplit(self.path).path,s,data)
        except (ValueError,TypeError,UnicodeError):status,result=400,{'error':'Invalid request'}
        self.json_response(status,result,sid)
    def do_GET(self):
        if urlsplit(self.path).path.startswith('/api/remote/'):return self.api('GET')
        return super().do_GET()
    def do_POST(self):
        if urlsplit(self.path).path.startswith('/api/remote/'):return self.api('POST')
        self.json_response(404,{'error':'Not found'})

def main():
    p=argparse.ArgumentParser();p.add_argument('--port',type=int,default=8000);p.add_argument('--demo',action='store_true');a=p.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',a.port),Handler);server.service=RemoteService(a.demo)
    print(f'http://127.0.0.1:{server.server_port} — '+('SYNTHETIC DEMO ONLY' if a.demo else 'UVa remote adapter disabled'),flush=True)
    server.serve_forever()
if __name__=='__main__':main()
