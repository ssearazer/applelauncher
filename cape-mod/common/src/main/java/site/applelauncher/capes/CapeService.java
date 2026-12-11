package site.applelauncher.capes;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Which players wear an AppleLauncher supporter cape. Answers at once from a cache; unknown players are asked
 * from applelauncher.site in small batches in the background, so rendering never waits for the network.
 * Only the cape name comes from the server; the textures are inside the mod.
 */
public final class CapeService {
    public static final Set<String> CAPES = Set.of("apple", "aurora", "sunset", "ocean", "gold", "night");
    private static final String API = System.getProperty("applelauncher.capes.api", "https://applelauncher.site/api/acc/capes");
    private static final long TTL = TimeUnit.MINUTES.toMillis(10);
    private static final long RETRY = TimeUnit.MINUTES.toMillis(2);
    private static final Pattern ENTRY = Pattern.compile("\"([0-9a-f]{32})\"\\s*:\\s*\"([a-z]{1,20})\"");

    private record Entry(String cape, long until) {}

    private static final Map<UUID, Entry> CACHE = new ConcurrentHashMap<>();
    private static final Set<UUID> WANTED = ConcurrentHashMap.newKeySet();
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private static final ScheduledExecutorService WORKER = Executors.newSingleThreadScheduledExecutor((r) -> {
        Thread t = new Thread(r, "AppleLauncher capes");
        t.setDaemon(true);
        return t;
    });

    static {
        WORKER.scheduleWithFixedDelay(CapeService::flush, 1, 1, TimeUnit.SECONDS);
    }

    private CapeService() {}

    /** Mod assets (the cape pictures) are loaded by Fabric API; without it a cape would show as a missing texture. */
    private static final boolean ASSETS = net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("fabric-resource-loader-v0")
        || net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("fabric-resource-loader-v1");

    /** The cape name for this player, or null; never blocks. */
    public static String capeOf(UUID id) {
        if (id == null || !ASSETS) return null;
        Entry e = CACHE.get(id);
        long now = System.currentTimeMillis();
        if (e == null || e.until < now) {
            // keep the old answer while a fresh one is on its way
            if (e == null) CACHE.put(id, new Entry(null, now + RETRY));
            WANTED.add(id);
        }
        return e == null ? null : e.cape;
    }

    private static void flush() {
        if (WANTED.isEmpty()) return;
        List<UUID> batch = new ArrayList<>();
        for (UUID id : WANTED) {
            batch.add(id);
            if (batch.size() == 50) break;
        }
        batch.forEach(WANTED::remove);
        StringBuilder q = new StringBuilder();
        for (UUID id : batch) q.append(q.isEmpty() ? "" : ",").append(id.toString().replace("-", ""));
        long now = System.currentTimeMillis();
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(API + "?u=" + q)).timeout(Duration.ofSeconds(8)).header("Accept", "application/json").GET().build();
            HttpResponse<String> r = HTTP.send(req, HttpResponse.BodyHandlers.ofString());
            if (r.statusCode() != 200) throw new IllegalStateException("HTTP " + r.statusCode());
            Map<String, String> found = new java.util.HashMap<>();
            Matcher m = ENTRY.matcher(r.body());
            while (m.find()) if (CAPES.contains(m.group(2))) found.put(m.group(1), m.group(2));
            for (UUID id : batch) CACHE.put(id, new Entry(found.get(id.toString().replace("-", "")), now + TTL));
        } catch (Exception ex) {
            // offline or the site is down: ask again a bit later, nobody gets a cape meanwhile
            for (UUID id : batch) CACHE.put(id, new Entry(null, now + RETRY));
        }
    }
}
