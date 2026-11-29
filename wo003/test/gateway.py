"""Gateway UJI LOKAL: meniru Auth/REST/Storage Supabase di atas PostgreSQL asli (RLS asli). Bukan Supabase.
Pakai: gateway.py <repo_root> <port> <users.json>  ; koneksi psql dari env PSQL (daftar perintah)."""
import json, os, re, secrets, shlex, subprocess, sys, urllib.parse as U
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
ROOT, PORT, USERS = sys.argv[1], int(sys.argv[2]), json.load(open(sys.argv[3]))
PSQL = shlex.split(os.environ['PSQL'])
ANON = 'anon-uji-lokal'; TOKENS = {}; FILES = {}; SIGNED = {}; REFRESH = {}; MAIL = []
def session(email):
    t, rt = secrets.token_urlsafe(24), secrets.token_urlsafe(24); uid = USERS[email]['id']; TOKENS[t] = uid; REFRESH[rt] = email
    return {'access_token': t, 'refresh_token': rt, 'expires_in': 3600, 'user': {'id': uid, 'email': email}}
def by_id(uid): return next(e for e, u in USERS.items() if u['id'] == uid)
IDENT = re.compile(r'^[a-z_][a-z0-9_]*$')
def lit(s):
    t = '$q' + secrets.token_hex(6) + '$'; return t + s + t
def ident(s):
    if not IDENT.match(s): raise ValueError('identifier')
    return s
def sql(query, uid):
    role = 'authenticated' if uid else 'anon'
    script = f"\\set VERBOSITY verbose\nbegin;\nset local role {role};\nselect set_config('request.jwt.claim.sub',{lit(uid or '')},true) \\g /dev/null\n{query};\ncommit;\n"
    p = subprocess.run(PSQL + ['-qAt', '-v', 'ON_ERROR_STOP=1'], input=script, capture_output=True, text=True)
    if p.returncode:
        m = re.search(r'ERROR:\s+(\w{5}):\s+(.*)', p.stderr); code, msg = (m.group(1), m.group(2)) if m else ('XX000', p.stderr)
        raise DbError(code, msg)
    return p.stdout.strip()
class DbError(Exception):
    def __init__(s, code, msg): s.status = (403 if code == '42501' else 400); s.msg = msg
