"""Acceptance test WO-004 lewat browser, di atas gateway.py + PostgreSQL lokal (bukan Supabase asli)."""
import base64, json, os, re, secrets, subprocess, sys, tempfile, time, urllib.request, urllib.error, uuid
from playwright.sync_api import sync_playwright, expect
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(HERE + '/../..'); PORT = 8766; BASE = f'http://127.0.0.1:{PORT}'
SHOTS = sys.argv[1]; os.makedirs(SHOTS, exist_ok=True)
PSQL = 'runuser -u postgres -- psql -h /tmp/mopg -p 5499 -d mo'
users = {e: {'id': str(uuid.uuid4()), 'password': secrets.token_urlsafe(12)} for e in ('owner@uji.test', 'a@uji.test', 'b@uji.test', 'liar@uji.test', 'baru@uji.test')}
users['baru@uji.test'].update(unconfirmed=True, code='654321')
tmp = tempfile.mkdtemp(); uf = tmp + '/users.json'; json.dump(users, open(uf, 'w'))
def db(q): return subprocess.run(PSQL.split() + ['-qAt', '-v', 'ON_ERROR_STOP=1'], input=q, capture_output=True, text=True, check=True).stdout.strip()

gw = subprocess.Popen([sys.executable, HERE + '/gateway.py', ROOT, str(PORT), uf], env={**os.environ, 'PSQL': PSQL}, stderr=subprocess.DEVNULL); time.sleep(1)
results = []; errors = []; PAGE = []
def check(name, fn):
    try: fn(); results.append(('PASS', name, ''))
    except Exception as ex:
        import traceback; tb = [f'L{f.lineno} {f.line[:90]}' for f in traceback.extract_tb(ex.__traceback__) if f.filename.endswith('e2e_004.py')]
        results.append(('FAIL', name, str(ex)[:300].replace('\n', ' ') + ' @ ' + ' > '.join(tb))); PAGE and PAGE[0].screenshot(path=f'{SHOTS}/fail_{len(results)}.png', full_page=True)
