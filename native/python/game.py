"""Getting Minecraft ready and starting it: the version, Fabric or Quilt, Java, libraries, assets, then the java command."""
import hashlib
import json
import os
import shutil
import subprocess
import zipfile

import net
from net import Error

MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'
JAVA = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json'
ASSETS = 'https://resources.download.minecraft.net'
LOADERS = {'fabric': 'https://meta.fabricmc.net/v2', 'quilt': 'https://meta.quiltmc.org/v3'}


def releases():
    """Releases, newest first."""
    return [v['id'] for v in net.get_json(MANIFEST)['versions'] if v['type'] == 'release']


def latest_release():
    return net.get_json(MANIFEST)['latest']['release']


def _read(path):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f)


def vanilla(root, mc):
    """The version's own description from Mojang (kept on disk, so a second start works without internet)."""
    file = os.path.join(root, 'versions', mc, f'{mc}.json')
    data = _read(file)
    if data:
        return data
    entry = next((v for v in net.get_json(MANIFEST)['versions'] if v['id'] == mc), None)
    if not entry:
        raise Error(f'Версии {mc} нет у Mojang')
    data = net.get_json(entry['url'])
    _write(file, data)
    return data


def loader_profile(root, loader, mc):
    """Fabric's or Quilt's addition to the version: its libraries, main class and arguments."""
    base = LOADERS.get(loader)
    if not base:
        return None
    file = os.path.join(root, 'versions', f'{loader}-{mc}', 'profile.json')
    try:
        found = net.get_json(f'{base}/versions/loader/{mc}')
        if not found:
            raise Error(f'{loader} не поддерживает Minecraft {mc}')
        profile = net.get_json(f"{base}/versions/loader/{mc}/{_stable(found)}/profile/json")
        _write(file, profile)
        return profile
    except Error:
        cached = _read(file)
        if cached:
            return cached
        raise


def _stable(found):
    """The newest stable loader (Quilt marks none as stable, so: the newest without "-beta")."""
    for e in found:
        stable = e['loader'].get('stable')
        if stable if stable is not None else '-' not in e['loader']['version']:
            return e['loader']['version']
    return found[0]['loader']['version']


def allowed(rules):
    """Whether a library or an argument applies on Windows (features such as the demo mode are all off)."""
    if not rules:
        return True
    ok = False
    for r in rules:
        if 'features' in r:
            continue
        os_ = r.get('os') or {}
        if os_.get('name', 'windows') == 'windows' and os_.get('arch') != 'x86':
            ok = r.get('action') == 'allow'
    return ok


def maven_path(name):
    """"group:name:version[:classifier]" → its path in a maven repository."""
    coords, _, ext = name.partition('@')
    p = coords.split(':')
    g, a, v = p[0].replace('.', '/'), p[1], p[2] if len(p) > 2 else ''
    file = f'{a}-{v}-{p[3]}.{ext or "jar"}' if len(p) > 3 else f'{a}-{v}.{ext or "jar"}'
    return f'{g}/{a}/{v}/{file}'


def lib_key(name):
    """group:name(:classifier) — two versions of one library must not both be on the class path."""
    p = name.split(':')
    if len(p) >= 4:
        return f'{p[0]}:{p[1]}:{p[3]}'
    return ':'.join(p[:2])


def java_runtime(root, component, progress):
    """Mojang's Java for this version, downloaded once into runtime/<component>."""
    folder = os.path.join(root, 'runtime', component)
    java = os.path.join(folder, 'bin', 'javaw.exe')
    marker = os.path.join(folder, '.ready')
    if os.path.exists(java) and os.path.exists(marker):
        return java
    progress('Java', 0, 0)
    entry = (net.get_json(JAVA).get('windows-x64', {}).get(component) or [None])[0]
    if not entry:
        raise Error(f'Mojang не даёт Java «{component}» для Windows')
    jobs = []
    for path, f in net.get_json(entry['manifest']['url'])['files'].items():
        target = os.path.join(folder, path)
        if f['type'] == 'directory':
            os.makedirs(target, exist_ok=True)
        elif f['type'] == 'file':
            raw = f['downloads']['raw']
            jobs.append((raw['url'], target, raw['sha1']))
    net.download_all(jobs, lambda d, t: progress('Java', d, t))
    open(marker, 'w').close()
    return java


def assets(root, van, instance, progress):
    """Downloads the sounds, languages and textures; returns (assets folder, index name, folder for very old versions)."""
    folder = os.path.join(root, 'assets')
    ai = van['assetIndex']
    index_file = os.path.join(folder, 'indexes', f"{ai['id']}.json")
    net.download((ai['url'], index_file, ai.get('sha1')))
    index = _read(index_file) or {}
    objects = index.get('objects', {})
    jobs = [(f"{ASSETS}/{o['hash'][:2]}/{o['hash']}", os.path.join(folder, 'objects', o['hash'][:2], o['hash']), o['hash']) for o in objects.values()]
    net.download_all(jobs, lambda d, t: progress('Ресурсы', d, t))
    # versions before 1.7 read assets by name, not by hash
    if index.get('map_to_resources'):
        game_assets = os.path.join(instance, 'resources')
    else:
        game_assets = os.path.join(folder, 'virtual', ai['id'])
    if index.get('virtual') or index.get('map_to_resources'):
        for name, o in objects.items():
            to = os.path.join(game_assets, name)
            if not os.path.exists(to):
                os.makedirs(os.path.dirname(to), exist_ok=True)
                shutil.copyfile(os.path.join(folder, 'objects', o['hash'][:2], o['hash']), to)
    return folder, ai['id'], game_assets


