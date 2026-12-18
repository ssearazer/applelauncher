"""A Minecraft launcher made with the AppleLauncher builder, in Python.
The window is the page in ui/ (shown by pywebview); this program does the work the page asks for (see native/README.md)."""
import base64
import ctypes
import json
import os
import subprocess
import sys
import threading
import time

import webview

import auth
import game
import net
from net import Error

# next to the program when built, or this folder while developing
BASE = os.path.dirname(sys.executable) if getattr(sys, 'frozen', False) else os.path.dirname(os.path.abspath(__file__))
UI = os.path.join(BASE, 'ui') if os.path.exists(os.path.join(BASE, 'ui', 'index.html')) else os.path.join(BASE, '..', 'ui')
DEFAULT_BRAND = {'id': 'my-launcher', 'name': 'My Launcher', 'accent': '#0a84ff', 'theme': 'dark', 'features': ['packs', 'servers'],
                 'auth': 'offline', 'msClientId': '', 'welcome': '', 'css': '', 'look': {}}


def total_ram_mb():
    class Status(ctypes.Structure):
        _fields_ = [('dwLength', ctypes.c_ulong), ('dwMemoryLoad', ctypes.c_ulong), ('ullTotalPhys', ctypes.c_ulonglong),
                    ('ullAvailPhys', ctypes.c_ulonglong), ('ullTotalPageFile', ctypes.c_ulonglong), ('ullAvailPageFile', ctypes.c_ulonglong),
                    ('ullTotalVirtual', ctypes.c_ulonglong), ('ullAvailVirtual', ctypes.c_ulonglong), ('ullAvailExtendedVirtual', ctypes.c_ulonglong)]
    s = Status()
    s.dwLength = ctypes.sizeof(Status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s)):
        return 8192
    return s.ullTotalPhys // (1024 * 1024)


def millis():
    return int(time.time() * 1000)


