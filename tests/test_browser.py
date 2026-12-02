from playwright.sync_api import sync_playwright
from pathlib import Path
import json, threading, http.server, functools
root=Path(__file__).resolve().parents[1]
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(root/'web')))
threading.Thread(target=server.serve_forever,daemon=True).start()
url='about:blank'
html=(root/'web/index.html').read_text().replace('<link rel="stylesheet" href="style.css">','<style>'+ (root/'web/style.css').read_text()+'</style>').replace('<script defer src="data/catalog.js"></script><script defer src="verdict.js"></script><script defer src="app.js"></script>','')
code=(root/'web/data/catalog.js').read_text()+'\n'+(root/'web/verdict.js').read_text()+'\n(()=>{'+(root/'web/app.js').read_text()+'\n})();'
# Browser policy blocks navigation to local HTTP and file URLs. Inject the real assets into about:blank; storage is a test double, not real persistence.
shim="window._cperTestData=window._cperTestData||{};Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>window._cperTestData[k]??null,setItem:(k,v)=>window._cperTestData[k]=String(v),removeItem:k=>delete window._cperTestData[k],clear:()=>window._cperTestData={}}});"
results=[]; errors=[]
def test(name,fn):
    try: fn(); results.append({'test':name,'result':'PASS'})
    except Exception as e: results.append({'test':name,'result':'FAIL','error':str(e)}); print('FAIL',name,e)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']); page=b.new_page(viewport={'width':1440,'height':1000});page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    def boot():
        # New document content, same test storage; remove prior listeners by reusing only one application boot per page.
        page.set_content(html);page.evaluate(shim);page.evaluate(code)
    boot()
    def go(hash):
        page.evaluate('(h)=>location.hash=h',hash);page.wait_for_timeout(100);page.wait_for_selector('h1')
    def reload_app():
        # Test stored state by reading the serialized workspace, not browser reload (blocked).
        assert page.evaluate("!!localStorage.getItem('cper-v020')")
        page.evaluate("location.hash='home'");page.wait_for_timeout(80)
    def catalog():
        go('problems');page.locator('#search').fill('10041');assert page.locator('tbody tr').count()==1;assert 'Vito' in page.locator('tbody').inner_text();page.locator('#search').fill('no-result');assert '沒有符合' in page.locator('tbody').inner_text();page.locator('#clearFilters').click();assert '115 題' in page.locator('#results').inner_text()
    def collections():
        go('collection/cpe56');assert '56 題' in page.locator('#results').inner_text();go('collection/cpe49');assert '49 題' in page.locator('#results').inner_text()
    def workspace():
        go('problem/uva%3A100');page.locator('#editor').fill('#include <iostream>\nint main(){return 0;}');page.locator('#fav').click();page.locator('[data-tab=note]').click();page.locator('#note').fill('測試筆記');reload_app();go('problem/uva%3A100');assert 'int main()' in page.locator('#editor').input_value();page.locator('[data-tab=note]').click();assert page.locator('#note').input_value()=='測試筆記';assert '已收藏' in page.locator('#fav').inner_text();page.locator('#selfStatus').select_option('done');assert page.locator('#run').is_disabled()
    def compare():
        go('problem/uva%3A100');page.locator('#loadSample').click();assert page.locator('#stdin').input_value()=='1 3\n';page.locator('#actual').fill('1 3 8\n');page.locator('#compare').click();assert '比對一致' in page.locator('#compareResult').inner_text();page.locator('#actual').fill('1 3 7\n');page.locator('#compare').click();assert '比對不一致' in page.locator('#compareResult').inner_text()
    def exams():
        go('exams');page.locator('#indexed').check();assert page.locator('tbody tr').count()==3;go('exam/2026-10-06');assert page.locator('.listrow').count()==7;assert 'Even Parity' in page.locator('main').inner_text()
    def contest():
        go('contest/2026-10-06');assert page.locator('#duration').input_value()=='180';page.locator('#duration').fill('5');page.locator('#startExam').click();page.wait_for_selector('#clock');session_url=page.url;assert '00:05:' in page.locator('#clock').inner_text() or '00:04:' in page.locator('#clock').inner_text();page.locator('a:has-text("作答")').first.click();page.wait_for_selector('#editor');assert page.locator('[data-tab=hint]').count()==0;page.locator('#editor').fill('contest code');work_hash=page.evaluate('location.hash');reload_app();go(work_hash[1:]);assert page.locator('#editor').input_value()=='contest code';go(session_url.split('#')[1]);page.locator('#finish').click();assert '已結束' in page.locator('main').inner_text()
    def dashboard():
        go('dashboard');assert '本機完成' in page.locator('main').inner_text();assert page.locator('.stat').nth(0).inner_text()=='0';assert page.locator('.stat').nth(1).inner_text()=='1';page.locator('#goal').select_option('5');assert page.locator('#goal').input_value()=='5'
    def sync_failure():
        go('profile');page.evaluate("()=>{window._realFetch=window.fetch;window.fetch=()=>Promise.reject(new Error('Test network unavailable'));}");page.locator('#uvaName').fill('try');page.locator('#sync').click();page.wait_for_function("document.querySelector('#syncStatus').textContent.includes('同步失敗')");assert '舊資料已保留' in page.locator('#syncStatus').inner_text();page.evaluate('()=>{window.fetch=window._realFetch;}')
    def exact_tracking():
        go('profile')
        page.evaluate("""()=>{window._realFetch=window.fetch;window.fetch=async(url)=>{let data;if(url.includes('uname2uid/'))data=42;else if(url.endsWith('/api/p'))data=[[36,100]];else if(url.endsWith('/subs-user/42'))data={uname:'fixture',subs:[[10,36,90,10,1700000000,5,1]]};else if(url.endsWith('/p/num/100'))data={pid:36,num:100};else if(url.includes('/subs-pids/42/36/'))data={'42':[[12345,36,70,11,1700000001,5,1],[12346,36,90,11,1700000002,5,1]]};else throw Error('fixture unavailable');return {ok:true,json:async()=>data}};}""")
        page.locator('#uvaName').fill('fixture');page.locator('#sync').click();page.wait_for_function("document.querySelector('#syncStatus').textContent.includes('同步 1 筆')")
        go('problem/uva%3A100');page.locator('#trackSid').fill('12345');page.locator('#trackVerdict').click();page.wait_for_function("document.querySelector('#trackStatus').textContent.includes('Wrong Answer')")
        subs=page.evaluate("JSON.parse(localStorage.getItem('cper-v020')).submissions");assert any(x['id']==12345 and x['verdict']==70 for x in subs);assert not any(x['id']==12346 for x in subs)
        page.evaluate("()=>{window.fetch=()=>Promise.reject(new Error('offline fixture'))}");page.locator('#trackSid').fill('12345');page.locator('#trackVerdict').click();page.wait_for_function("document.querySelector('#trackStatus').textContent.includes('既有紀錄已保留')");assert page.evaluate("JSON.parse(localStorage.getItem('cper-v020')).submissions.some(x=>x.id===12345&&x.verdict===70)")
        page.evaluate('()=>{window.fetch=window._realFetch;}');go('profile');page.locator('#unlink').click()
    def theme_mobile():
        go('home');page.locator('#theme').click();assert page.locator('html').get_attribute('data-theme')=='dark';page.locator('#theme').click();page.set_viewport_size({'width':390,'height':844});go('problems');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.set_viewport_size({'width':1440,'height':1000})
    for n,fn in [('catalog search/reset',catalog),('official collections counts',collections),('workspace persistence/favorite/note',workspace),('manual output comparison',compare),('exam index and variant',exams),('contest persisted draft and finish',contest),('dashboard real local metrics',dashboard),('uHunt failure handling (network deliberately aborted)',sync_failure),('exact verdict UI (fixture API, not live UVa)',exact_tracking),('theme/mobile layout',theme_mobile)]:test(n,fn)
    # Clean browser for screenshots, so dashboard has no artificial user data.
    page.evaluate('localStorage.clear()');b.close();b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':1000});boot();go('home');page.screenshot(path=str(root/'tests/home.png'),full_page=True);go('problem/uva%3A100');page.screenshot(path=str(root/'tests/workspace.png'),full_page=True);go('problems');page.screenshot(path=str(root/'tests/catalog.png'),full_page=True);b.close()
server.shutdown();(root/'tests/results.json').write_text(json.dumps({'results':results,'page_errors':errors,'environment':'Chromium about:blank; inlined real assets; test-double storage; no deployed-origin reload test'},indent=2,ensure_ascii=False));print(json.dumps({'results':results,'page_errors':errors,'environment':'Chromium about:blank; inlined real assets; test-double storage; no deployed-origin reload test'},ensure_ascii=False));assert all(t['result']=='PASS' for t in results) and not errors
