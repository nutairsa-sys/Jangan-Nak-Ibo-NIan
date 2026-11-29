"""Sesi & berkas privat: masa tautan, header unggah, keluar lokal/global, sesi diakhiri dari perangkat lain.
Di atas gateway.py (bukan Supabase). Cache CDN dan pencabutan token asli hanya dapat diuji pada server."""
import json, os, secrets, subprocess, sys, tempfile, time, uuid
from playwright.sync_api import sync_playwright, expect
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(HERE + '/../..'); PORT = 8768; BASE = f'http://127.0.0.1:{PORT}'
SHOTS = sys.argv[1]; os.makedirs(SHOTS, exist_ok=True)
PSQL = 'runuser -u postgres -- psql -h /tmp/mopg -p 5499 -d mo'
users = {e: {'id': str(uuid.uuid4()), 'password': secrets.token_urlsafe(12)} for e in ('owner@uji.test', 'a@uji.test')}
tmp = tempfile.mkdtemp(); uf = tmp + '/users.json'; json.dump(users, open(uf, 'w'))
def db(q): return subprocess.run(PSQL.split() + ['-qAt', '-v', 'ON_ERROR_STOP=1'], input=q, capture_output=True, text=True, check=True).stdout.strip()
gw = subprocess.Popen([sys.executable, HERE + '/gateway.py', ROOT, str(PORT), uf], env={**os.environ, 'PSQL': PSQL}, stderr=subprocess.DEVNULL); time.sleep(1)
results = []; errors = []
def check(name, fn):
    try: fn(); results.append(('PASS', name, ''))
    except Exception as ex: results.append(('FAIL', name, str(ex)[:300].replace('\n', ' ')))