def unpack_natives(jar, to):
    os.makedirs(to, exist_ok=True)
    with zipfile.ZipFile(jar) as z:
        for info in z.infolist():
            name = info.filename
            if info.is_dir() or name.startswith('META-INF') or '..' in name or os.path.isabs(name):
                continue
            out = os.path.join(to, name)
            if not os.path.exists(out):
                os.makedirs(os.path.dirname(out), exist_ok=True)
                with z.open(info) as src, open(out, 'wb') as dst:
                    shutil.copyfileobj(src, dst)


def launch(root, minecraft, loader, instance, ram_mb, name, uuid, token, microsoft, server, launcher_name, progress):
    """Downloads what is missing and starts the game; returns the running process."""
    progress('Описание версии', 0, 0)
    van = vanilla(root, minecraft)
    prof = loader_profile(root, loader, minecraft)
    java = java_runtime(root, (van.get('javaVersion') or {}).get('component', 'jre-legacy'), progress)

    # libraries: the loader's first, then Minecraft's
    libs = os.path.join(root, 'libraries')
    jobs, classpath, natives, seen = [], [], [], set()
    for lib in (prof or {}).get('libraries', []) + van.get('libraries', []):
        if not allowed(lib.get('rules')):
            continue
        lname = lib.get('name', '')
        if lib_key(lname) in seen and 'natives' not in lib:
            continue
        seen.add(lib_key(lname))
        art = (lib.get('downloads') or {}).get('artifact')
        if art and art.get('path'):
            file = os.path.join(libs, art['path'])
            if art.get('url'):
                jobs.append((art['url'], file, art.get('sha1')))
            classpath.append(file)
        elif 'downloads' not in lib and lname:
            path = maven_path(lname)
            file = os.path.join(libs, path)
            jobs.append((lib.get('url', 'https://libraries.minecraft.net/').rstrip('/') + '/' + path, file, lib.get('sha1')))
            classpath.append(file)
        # old versions: native .dll files packed in a separate jar
        cls = (lib.get('natives') or {}).get('windows')
        if cls:
            n = ((lib.get('downloads') or {}).get('classifiers') or {}).get(cls.replace('${arch}', '64'))
            if n:
                file = os.path.join(libs, n['path'])
                jobs.append((n['url'], file, n.get('sha1')))
                natives.append(file)
    client = os.path.join(root, 'versions', minecraft, f'{minecraft}.jar')
    jobs.append((van['downloads']['client']['url'], client, van['downloads']['client'].get('sha1')))
    classpath.append(client)
    net.download_all(jobs, lambda d, t: progress('Библиотеки', d, t))

    natives_dir = os.path.join(root, 'versions', minecraft, 'natives')
    for jar in natives:
        unpack_natives(jar, natives_dir)

    assets_root, index_name, game_assets = assets(root, van, instance, progress)

    progress('Запуск', 0, 0)
    os.makedirs(instance, exist_ok=True)
    cp = ';'.join(classpath)
    values = {
        'auth_player_name': name, 'version_name': minecraft, 'game_directory': instance, 'assets_root': assets_root,
        'game_assets': game_assets, 'assets_index_name': index_name, 'auth_uuid': uuid, 'auth_access_token': token,
        'auth_session': token, 'clientid': '', 'auth_xuid': '', 'user_type': 'msa' if microsoft else 'legacy',
        'version_type': 'release', 'user_properties': '{}', 'natives_directory': natives_dir, 'launcher_name': launcher_name,
        'launcher_version': '1.0', 'classpath': cp, 'library_directory': libs, 'classpath_separator': ';',
    }

    def fill(s):
        for k, v in values.items():
            s = s.replace('${' + k + '}', v)
        return s

    def collect(items, out):
        for a in items or []:
            if isinstance(a, str):
                out.append(fill(a))
            elif allowed(a.get('rules')):
                v = a.get('value')
                out.extend(fill(x) for x in (v if isinstance(v, list) else [v]))

    jvm = [f'-Xmx{ram_mb}M', '-Xms512M', '-Dlog4j2.formatMsgNoLookups=true']
    game = []
    if 'arguments' in van:
        collect(((prof or {}).get('arguments') or {}).get('jvm'), jvm)
        collect(van['arguments'].get('jvm'), jvm)
        collect(van['arguments'].get('game'), game)
        collect(((prof or {}).get('arguments') or {}).get('game'), game)
    else:
        jvm += [fill('-Djava.library.path=${natives_directory}'), '-cp', cp]
        game += [fill(x) for x in van.get('minecraftArguments', '').split()]
        collect(((prof or {}).get('arguments') or {}).get('game'), game)
    if server:
        if 'quickPlayMultiplayer' in json.dumps(van.get('arguments', {}).get('game', [])):
            game += ['--quickPlayMultiplayer', server]
        else:
            host, _, port = server.rpartition(':')
            if not port.isdigit():
                host, port = server, '25565'
            game += ['--server', host, '--port', port]
    main_class = (prof or {}).get('mainClass') or van.get('mainClass', 'net.minecraft.client.main.Main')
    try:
        return subprocess.Popen([java, *jvm, main_class, *game], cwd=instance)
    except OSError as e:
        raise Error(f'Не получилось запустить Java: {e}')


def offline_uuid(name):
    """The UUID Minecraft gives a nickname without an account: version 3 of "OfflinePlayer:<name>"."""
    h = bytearray(hashlib.md5(f'OfflinePlayer:{name}'.encode()).digest())
    h[6] = (h[6] & 0x0F) | 0x30
    h[8] = (h[8] & 0x3F) | 0x80
    return h.hex()
