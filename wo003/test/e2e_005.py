"""Acceptance test WO-005 (visual, bahasa, suasana, pengaturan, konten) di atas gateway.py + PostgreSQL lokal."""
import json, os, secrets, subprocess, sys, tempfile, time, uuid
from playwright.sync_api import sync_playwright, expect
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(HERE + '/../..'); PORT = 8767; BASE = f'http://127.0.0.1:{PORT}'
SHOTS = sys.argv[1]; os.makedirs(SHOTS, exist_ok=True)
PSQL = 'runuser -u postgres -- psql -h /tmp/mopg -p 5499 -d mo'
users = {e: {'id': str(uuid.uuid4()), 'password': secrets.token_urlsafe(12)} for e in ('owner@uji.test', 'a@uji.test')}
tmp = tempfile.mkdtemp(); uf = tmp + '/users.json'; json.dump(users, open(uf, 'w'))
def db(q): return subprocess.run(PSQL.split() + ['-qAt', '-v', 'ON_ERROR_STOP=1'], input=q, capture_output=True, text=True, check=True).stdout.strip()
gw = subprocess.Popen([sys.executable, HERE + '/gateway.py', ROOT, str(PORT), uf], env={**os.environ, 'PSQL': PSQL}, stderr=subprocess.DEVNULL); time.sleep(1)
results = []; errors = []; missing = set(); PAGE = []; NET = []
def check(name, fn):
    try: fn(); results.append(('PASS', name, ''))
    except Exception as ex:
        results.append(('FAIL', name, str(ex)[:400].replace('\n', ' '))); PAGE and PAGE[0].screenshot(path=f'{SHOTS}/fail_{len(results)}.png')
