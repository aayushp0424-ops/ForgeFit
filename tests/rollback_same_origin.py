import json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen
from urllib.error import HTTPError
from playwright.sync_api import sync_playwright

# Run the unpatched old, candidate and compat Next builds on the supplied ports.
# The stable reverse-proxy origin models a deploy or rollback without moving the diary.
old, current, compat = map(int, sys.argv[1:4])
class Proxy(BaseHTTPRequestHandler):
    upstream = old
    def do_GET(self):
        try:
            response = urlopen(f"http://127.0.0.1:{Proxy.upstream}{self.path}", timeout=5)
        except HTTPError as error:
            response = error
        with response:
            data = response.read()
            self.send_response(response.status)
            self.send_header('Content-Type',response.headers.get('Content-Type','text/plain'))
            self.send_header('Content-Length',str(len(data)))
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            self.wfile.write(data)
    def log_message(self, *_):
        pass

proxy = ThreadingHTTPServer(('127.0.0.1',0), Proxy)
threading.Thread(target=proxy.serve_forever,daemon=True).start()
url=f"http://127.0.0.1:{proxy.server_port}/"
day='2026-12-17'
key='forgefit:v1'
goals={'calories':2280,'protein':158,'carbs':230,'fat':73}
seed={'foods':[{'id':'sample','logId':'meal-1','name':'Fixture food','detail':'1 serving','calories':120,'protein':7,'carbs':15,'fat':4,'date':day,'meal':'Breakfast','servings':1,'loggedAt':1797512400000}],
      'workouts':[{'id':'lift-1','exercise':'Fixture press','sets':3,'reps':8,'weight':20,'date':day,'loggedAt':1797512400000}],
      'weights':[{'id':'weight-1','weight':160,'date':day,'loggedAt':1797512400000}],
      'water':[{'id':'water-1','date':day,'amountOz':32,'loggedAt':1797512400000}],
      'steps':{day:1234},'stepSources':{day:'manual'},'goals':goals}
prefs={'weekdays':{'4':goals},'meals':{'Breakfast':530},'dashboard':'heart','netCarbs':True}

with sync_playwright() as p:
    args=['--no-sandbox','--single-process','--no-zygote','--disable-gpu'] if os.getenv('CHROMIUM_PATH') else []
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=args)
    page=browser.new_page(viewport={'width':1360,'height':900})
    def switch(port):
        Proxy.upstream=port
        page.goto(url,wait_until='networkidle')
    def put(name,val):
        page.evaluate('([k,v]) => localStorage.setItem(k, JSON.stringify(v))',[name,val])
    def get(name=key):
        return page.evaluate('k => JSON.parse(localStorage.getItem(k))',name)
    def assert_base(data):
        for k,v in seed.items():
            assert data[k]==v, (k,data.get(k))
    def upgraded():
        switch(old)
        put(key,seed)
        switch(old)
        assert_base(get())
        switch(current)
        assert_base(get())
        data=get()
        data['nutritionPrefs']=prefs
        data['activityPrefs']['creditWorkoutCalories']=True
        put(key,data)
        switch(current)
        assert get()['nutritionPrefs']==prefs
    upgraded()
    switch(old)
    assert_base(get())
    assert 'nutritionPrefs' not in get(), 'Expected the unpatched release to reproduce the loss'
    print('Reproduced the old release dropping nutrition preferences during mount.',flush=True)

    upgraded()
    switch(compat)
    assert_base(get())
    assert get()['nutritionPrefs']==prefs
    page.get_by_role('navigation',name='Main navigation').get_by_role('button',name='Settings',exact=True).click()
    page.get_by_role('button',name='Save activity settings',exact=True).click()
    assert get()['activityPrefs']['creditWorkoutCalories'] is True
    switch(current)
    assert_base(get())
    assert get()['nutritionPrefs']==prefs
    assert get()['activityPrefs']['creditWorkoutCalories'] is True
    print('Same-origin old → candidate → compatibility rollback → candidate passed.',flush=True)

    switch(compat)
    put('forgefit:fasting:v1',{'sample':True})
    put('forgefit:routines:v1',[{'sample':True}])
    page.get_by_role('navigation',name='Main navigation').get_by_role('button',name='Settings',exact=True).click()
    page.once('dialog',lambda d:d.accept())
    page.get_by_role('button',name='Delete all local data',exact=True).click()
    page.get_by_text('Local data cleared',exact=True).wait_for()
    state=get()
    assert state['foods']==[] and 'nutritionPrefs' not in state and state['steps']=={}
    assert get('forgefit:fasting:v1') is None and get('forgefit:routines:v1') is None
    print('Explicit reset clears synthetic data and hidden feature settings.',flush=True)
    browser.close()
proxy.shutdown()
