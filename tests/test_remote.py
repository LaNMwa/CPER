import sys, unittest, threading, json, http.client
from pathlib import Path
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from server import RemoteService, Handler

class TestRemote(unittest.TestCase):
    def setUp(self):
        self.now=1000
        self.s=RemoteService(True,lambda:self.now)
        self.sid,self.a=self.s.session(None);_,self.b=self.s.session(None)
    def call(self,m,p,data=None,s=None):return self.s.dispatch(m,'/api/remote/'+p,s or self.a,data or {})
    def link(self):self.assertEqual(self.call('POST','link',{'demo':True})[0],200)
    def send(self):return self.call('POST','submit',{'problem':'100','source':'int main(){}','language':'cpp11'})
    def test_production_disabled(self):
        s=RemoteService(False);_,a=s.session(None)
        self.assertEqual(s.dispatch('GET','/api/remote/status',a,{})[1]['mode'],'disabled')
        self.assertEqual(s.dispatch('POST','/api/remote/link',a,{'demo':True})[0],503)
    def test_credentials_rejected(self):self.assertEqual(self.call('POST','link',{'username':'fixture','password':'fixture'})[0],400)
    def test_unlinked(self):self.assertEqual(self.send()[0],401)
    def test_lifecycle(self):
        self.link();code,j=self.send();self.assertEqual(code,202);self.assertEqual(j['status'],'DEMO_PENDING');self.assertFalse(j['official']);self.now+=3
        _,j=self.call('GET','submissions/'+j['id']);self.assertEqual(j['status'],'DEMO_COMPLETE');self.assertFalse(j['official']);self.assertNotIn('source',self.a['jobs'][j['id']])
    def test_isolation_and_disconnect(self):
        self.link();_,j=self.send();self.call('POST','link',{'demo':True},self.b);self.assertEqual(self.call('GET','submissions/'+j['id'],s=self.b)[0],404);self.call('POST','disconnect');self.assertEqual(self.a['jobs'],{})
    def test_rate_and_input(self):
        self.link();self.assertEqual(self.send()[0],202);self.assertEqual(self.send()[0],429);self.assertEqual(self.call('POST','submit',{'problem':'9999999','source':'x','language':'cpp11'})[0],400)
    def test_session_expiry(self):
        self.now+=1801;sid,a=self.s.session(self.sid);self.assertNotEqual(sid,self.sid);self.assertFalse(a['linked'])
    def test_http_origin_csrf(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler);server.service=self.s
        t=threading.Thread(target=server.serve_forever,daemon=True);t.start();port=server.server_port
        try:
            c=http.client.HTTPConnection('127.0.0.1',port,timeout=3);c.request('GET','/api/remote/status');r=c.getresponse();data=json.loads(r.read());cookie=r.getheader('Set-Cookie').split(';')[0];c.close();self.assertEqual(r.status,200)
            def post(origin,token):
                c=http.client.HTTPConnection('127.0.0.1',port,timeout=3);c.request('POST','/api/remote/link',json.dumps({'demo':True}),{'Content-Type':'application/json','Cookie':cookie,'Origin':origin,'X-CPER-CSRF':token});r=c.getresponse();r.read();c.close();return r.status
            origin=f'http://127.0.0.1:{port}';self.assertEqual(post('http://other.invalid',data['csrf']),403);self.assertEqual(post(origin,'wrong'),403);self.assertEqual(post(origin,data['csrf']),200)
            def call(method,path,payload=None):
                c=http.client.HTTPConnection('127.0.0.1',port,timeout=3); headers={'Cookie':cookie,'Origin':origin,'X-CPER-CSRF':data['csrf'],'Content-Type':'application/json'}; c.request(method,'/api/remote/'+path,None if payload is None else json.dumps(payload),headers);r=c.getresponse();j=json.loads(r.read());c.close();return r.status,j
            code,job=call('POST','submit',{'problem':'100','source':'int main(){}','language':'cpp11'});self.assertEqual(code,202);self.assertEqual(job['status'],'DEMO_PENDING');self.now+=3
            code,job=call('GET','submissions/'+job['id']);self.assertEqual(code,200);self.assertEqual(job['status'],'DEMO_COMPLETE');self.assertFalse(job['official']);self.assertEqual(call('POST','disconnect',{})[0],200)
        finally:server.shutdown();server.server_close()
if __name__=='__main__':unittest.main(verbosity=2)