for e, u in users.items(): db(f"insert into auth.users values ('{u['id']}','{e}',now())")
db(f"insert into mo_owners values ('{users['owner@uji.test']['id']}')"); db(f"insert into cs_members(user_id) values ('{users['a@uji.test']['id']}')")
APP = BASE + '/wo002-preview/index.html'; OW = BASE + '/wo002-preview/owner/'
ROUTES = ['/', '/login', '/register', '/verify', '/forgot', '/reset', '/world', '/plaza', '/divisions', '/bookstore', '/tinjau-interior', '/module/13', '/module/15', '/module/32', '/permintaan', '/registry', '/owner-demo', '/terms']
CH = ['profil', 'konsultasi', 'konfigurasi', 'keranjang', 'wishlist', 'penawaran', 'layanan', 'pesanan', 'dokumen', 'lisensi', 'rum', 'purnajual', 'aktivitas', 'keamanan']
try:
  with sync_playwright() as p:
    br = p.chromium.launch(args=['--autoplay-policy=user-gesture-required'])
    def page(w=1366, h=900, **kw):
        pg = br.new_context(viewport={'width': w, 'height': h}, **kw).new_page()
        pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('request', lambda r: NET.append(r.url)); pg.on('dialog', lambda d: d.accept()); PAGE[:] = [pg]; return pg
    def to(pg, h, wait='#app > *'): pg.evaluate(f'location.hash="{h}"'); pg.wait_for_timeout(150); expect(pg.locator(wait).first).to_be_visible()
    def over(pg): return pg.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')
    def login(pg):
        pg.goto(APP + '#/login'); pg.locator('#login [name=email]').fill('a@uji.test'); pg.locator('#login [name=password]').fill(users['a@uji.test']['password']); pg.locator('#login > button[type=submit]').click(); expect(pg.locator('.svc-chamber')).to_be_visible()
    def close(pg):
        pg.keyboard.press('Escape'); expect(pg.locator('dialog#settings')).to_be_hidden()
    root = lambda pg, a: pg.evaluate(f'document.documentElement.dataset.{a} || ""')

    def t_defaults():
        c = page(); c.goto(APP); expect(c.locator('.gate-new')).to_be_visible(); expect(c.locator('#settings-open')).to_be_visible(); expect(c.locator('.gate-new > .env-layer')).to_have_count(1)
        assert c.evaluate('window.__ux.sound().created') is False
        assert c.evaluate('document.documentElement.lang') == 'id'; assert root(c, 'weather') in ('', 'none'), root(c, 'weather')
        expect(c.locator('#env-status')).to_contain_text('Cuaca tidak ditampilkan')
    check('bawaan: bahasa Indonesia, suara mati, tidak ada cuaca karangan', t_defaults)
    def t_time():
        for hh, part, label in ((6, 'morning', 'Pagi'), (12, 'day', 'Siang'), (17, 'evening', 'Sore'), (22, 'night', 'Malam')):
            c = page(); c.clock.install(time=f'2026-11-29T{hh:02d}:00:00'); c.goto(APP); c.clock.run_for(1500)
            assert root(c, 'daypart') == part, (hh, root(c, 'daypart')); expect(c.locator('#env-status')).to_contain_text(label)
            c.screenshot(path=f'{SHOTS}/gate_{part}.png'); to(c, '#/plaza', '.plaza-stage > .env-layer'); c.clock.run_for(1500); c.screenshot(path=f'{SHOTS}/plaza_{part}.png')
        c = page(); c.clock.install(time='2026-11-29T18:59:00'); c.goto(APP); c.clock.run_for(1500); a = root(c, 'daypart'); c.clock.run_for(180000); b = root(c, 'daypart'); assert a == 'evening' and b == 'night', (a, b)
    check('AT-014 empat waktu menurut jam pengunjung, berganti tanpa muat ulang', t_time)
    def opt(c, key, value):
        if not c.locator('dialog#settings[open]').count(): c.locator('#settings-open').click()
        c.locator('#set-' + key).select_option(value)
    def tick(c, key, value):
        if not c.locator('dialog#settings[open]').count(): c.locator('#settings-open').click()
        c.locator('#set-' + key).set_checked(value)
    def t_weather():
        c = page(); c.goto(APP)
        for w in ('clear', 'cloudy', 'overcast', 'rain', 'fog', 'lightning'):
            opt(c, 'weather', w); close(c); c.wait_for_timeout(200)
            assert root(c, 'weather') == w, (w, root(c, 'weather')); expect(c.locator('#env-status')).to_contain_text('bukan cuaca sebenarnya'); c.screenshot(path=f'{SHOTS}/weather_{w}.png')
        c.locator('#settings-open').click(); vals = c.locator('#set-weather option').evaluate_all('o=>o.map(x=>x.value)'); assert 'actual' not in vals, vals; assert not [u for u in NET if 'met.no' in u]
    check('AT-015 enam pratinjau cuaca berlabel simulasi; cuaca aktual tidak ditawarkan tanpa penyedia', t_weather)
    def t_modes():
        c = page(); c.goto(APP); opt(c, 'weather', 'rain')
        rain = lambda: c.evaluate("(()=>{const r=document.querySelector('.env-rain'),l=r.parentElement;return [getComputedStyle(r).animationName,getComputedStyle(l).display]})()")
        assert rain()[0] == 'env-rain' and rain()[1] != 'none', rain()
        tick(c, 'motion', True); assert rain()[0] == 'none', rain(); tick(c, 'motion', False)
        tick(c, 'lite', True); assert rain()[1] == 'none', rain(); assert c.evaluate("document.documentElement.classList.contains('lightweight')"); tick(c, 'lite', False)
        tick(c, 'wand', False); assert not c.evaluate("document.documentElement.classList.contains('wand')"); tick(c, 'wand', True); assert 'svg' in c.evaluate('getComputedStyle(document.body).cursor'), 'kursor'
        tick(c, 'lite', True); assert 'svg' not in c.evaluate('getComputedStyle(document.body).cursor'), 'kursor harus mati pada mode ringan'
        close(c); c.reload(); expect(c.locator('#settings-open')).to_be_visible(); c.wait_for_timeout(300); assert c.evaluate("document.documentElement.classList.contains('lightweight')"), 'tidak tersimpan'
        d = page(reduced_motion='reduce'); d.goto(APP); opt(d, 'weather', 'rain')
        assert d.evaluate("getComputedStyle(document.querySelector('.env-rain')).animationName") == 'none'
    check('AT-016/017 mode ringan, kurangi gerak (pengaturan & sistem), kursor; tersimpan', t_modes)
    def t_sound():
        c = page(); c.goto(APP); c.locator('#settings-open').click(); box = c.locator('#set-sound'); expect(box).not_to_be_checked(); assert c.evaluate('window.__ux.sound().created') is False
        box.check(); c.wait_for_timeout(500); on = c.evaluate('window.__ux.sound()'); c.locator('#set-volume').fill('10'); c.wait_for_timeout(1500); low = c.evaluate('window.__ux.sound()'); box.uncheck(); c.wait_for_timeout(700); off = c.evaluate('window.__ux.sound()')
        print('sound', on, low, off); assert on['state'] == 'running' and abs(on['gain'] - 0.4) < 0.1 and low['gain'] < 0.2 and off['gain'] < 0.02 and off['state'] == 'suspended', (on, low, off); assert json.loads(c.evaluate("localStorage.getItem('nutairsa-prefs')"))['volume'] == 10
    check('AT-018 suara hanya setelah dinyalakan; volume & mati tersimpan', t_sound)
    def t_language():
        c = page(); login(c); to(c, '#/chamber/profil', '#profile'); opt(c, 'lang', 'en'); close(c); c.wait_for_timeout(400); assert c.evaluate('document.documentElement.lang') == 'en'; expect(c.locator('#app')).to_contain_text('Save profile')
        for r in ROUTES + ['/chamber/' + x for x in CH]:
            to(c, '#' + r); c.wait_for_timeout(350); missing.update(c.evaluate('window.__ux.missing()'))
        to(c, '#/plaza', '.svc-desk'); expect(c.locator('.svc-desk')).to_contain_text('Welcome, Sir or Madam'); c.screenshot(path=SHOTS + '/en_plaza.png', full_page=True)
        c.locator('[data-need=sewa]').click(); expect(c.locator('.svc-a').last).to_contain_text('I suggest: Rental')
        c.locator('.svc-ask input').fill('zzzz'); c.locator('.svc-ask button').click(); expect(c.locator('.svc-a').last).to_contain_text('cannot direct'); expect(c.locator('.svc-q').last).to_have_text('zzzz')
        to(c, '#/login'); c.evaluate('sessionStorage.clear()'); c.reload(); c.locator('#login [name=email]').fill('a@uji.test'); c.locator('#login [name=password]').fill('salah-sekali'); c.locator('#login > button[type=submit]').click(); c.wait_for_timeout(900); expect(c.locator('#login > .svc-status')).to_have_text(__import__('re').compile('Wrong email or password'))
        opt(c, 'lang', 'id'); close(c); c.wait_for_timeout(400); expect(c.locator('#app')).to_contain_text('Masuk ke NUTAIRSA'); assert 'Sign in to' not in c.locator('body').inner_text()
        assert not missing, sorted(missing)[:40]
    check('AT-019/020 Indonesia ⇄ English pada gerbang, akun, plaza, toko, ruang pribadi; tanpa teks tertinggal', t_language)
    def t_greet():
        db(f"insert into cs_profiles(user_id,full_name,salutation) values ('{users['a@uji.test']['id']}','Akun Uji','Nona') on conflict (user_id) do update set full_name='Akun Uji', salutation='Nona'")
        c = page(); login(c); to(c, '#/plaza', '.svc-desk'); expect(c.locator('.svc-desk')).to_contain_text('Selamat datang, Nona Akun Uji'); expect(c.locator('.svc-desk')).to_contain_text('BERBASIS ATURAN')
    check('AT-012 sapaan penjaga memakai Tuan/Nona; berlabel berbasis aturan', t_greet)
    def t_shops():
        c = page(); c.goto(APP)
        for i in range(15, 34):
            to(c, f'#/module/{i}', '.svc-desk'); assert c.locator('#shop-shelf, #shop-service, #shop-gallery, #shop-cart, #shop-help').count() == 5, i
            assert c.locator('.shop-window').count() == 0 and c.locator('[data-slug]').count() == 0, i
        c.screenshot(path=SHOTS + '/shop.png', full_page=True); to(c, '#/module/22', '.svc-desk'); c.goto(APP + '?tinjau=interior#/module/22'); expect(c.locator('.shop-window img')).to_be_visible(); assert c.locator('.shop-window img').evaluate('i=>i.complete&&i.naturalWidth>0'); c.screenshot(path=SHOTS + '/shop_tinjau.png', full_page=True)
        to(c, '#/tinjau-interior', '.interior-review img'); n = c.locator('.interior-review img').count(); c.wait_for_timeout(1500); bad = c.locator('.interior-review img').evaluate_all("x=>x.map(i=>{i.loading='eager';return i}).filter(i=>i.complete&&!i.naturalWidth).map(i=>i.src)"); assert n >= 21 and not bad, (n, bad)
    check('AT-011/013 19 toko: rak, layanan, galeri, keranjang, bantuan; kosong tanpa produk karangan; usulan interior hanya mode tinjau', t_shops)
    def t_about():
        c = page(); c.goto(APP + '#/module/13'); expect(c.locator('.about')).to_be_visible(); assert c.locator('.person').count() == 7
        c.locator('.person img').evaluate_all('x=>x.forEach(i=>i.loading="eager")'); c.wait_for_timeout(800); assert c.locator('.person img').evaluate_all('x=>x.every(i=>i.complete&&i.naturalWidth>0)')
        for n in ('Kang Muna', 'Rania', 'Claudia', 'Sonia', 'Olive', 'Tera', 'Astrid', 'IRSA', 'Jangan Nak Ibo Nian'): expect(c.locator('.about')).to_contain_text(n)
        c.screenshot(path=SHOTS + '/about.png', full_page=True)
        to(c, '#/bookstore', '.library'); expect(c.locator('.library')).to_contain_text('95%'); assert c.locator('#book-shelf [data-slug]').count() == 0; c.screenshot(path=SHOTS + '/bookstore.png', full_page=True)
    check('AT Tentang & Tim (gambar resmi) dan perpustakaan virtual kosong, 95/5', t_about)
    def t_content():
        o = page(); o.goto(OW); o.locator('[name=email]').fill('owner@uji.test'); o.locator('[name=password]').fill(users['owner@uji.test']['password']); o.get_by_role('button', name='Masuk').click(); expect(o.locator('nav a')).to_have_count(12)
        o.evaluate('location.hash="#/marketing"'); expect(o.locator('#form-content')).to_be_visible(); fm = o.locator('#form-content'); fm.locator('select').select_option('layanan_15'); fm.locator('textarea').fill('INFO LAYANAN UJI <img src=x onerror="window.__xss=1">'); box = fm.locator('input[type=checkbox]')
        box.uncheck(); fm.locator('button[type=submit]').click(); o.wait_for_timeout(900)
        c = page(); c.goto(APP + '#/module/15'); expect(c.locator('#shop-service')).to_contain_text('belum diterbitkan')
        o.locator('#form-content select').select_option('layanan_15'); o.locator('#form-content textarea').fill('INFO LAYANAN UJI <img src=x onerror="window.__xss=1">'); o.locator('#form-content input[type=checkbox]').check(); o.locator('#form-content button[type=submit]').click(); o.wait_for_timeout(900)
        c.reload(); expect(c.locator('#shop-service')).to_contain_text('INFO LAYANAN UJI'); assert c.evaluate('window.__xss') is None
        assert db("select count(*) from mo_site_content") == '1'; o.screenshot(path=SHOTS + '/owner_marketing.png', full_page=True)
    check('AT Owner mengelola info layanan toko: draft tidak tampil, terbit tampil, HTML tidak dieksekusi', t_content)
    def t_sponsor():
        db("insert into mo_sponsors(name,tier,status,sort) values ('SPONSOR UJI DIAMOND','Diamond Sponsor','published',1),('SPONSOR UJI GOLD','Gold Sponsor','published',2),('SPONSOR UJI RAHASIA','Gold Sponsor','draft',3)")
        c = page(); c.goto(APP); expect(c.locator('.tier-ring')).to_contain_text('SPONSOR UJI DIAMOND'); expect(c.locator('.tier-ring')).to_contain_text('SPONSOR UJI GOLD'); assert 'RAHASIA' not in c.content(); c.screenshot(path=SHOTS + '/gate_sponsor_uji.png', full_page=True); db("delete from mo_sponsors")
        c.reload(); c.wait_for_timeout(700); assert 'SPONSOR UJI' not in c.content(); expect(c.locator('.tier-ring')).to_contain_text('Coming Soon')
    check('AT slot sponsor: hanya yang diterbitkan; kosong Coming Soon', t_sponsor)
    def t_owner_order():
        db("delete from mo_sponsors"); db("insert into mo_sponsors(name,tier,status,sort) values ('URUT UJI SATU','Gold Sponsor','published',1),('URUT UJI DUA','Gold Sponsor','published',2)")
        o = page(); o.goto(OW); o.locator('[name=email]').fill('owner@uji.test'); o.locator('[name=password]').fill(users['owner@uji.test']['password']); o.get_by_role('button', name='Masuk').click(); expect(o.locator('nav a')).to_have_count(12)
        o.evaluate('location.hash="#/marketing"'); expect(o.locator('#gate-preview')).to_be_visible(); o.get_by_role('button', name='Turunkan urutan URUT UJI SATU').click(); o.wait_for_timeout(1200)
        assert db("select string_agg(name,',' order by sort) from mo_sponsors") == 'URUT UJI DUA,URUT UJI SATU'
        t = o.locator('#gate-preview').inner_text(); assert t.index('URUT UJI DUA') < t.index('URUT UJI SATU'), t
        fm = o.locator('#form-content'); fm.locator('select').select_option('about_vision'); fm.locator('textarea').fill('VISI UJI TERBIT'); fm.locator('input[type=checkbox]').check(); fm.locator('button[type=submit]').click(); o.wait_for_timeout(900)
        c = page(); c.goto(APP + '#/module/13'); expect(c.locator('.about')).to_contain_text('VISI UJI TERBIT'); db("delete from mo_sponsors")
        o.evaluate('location.hash="#/administration"'); expect(o.locator('#backup')).to_be_visible()
        with o.expect_download() as d: o.locator('#backup').click()
        assert 'mo_site_content' in open(d.value.path()).read()
    check('AT urutan sponsor, pratinjau gerbang, teks visi dari Owner, backup memuat konten', t_owner_order)
    def t_overflow():
        bad = []
        for lang in ('id', 'en'):
            for w, h in ((320, 700), (360, 780), (390, 844), (768, 1024), (844, 390), (1366, 768), (1920, 1080)):
                c = page(w, h); c.add_init_script(f"localStorage.setItem('nutairsa-prefs',JSON.stringify({{lang:'{lang}',weather:'rain'}}))"); login(c)
                for r in ROUTES + ['/chamber/profil', '/chamber/keranjang']:
                    to(c, '#' + r); c.wait_for_timeout(200)
                    o = over(c)
                    if o > 1: bad.append((lang, w, r, o))
                    off = c.evaluate("[...document.querySelectorAll('button,a.button,.top a,input,select')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&getComputedStyle(e).visibility!=='hidden'&&(r.right>innerWidth+1||r.left<-1)&&!e.closest('[hidden],.svc-tabs,.shop-nav,nav')}).map(e=>(e.textContent||e.name||e.tagName).slice(0,30))")
                    if off: bad.append((lang, w, r, off[:3]))
                    if lang == 'id' and w in (390, 1366) and r in ('/', '/login', '/register', '/verify', '/forgot', '/reset', '/plaza', '/module/15', '/module/13', '/bookstore', '/divisions', '/world'): c.screenshot(path=f'{SHOTS}/p{w}_{r.strip("/").replace("/", "_") or "gate"}.png', full_page=True)
                if lang == 'id' and w in (320, 390):
                    c.locator('#settings-open').click(); c.screenshot(path=f'{SHOTS}/p{w}_settings.png')
                c.context.close(); PAGE.clear()
        assert not bad, bad[:30]
    check('AT-002/024 tanpa overflow & tombol keluar layar 320–1920, ID & EN', t_overflow)
    def t_header():
        for w in (360, 390, 700, 809, 899, 1024):
            c = page(w, 800); c.goto(APP); expect(c.locator('#settings-open')).to_be_visible(); a = c.locator('.top .brand').bounding_box(); z = c.locator('#settings-open').bounding_box(); assert abs((a['y'] + a['height'] / 2) - (z['y'] + z['height'] / 2)) < 20, (w, a, z)
            if c.locator('#light').is_visible(): y = c.locator('#light').bounding_box()['y']; assert abs(y - z['y']) < 12, (w, 'light', y, z['y'])
            c.screenshot(path=f'{SHOTS}/header_{w}.png', clip={'x': 0, 'y': 0, 'width': w, 'height': 170}); c.context.close(); PAGE.clear()
    check('kepala halaman rapi 360–1024', t_header)
    def t_images():
        c = page(); c.goto(APP); broken = set()
        for r in ROUTES:
            to(c, '#' + r); c.locator('#app img').evaluate_all('x=>x.forEach(i=>i.loading="eager")'); c.wait_for_timeout(600); broken.update(c.locator('#app img').evaluate_all('x=>x.filter(i=>!i.complete||!i.naturalWidth).map(i=>i.src)'))
        assert not broken, broken
    check('semua gambar halaman termuat', t_images)
finally:
    gw.terminate()
for r in results: print(' | '.join(r))
print('PASS', sum(r[0] == 'PASS' for r in results), 'FAIL', sum(r[0] == 'FAIL' for r in results)); print('page errors:', errors[:10])