class App:
    def __init__(self):
        try:
            with open(os.path.join(BASE, 'brand.json'), encoding='utf-8') as f:
                self.brand = json.load(f)
        except (OSError, ValueError):
            self.brand = dict(DEFAULT_BRAND)
        bid = ''.join(c for c in str(self.brand.get('id', '')) if c.isascii() and (c.isalnum() or c == '-')) or 'my-launcher'
        appdata = os.environ.get('APPDATA', '.')
        self.data = os.path.join(appdata, bid)
        self.game = os.path.join(appdata, f'.{bid}')
        try:
            with open(os.path.join(BASE, 'icon.png'), 'rb') as f:
                self.icon = 'data:image/png;base64,' + base64.b64encode(f.read()).decode()
        except OSError:
            self.icon = ''
        try:
            with open(os.path.join(self.data, 'launcher.json'), encoding='utf-8') as f:
                self.store = json.load(f)
        except (OSError, ValueError):
            self.store = {}
        for k, v in {'accounts': [], 'account': '', 'profiles': [], 'profile': '', 'servers': [], 'ram': 0, 'setup': False}.items():
            self.store.setdefault(k, v)
        self.lock = threading.Lock()
        self.playing = False
        self.window = None

    def emit(self, event):
        if self.window:
            self.window.run_js(f'window.__event({json.dumps(event)})')

    def save_store(self):
        os.makedirs(self.data, exist_ok=True)
        with open(os.path.join(self.data, 'launcher.json'), 'w', encoding='utf-8') as f:
            json.dump(self.store, f, ensure_ascii=False, indent=1)

    def setup(self):
        """First start: the builder's server and profile go into the lists."""
        with self.lock:
            if self.store['setup']:
                return
            pack = self.brand.get('pack') or {}
            if pack.get('minecraft'):
                mc, loader = pack['minecraft'], pack.get('loader') if pack.get('loader') in ('fabric', 'quilt') else 'vanilla'
            else:
                try:
                    mc, loader = game.latest_release(), 'vanilla'
                except Error:
                    return  # no internet yet: try again next time
            pid = f'p{millis()}'
            self.store['profiles'].append({'id': pid, 'name': self.brand.get('name', 'Minecraft'), 'minecraft': mc, 'loader': loader})
            self.store['profile'] = pid
            server = self.brand.get('server') or {}
            if server.get('address'):
                self.store['servers'].append({'name': server.get('name') or server['address'], 'address': server['address']})
            self.store['setup'] = True
            self.save_store()

    def state(self):
        s = self.store
        top = max(total_ram_mb() - 1024, 2048)
        return {'accounts': [{'id': a['id'], 'name': a['name'], 'type': a['kind']} for a in s['accounts']], 'account': s['account'],
                'profiles': s['profiles'], 'profile': s['profile'], 'servers': s['servers'],
                'ram': min(s['ram'], top) if s['ram'] else max(2048, min(4096, top // 2)), 'maxRam': top}

    def edit(self, change):
        with self.lock:
            change(self.store)
            self.save_store()
        return self.state()

    def remember(self, acc):
        def change(s):
            s['accounts'] = [x for x in s['accounts'] if x['id'] != acc['id']] + [acc]
            s['account'] = acc['id']
        return self.edit(change)

    def handle(self, method, a):
        if method == 'brand':
            return {**self.brand, 'icon': self.icon, 'engine': 'Python'}
        if method == 'state':
            self.setup()
            return self.state()
        if method == 'versions':
            return game.releases()
        if method == 'save':
            def change(s):
                for k in ('account', 'profile'):
                    if isinstance(a.get(k), str):
                        s[k] = a[k]
                if isinstance(a.get('ram'), int):
                    s['ram'] = a['ram']
                if isinstance(a.get('servers'), list):
                    s['servers'] = [{'name': str(x.get('name', '')), 'address': str(x.get('address', ''))} for x in a['servers'] if isinstance(x, dict)]
            return self.edit(change)
        if method == 'addProfile':
            if a.get('loader') not in ('vanilla', 'fabric', 'quilt'):
                raise Error('Такого загрузчика нет')
            p = {'id': f'p{millis()}', 'name': str(a.get('name', '')), 'minecraft': str(a.get('minecraft', '')), 'loader': a['loader']}
            return self.edit(lambda s: (s['profiles'].append(p), s.update(profile=p['id'])))
        if method == 'removeProfile':
            def change(s):
                s['profiles'] = [p for p in s['profiles'] if p['id'] != a.get('id')]
                if not any(p['id'] == s['profile'] for p in s['profiles']):
                    s['profile'] = s['profiles'][0]['id'] if s['profiles'] else ''
            return self.edit(change)
        if method == 'loginOffline':
            if self.brand.get('auth') == 'microsoft':
                raise Error('В этом лаунчере вход только через Microsoft')
            name = str(a.get('name', ''))
            if not (3 <= len(name) <= 16 and all(c.isascii() and (c.isalnum() or c == '_') for c in name)):
                raise Error('Ник: 3–16 латинских букв, цифр или _')
            return self.remember({'id': f'off-{name.lower()}', 'name': name, 'kind': 'offline', 'uuid': game.offline_uuid(name)})
        if method == 'loginMicrosoft':
            if self.brand.get('auth') == 'offline':
                raise Error('В этом лаунчере вход только по нику')
            r = auth.device_login(self.brand.get('msClientId', ''), lambda code, url: self.emit({'type': 'mscode', 'code': code, 'url': url}))
            return self.remember({'id': f"ms-{r['uuid']}", 'kind': 'microsoft', **r})
        if method == 'cancelLogin':
            auth.cancel.set()
            return None
        if method == 'logout':
            def change(s):
                s['accounts'] = [x for x in s['accounts'] if x['id'] != a.get('id')]
                if not any(x['id'] == s['account'] for x in s['accounts']):
                    s['account'] = s['accounts'][0]['id'] if s['accounts'] else ''
            return self.edit(change)
        if method == 'play':
            if self.playing:
                raise Error('Игра уже запускается')
            self.playing = True
            threading.Thread(target=self.play, args=(str(a.get('profile', '')), str(a.get('server', ''))), daemon=True).start()
            return True
        if method == 'openFolder':
            os.makedirs(self.game, exist_ok=True)
            os.startfile(self.game)
            return None
        if method == 'openUrl':
            url = str(a.get('url', ''))
            if not url.startswith('https://'):
                raise Error('Открываются только ссылки https')
            os.startfile(url)
            return None
        raise Error(f'Неизвестный вызов {method}')

    def play(self, profile_id, server):
        try:
            s = self.store
            profile = next((p for p in s['profiles'] if p['id'] == profile_id), None)
            account = next((x for x in s['accounts'] if x['id'] == s['account']), None)
            if not profile:
                raise Error('Сборка не найдена')
            if not account:
                raise Error('Сначала войди в аккаунт')
            if account['kind'] == 'microsoft' and account.get('expires', 0) < time.time() + 300:
                self.emit({'type': 'progress', 'text': 'Вход в Microsoft', 'done': 0, 'total': 0})
                account = {**account, **auth.refresh(self.brand.get('msClientId', ''), account.get('refresh', ''))}
                self.remember(account)
            proc = game.launch(
                self.game, profile['minecraft'], profile['loader'], os.path.join(self.game, 'instances', profile['id']),
                s['ram'] or 4096, account['name'], account['uuid'], account.get('token') or '0', account['kind'] == 'microsoft',
                server, self.brand.get('id', 'launcher'),
                lambda text, done, total: self.emit({'type': 'progress', 'text': text, 'done': done, 'total': total}))
            self.emit({'type': 'running'})
            self.emit({'type': 'exit', 'code': proc.wait()})
        except Error as e:
            self.emit({'type': 'error', 'message': str(e)})
        except Exception as e:  # anything unexpected still reaches the player instead of a silent stop
            self.emit({'type': 'error', 'message': f'Ошибка: {e}'})
        finally:
            self.playing = False


class Api:
    """What the page sees as window.pywebview.api: one method, call(method, args) → JSON."""

    def __init__(self, app):
        self._app = app

    def call(self, method, args):
        try:
            return json.dumps({'ok': self._app.handle(method, json.loads(args or '{}'))}, ensure_ascii=False)
        except Error as e:
            return json.dumps({'error': str(e)}, ensure_ascii=False)
        except Exception as e:
            return json.dumps({'error': f'Ошибка: {e}'}, ensure_ascii=False)


def main():
    app = App()
    app.window = webview.create_window(app.brand.get('name', 'Launcher'), os.path.join(UI, 'index.html'), js_api=Api(app),
                                       width=1180, height=760, min_size=(820, 560), background_color='#0b0b0b')
    webview.start(private_mode=False, storage_path=os.path.join(app.data, 'webview'))


if __name__ == '__main__':
    main()
