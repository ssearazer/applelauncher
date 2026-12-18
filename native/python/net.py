"""Talking to the internet: JSON requests and file downloads checked by SHA-1."""
import hashlib
import json
import os
import threading
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {'User-Agent': 'launcher-made-with-applelauncher/1.0'}


class Error(Exception):
    """A problem worth showing to the player as it is."""


def _host(url):
    return urllib.parse.urlparse(url).netloc or url


def _open(req, timeout=30):
    try:
        return urllib.request.urlopen(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        return e  # an answer like 400 is still an answer (sign-in needs them)
    except (urllib.error.URLError, OSError) as e:
        raise Error(f'Нет связи с {_host(req.full_url)}: {e}')


def _answer(res):
    body = res.read().decode('utf-8', 'replace')
    try:
        data = json.loads(body) if body else None
    except ValueError:
        data = None
    return res.status, data


def get_json(url):
    """GET a JSON document; anything but 200 is an error."""
    status, data = _answer(_open(urllib.request.Request(url, headers=UA)))
    if status != 200:
        raise Error(f'{_host(url)} ответил {status}')
    return data


def get_auth(url, token):
    return _answer(_open(urllib.request.Request(url, headers={**UA, 'Authorization': f'Bearer {token}'})))


def post_form(url, form):
    data = urllib.parse.urlencode(form).encode()
    return _answer(_open(urllib.request.Request(url, data=data, headers={**UA, 'Content-Type': 'application/x-www-form-urlencoded'})))


def post_json(url, body):
    data = json.dumps(body).encode()
    return _answer(_open(urllib.request.Request(url, data=data, headers={**UA, 'Content-Type': 'application/json', 'Accept': 'application/json'})))


def sha1_file(path):
    h = hashlib.sha1()
    try:
        with open(path, 'rb') as f:
            for chunk in iter(lambda: f.read(1 << 16), b''):
                h.update(chunk)
    except OSError:
        return None
    return h.hexdigest()


def _ready(job):
    url, path, sha1 = job
    if sha1:
        return os.path.exists(path) and sha1_file(path) == sha1
    return os.path.exists(path)


def download(job):
    """Download one file (into name.part first, so a broken download never looks finished)."""
    url, path, sha1 = job
    if _ready(job):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.part'
    last = ''
    for _ in range(3):
        try:
            res = _open(urllib.request.Request(url, headers=UA), timeout=60)
            if res.status != 200:
                last = f'{_host(url)} ответил {res.status}'
                continue
            with open(tmp, 'wb') as out:
                while True:
                    chunk = res.read(1 << 16)
                    if not chunk:
                        break
                    out.write(chunk)
            if sha1 and sha1_file(tmp) != sha1:
                last = f'файл повреждён: {url}'
                continue
            os.replace(tmp, path)
            return
        except (Error, OSError) as e:
            last = str(e)
    try:
        os.remove(tmp)
    except OSError:
        pass
    raise Error(f'Не скачалось: {last}')


def download_all(jobs, progress):
    """Download many files with 16 threads at once, reporting how many are done."""
    total = len(jobs)
    done = [0]
    lock = threading.Lock()

    def one(job):
        download(job)
        with lock:
            done[0] += 1
            if done[0] % 8 == 0 or done[0] == total:
                progress(done[0], total)

    with ThreadPoolExecutor(16) as pool:
        for f in [pool.submit(one, j) for j in jobs]:
            f.result()  # the first failure stops everything with its message
