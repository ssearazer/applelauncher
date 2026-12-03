//! Servers: address parsing, status ping (Server List Ping with SRV lookup) and the game's own servers.dat list.

use std::io::{Read, Write};
use std::net::{IpAddr, TcpStream, ToSocketAddrs};
use std::path::Path;
use std::time::{Duration, Instant};

use serde_json::Value;

#[derive(Clone, Default)]
pub struct Status {
    pub online: bool,
    pub ping: u64,
    pub players: (u64, u64),
    pub version: String,
    pub motd: String,
    pub error: String,
}

pub struct Addr {
    pub host: String,
    pub port: u16,
    pub explicit: bool,
}

pub fn parse(input: &str) -> Option<Addr> {
    let s = input.trim();
    if let Some(rest) = s.strip_prefix('[') {
        let (host, tail) = rest.split_once(']')?;
        if !host.contains(':') {
            return None;
        }
        let port = match tail.strip_prefix(':') {
            Some(p) => Some(p.parse::<u16>().ok().filter(|p| *p > 0)?),
            None if tail.is_empty() => None,
            None => return None,
        };
        return Some(Addr { host: host.into(), port: port.unwrap_or(25565), explicit: port.is_some() });
    }
    let (host, port) = match s.split_once(':') {
        Some((h, p)) => (h, Some(p.parse::<u16>().ok().filter(|p| *p > 0)?)),
        None => (s, None),
    };
    let ok_host = !host.is_empty()
        && host.len() <= 253
        && host.split('.').all(|l| !l.is_empty() && l.len() <= 63 && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') && !l.starts_with('-'));
    ok_host.then(|| Addr { host: host.into(), port: port.unwrap_or(25565), explicit: port.is_some() })
}

/* ---------- SRV ---------- */

#[cfg(windows)]
fn srv(name: &str) -> Option<(String, u16)> {
    use windows_sys::Win32::NetworkManagement::Dns::{DNS_QUERY_STANDARD, DNS_RECORDA, DNS_TYPE_SRV, DnsFree, DnsFreeRecordList, DnsQuery_A};
    let q = std::ffi::CString::new(name).ok()?;
    let mut res: *mut DNS_RECORDA = std::ptr::null_mut();
    // SAFETY: DnsQuery_A fills `res` with a record list that is freed with DnsFree below
    unsafe {
        let rc = DnsQuery_A(q.as_ptr() as _, DNS_TYPE_SRV, DNS_QUERY_STANDARD, std::ptr::null_mut(), &mut res as *mut _ as *mut _, std::ptr::null_mut());
        if rc != 0 || res.is_null() {
            return None;
        }
        let mut out = None;
        let mut r = res;
        while !r.is_null() {
            if (*r).wType == DNS_TYPE_SRV {
                let d = (*r).Data.SRV;
                let target = std::ffi::CStr::from_ptr(d.pNameTarget as _).to_string_lossy().into_owned();
                out = Some((target, d.wPort));
                break;
            }
            r = (*r).pNext;
        }
        DnsFree(res as _, DnsFreeRecordList);
        out
    }
}

/// Minimal DNS SRV query to the first resolver in /etc/resolv.conf.
#[cfg(not(windows))]
fn srv(name: &str) -> Option<(String, u16)> {
    let conf = std::fs::read_to_string("/etc/resolv.conf").ok()?;
    let ns = conf.lines().find_map(|l| l.strip_prefix("nameserver").map(|x| x.trim().to_string()))?;
    let sock = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    let mut q = vec![0x12, 0x34, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    for l in name.split('.') {
        q.push(l.len() as u8);
        q.extend_from_slice(l.as_bytes());
    }
    q.extend_from_slice(&[0, 0, 33, 0, 1]);
    sock.send_to(&q, (ns.as_str(), 53)).ok()?;
    let mut b = [0u8; 1500];
    let n = sock.recv(&mut b).ok()?;
    let b = &b[..n];
    let skip_name = |mut i: usize| -> Option<usize> {
        loop {
            let l = *b.get(i)? as usize;
            if l == 0 {
                return Some(i + 1);
            }
            if l & 0xc0 == 0xc0 {
                return Some(i + 2);
            }
            i += l + 1;
        }
    };
    let read_name = |mut i: usize| -> Option<String> {
        let mut parts = vec![];
        for _ in 0..64 {
            let l = *b.get(i)? as usize;
            if l == 0 {
                break;
            }
            if l & 0xc0 == 0xc0 {
                i = ((l & 0x3f) << 8) | *b.get(i + 1)? as usize;
                continue;
            }
            parts.push(String::from_utf8_lossy(b.get(i + 1..i + 1 + l)?).into_owned());
            i += l + 1;
        }
        Some(parts.join("."))
    };
    let answers = u16::from_be_bytes([b[6], b[7]]);
    let mut i = skip_name(12)? + 4;
    for _ in 0..answers {
        i = skip_name(i)?;
        let typ = u16::from_be_bytes([*b.get(i)?, *b.get(i + 1)?]);
        let len = u16::from_be_bytes([*b.get(i + 8)?, *b.get(i + 9)?]) as usize;
        let data = i + 10;
        if typ == 33 {
            let port = u16::from_be_bytes([*b.get(data + 4)?, *b.get(data + 5)?]);
            return Some((read_name(data + 6)?, port));
        }
        i = data + len;
    }
    None
}

/* ---------- ping ---------- */

fn varint(mut v: u32, out: &mut Vec<u8>) {
    loop {
        let mut b = (v & 0x7f) as u8;
        v >>= 7;
        if v != 0 {
            b |= 0x80;
        }
        out.push(b);
        if v == 0 {
            break;
        }
    }
}

fn read_varint(r: &mut impl Read) -> Option<u32> {
    let mut v = 0u32;
    for i in 0..5 {
        let mut b = [0u8];
        r.read_exact(&mut b).ok()?;
        v |= ((b[0] & 0x7f) as u32) << (7 * i);
        if b[0] & 0x80 == 0 {
            return Some(v);
        }
    }
    None
}

fn packet(id: u32, body: &[u8]) -> Vec<u8> {
    let mut inner = vec![];
    varint(id, &mut inner);
    inner.extend_from_slice(body);
    let mut out = vec![];
    varint(inner.len() as u32, &mut out);
    out.extend(inner);
    out
}

fn flatten(c: &Value, depth: u32) -> String {
    match c {
        Value::String(s) => s.clone(),
        Value::Object(o) if depth < 8 => {
            let mut t = o.get("text").and_then(|x| x.as_str()).unwrap_or("").to_string();
            for e in o.get("extra").and_then(|x| x.as_array()).into_iter().flatten() {
                t.push_str(&flatten(e, depth + 1));
            }
            t
        }
        Value::Array(a) if depth < 8 => a.iter().map(|x| flatten(x, depth + 1)).collect(),
        _ => String::new(),
    }
}

fn strip_codes(s: &str) -> String {
    let mut out = String::new();
    let mut skip = false;
    for c in s.chars() {
        if skip {
            skip = false;
        } else if c == '§' {
            skip = true;
        } else {
            out.push(c);
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn ping(address: &str) -> Status {
    let fail = |e: &str| Status { error: e.into(), ..Default::default() };
    let Some(a) = parse(address) else { return fail("Неверный адрес") };
    let (host, port) = if a.explicit || a.host.parse::<IpAddr>().is_ok() {
        (a.host.clone(), a.port)
    } else {
        srv(&format!("_minecraft._tcp.{}", a.host)).unwrap_or((a.host.clone(), a.port))
    };
    let Some(sock) = (host.as_str(), port).to_socket_addrs().ok().and_then(|mut x| x.next()) else { return fail("Адрес не найден") };
    let Ok(mut s) = TcpStream::connect_timeout(&sock, Duration::from_secs(5)) else { return fail("Сервер не отвечает") };
    let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = s.set_nodelay(true);
    let mut hs = vec![];
    varint(767, &mut hs);
    varint(a.host.len() as u32, &mut hs);
    hs.extend_from_slice(a.host.as_bytes());
    hs.extend_from_slice(&a.port.to_be_bytes());
    varint(1, &mut hs);
    let mut msg = packet(0, &hs);
    msg.extend(packet(0, &[]));
    let sent = Instant::now();
    if s.write_all(&msg).is_err() {
        return fail("Нет соединения");
    }
    let read = |s: &mut TcpStream| -> Option<Value> {
        let len = read_varint(s)? as usize;
        if len > 1 << 20 {
            return None;
        }
        let mut body = vec![0u8; len];
        s.read_exact(&mut body).ok()?;
        let mut c = std::io::Cursor::new(&body);
        let _id = read_varint(&mut c)?;
        let sl = read_varint(&mut c)? as usize;
        let start = c.position() as usize;
        serde_json::from_slice(body.get(start..start + sl)?).ok()
    };
    let Some(j) = read(&mut s) else { return fail("Некорректный ответ сервера") };
    let mut ping = sent.elapsed().as_millis() as u64;
    // a real round trip gives a better latency than the time to the first answer
    let t = Instant::now();
    if s.write_all(&packet(1, &(crate::store::now_ms() as i64).to_be_bytes())).is_ok() {
        let mut buf = [0u8; 10];
        if s.read(&mut buf).is_ok_and(|n| n > 0) {
            ping = t.elapsed().as_millis() as u64;
        }
    }
    Status {
        online: true,
        ping,
        players: (j["players"]["online"].as_u64().unwrap_or(0), j["players"]["max"].as_u64().unwrap_or(0)),
        version: strip_codes(j["version"]["name"].as_str().unwrap_or("")).chars().take(40).collect(),
        motd: strip_codes(&flatten(&j["description"], 0)).chars().take(140).collect(),
        error: String::new(),
    }
}

/* ---------- servers.dat (the game's multiplayer list) ---------- */

// Minimal uncompressed NBT: enough to read the list and append a compound with name/ip.
#[derive(Clone, Debug)]
enum Tag {
    Byte(i8),
    Short(i16),
    Int(i32),
    Long(i64),
    Float(f32),
    Double(f64),
    Bytes(Vec<i8>),
    Str(String),
    List(u8, Vec<Tag>),
    Compound(Vec<(String, Tag)>),
    Ints(Vec<i32>),
    Longs(Vec<i64>),
}

impl Tag {
    fn id(&self) -> u8 {
        match self {
            Tag::Byte(_) => 1,
            Tag::Short(_) => 2,
            Tag::Int(_) => 3,
            Tag::Long(_) => 4,
            Tag::Float(_) => 5,
            Tag::Double(_) => 6,
            Tag::Bytes(_) => 7,
            Tag::Str(_) => 8,
            Tag::List(..) => 9,
            Tag::Compound(_) => 10,
            Tag::Ints(_) => 11,
            Tag::Longs(_) => 12,
        }
    }
}

struct Rd<'a>(&'a [u8], usize);
impl Rd<'_> {
    fn take(&mut self, n: usize) -> Option<&[u8]> {
        let s = self.0.get(self.1..self.1 + n)?;
        self.1 += n;
        Some(s)
    }
    fn u16(&mut self) -> Option<u16> {
        Some(u16::from_be_bytes(self.take(2)?.try_into().ok()?))
    }
    fn i32(&mut self) -> Option<i32> {
        Some(i32::from_be_bytes(self.take(4)?.try_into().ok()?))
    }
    fn str(&mut self) -> Option<String> {
        let n = self.u16()? as usize;
        Some(String::from_utf8_lossy(self.take(n)?).into_owned())
    }
    fn tag(&mut self, id: u8, depth: u32) -> Option<Tag> {
        if depth > 64 {
            return None;
        }
        Some(match id {
            1 => Tag::Byte(self.take(1)?[0] as i8),
            2 => Tag::Short(self.u16()? as i16),
            3 => Tag::Int(self.i32()?),
            4 => Tag::Long(i64::from_be_bytes(self.take(8)?.try_into().ok()?)),
            5 => Tag::Float(f32::from_be_bytes(self.take(4)?.try_into().ok()?)),
            6 => Tag::Double(f64::from_be_bytes(self.take(8)?.try_into().ok()?)),
            7 => {
                let n = self.i32()?.max(0) as usize;
                Tag::Bytes(self.take(n)?.iter().map(|b| *b as i8).collect())
            }
            8 => Tag::Str(self.str()?),
            9 => {
                let t = self.take(1)?[0];
                let n = self.i32()?.max(0) as usize;
                let mut v = Vec::with_capacity(n.min(4096));
                for _ in 0..n {
                    v.push(self.tag(t, depth + 1)?);
                }
                Tag::List(t, v)
            }
            10 => {
                let mut v = vec![];
                loop {
                    let t = self.take(1)?[0];
                    if t == 0 {
                        break;
                    }
                    let name = self.str()?;
                    v.push((name, self.tag(t, depth + 1)?));
                }
                Tag::Compound(v)
            }
            11 => {
                let n = self.i32()?.max(0) as usize;
                Tag::Ints((0..n).map(|_| self.i32()).collect::<Option<_>>()?)
            }
            12 => {
                let n = self.i32()?.max(0) as usize;
                Tag::Longs((0..n).map(|_| self.take(8).and_then(|b| b.try_into().ok()).map(i64::from_be_bytes)).collect::<Option<_>>()?)
            }
            _ => return None,
        })
    }
}

fn put_str(o: &mut Vec<u8>, s: &str) {
    o.extend_from_slice(&(s.len() as u16).to_be_bytes());
    o.extend_from_slice(s.as_bytes());
}

fn write_tag(o: &mut Vec<u8>, t: &Tag) {
    match t {
        Tag::Byte(v) => o.push(*v as u8),
        Tag::Short(v) => o.extend_from_slice(&v.to_be_bytes()),
        Tag::Int(v) => o.extend_from_slice(&v.to_be_bytes()),
        Tag::Long(v) => o.extend_from_slice(&v.to_be_bytes()),
        Tag::Float(v) => o.extend_from_slice(&v.to_be_bytes()),
        Tag::Double(v) => o.extend_from_slice(&v.to_be_bytes()),
        Tag::Bytes(v) => {
            o.extend_from_slice(&(v.len() as i32).to_be_bytes());
            o.extend(v.iter().map(|b| *b as u8));
        }
        Tag::Str(s) => put_str(o, s),
        Tag::List(id, v) => {
            o.push(if v.is_empty() { *id } else { v[0].id() });
            o.extend_from_slice(&(v.len() as i32).to_be_bytes());
            for x in v {
                write_tag(o, x);
            }
        }
        Tag::Compound(v) => {
            for (k, x) in v {
                o.push(x.id());
                put_str(o, k);
                write_tag(o, x);
            }
            o.push(0);
        }
        Tag::Ints(v) => {
            o.extend_from_slice(&(v.len() as i32).to_be_bytes());
            for x in v {
                o.extend_from_slice(&x.to_be_bytes());
            }
        }
        Tag::Longs(v) => {
            o.extend_from_slice(&(v.len() as i32).to_be_bytes());
            for x in v {
                o.extend_from_slice(&x.to_be_bytes());
            }
        }
    }
}

/// Adds the server to the game's Multiplayer list unless it is already there. Existing entries are never touched.
pub fn ensure_in_game_list(game_dir: &Path, name: &str, address: &str) -> Result<(), String> {
    let path = game_dir.join("servers.dat");
    let mut root: Vec<(String, Tag)> = match std::fs::read(&path) {
        Ok(b) => {
            let mut r = Rd(&b, 0);
            if r.take(1) != Some(&[10]) {
                return Err("servers.dat повреждён".into());
            }
            r.str().ok_or("servers.dat повреждён")?;
            match r.tag(10, 0) {
                Some(Tag::Compound(v)) => v,
                _ => return Err("servers.dat повреждён".into()),
            }
        }
        Err(_) => vec![],
    };
    let norm = |s: &str| s.trim().to_lowercase().trim_end_matches(":25565").to_string();
    let want = norm(address);
    let idx = root.iter().position(|(k, _)| k == "servers");
    let list = match idx {
        Some(i) => match &mut root[i].1 {
            Tag::List(_, v) => v,
            _ => return Err("servers.dat повреждён".into()),
        },
        None => {
            root.push(("servers".into(), Tag::List(10, vec![])));
            match &mut root.last_mut().unwrap().1 {
                Tag::List(_, v) => v,
                _ => unreachable!(),
            }
        }
    };
    let exists = list.iter().any(|e| match e {
        Tag::Compound(f) => f.iter().any(|(k, v)| k == "ip" && matches!(v, Tag::Str(s) if norm(s) == want)),
        _ => false,
    });
    if exists {
        return Ok(());
    }
    list.push(Tag::Compound(vec![("name".into(), Tag::Str(name.into())), ("ip".into(), Tag::Str(address.trim().into()))]));
    let mut out = vec![10u8];
    put_str(&mut out, "");
    write_tag(&mut out, &Tag::Compound(root));
    let tmp = path.with_extension("dat.tmp");
    std::fs::write(&tmp, out).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn addresses() {
        assert!(parse("play.example.net").is_some_and(|a| a.port == 25565 && !a.explicit));
        assert!(parse("192.168.1.5:25566").is_some_and(|a| a.port == 25566 && a.explicit));
        assert!(parse("[::1]:25570").is_some_and(|a| a.host == "::1" && a.port == 25570));
        assert!(parse("bad host").is_none());
        assert!(parse("host:99999").is_none());
    }
    #[test]
    fn servers_dat_roundtrip() {
        let d = std::env::temp_dir().join(format!("al-fast-test-{}", crate::store::random_hex(4)));
        std::fs::create_dir_all(&d).unwrap();
        ensure_in_game_list(&d, "A", "a.example.net").unwrap();
        ensure_in_game_list(&d, "B", "b.example.net:25566").unwrap();
        ensure_in_game_list(&d, "A again", "A.example.net:25565").unwrap();
        let b = std::fs::read(d.join("servers.dat")).unwrap();
        let mut r = Rd(&b, 0);
        r.take(1);
        r.str();
        let Some(Tag::Compound(root)) = r.tag(10, 0) else { panic!() };
        let Tag::List(_, l) = &root[0].1 else { panic!() };
        assert_eq!(l.len(), 2);
        let _ = std::fs::remove_dir_all(d);
    }
}