class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s, *a): pass
    def out(s, status, data, ctype='application/json'):
        b = data if isinstance(data, bytes) else (data if isinstance(data, str) else json.dumps(data)).encode()
        s.send_response(status); s.send_header('Content-Type', ctype); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
    def do_GET(s): s.route('GET')
    def do_POST(s): s.route('POST')
    def do_PATCH(s): s.route('PATCH')
    def do_PUT(s): s.route('PUT')
    def do_DELETE(s): s.route('DELETE')
    def route(s, method):
        u = U.urlsplit(s.path); path = U.unquote(u.path); qs = U.parse_qsl(u.query)
        body = s.rfile.read(int(s.headers.get('Content-Length') or 0))
        if path == '/backend-config.js':
            return s.out(200, f"window.JNI_BACKEND_CONFIG={{supabaseUrl:'http://127.0.0.1:{PORT}',supabaseAnonKey:'{ANON}'}};", 'text/javascript')
        if not path.startswith(('/auth/', '/rest/', '/storage/')):
            if method == 'GET' and not path.startswith('/wo003') and '/.git' not in path: return super().do_GET()
            return s.out(404, {})
        try: s.api(method, path, qs, body)
        except DbError as e: s.out(e.status, {'message': e.msg})
        except Exception as e: s.out(400, {'message': 'gateway: ' + repr(e)})
    def api(s, method, path, qs, body):
        if path.startswith('/storage/v1/object/sign/') and method == 'GET':
            tok = dict(qs).get('token')
            if tok in SIGNED and SIGNED[tok] == path[len('/storage/v1/object/sign/'):]:
                data, ct = FILES[tuple(SIGNED[tok].split('/', 1))]; return s.out(200, data, ct)
            return s.out(400, {'message': 'token tidak sah'})
        if s.headers.get('apikey') != ANON: return s.out(401, {'message': 'apikey'})
        auth = s.headers.get('Authorization', '')[7:]
        if auth and auth != ANON and auth not in TOKENS: return s.out(401, {'message': 'token tidak sah'})
        uid = TOKENS.get(auth)
        if path == '/auth/v1/token':
            d = json.loads(body)
            if dict(qs).get('grant_type') == 'refresh_token':
                email = REFRESH.pop(d.get('refresh_token'), None)
                return s.out(200, session(email)) if email else s.out(400, {'error_description': 'refresh token tidak sah'})
            user = USERS.get(d.get('email'))
            if not user or user['password'] != d.get('password'): return s.out(400, {'error_description': 'Email atau kata sandi salah'})
            if user.get('unconfirmed'): return s.out(400, {'error_description': 'Email not confirmed'})
            return s.out(200, session(d['email']))
        if path == '/auth/v1/logout':
            if dict(qs).get('scope') == 'global' and uid:
                for k in [k for k, v in TOKENS.items() if v == uid]: TOKENS.pop(k)
                for k in [k for k, v in REFRESH.items() if USERS[v]['id'] == uid]: REFRESH.pop(k)
            TOKENS.pop(auth, None); return s.out(204, b'')
        # Email tiruan: dicatat di memori, tidak dikirim. Dibaca uji lewat /auth/v1/_mail.
        if path == '/auth/v1/_mail': return s.out(200, MAIL)
        if path in ('/auth/v1/recover', '/auth/v1/resend'):
            email = json.loads(body).get('email')
            if email in USERS:
                if path.endswith('recover'):
                    d = session(email); MAIL.append({'to': email, 'link': dict(qs)['redirect_to'] + f"#access_token={d['access_token']}&refresh_token={d['refresh_token']}&expires_in=3600&type=recovery"})
                else: MAIL.append({'to': email, 'code': USERS[email].get('code', '123456')})
            return s.out(200, {})
        if path == '/auth/v1/verify':
            d = json.loads(body); user = USERS.get(d.get('email'))
            if not user or user.get('code', '123456') != d.get('token'): return s.out(400, {'msg': 'Kode tidak sah atau kedaluwarsa'})
            user.pop('unconfirmed', None); subprocess.run(PSQL + ['-qc', f"update auth.users set email_confirmed_at=now() where id={lit(user['id'])}"], check=True); return s.out(200, session(d['email']))
        if path == '/auth/v1/user':
            if not uid: return s.out(401, {'message': 'perlu masuk'})
            email = by_id(uid)
            if method == 'PUT': USERS[email]['password'] = json.loads(body)['password']
            return s.out(200, {'id': uid, 'email': email})
        if path.startswith('/rest/v1/rpc/'):
            fn = ident(path.rsplit('/', 1)[1]); args = json.loads(body or b'{}')
            a = ','.join(f"{ident(k)} => " + ('null' if v is None else lit(str(v).lower() if isinstance(v, bool) else json.dumps(v) if isinstance(v, (dict, list)) else str(v))) for k, v in args.items())
            return s.out(200, sql(f'select to_json(public.{fn}({a}))', uid) or 'null')
        if path.startswith('/rest/v1/'):
            t = 'public.' + ident(path.rsplit('/', 1)[1]); p = dict(qs)
            where = [f"{ident(k)} = {lit(v[3:])}" for k, v in qs if v.startswith('eq.')]
            w = (' where ' + ' and '.join(where)) if where else ''
            if method == 'GET':
                o = p.get('order'); col, d = o.split('.') if o else (None, None)
                lim = f" limit {int(p['limit'])}" if 'limit' in p else ''; off = f" offset {int(p['offset'])}" if 'offset' in p else ''
                order = f" order by {ident(col)} {'desc' if d=='desc' else 'asc'}" if col else ''
                return s.out(200, sql(f"select coalesce(json_agg(r),'[]') from (select * from {t}{w}{order}{lim}{off}) r", uid))
            if method in ('POST', 'PATCH'):
                row = json.loads(body); cols = [ident(c) for c in row]; cl = ','.join(cols)
                rec = f"jsonb_populate_record(null::{t}, {lit(json.dumps(row))}::jsonb)"
                if method == 'POST':
                    conflict = ''
                    if 'on_conflict' in p:
                        c = ident(p['on_conflict']); conflict = f" on conflict ({c}) do update set " + ','.join(f'{x}=excluded.{x}' for x in cols if x != c)
                    q = f'insert into {t}({cl}) select {cl} from {rec}{conflict} returning *'
                else:
                    if not w: return s.out(400, {'message': 'filter wajib'})
                    q = f'update {t} set ({cl}) = row({",".join("n."+c for c in cols)}) from {rec} n' + ' where ' + ' and '.join(f'{t}.{x}' for x in where) + f' returning {t}.*'
                return s.out(201, sql(f"with r as ({q}) select coalesce(json_agg(r),'[]') from r", uid))
            if method == 'DELETE':
                if not w: return s.out(400, {'message': 'filter wajib'})
                return s.out(200, sql(f"with r as (delete from {t}{w} returning *) select coalesce(json_agg(r),'[]') from r", uid))
        if path.startswith('/storage/v1/object/sign/'):
            rest = path[len('/storage/v1/object/sign/'):]; b, n = rest.split('/', 1)
            if not sql(f'select name from storage.objects where bucket_id={lit(b)} and name={lit(n)}', uid): return s.out(400, {'message': 'Object not found'})
            t = secrets.token_urlsafe(16); SIGNED[t] = rest; return s.out(200, {'signedURL': f'/object/sign/{U.quote(rest)}?token={t}'})
        if path.startswith('/storage/v1/object/'):
            b, n = path[len('/storage/v1/object/'):].split('/', 1)
            if method == 'POST':
                sql(f'insert into storage.objects(bucket_id,name) values ({lit(b)},{lit(n)})', uid); FILES[(b, n)] = (body, s.headers.get('Content-Type')); return s.out(200, {'Key': b + '/' + n})
            if method == 'DELETE':
                if not sql(f'with r as (delete from storage.objects where bucket_id={lit(b)} and name={lit(n)} returning 1) select 1 from r', uid): return s.out(400, {'message': 'Object not found'})
                FILES.pop((b, n), None); return s.out(200, {})
        s.out(404, {'message': 'tidak dikenal'})
ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