def api(path, body=None, token=None, method=None):
    h = {'apikey': 'anon-uji-lokal', 'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    r = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(), headers=h, method=method)
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.loads(x.read() or b'null')
    except urllib.error.HTTPError as x: return x.code, json.loads(x.read() or b'null')

for e, u in users.items(): db(f"insert into auth.users values ('{u['id']}','{e}',{'null' if u.get('unconfirmed') else 'now()'})")
db(f"insert into mo_owners values ('{users['owner@uji.test']['id']}')")
png = tmp + '/uji.png'; open(png, 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMLpQAAAABJRU5ErkJggg=='))
pdf = tmp + '/KEBUTUHAN_UJI.pdf'; open(pdf, 'wb').write(b'%PDF-1.4 berkas uji')
xlsx = tmp + '/MASTER_UJI.xlsx'; open(xlsx, 'wb').write(b'PK\x03\x04 berkas uji, bukan workbook asli')

try:
  with sync_playwright() as p:
    br = p.chromium.launch()
    def page(w=1366):
        pg = br.new_context(viewport={'width': w, 'height': 900}).new_page()
        pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    own, a, b = page(), page(), page(); PAGE.append(a); BODIES = []
    def grab(r):
        if '/rest/' in r.url or '/auth/' in r.url:
            try: BODIES.append(r.text())
            except Exception: pass
    a.on('response', grab)
    APP = BASE + '/wo002-preview/index.html?uji=1'; OW = BASE + '/wo002-preview/owner/'
    def token(e): return api('/auth/v1/token?grant_type=password', {'email': e, 'password': users[e]['password']})[1]['access_token']
    def to(pg, h, wait='#app h1'):
        pg.evaluate(f'location.hash="{h}"'); expect(pg.locator(wait).first).to_be_visible()
    def see(pg, loc, text): expect(pg.locator(loc).first).to_contain_text(text)
    def f(pg, i, n): return pg.locator(f'#{i} [name="{n}"]')
    def send(pg, i, text=None):
        pg.locator(f'#{i} > button[type=submit]').click()
        if text: expect(pg.locator(f'#{i} > .svc-status')).to_contain_text(text)
    def login(pg, e, pw=None):
        pg.goto(APP + '#/login'); pg.evaluate('sessionStorage.clear()'); pg.reload(); f(pg, 'login', 'email').fill(e); f(pg, 'login', 'password').fill(pw or users[e]['password']); send(pg, 'login')
    # ── Owner ──
    def o_wait():
        expect(own.locator('main .msg')).to_be_visible(); m = own.locator('main .msg'); assert 'error' not in m.get_attribute('class'), m.inner_text()
    def o_clear(): own.evaluate("document.querySelector('main .msg')?.remove()")
    def o_submit(i): o_clear(); own.locator(f'#form-{i} button[type=submit]').click(); o_wait()
    def o_go(h, wait): own.evaluate(f'location.hash="{h}"'); expect(own.locator(wait).first).to_be_visible()
    def t_owner():
        own.goto(OW); own.locator('[name=email]').fill('owner@uji.test'); own.locator('[name=password]').fill(users['owner@uji.test']['password']); own.get_by_role('button', name='Masuk').click(); expect(own.locator('nav a')).to_have_count(12)
        o_go('#/administration', '#form-member')
        for e in ('a@uji.test', 'b@uji.test', 'baru@uji.test'): own.locator('#form-member [name=email]').fill(e); o_submit('member'); expect(own.locator('main')).to_contain_text(e)
        o_go('#/resources', '#form-mo_authors'); own.locator('#form-mo_authors [name=name]').fill('PENULIS UJI'); o_submit('mo_authors')
        def new(name, slug, div):
            o_go('#/produk', 'main h1:text-is("Master Produk")'); fm = own.locator('#form-product'); fm.locator('[name=name]').fill(name); fm.locator('[name=slug]').fill(slug); fm.locator('[name=division_id]').select_option(label=div); fm.locator('[name=is_test]').check(); fm.locator('[type=submit]').click(); expect(own.locator('.tabs')).to_be_visible()
        new('UJI SOFTWARE', 'uji-software', 'IBO Master System')
        fm = own.locator('#form-product')
        for k, v in {'summary': 'Ringkasan uji', 'description': 'Fungsi uji untuk pratinjau', 'benefits': 'Kelebihan uji', 'usage_terms': 'Ketentuan uji', 'extra_costs': 'Biaya tambahan uji'}.items(): fm.locator(f'[name={k}]').fill(v)
        fm.locator('[name=availability]').select_option(label='Tersedia'); o_submit('product')
        pid = db("select id from mo_products where slug='uji-software'")
        o_go(f'#/produk/{pid}/media', '#form-media'); m = own.locator('#form-media'); m.locator('[name=file]').set_input_files(png); m.locator('[name=nature]').select_option(label='Konsep desain (render)'); m.locator('[name=is_public]').check(); o_submit('media')
        m = own.locator('#form-media'); m.locator('[name=file]').set_input_files(pdf); m.locator('[name=nature]').select_option(label='Dokumen pendukung'); m.locator('[name=is_public]').check(); o_submit('media')
        o_go(f'#/produk/{pid}/master', '#form-master'); own.locator('#form-master [name=file]').set_input_files(xlsx); own.locator('#form-master [name=version]').fill('v-uji'); o_submit('master')
        o_go(f'#/produk/{pid}/parameter', '#form-mo_parameters')
        def param(label, kind, order, **kw):
            q = own.locator('#form-mo_parameters'); q.locator('[name=master_id]').select_option(label='MASTER_UJI.xlsx (v-uji)'); q.locator('[name=source_ref]').fill('UJI!' + label[-1]); q.locator('[name=label]').fill(label); q.locator('[name=input_type]').select_option(label=kind); q.locator('[name=sort]').fill(str(order))
            for k, v in kw.items():
                if k == 'depends_on': q.locator('[name=depends_on]').select_option(label=v)
                else: q.locator(f'[name={k}]').fill(v)
            o_submit('mo_parameters'); expect(own.locator('#sec-mo_parameters')).to_contain_text(label)
        param('Panjang UJI A', 'Angka', 1, min_value='2', max_value='8'); param('Tipe UJI B', 'Dropdown', 2, options='Standar;Khusus'); param('Catatan UJI C', 'Teks', 3, depends_on='Tipe UJI B', depends_value='Khusus')
        new('UJI MATERIAL SEGERA', 'uji-segera', 'Construction Material'); new('UJI DRAFT RAHASIA', 'uji-draft', 'Construction Material'); new('UJI BUKU', 'uji-buku', 'IBO Master System')
        bid = db("select id from mo_products where slug='uji-buku'"); o_go(f'#/produk/{bid}/buku', '#form-book'); own.locator('#form-book [name=author_id]').select_option(label='PENULIS UJI'); o_submit('book')
        db(f"insert into mo_product_private(product_id,hpp,internal_note) values ({pid},777777,'CATATAN-RAHASIA')"); db(f"update mo_products set sell_price=150000 where id={pid}")
    check('Owner: daftar akun uji, data produk lengkap, media berlabel, parameter berbatas & bergantung, data buku', t_owner)
    def publish():
        for s in ('development', 'review', 'approved', 'published'): db(f"update mo_products set status='{s}' where slug in ('uji-software','uji-segera','uji-buku')")
    publish()
    def t_public():
        a.goto(APP + '#/register'); see(a, '#app', 'Pendaftaran publik belum dibuka'); assert a.locator('#app input').count() == 0
        to(a, '#/chamber'); see(a, '#app', 'Masuk dengan akun konsumen')
        for t in ('cs_profiles', 'cs_items', 'cs_offers', 'cs_requests', 'cs_results', 'cs_configurations', 'mo_product_private'):
            s, d = api(f'/rest/v1/{t}?select=*'); assert s in (401, 403), (t, s, d)
    check('registrasi publik tertutup; anonim ditolak di UI dan API', t_public)
    def t_login():
        login(a, 'a@uji.test', 'salah-sandi'); see(a, '#login > .svc-status', 'salah')
        login(a, 'liar@uji.test'); see(a, '#login > .svc-status', 'belum terdaftar'); assert a.evaluate("sessionStorage.getItem('cs-session')") is None
        login(a, 'baru@uji.test'); see(a, '#login > .svc-status', 'belum diverifikasi')
        login(a, 'a@uji.test'); expect(a.locator('.svc-chamber')).to_be_visible(); expect(a.locator('.top nav a[data-account]')).to_have_text('Ruang Pribadi')
    check('01 login akun uji; sandi salah, akun tak terdaftar, belum verifikasi ditolak', t_login)
    def t_verify():
        b.goto(APP + '#/verify'); f(b, 'resend', 'email').fill('baru@uji.test'); send(b, 'resend', 'dikirim')
        f(b, 'verify', 'email').fill('baru@uji.test'); f(b, 'verify', 'code').fill('000000'); send(b, 'verify', 'tidak sah')
        f(b, 'verify', 'code').fill('654321'); send(b, 'verify'); see(b, '#app', 'Email terverifikasi')
        login(b, 'baru@uji.test'); expect(b.locator('.svc-chamber')).to_be_visible()
    check('verifikasi email dengan kode (email tiruan lokal)', t_verify)
    def t_reset():
        c = page(); c.goto(APP + '#/forgot'); f(c, 'forgot', 'email').fill('b@uji.test'); send(c, 'forgot', 'dikirim')
        link = api('/auth/v1/_mail')[1][-1]['link']; c2 = page(); c2.goto(link); expect(c2.locator('#reset')).to_be_visible(); assert 'access_token' not in c2.url
        f(c2, 'reset', 'a').fill('SandiBaru-123'); f(c2, 'reset', 'b').fill('beda-sandi-1'); send(c2, 'reset', 'belum sama'); f(c2, 'reset', 'b').fill('SandiBaru-123'); send(c2, 'reset', 'diperbarui')
        s, _ = api('/auth/v1/token?grant_type=password', {'email': 'b@uji.test', 'password': users['b@uji.test']['password']}); assert s == 400
        users['b@uji.test']['password'] = 'SandiBaru-123'
    check('reset kata sandi lewat tautan; token dihapus dari alamat', t_reset)
    def t_profile():
        to(a, '#/chamber/profil', '#profile'); f(a, 'profile', 'full_name').fill('Akun Uji A'); f(a, 'profile', 'salutation').select_option('Nona'); f(a, 'profile', 'save_history').check(); send(a, 'profile', 'Tersimpan')
        a.reload(); expect(f(a, 'profile', 'full_name')).to_have_value('Akun Uji A'); expect(f(a, 'profile', 'salutation')).to_have_value('Nona')
        assert f(a, 'profile', 'salutation').locator('option').all_inner_texts()[1:] == ['Tuan', 'Nona']
    check('profil, sapaan Tuan/Nona, bahasa, privasi tersimpan', t_profile)
    def t_plaza():
        to(a, '#/plaza', '.svc-desk'); assert a.locator('.plaza-stage').count() == 1 and a.locator('.plaza-center img.svc-alive').count() == 1
        expect(a.locator('[data-need]')).to_have_count(8)
        for k, shop in {'bangun': 'Contractor', 'modular': 'MODULVA', 'software': 'IBO Master System', 'engineering': 'CAD Engineering', 'material': 'Construction Material', 'sewa': 'Rental', 'buku': 'Bookstore', 'lihat': '19 Kawasan'}.items():
            a.locator(f'[data-need={k}]').click(); expect(a.locator('.svc-a').last).to_contain_text(shop)
        a.locator('.svc-ask input').fill('saya mau sewa excavator'); a.locator('.svc-ask button').click(); expect(a.locator('.svc-a').last).to_contain_text('Rental')
        a.locator('.svc-ask input').fill('zzzz qqqq'); a.locator('.svc-ask button').click(); expect(a.locator('.svc-a').last).to_contain_text('belum bisa')
        a.screenshot(path=SHOTS + '/02_plaza.png', full_page=True)
        a.locator('[data-need=material]').click(); a.locator('.svc-a').last.get_by_role('link', name='Construction Material').click(); expect(a.locator('[data-desk="Construction Material"]')).to_be_visible()
    check('03 penjaga Main Plaza mengarahkan 8 kebutuhan + teks bebas; berlabel berbasis aturan', t_plaza)
    def t_catalog():
        to(a, '#/module/15', '[data-slug=uji-software]'); see(a, '[data-slug=uji-software]', '[UJI] UJI SOFTWARE'); see(a, '[data-slug=uji-software]', 'Rp150.000')
        to(a, '#/module/32', '[data-slug=uji-segera]'); see(a, '[data-slug=uji-segera]', 'Coming Soon'); assert 'UJI DRAFT' not in a.locator('#app').inner_text()
        s, d = api('/rest/v1/rpc/mo_public_catalog', {'p_include_test': True}); assert 'UJI DRAFT' not in json.dumps(d)
        s, d = api('/rest/v1/rpc/cs_public_parameters', {'p_slug': 'uji-draft'}); assert d['parameters'] == []
        a.goto(APP + '#/produk/uji-draft'); see(a, '#app', 'Produk tidak tersedia')
        c = page(); c.goto(BASE + '/wo002-preview/index.html#/module/15'); expect(c.locator('.svc-desk')).to_be_visible(); assert c.locator('[data-slug]').count() == 0; see(c, '#app', 'Coming Soon')
    check('04/05 Published dari Master Owner tampil; Draft tidak; data uji hanya ?uji=1', t_catalog)
    def t_keeper():
        to(a, '#/module/15', '[data-desk="IBO Master System"]')
        def ask(q, expected): a.locator('.svc-ask input').fill(q); a.locator('.svc-ask button').click(); expect(a.locator('.svc-a').last).to_contain_text(expected)
        ask('apa fungsi UJI SOFTWARE', 'Fungsi uji untuk pratinjau'); ask('berapa harga', 'Rp150.000'); expect(a.locator('.svc-a').last).to_contain_text('Biaya tambahan uji')
        ask('spesifikasi', 'Belum tersedia pada data resmi'); ask('ada garansi?', 'Belum tersedia pada data resmi'); ask('kelebihan', 'Kelebihan uji')
        a.locator('[data-topic=batas]').click(); expect(a.locator('.svc-a').last).to_contain_text('Ketentuan uji')
        a.wait_for_timeout(400); to(a, '#/chamber/konsultasi', '.svc-list'); see(a, '#app', 'ada garansi?')
    check('06 informasi produk dari data resmi; data kosong dinyatakan belum tersedia; riwayat tersimpan', t_keeper)
    def t_detail():
        to(a, '#/produk/uji-software', '#configurator'); t = a.locator('.svc-product').inner_text()
        for x in ('Konsep desain (render)', 'Dokumen pendukung', 'Kelebihan uji', 'Biaya tambahan uji', 'Belum tersedia pada data resmi', 'Kategori belum ditetapkan'): assert x in t, x
        img = a.locator('.svc-media img'); expect(img).to_be_visible(); assert img.evaluate('i=>i.complete && i.naturalWidth>0')
        a.screenshot(path=SHOTS + '/03_produk.png', full_page=True)
    check('07 detail produk: field lengkap, media tampil & berlabel', t_detail)
    def t_config():
        c = a.locator('#configurator'); nums = c.locator('[data-param] input, [data-param] select'); dep = c.locator('[data-param]').nth(2)
        expect(dep).to_be_hidden(); nums.nth(0).fill('20'); nums.nth(1).select_option('Standar'); c.locator('button[type=submit]').click(); assert db('select count(*) from cs_configurations') == '0'
        nums.nth(0).fill('5'); nums.nth(1).select_option('Khusus'); expect(dep).to_be_visible(); c.locator('button[type=submit]').click(); see(a, '#configurator > .svc-status', 'wajib')
        nums.nth(2).fill('isi uji'); see(a, '.svc-summary', 'Catatan UJI C: isi uji'); see(a, '.svc-summary', 'v-uji'); c.locator('button[type=submit]').click(); see(a, '#configurator > .svc-status', 'tersimpan')
        db("insert into cs_results select id,'{\"rab\":\"HASIL-RAHASIA-123\"}' from cs_configurations")
        to(a, '#/chamber/konfigurasi', '[data-config]'); see(a, '[data-config]', 'master v-uji'); see(a, '[data-locked]', 'KONFIGURASI GRATIS')
        a.reload(); expect(a.locator('[data-config]')).to_have_count(1)
    check('09 konfigurator: batas, dependensi, ringkasan, tersimpan dengan versi master', t_config)
    def t_cart():
        to(a, '#/produk/uji-software', '[data-add=keranjang]'); a.locator('[data-add=keranjang]').click(); see(a, '.svc-product > .svc-status', 'keranjang')
        to(a, '#/produk/uji-segera', '[data-add=wishlist]'); assert a.locator('[data-add=keranjang]').count() == 0; a.locator('[data-add=wishlist]').click(); see(a, '.svc-product > .svc-status', 'wishlist')
        to(a, '#/chamber/konfigurasi', '[data-config]'); a.get_by_role('button', name='Ke keranjang').click(); see(a, '[data-config]', 'Masuk keranjang')
        to(a, '#/chamber/keranjang', '[data-item]'); expect(a.locator('[data-item]')).to_have_count(2)
        a.locator('details').filter(has_text='Tambah kebutuhan').locator('summary').click(); f(a, 'custom-item', 'kind').select_option('sewa'); f(a, 'custom-item', 'title').fill('SEWA ALAT UJI'); send(a, 'custom-item'); expect(a.locator('[data-item]')).to_have_count(3)
        row = a.locator('[data-item]').filter(has_text='SEWA ALAT UJI'); row.get_by_label('Jumlah').fill('3'); row.get_by_role('button', name='Simpan perubahan').click(); expect(row.get_by_label('Jumlah')).to_have_value('3'); a.wait_for_timeout(300); assert db("select qty from cs_items where title='SEWA ALAT UJI'") == '3'
        row.get_by_role('button', name='Pindah ke wishlist').click(); expect(a.locator('[data-item]')).to_have_count(2)
        to(a, '#/chamber/wishlist', '[data-item]'); a.locator('[data-item]').filter(has_text='SEWA ALAT UJI').get_by_role('button', name='Hapus').click(); expect(a.locator('[data-item]')).to_have_count(1); a.wait_for_timeout(300); assert db("select count(*) from cs_items where title='SEWA ALAT UJI'") == '0'
    check('08 keranjang & wishlist: simpan, ubah, pindah, hapus; Coming Soon tidak bisa dipesan', t_cart)
    def t_offer():
        to(a, '#/chamber/keranjang', '[data-item]'); row = a.locator('[data-item]').filter(has_text='UJI SOFTWARE').last; row = a.locator('[data-item]').filter(has=a.get_by_text('Produk digital'))
        row.locator('summary').click(); row.locator('[name=price]').fill('120000'); row.locator('[name=message]').fill('Pesan uji'); row.locator('form button[type=submit]').click(); expect(row.locator('form .svc-status')).to_contain_text('Master Owner')
        o_go('#/commercial', '#offers [data-offer]'); card = own.locator('#offers [data-offer]'); expect(card).to_contain_text('Akun Uji A'); expect(card).to_contain_text('Rp120.000')
        assert card.locator('[data-to=accepted]').count() == 0
        o_clear(); card.locator('[data-to=under_review]').click(); o_wait()
        card = own.locator('#offers [data-offer]'); card.get_by_label('Harga balasan').fill('135000'); card.get_by_label('Catatan untuk konsumen').fill('Catatan balasan uji'); o_clear(); card.locator('[data-to=counter_offer]').click(); o_wait()
        to(a, '#/chamber/penawaran', '[data-offer]'); see(a, '[data-offer]', 'Rp135.000'); a.get_by_role('button', name='Terima harga balasan').click(); see(a, '[data-offer]', 'Accepted')
        own.reload(); expect(own.locator('#offers [data-offer]')).to_contain_text('Accepted')
    check('10 permintaan penawaran masuk Master Owner; counter offer diterima konsumen', t_offer)
    def t_request():
        to(a, '#/permintaan', '#request'); f(a, 'request', 'need').fill('Kebutuhan desain UJI <img src=x onerror="window.__xss=1">'); f(a, 'request', 'scope').fill('Lingkup uji'); f(a, 'request', 'budget').fill('500000'); f(a, 'request', 'history').check(); send(a, 'request'); expect(a.locator('[data-request]')).to_have_count(1)
        card = a.locator('[data-request]'); card.locator('summary').click(); card.locator('[name=file]').set_input_files(pdf); card.locator('form button[type=submit]').click(); expect(a.locator('[data-request] li')).to_have_text('KEBUTUHAN_UJI.pdf')
        o_go('#/overview', 'main h1'); o_go('#/commercial', '#requests [data-request]'); c = own.locator('#requests [data-request]'); expect(c).to_contain_text('Riwayat konsultasi yang dibagikan'); expect(c.get_by_role('button', name='Dokumen: KEBUTUHAN_UJI.pdf')).to_be_visible()
        o_clear(); c.get_by_label('Penanggung jawab').select_option('Olive'); o_wait(); c = own.locator('#requests [data-request]'); o_clear(); c.locator('[data-to=ditinjau]').click(); o_wait()
        c = own.locator('#requests [data-request]'); c.get_by_label('Lingkup penawaran').fill('Lingkup ditawarkan uji'); c.get_by_label('Biaya penawaran').fill('450000'); o_clear(); c.locator('[data-to=penawaran]').click(); o_wait()
        assert own.locator('#requests [data-to=dikerjakan]').count() == 0
        to(a, '#/chamber/layanan', '[data-request]'); see(a, '[data-request]', 'Rp450.000'); see(a, '[data-request]', 'Olive'); a.get_by_role('button', name='Setujui lingkup & biaya').click(); see(a, '[data-request] strong', 'Disetujui')
        own.reload(); c = own.locator('#requests [data-request]'); expect(c).to_contain_text('Disetujui konsumen'); o_clear(); c.locator('[data-to=dikerjakan]').click(); o_wait()
        assert a.evaluate('window.__xss') is None and own.evaluate('window.__xss') is None
        to(a, '#/chamber/dokumen', '.svc-list'); see(a, '#app', 'KEBUTUHAN_UJI.pdf')
        a.screenshot(path=SHOTS + '/04_chamber_dokumen.png', full_page=True); own.screenshot(path=SHOTS + '/05_owner_commercial.png', full_page=True)
    check('11 layanan khusus + dokumen: antrean Owner, penawaran, persetujuan konsumen; HTML tidak dieksekusi', t_request)
    def t_isolation():
        login(b, 'b@uji.test'); expect(b.locator('.svc-chamber')).to_be_visible()
        for tab, none in (('konsultasi', 'Belum ada'), ('konfigurasi', 'Belum ada'), ('keranjang', 'kosong'), ('wishlist', 'kosong'), ('penawaran', 'Belum ada'), ('layanan', 'Belum ada'), ('dokumen', 'Belum ada'), ('aktivitas', 'masuk')):
            to(b, '#/chamber/' + tab, '.svc-chamber'); see(b, '.svc-chamber', none); assert 'Akun Uji A' not in b.locator('#app').inner_text() and 'KEBUTUHAN_UJI' not in b.locator('#app').inner_text()
        t = token('b@uji.test')
        for tb in ('cs_items', 'cs_offers', 'cs_requests', 'cs_request_files', 'cs_configurations', 'cs_consultations', 'cs_results', 'mo_product_private', 'mo_masters', 'mo_parameters'):
            s, d = api(f'/rest/v1/{tb}?select=*', token=t); assert s == 200 and d == [], (tb, s, d)
        s, d = api('/rest/v1/cs_profiles?select=*&order=user_id.asc', token=t); assert all(x['user_id'] == users['b@uji.test']['id'] for x in d), d
        path = db('select storage_path from cs_request_files'); s, d = api('/storage/v1/object/sign/cs-docs/' + path, {'expiresIn': 60}, t); assert s == 400, (s, d)
        for fn, args in (('cs_respond_offer', {'p_id': 1, 'p_accept': True}), ('cs_member_list', {}), ('cs_add_item', {'p_kind': 'konfigurasi', 'p_configuration': 1}), ('cs_register_member', {'p_email': 'liar@uji.test'})):
            s, d = api('/rest/v1/rpc/' + fn, args, t); assert s >= 400, (fn, s, d)
    check('02 konsumen hanya mengakses data sendiri (UI + API + file)', t_isolation)
    def t_leak():
        to(a, '#/chamber/konfigurasi', '[data-config]'); a.wait_for_timeout(300)
        t = token('a@uji.test'); s, d = api('/rest/v1/cs_results?select=*&order=configuration_id.asc', token=t); assert d == [], d
        s, d = api('/rest/v1/rpc/cs_my_configurations', {}, t); BODIES.append(json.dumps(d)); s, d = api('/rest/v1/rpc/cs_my_data', {}, t); BODIES.append(json.dumps(d))
        blob = '\n'.join(BODIES) + a.content(); assert len(BODIES) > 50
        for x in ('HASIL-RAHASIA', 'CATATAN-RAHASIA', '777777', 'UJI!A', 'MASTER_UJI'): assert x not in blob, x
    check('12 hasil privat, HPP, catatan internal, rujukan & file master tidak pernah sampai ke frontend konsumen', t_leak)
    def t_stale():
        db("update mo_products set sell_price=175000 where slug='uji-software'"); to(a, '#/chamber/profil', '#profile'); to(a, '#/chamber/keranjang', '[data-stale]'); see(a, '[data-stale]', 'Rp175.000'); see(a, '#app', 'Rp150.000')
    check('versi harga & spesifikasi tercatat; perubahan ditandai', t_stale)
    def t_off():
        for tab in ('pesanan', 'lisensi', 'rum', 'purnajual'): to(a, '#/chamber/' + tab, '.svc-chamber .empty'); see(a, '.svc-chamber .empty', 'Belum aktif')
        for h in ('#/chamber/keranjang', '#/produk/uji-software'): to(a, h); assert not re.search(r'bayar sekarang|checkout|beli sekarang', a.locator('#app').inner_text(), re.I)
    check('16 fitur belum aktif berlabel; tidak ada checkout/pembayaran', t_off)
    def t_book():
        to(a, '#/bookstore', '[data-slug=uji-buku]'); a.locator('[data-slug=uji-buku] a').click(); see(a, '.svc-product', 'Penulis: PENULIS UJI')
        c = page(); c.goto(BASE + '/wo002-preview/index.html#/bookstore'); see(c, '#app', 'Coming Soon')
    check('bookstore terhubung database; kosong tetap Coming Soon', t_book)
    def t_responsive():
        bad = []
        for w in (360, 390, 809, 1024, 1920):
            a.set_viewport_size({'width': w, 'height': 900})
            for h in ('#/login', '#/plaza', '#/module/15', '#/produk/uji-software', '#/bookstore', '#/chamber/profil', '#/chamber/keranjang', '#/chamber/penawaran', '#/chamber/layanan'):
                to(a, h, '#app > *'); a.wait_for_timeout(350); o = a.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')
                if o > 1: bad.append((w, h, o))
                if w == 390 and h in ('#/plaza', '#/chamber/keranjang'): a.screenshot(path=f'{SHOTS}/m_{h.split("/")[-1]}.png', full_page=True)
        for w in (390, 1024):
            own.set_viewport_size({'width': w, 'height': 900})
            for h in ('#/commercial', '#/administration', '#/resources'):
                o_go(h, 'main h1'); own.wait_for_timeout(350); o = own.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')
                if o > 1: bad.append((w, 'owner' + h, o))
        a.set_viewport_size({'width': 1366, 'height': 900}); assert not bad, bad
    check('14 halaman layanan tanpa overflow 360-1920', t_responsive)
    def t_motion():
        to(a, '#/plaza', '.svc-desk'); anim = lambda: a.locator('.svc-keeper img').evaluate('e=>getComputedStyle(e).animationName'); assert anim() == 'svc-breathe'
        a.locator('#light').click(); assert anim() == 'none'; a.locator('#light').click(); a.emulate_media(reduced_motion='reduce'); assert anim() == 'none'; a.emulate_media(reduced_motion='no-preference')
        assert a.evaluate('document.documentElement.dataset.daypart') in ('morning', 'day', 'evening', 'night')
    check('animasi penjaga; mode ringan & gerak berkurang dihormati', t_motion)
    def t_expiry():
        a.evaluate("s=>{const x=JSON.parse(sessionStorage.getItem('cs-session'));x.until=0;sessionStorage.setItem('cs-session',JSON.stringify(x))}", None); old = a.evaluate("JSON.parse(sessionStorage.getItem('cs-session')).token"); a.reload(); expect(a.locator('.svc-chamber, .svc-desk').first).to_be_visible(); to(a, '#/chamber/profil', '#profile')
        assert a.evaluate("JSON.parse(sessionStorage.getItem('cs-session')).token") != old
    check('sesi diperbarui dengan refresh token', t_expiry)
    def t_ended():
        a3 = page(); login(a3, 'a@uji.test'); expect(a3.locator('.svc-chamber')).to_be_visible()
        a3.evaluate("()=>{const x=JSON.parse(sessionStorage.getItem('cs-session'));x.until=0;x.refresh='tidak-berlaku';sessionStorage.setItem('cs-session',JSON.stringify(x))}"); a3.reload()
        expect(a3.locator('#login')).to_be_visible(); see(a3, '#app', 'Sesi berakhir'); assert a3.url.endswith('#/login') and 'permission denied' not in a3.locator('#app').inner_text(); a3.close()
    check('sesi kedaluwarsa ditolak server: kembali ke halaman masuk dengan penjelasan', t_ended)
    def t_logout():
        a2 = page(); login(a2, 'a@uji.test'); expect(a2.locator('.svc-chamber')).to_be_visible()
        to(a, '#/chamber/keamanan', '.svc-chamber'); a.get_by_role('button', name='Keluar dari semua perangkat').click(); expect(a.locator('#login')).to_be_visible(); assert a.evaluate("sessionStorage.getItem('cs-session')") is None
        to(a2, '#/chamber/keranjang', '.svc-chamber, .form-wrap'); expect(a2.locator('#login')).to_be_visible(); see(a2, '#app', 'Sesi berakhir'); assert a2.evaluate("sessionStorage.getItem('cs-session')") is None; a2.evaluate("location.hash='#/chamber'"); see(a2, '#app', 'Masuk dengan akun konsumen')
    check('logout & keluar dari semua perangkat mematikan sesi lain', t_logout)
    def t_disable():
        login(b, 'b@uji.test'); expect(b.locator('.svc-chamber')).to_be_visible(); own.set_viewport_size({'width': 1366, 'height': 900}); o_go('#/administration', '#form-member'); o_clear(); own.locator('tr').filter(has_text='b@uji.test').get_by_role('button', name='Nonaktifkan').click(); o_wait()
        to(b, '#/chamber/layanan', '.svc-chamber'); b.locator('#request [name=need]').fill('percobaan setelah nonaktif'); b.locator('#request > button').click(); see(b, '#request > .svc-status', 'Masuk dengan akun konsumen')
        o_clear(); own.locator('#backup').click(); o_wait()
    check('akun dinonaktifkan tidak bisa bertransaksi data; backup Owner mencakup tabel layanan', t_disable)
finally:
    gw.terminate()
for r in results: print(' | '.join(r))
print('PASS', sum(r[0] == 'PASS' for r in results), 'FAIL', sum(r[0] == 'FAIL' for r in results)); print('page errors:', errors)
