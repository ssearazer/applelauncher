// AppleLauncher Remote: a tiny helper that lets the player start the game from their phone.
// It keeps one socket open to applelauncher.site and does exactly four things when the phone asks:
// open the launcher, start a pack, close the game, take a picture of the game window.
// Each of them is handed to AppleLauncher.exe as "--remote=<cmd>:<id>:<pack>"; nothing else can be run.
// Built with the C# compiler that comes with Windows (.NET Framework 4): see scripts/build-agent.mjs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Win32;

static class Agent
{
    const string Version = "1.0";
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string RunName = "AppleLauncherRemote";
    static readonly string[] Commands = { "open", "launch", "stop", "shot" };
    static readonly Regex Safe = new Regex(@"^[\w.\-]{0,80}$");

    static string dir;
    static string ws;
    static string token;
    static string exe;
    static string args = "";

    [STAThread]
    static int Main()
    {
        bool fresh;
        using (var mutex = new Mutex(true, @"Local\AppleLauncherRemote", out fresh))
        {
            if (!fresh) return 0; // already running
            dir = Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName);
            if (!ReadConfig()) return 1;
            // .NET Framework 4 starts with old TLS versions unless asked
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; // TLS 1.2
            Log("start " + Version);
            Run().GetAwaiter().GetResult();
            return 0;
        }
    }

    static bool ReadConfig()
    {
        try
        {
            var cfg = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(dir, "remote.json"), Encoding.UTF8));
            ws = (string)cfg["ws"];
            token = (string)cfg["token"];
            exe = (string)cfg["exe"];
            object a;
            if (cfg.TryGetValue("args", out a) && a is string) args = (string)a; // development: the app folder for electron.exe
            return !string.IsNullOrEmpty(ws) && !string.IsNullOrEmpty(token) && !string.IsNullOrEmpty(exe);
        }
        catch (Exception e)
        {
            Log("config: " + e.Message);
            return false;
        }
    }

    static async Task Run()
    {
        var wait = 2;
        while (true)
        {
            var started = DateTime.UtcNow;
            int code = await Session();
            if (code == 4001)
            {
                // the PC was unlinked from the account: stop for good
                Log("unlinked");
                Forget();
                return;
            }
            // a session that lasted a while resets the pause; failures back off up to two minutes
            wait = (DateTime.UtcNow - started).TotalMinutes > 2 ? 2 : Math.Min(wait * 2, 120);
            await Task.Delay(TimeSpan.FromSeconds(wait));
        }
    }

    /// <summary>One connection: hello, pings every 45 s, commands until it drops. Returns the close code (0 when it just broke).</summary>
    static async Task<int> Session()
    {
        using (var socket = new ClientWebSocket())
        using (var stop = new CancellationTokenSource())
        {
            socket.Options.SetRequestHeader("Authorization", "Bearer " + token);
            socket.Options.KeepAliveInterval = TimeSpan.Zero;
            try
            {
                using (var t = new CancellationTokenSource(TimeSpan.FromSeconds(20)))
                    await socket.ConnectAsync(new Uri(ws), t.Token);
            }
            catch (Exception e)
            {
                Log("connect: " + e.Message);
                return 0;
            }
            Log("connected");
            var lastPong = DateTime.UtcNow;
            await Send(socket, "{\"hello\":\"" + Version + "\"}");
            var pinger = Task.Run(async () =>
            {
                while (!stop.IsCancellationRequested)
                {
                    try { await Task.Delay(45000, stop.Token); } catch { return; }
                    // no answer for two minutes (the PC slept, the network changed): drop and connect again
                    if ((DateTime.UtcNow - lastPong).TotalSeconds > 120) { socket.Abort(); return; }
                    try { await Send(socket, "ping"); } catch { return; }
                }
            });
            var buf = new byte[8192];
            try
            {
                while (socket.State == WebSocketState.Open)
                {
                    var text = new StringBuilder();
                    WebSocketReceiveResult r;
                    do
                    {
                        r = await socket.ReceiveAsync(new ArraySegment<byte>(buf), CancellationToken.None);
                        if (r.MessageType == WebSocketMessageType.Close)
                        {
                            var code = r.CloseStatus.HasValue ? (int)r.CloseStatus.Value : 0;
                            Log("closed " + code);
                            return code;
                        }
                        text.Append(Encoding.UTF8.GetString(buf, 0, r.Count));
                        if (text.Length > 16384) return 0;
                    } while (!r.EndOfMessage);
                    var msg = text.ToString();
                    if (msg == "pong") { lastPong = DateTime.UtcNow; continue; }
                    await Handle(socket, msg);
                }
            }
            catch (Exception e)
            {
                Log("receive: " + e.Message);
            }
            finally
            {
                stop.Cancel();
            }
            return 0;
        }
    }

    static async Task Handle(ClientWebSocket socket, string msg)
    {
        Dictionary<string, object> m;
        try { m = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(msg); } catch { return; }
        object o;
        var cmd = m.TryGetValue("cmd", out o) ? o as string : null;
        var id = m.TryGetValue("id", out o) ? o as string : null;
        var pack = m.TryGetValue("instance", out o) ? (o as string ?? "") : "";
        if (cmd == null || id == null || Array.IndexOf(Commands, cmd) < 0 || !Safe.IsMatch(id) || !Safe.IsMatch(pack)) return;
        string error = null;
        try
        {
            if (!File.Exists(exe)) throw new Exception("AppleLauncher не найден: переустановите лаунчер");
            // the launcher takes it from here: a running launcher gets the command through its single-instance hand-off
            Process.Start(new ProcessStartInfo(exe, args + "--remote=" + cmd + ":" + id + ":" + pack) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(exe) });
            Log("cmd " + cmd);
        }
        catch (Exception e)
        {
            error = e.Message;
            Log("cmd failed: " + e.Message);
        }
        var ser = new JavaScriptSerializer();
        await Send(socket, error == null ? "{\"ack\":" + ser.Serialize(id) + "}" : "{\"ack\":" + ser.Serialize(id) + ",\"error\":" + ser.Serialize(error) + "}");
    }

    static readonly SemaphoreSlim sending = new SemaphoreSlim(1, 1);
    static async Task Send(ClientWebSocket socket, string text)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        await sending.WaitAsync();
        try { await socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None); }
        finally { sending.Release(); }
    }

    /// <summary>After unlinking: no start with Windows, no key on disk.</summary>
    static void Forget()
    {
        try
        {
            using (var k = Registry.CurrentUser.OpenSubKey(RunKey, true))
                if (k != null) k.DeleteValue(RunName, false);
        }
        catch { }
        try { File.Delete(Path.Combine(dir, "remote.json")); } catch { }
    }

    static void Log(string line)
    {
        try
        {
            var file = Path.Combine(dir, "remote.log");
            if (File.Exists(file) && new FileInfo(file).Length > 64 * 1024) File.Delete(file);
            File.AppendAllText(file, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + line + Environment.NewLine);
        }
        catch { }
    }
}
