"""Acceptance test WO-003 lewat browser, di atas gateway.py + PostgreSQL lokal (bukan Supabase asli)."""
import base64, json, os, re, secrets, subprocess, sys, tempfile, time, urllib.request, urllib.error, uuid
from playwright.sync_api import sync_playwright, expect
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(HERE + '/../..'); PORT = 8765; BASE = f'http://127.0.0.1:{PORT}'
SHOTS = sys.argv[1]; os.makedirs(SHOTS, exist_ok=True)
PSQL = 'runuser -u postgres -- psql -h /tmp/mopg -p 5499 -d mo'
users = {e: {'id': str(uuid.uuid4()), 'password': secrets.token_urlsafe(12)} for e in ('owner@uji.test', 'lain@uji.test')}
tmp = tempfile.mkdtemp(); uf = tmp + '/users.json'; json.dump(users, open(uf, 'w'))
def db(q): return subprocess.run(PSQL.split() + ['-qAt', '-v', 'ON_ERROR_STOP=1'], input=q, capture_output=True, text=True, check=True).stdout.strip()
for e, u in users.items(): db(f"insert into auth.users values ('{u['id']}','{e}',now())")
db(f"insert into mo_owners values ('{users['owner@uji.test']['id']}')")
png = tmp + '/uji.png'; open(png, 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWMLpQAAAABJRU5ErkJggg=='))
xlsx = tmp + '/MASTER_UJI.xlsx'; open(xlsx, 'wb').write(b'PK\x03\x04 berkas uji, bukan workbook asli')
gw = subprocess.Popen([sys.executable, HERE + '/gateway.py', ROOT, str(PORT), uf], env={**os.environ, 'PSQL': PSQL}); time.sleep(1)
results = []; errors = []; PAGE = []
def check(name, fn):
    try: fn(); results.append(('PASS', name, ''))
    except Exception as ex:
        import traceback; tb = [f'L{f.lineno} {f.line[:90]}' for f in traceback.extract_tb(ex.__traceback__) if f.filename.endswith('e2e.py')]
        results.append(('FAIL', name, str(ex)[:300].replace('\n', ' ') + ' @ ' + ' > '.join(tb))); PAGE and PAGE[0].screenshot(path=f'{SHOTS}/fail_{len(results)}.png', full_page=True)
def api(path, body=None, token=None, method=None):
    h = {'apikey': 'anon-uji-lokal', 'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    r = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(), headers=h, method=method)
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.loads(x.read() or b'null')
    except urllib.error.HTTPError as x: return x.code, json.loads(x.read() or b'null')
try:
  with sync_playwright() as p:
    br = p.chromium.launch(); own = br.new_page(viewport={'width': 1366, 'height': 900}); pub = br.new_page(viewport={'width': 1366, 'height': 900})
    for pg in (own, pub): pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None); pg.on('dialog', lambda d: d.accept())
    PAGE.append(own)
    OW = BASE + '/wo002-preview/owner/'
    def form(i): return own.locator('#form-' + i)
    def fill(f, n, v): form(f).locator(f'[name="{n}"]').fill(v)
    def pick(f, n, v): form(f).locator(f'[name="{n}"]').select_option(label=v)
    def tick(f, n): form(f).locator(f'[name="{n}"]').check()
    def clear(): own.evaluate("document.querySelector('main .msg')?.remove()")
    def submit(f):
        clear(); form(f).locator('button[type=submit]').click(); expect(own.locator('main .msg')).to_be_visible()
        t = own.locator('main .msg').inner_text(); assert 'error' not in own.locator('main .msg').get_attribute('class'), t
    def go(h, wait): own.evaluate(f'location.hash="{h}"'); expect(own.locator(wait).first).to_be_visible()
    def login(email, pw):
        own.goto(OW); own.locator('[name=email]').fill(email); own.locator('[name=password]').fill(pw); own.get_by_role('button', name='Masuk').click()
    def t_anon():
        own.goto(OW + '#/commercial'); expect(own.locator('#form-login')).to_be_visible(); assert own.locator('nav').count() == 0
        for t in ('mo_products', 'mo_product_private', 'mo_suppliers', 'mo_masters', 'mo_audit'):
            s, d = api(f'/rest/v1/{t}?select=*'); assert s in (401, 403), (t, s, d)
    check('02a anonim: layar login saja; API data privat ditolak', t_anon)
    def t_bad():
        login('owner@uji.test', 'salah-sandi'); expect(own.get_by_role('alert')).to_contain_text('salah')
        login('lain@uji.test', users['lain@uji.test']['password']); expect(own.get_by_role('alert')).to_contain_text('tidak memiliki hak Owner')
        assert own.evaluate("sessionStorage.getItem('mo-session')") is None
        s, d = api('/auth/v1/token?grant_type=password', {'email': 'lain@uji.test', 'password': users['lain@uji.test']['password']})
        tk = d['access_token']
        s, d = api('/rest/v1/mo_product_private?select=*&order=product_id.asc', token=tk); assert s == 200 and d == [], d
        s, d = api('/rest/v1/mo_products', {'slug': 'h', 'name': 'h'}, tk); assert s == 403, (s, d)
    check('02b sandi salah & akun non-owner ditolak (UI + API)', t_bad)
    def t_login():
        login('owner@uji.test', users['owner@uji.test']['password']); expect(own.locator('nav a')).to_have_count(12); expect(own.locator('h1')).to_have_text('Overview')
        expect(own.get_by_text('Belum ada data — pelacakan belum dipasang').first).to_be_visible(); own.screenshot(path=SHOTS + '/01_overview.png', full_page=True)
    check('01 owner login dengan akun uji; 12 menu; Overview jujur', t_login)
    def t_res():
        go('#/resources', '#form-mo_suppliers'); fill('mo_suppliers', 'name', 'SUPPLIER UJI'); submit('mo_suppliers'); expect(own.locator('#sec-mo_suppliers td').first).to_have_text('SUPPLIER UJI')
        expect(own.locator('#sec-mo_suppliers tbody tr td').nth(3)).to_have_text('Ya')
        pick('mo_categories', 'catalog', 'Layanan'); pick('mo_categories', 'division_id', 'Steel Fabrication'); fill('mo_categories', 'name', 'KATEGORI UJI'); submit('mo_categories'); expect(own.locator('#sec-mo_categories tbody tr')).to_have_count(1)
        expect(own.locator('#sec-mo_divisions tbody tr')).to_have_count(20)
        own.locator('#sec-mo_categories').get_by_role('button', name='Ubah').click(); expect(form('mo_categories').locator('[type=submit]')).to_have_text('Simpan perubahan'); fill('mo_categories', 'name', 'KATEGORI UJI 2'); submit('mo_categories'); expect(own.locator('#sec-mo_categories')).to_contain_text('KATEGORI UJI 2')
    check('divisi, kategori, supplier: tambah & ubah', t_res)
    def t_add():
        go('#/produk', '#form-product'); fill('product', 'name', 'PRODUK UJI WO003'); fill('product', 'slug', 'produk-uji-wo003'); pick('product', 'division_id', 'Steel Fabrication'); pick('product', 'category_id', 'KATEGORI UJI 2 (layanan)'); tick('product', 'is_test'); submit('product')
        expect(own.locator('main h1')).to_contain_text('PRODUK UJI WO003'); expect(own.locator('main h1 .badge').first).to_have_text('Draft')
    check('03 owner menambah produk uji (status Draft)', t_add)
    pid = lambda: re.search(r'produk/(\d+)', own.url).group(1)
    def tab(t, wait): go(f'#/produk/{ID}/{t}', wait)
    if not re.search(r'produk/(\d+)', own.url): print(results, errors); own.screenshot(path=SHOTS + '/gagal.png', full_page=True)
    ID = pid()
    def t_edit():
        tab('info', '#form-product'); fill('product', 'summary', 'Ringkasan uji diubah'); fill('product', 'description', 'Deskripsi <img src=x onerror=alert(1)>'); submit('product'); own.reload(); expect(form('product').locator('[name=summary]')).to_have_value('Ringkasan uji diubah')
        tab('harga', '#form-price'); fill('price', 'sell_price', '1500000'); submit('price')
        fill('private', 'hpp', '987654'); pick('private', 'supplier_id', 'SUPPLIER UJI'); fill('private', 'internal_note', 'CATATAN-RAHASIA'); submit('private')
        expect(own.locator('.cards').first).to_contain_text('512.346'); own.screenshot(path=SHOTS + '/02_harga.png', full_page=True)
        fill('private', 'hpp', '900000'); submit('private'); expect(own.locator('.cards').first).to_contain_text('600.000')
        tab('spek', '#form-mo_specs'); fill('mo_specs', 'label', 'Panjang'); fill('mo_specs', 'value', '1'); fill('mo_specs', 'unit', 'm'); submit('mo_specs')
        tab('variasi', '#form-mo_variants'); fill('mo_variants', 'name', 'Varian Uji'); submit('mo_variants'); own.locator('#sec-mo_variants').get_by_role('button', name='Hapus').click(); expect(own.locator('#sec-mo_variants .empty')).to_be_visible()
        tab('lisensi', '#form-mo_licenses'); fill('mo_licenses', 'name', 'Lisensi Uji'); submit('mo_licenses')
    check('04 edit informasi, harga, HPP/margin, supplier, spesifikasi, variasi, lisensi', t_edit)
    def t_media():
        tab('media', '#form-media'); form('media').locator('[name=file]').set_input_files(png); pick('media', 'nature', 'Konsep desain (render)'); fill('media', 'caption', 'Gambar uji'); tick('media', 'is_public'); submit('media')
        expect(own.locator('td img.thumb')).to_have_count(1); own.wait_for_function("document.querySelector('td img.thumb').naturalWidth>0")
        fill('video', 'url', 'https://example.com/video-uji'); pick('video', 'nature', 'Simulasi'); submit('video'); expect(own.locator('main tbody tr')).to_have_count(2)
        own.locator('main tbody tr').nth(1).get_by_role('button', name='Tampilkan').click(); expect(own.locator('main tbody tr').nth(1)).to_contain_text('Sembunyikan')
        form('media').locator('[name=file]').set_input_files(png); pick('media', 'nature', 'Simulasi'); submit('media'); own.locator('main tbody tr').filter(has=own.locator('img')).last.get_by_role('button', name='Hapus').click(); expect(own.locator('main .msg')).to_contain_text('dihapus'); expect(own.locator('main tbody tr')).to_have_count(2)
        form('media').locator('[name=file]').set_input_files(xlsx); pick('media', 'nature', 'Simulasi'); form('media').locator('button[type=submit]').click(); expect(own.get_by_role('alert')).to_contain_text('tidak diizinkan')
    check('05 kelola media: unggah gambar, tautan video, tampil/sembunyi, hapus, tolak jenis lain', t_media)
    def t_master():
        tab('parameter', 'main .empty'); tab('master', '#form-master'); form('master').locator('[name=file]').set_input_files(xlsx); fill('master', 'version', 'v-uji'); submit('master'); expect(own.locator('main tbody tr')).to_have_count(1)
        with own.expect_download() as d: own.get_by_role('button', name='Unduh', exact=True).click()
        assert open(d.value.path(), 'rb').read() == open(xlsx, 'rb').read()
        tab('parameter', '#form-mo_parameters'); pick('mo_parameters', 'master_id', 'MASTER_UJI.xlsx (v-uji)'); fill('mo_parameters', 'source_ref', 'UJI!A1'); fill('mo_parameters', 'label', 'Param Uji'); pick('mo_parameters', 'input_type', 'Angka'); submit('mo_parameters')
    check('file master privat: unggah, unduh identik, parameter wajib bersumber master', t_master)
    def t_prev():
        tab('preview', '#preview'); a = own.locator('#preview'); expect(a).to_contain_text('PRODUK UJI WO003'); expect(a).to_contain_text('Rp1.500.000'); expect(a).to_contain_text('Panjang'); expect(a.locator('img.thumb')).to_have_count(1); expect(a).to_contain_text('<img src=x')
        for x in ('900.000', 'HPP', 'SUPPLIER UJI', 'CATATAN-RAHASIA'): assert x not in a.inner_text(), x
        own.screenshot(path=SHOTS + '/03_preview.png', full_page=True)
    check('06 preview produk sebelum publikasi (tanpa data privat; HTML tidak dieksekusi)', t_prev)
    CAT = BASE + '/wo002-preview/index.html'
    def modhash():
        pub.goto(CAT + '?uji=1#/registry'); return pub.locator('a', has_text='Steel Fabrication').first.get_attribute('href')
    def t_draft():
        h = modhash(); globals()['MH'] = h; pub.goto(CAT + '?uji=1' + h); pub.wait_for_load_state('networkidle'); expect(pub.locator('#app .notice')).to_contain_text('Coming Soon'); assert 'PRODUK UJI' not in pub.content()
        s, d = api('/rest/v1/rpc/mo_public_catalog', {'p_include_test': True}); assert s == 200 and d == [], d
    check('07 Draft tidak tampil di katalog publik (UI + API)', t_draft)
    def status(s, name): tab('status', f'[data-status="{s}"]'); own.locator(f'[data-status="{s}"]').click(); expect(own.locator('main h1 .badge').first).to_have_text(name)
    def t_pub():
        for s in ('development', 'review', 'approved'): status(s, s.title()); assert api('/rest/v1/rpc/mo_public_catalog', {'p_include_test': True})[1] == []
        status('published', 'Published'); pub.goto(CAT + '?uji=1' + MH); pub.reload(); card = pub.locator('[data-catalog] .card'); expect(card).to_have_count(1); expect(card).to_contain_text('[UJI] PRODUK UJI WO003'); expect(card).to_contain_text('Rp1.500.000')
        pub.wait_for_function("document.querySelector('[data-catalog] img')?.naturalWidth>0"); pub.screenshot(path=SHOTS + '/04_katalog_konsumen.png', full_page=True)
        pub.goto(CAT + MH); pub.reload(); pub.wait_for_load_state('networkidle'); assert pub.locator('[data-catalog]').count() == 0, 'data uji tampil tanpa ?uji=1'
    check('08 published tampil di preview konsumen; data uji hanya dengan ?uji=1', t_pub)
    def t_hpp():
        bodies = []; pub.on('response', lambda r: bodies.append(r) if '/rest/' in r.url else None)
        pub.goto(CAT + '?uji=1' + MH); pub.reload(); pub.locator('[data-catalog]').wait_for()
        assert bodies, 'tidak ada respons API'; assert '900000' not in pub.content()
        text = pub.inner_text('body') + ''.join(r.text() for r in bodies)  # teks tampil + isi respons API
        for x in ('900000', '900.000', 'hpp', 'margin', 'CATATAN-RAHASIA', 'SUPPLIER UJI', 'UJI!A1', 'MASTER_UJI'): assert x.lower() not in text.lower(), x
        assert api('/rest/v1/mo_product_private?select=*')[0] in (401, 403)
        master = db("select name from storage.objects where bucket_id='mo-masters'"); assert api('/storage/v1/object/sign/mo-masters/' + master, {'expiresIn': 60})[0] != 200
    check('09 HPP, margin, supplier, master tidak dapat diakses konsumen', t_hpp)
    def t_sync():
        tab('info', '#form-product'); fill('product', 'name', 'PRODUK UJI WO003 REVISI'); submit('product'); pub.goto(CAT + '?uji=1' + MH); pub.reload(); expect(pub.locator('[data-catalog]')).to_contain_text('REVISI')
        status('archived', 'Archived'); pub.reload(); pub.wait_for_load_state('networkidle'); assert pub.locator('[data-catalog]').count() == 0; expect(pub.locator('#app .notice')).to_contain_text('Coming Soon')
    check('10 perubahan produk & arsip tersinkron tanpa edit source', t_sync)
    def t_spon():
        go('#/marketing', '#form-sponsor'); fill('sponsor', 'name', 'SPONSOR UJI'); pick('sponsor', 'tier', 'Diamond Sponsor'); fill('sponsor', 'start_date', '2026-01-01'); fill('sponsor', 'end_date', '2027-12-31'); form('sponsor').locator('[name=logo]').set_input_files(png); submit('sponsor')
        expect(own.locator('td img.thumb')).to_have_count(1); assert api('/rest/v1/rpc/mo_public_sponsors', {})[1] == []
        own.get_by_role('button', name='Publikasikan').click(); expect(own.locator('td .badge')).to_have_text('Published'); assert len(api('/rest/v1/rpc/mo_public_sponsors', {})[1]) == 1
        own.get_by_role('button', name='Ubah').click(); expect(form('sponsor').locator('[type=submit]')).to_have_text('Simpan perubahan'); fill('sponsor', 'category', 'Kategori Uji'); submit('sponsor')
        own.get_by_role('button', name='Nonaktifkan').click(); expect(own.locator('td .badge')).to_have_text('Inactive'); assert api('/rest/v1/rpc/mo_public_sponsors', {})[1] == []
        pub.goto(CAT + '#/owner-demo'); assert 'SPONSOR UJI' not in pub.content()
    check('sponsor: tambah, logo, ubah, preview, publish, nonaktif; slot publik tetap Coming Soon', t_spon)
    def t_menus():
        for k, t in [('overview','Overview'),('produk','Master Produk'),('resources','Master Resources'),('engineering','Engineering'),('commercial','Commercial'),('workshop','Workshop'),('construction','Construction'),('rental','Rental'),('finance','Finance'),('marketing','Marketing'),('ai','AI Management'),('administration','Administration')]:
            go('#/' + k, f'main h1:has-text("{t}")'); assert 'Gagal memuat' not in own.locator('main').inner_text()
        with own.expect_download() as d: own.locator('#backup').click()
        j = json.load(open(d.value.path())); assert len(j['mo_products']) == 1 and j['mo_product_private'][0]['hpp'] == 900000 and j['mo_audit']
        own.screenshot(path=SHOTS + '/05_administration.png')
    check('12 menu terbuka; audit & backup JSON', t_menus)
    def t_mobile():
        for w in (390, 809, 1024, 1920):
            own.set_viewport_size({'width': w, 'height': 800})
            for h in ('#/overview', '#/produk', f'#/produk/{ID}/media', '#/resources', '#/marketing', '#/administration'):
                own.evaluate(f'location.hash="{h}"'); own.wait_for_load_state('networkidle'); own.wait_for_timeout(300)
                ov = own.evaluate('document.documentElement.scrollWidth - innerWidth'); assert ov <= 0, (w, h, ov)
            if w == 390: expect(own.locator('#menuSelect')).to_be_visible(); own.screenshot(path=SHOTS + '/06_mobile.png')
    check('responsif 390/809/1024/1920 tanpa overflow', t_mobile)
    def t_out():
        tk = json.loads(own.evaluate("sessionStorage.getItem('mo-session')"))['token']
        own.locator('#logout').click(); expect(own.locator('#form-login')).to_be_visible(); assert own.evaluate("sessionStorage.getItem('mo-session')") is None
        assert api('/rest/v1/mo_products?select=*', token=tk)[0] == 401
    check('logout menghapus sesi', t_out)
    br.close()
finally: gw.terminate()
for r in results: print(' | '.join(r))
print('PASS', sum(r[0] == 'PASS' for r in results), 'FAIL', sum(r[0] == 'FAIL' for r in results))
print('console errors:', sorted(set(errors)))