for e, u in users.items(): db(f"insert into auth.users values ('{u['id']}','{e}',now())")
db(f"insert into mo_owners values ('{users['owner@uji.test']['id']}')")
db(f"insert into cs_members(user_id) values ('{users['a@uji.test']['id']}') on conflict do nothing")
try:
  with sync_playwright() as p:
    br = p.chromium.launch(); seen = []
    def page(w=1366):
        pg = br.new_context(viewport={'width': w, 'height': 900}).new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.on('request', lambda r: seen.append((r.method, r.url, r.headers, r.post_data if '/storage/v1/object/sign' in r.url else None))); return pg
    APP = BASE + '/wo002-preview/index.html'; OW = BASE + '/wo002-preview/owner/'
    def login(pg, e='a@uji.test'):
        pg.goto(APP + '#/login'); pg.locator('#login [name=email]').fill(e); pg.locator('#login [name=password]').fill(users[e]['password']); pg.locator('#login > button[type=submit]').click(); expect(pg.locator('.svc-chamber')).to_be_visible()
    def olog(pg):
        pg.goto(OW); pg.locator('[name=email]').fill('owner@uji.test'); pg.locator('[name=password]').fill(users['owner@uji.test']['password']); pg.get_by_role('button', name='Masuk').click(); expect(pg.locator('#logout')).to_be_visible()
    def go(pg, h): pg.evaluate(f'location.hash="{h}"'); pg.wait_for_timeout(500)
    def logouts(): return [u.split('scope=')[-1] for m, u, *_ in seen if '/auth/v1/logout' in u]
    def stored(pg, k): return pg.evaluate(f"sessionStorage.getItem('{k}')")
    def api_import(pg, body): return pg.evaluate("async()=>{const a=await import('/wo002-preview/service/api.mjs');" + body + "}")
    def t_files():
        a = page(); login(a); uid = users['a@uji.test']['id']; seen.clear()
        api_import(a, f"await a.upload('cs-docs','{uid}/uji.pdf',new Blob(['%PDF-1.4'],{{type:'application/pdf'}}));await a.signed('cs-docs','{uid}/uji.pdf');")
        up = [h for m, u, h, _ in seen if m == 'POST' and '/object/cs-docs/' in u]; assert up and up[0].get('cache-control') == 'no-store', up
        ttl = [json.loads(b)['expiresIn'] for m, u, h, b in seen if '/object/sign/' in u and b]; assert ttl == [60], ttl; a.context.close()
    check('konsumen: unggah privat no-store; tautan privat 60 detik', t_files)
    def t_owner_ttl():
        o = page(); olog(o); seen.clear()
        o.evaluate("async()=>{const a=await import('/wo002-preview/owner/api.mjs');const f=new Blob(['x'],{type:'application/pdf'});await a.upload('mo-masters','produk/1/u.pdf',f);await a.signed('mo-masters','produk/1/u.pdf');await a.upload('mo-media','produk/1/m.pdf',f);}")
        h = {u.split('/object/')[1].split('/')[0]: hd.get('cache-control') for m, u, hd, _ in seen if m == 'POST' and '/object/mo-' in u}
        assert h == {'mo-masters': 'no-store', 'mo-media': None}, h
        ttl = [json.loads(b)['expiresIn'] for m, u, hd, b in seen if '/object/sign/' in u and b]; assert ttl == [60], ttl; o.context.close()
    check('Owner: master privat no-store & 60 detik; media katalog tidak diubah header-nya', t_owner_ttl)
    def t_local():
        a, b = page(), page(); login(a); login(b); seen.clear(); go(a, '#/chamber/keamanan')
        a.get_by_role('button', name='Keluar', exact=True).click(); expect(a.locator('#login')).to_be_visible(); assert stored(a, 'cs-session') is None and logouts() == ['local'], logouts()
        go(b, '#/chamber/keamanan'); expect(b.locator('.svc-chamber')).to_be_visible(); assert stored(b, 'cs-session'); a.context.close(); b.context.close()
    check('konsumen: Keluar = scope local; perangkat lain tetap masuk', t_local)
    def t_global():
        a, b = page(), page(); login(a); login(b); seen.clear(); go(a, '#/chamber/keamanan')
        a.get_by_role('button', name='Keluar dari semua perangkat').click(); expect(a.locator('#login')).to_be_visible(); assert logouts() == ['global'], logouts()
        go(b, '#/chamber/keranjang'); expect(b.locator('#login')).to_be_visible(); assert stored(b, 'cs-session') is None; a.context.close(); b.context.close()
    check('konsumen: keluar semua = scope global; perangkat lain kembali ke halaman masuk', t_global)
    def revoked(pg, rpc):
        pg.route('**/auth/v1/user', lambda r: r.fulfill(status=403, content_type='application/json', body='{"msg":"Session from session_id claim in JWT does not exist"}'))
        pg.route('**/rest/v1/rpc/' + rpc, lambda r: r.fulfill(status=200, content_type='application/json', body='false'))
    def t_remote_consumer():
        b = page(); login(b); revoked(b, 'cs_is_member'); go(b, '#/chamber/profil'); expect(b.locator('#login')).to_be_visible(); expect(b.locator('#app')).to_contain_text('Sesi berakhir'); assert stored(b, 'cs-session') is None; b.context.close()
    check('konsumen: sesi dicabut server (403, REST 200 kosong) dikenali sebagai sesi berakhir', t_remote_consumer)
    def t_remote_owner():
        o = page(); olog(o); revoked(o, 'mo_is_owner'); go(o, '#/commercial'); expect(o.locator('#form-login')).to_be_visible(); expect(o.locator('body')).to_contain_text('Sesi berakhir'); assert 'tidak memiliki hak' not in o.locator('body').inner_text() and stored(o, 'mo-session') is None; o.context.close()
    check('Owner: sesi dicabut server tampil "Sesi berakhir", bukan "tidak berhak"', t_remote_owner)
    def t_owner_buttons():
        o, o2 = page(), page(); olog(o); olog(o2); seen.clear(); o.locator('#logout').click(); expect(o.locator('#form-login')).to_be_visible(); assert logouts() == ['local'], logouts()
        go(o2, '#/commercial'); expect(o2.locator('#logout')).to_be_visible()
        olog(o); seen.clear(); o.locator('#logoutAll').click(); expect(o.locator('#form-login')).to_be_visible(); assert logouts() == ['global'] and stored(o, 'mo-session') is None, logouts()
        go(o2, '#/administration'); expect(o2.locator('#form-login')).to_be_visible(); o.context.close(); o2.context.close()
    check('Owner: Keluar lokal tidak mengeluarkan perangkat lain; keluar semua mengakhiri semuanya', t_owner_buttons)
    def t_unconfirmed():
        for loc in ('#logout', '#logoutAll'):
            o = page(); olog(o); o.route('**/auth/v1/logout*', lambda r: r.fulfill(status=500, content_type='application/json', body='{"msg":"x"}')); o.locator(loc).click(); expect(o.locator('body')).to_contain_text('server tidak mengonfirmasi'); assert stored(o, 'mo-session') is None; o.context.close()
        a = page(); login(a); go(a, '#/chamber/keamanan'); a.route('**/auth/v1/logout*', lambda r: r.abort()); a.get_by_role('button', name='Keluar', exact=True).click(); a.wait_for_timeout(1200); assert stored(a, 'cs-session') is None; expect(a.locator('body')).to_contain_text('server tidak mengonfirmasi'); a.context.close()
    check('server gagal mengonfirmasi keluar: pengguna diberi tahu, sesi lokal dibersihkan', t_unconfirmed)
    def t_layout():
        o = page(); olog(o); bad = []
        for w in (320, 360, 390, 768, 1366):
            o.set_viewport_size({'width': w, 'height': 800}); o.wait_for_timeout(250)
            d = o.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth'); r = o.locator('#logoutAll').bounding_box()
            if d > 1 or r['x'] < 0 or r['x'] + r['width'] > w + 1: bad.append((w, d, r))
            o.screenshot(path=f'{SHOTS}/owner_{w}.png')
        assert not bad, bad; o.context.close()
    check('Owner: kepala halaman dengan dua tombol tanpa overflow 320-1366', t_layout)
    def t_admin():
        a = page()
        a.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='text/javascript', body='''window.__calls=[];window.supabase={createClient:()=>({auth:{getUser:async()=>({data:{user:null}}),signInWithPassword:async()=>({}),signOut:async o=>{sessionStorage.setItem('__out',JSON.stringify(o));return {error:window.__fail?{message:'uji gagal'}:null}},onAuthStateChange(){}},from:()=>({}),rpc:async()=>({})})};'''))
        for btn, scope in (('#logoutBtn', 'local'), ('#logoutAllBtn', 'global')):
            a.goto(BASE + '/admin.html'); a.evaluate("sessionStorage.clear();document.getElementById('dashboard').classList.remove('hidden')"); a.locator(btn).click(); a.wait_for_timeout(700); assert json.loads(stored(a, '__out')) == {'scope': scope}
        a.goto(BASE + '/admin.html'); a.evaluate("window.__fail=true;window.__mark=1;document.getElementById('dashboard').classList.remove('hidden')"); a.locator('#logoutAllBtn').click(); a.wait_for_timeout(700)
        assert a.evaluate('window.__mark') == 1 and 'tidak mengonfirmasi' in a.locator('#adminStatus').inner_text()
        a.set_viewport_size({'width': 360, 'height': 800}); a.wait_for_timeout(200); r = a.locator('#logoutAllBtn').bounding_box(); a.screenshot(path=f'{SHOTS}/admin_360.png'); assert r['x'] >= 0 and r['x'] + r['width'] <= 361, r
    check('admin: Keluar = local, Keluar semua = global; gagal tidak dianggap keluar (pustaka tiruan)', t_admin)
finally:
    gw.terminate()
for r in results: print(' | '.join(r))
print('PASS', sum(r[0] == 'PASS' for r in results), 'FAIL', sum(r[0] == 'FAIL' for r in results)); print('page errors:', errors)
