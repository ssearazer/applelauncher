"""Signing in with Microsoft: a code the player types on microsoft.com/link, then Xbox Live, XSTS and Minecraft."""
import threading
import time

import net
from net import Error

MS = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
cancel = threading.Event()


def device_login(client, show_code):
    """The whole sign-in; show_code(code, url) puts the code on the page."""
    if not client:
        raise Error('В лаунчере не указан Client ID для входа через Microsoft')
    cancel.clear()
    status, dc = net.post_form(f'{MS}/devicecode', {'client_id': client, 'scope': 'XboxLive.signin offline_access'})
    if status != 200:
        raise Error('Microsoft не дал код входа: ' + ((dc or {}).get('error_description') or 'проверь Client ID'))
    show_code(dc['user_code'], dc.get('verification_uri', 'https://www.microsoft.com/link'))
    wait = dc.get('interval', 5)
    until = time.time() + dc.get('expires_in', 900)
    while True:
        if cancel.wait(wait):
            raise Error('Вход отменён')
        if time.time() > until:
            raise Error('Код устарел, попробуй ещё раз')
        _, t = net.post_form(f'{MS}/token', {'grant_type': 'urn:ietf:params:oauth:grant-type:device_code', 'client_id': client, 'device_code': dc['device_code']})
        err = (t or {}).get('error')
        if not err:
            return _minecraft(t['access_token'], t.get('refresh_token', ''))
        if err == 'slow_down':
            wait += 5
        elif err != 'authorization_pending':
            raise Error('Вход не удался: ' + (t.get('error_description') or 'попробуй ещё раз'))


def refresh(client, refresh_token):
    """A fresh Minecraft token from the saved Microsoft one (tokens live for a day)."""
    status, t = net.post_form(f'{MS}/token', {'grant_type': 'refresh_token', 'client_id': client, 'refresh_token': refresh_token, 'scope': 'XboxLive.signin offline_access'})
    if status != 200:
        raise Error('Вход через Microsoft устарел — войди ещё раз')
    return _minecraft(t['access_token'], t.get('refresh_token', refresh_token))


def _minecraft(ms_token, refresh_token):
    status, xbl = net.post_json('https://user.auth.xboxlive.com/user/authenticate', {
        'Properties': {'AuthMethod': 'RPS', 'SiteName': 'user.auth.xboxlive.com', 'RpsTicket': f'd={ms_token}'},
        'RelyingParty': 'http://auth.xboxlive.com', 'TokenType': 'JWT'})
    if status != 200:
        raise Error('Xbox Live не пустил')
    status, xsts = net.post_json('https://xsts.auth.xboxlive.com/xsts/authorize', {
        'Properties': {'SandboxId': 'RETAIL', 'UserTokens': [xbl['Token']]},
        'RelyingParty': 'rp://api.minecraftservices.com/', 'TokenType': 'JWT'})
    if status != 200:
        code = (xsts or {}).get('XErr')
        if code == 2148916233:
            raise Error('У этого аккаунта нет профиля Xbox. Создай его на xbox.com и попробуй снова')
        if code == 2148916238:
            raise Error('Детский аккаунт: взрослый должен добавить его в семью Microsoft')
        raise Error('Xbox Live не пустил')
    uhs = xsts['DisplayClaims']['xui'][0]['uhs']
    status, mc = net.post_json('https://api.minecraftservices.com/authentication/login_with_xbox', {'identityToken': f"XBL3.0 x={uhs};{xsts['Token']}"})
    if status != 200:
        raise Error('Minecraft не принял вход. Если Client ID новый, Mojang должна его одобрить (форма на aka.ms/mce-reviewappid)')
    status, profile = net.get_auth('https://api.minecraftservices.com/minecraft/profile', mc['access_token'])
    if status != 200:
        raise Error('На этом аккаунте не куплен Minecraft')
    return {'name': profile['name'], 'uuid': profile['id'], 'token': mc['access_token'], 'refresh': refresh_token, 'expires': int(time.time()) + mc.get('expires_in', 86400)}
