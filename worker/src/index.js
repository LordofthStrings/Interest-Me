// The middleman: given a topic, collects news, videos, memes and deep cuts.
// No comments or opinions are ever collected.
import { decode, plain, cleanSteam, bullets, wanted } from "./parse.js";

const SITE = "https://lordofthstrings.github.io";
const UA = { "User-Agent": "interest-me feed" };

const KNOWN = {
  warframe: {
    steam: 230410, wiki: ["https://wiki.warframe.com", "/w/"],
    pages: ["Wukong", "Voruna", "Mesa", "Saryn", "Rhino", "Octavia", "Nova", "Wisp", "Revenant", "Kullervo",
      "Arca Plasmor", "Kuva Bramma", "Glaive", "Condition Overload", "Arcane Enhancement", "Archon Shard",
      "Arbitrations", "Void Fissure", "The Steel Path", "Kuva Lich", "Eidolon Teralyst", "Helminth"],
  },
  destiny: {
    steam: 1085660, wiki: ["https://www.destinypedia.com", "/"],
    pages: ["Gjallarhorn", "Vex Mythoclast", "Thorn", "The Last Word", "Ace of Spades", "Outbreak Perfected",
      "Vault of Glass", "King's Fall", "Last Wish", "Cayde-6", "Eris Morn", "Toland, the Shattered",
      "Osiris", "Savathûn", "Oryx", "Rasputin", "Ahamkara", "Xûr", "Mara Sov", "The Drifter"],
  },
  marvel: {
    youtube: "UCvC4D8onUfXzvjTOM-dBfEA", wiki: ["https://marvel.fandom.com", "/wiki/"],
    pages: ["Victor von Doom (Earth-616)", "Steven Rogers (Earth-616)", "Anthony Stark (Earth-616)",
      "Thor Odinson (Earth-616)", "Peter Parker (Earth-616)", "James Howlett (Earth-616)",
      "Reed Richards (Earth-616)", "Stephen Strange (Earth-616)", "Wade Wilson (Earth-616)",
      "Max Eisenhardt (Earth-616)", "Charles Xavier (Earth-616)", "Norrin Radd (Earth-616)",
      "Benjamin Grimm (Earth-616)", "Bruce Banner (Earth-616)", "Loki Laufeyson (Earth-616)",
      "Wanda Maximoff (Earth-616)", "Vision (Earth-616)", "Scott Summers (Earth-616)"],
  },
  starwars: {
    youtube: "UCZGYJFUizSax-yElQaFDp5Q", wiki: ["https://starwars.fandom.com", "/wiki/"],
    pages: ["Darth Vader", "Anakin Skywalker", "Luke Skywalker", "Yoda", "Darth Sidious", "Boba Fett",
      "Ahsoka Tano", "Thrawn", "Maul", "Chewbacca", "Han Solo", "Obi-Wan Kenobi", "R2-D2", "Lightsaber",
      "Millennium Falcon", "Death Star", "Tatooine", "Mandalorian"],
  },
};

async function getJSON(url) {
  const r = await fetch(url, { headers: UA, cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error(url.split("?")[0] + " answered " + r.status);
  return r.json();
}

const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
const params = (o) => new URLSearchParams(o).toString();

async function news(topic, known) {
  let appid = known?.steam;
  if (!appid) {
    const d = await getJSON("https://store.steampowered.com/api/storesearch/?" + params({ term: topic, cc: "us", l: "en" }));
    appid = d.items?.find((g) => plain(g.name) === plain(topic))?.id;
  }
  if (!appid) return [];
  const d = await getJSON("https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?" +
    params({ appid, count: 15, maxlength: 0, feeds: "steam_community_announcements" }));
  return d.appnews.newsitems.map((n) => {
    const [text, image] = cleanSteam(n.contents);
    return { topic, title: n.title, text: text.slice(0, 4000), image, time: n.date };
  });
}

async function videos(topic, known) {
  if (!known?.youtube) return [];
  const r = await fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + known.youtube, { headers: UA });
  if (!r.ok) throw new Error("YouTube answered " + r.status);
  const out = [];
  for (const e of (await r.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = /<yt:videoId>([^<]+)/.exec(e[1])?.[1];
    if (!id) continue;
    out.push({
      topic, video: id, title: decode(/<title>([^<]*)/.exec(e[1])?.[1] ?? ""),
      image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      time: Math.floor(Date.parse(/<published>([^<]+)/.exec(e[1])?.[1] ?? "") / 1000) || 0,
    });
  }
  return out.slice(0, 15);
}

// Picture posts from Tumblr's official tag search. Only the picture and poster are kept.
async function memes(topic, env) {
  const d = await getJSON("https://api.tumblr.com/v2/tagged?" +
    params({ tag: topic.toLowerCase() + " memes", api_key: env.TUMBLR_KEY }));
  const out = [];
  for (const p of d.response) {
    const image = p.photos?.[0]?.original_size?.url ?? /<img[^>]+src="(https:\/\/[^"]+)"/.exec(p.body ?? "")?.[1];
    if (image) out.push({ topic, kind: "meme", title: "", by: p.blog_name, from: "Tumblr", image, time: p.timestamp });
  }
  return out;
}

// Tips and trivia bullets from the topic's fan wiki.
async function deep(topic, known) {
  let root, path, pages;
  if (known) {
    [root, path] = known.wiki;
    pages = known.pages;
  } else {
    root = `https://${plain(topic)}.fandom.com`;
    path = "/wiki/";
    const d = await getJSON(root + "/api.php?" + params({ action: "query", list: "search", srsearch: "trivia", srlimit: 50, format: "json", formatversion: 2 }));
    pages = d.query.search.map((h) => h.title);
  }
  const ask = (o) => getJSON(root + "/api.php?" + params({ action: "parse", redirects: 1, format: "json", formatversion: 2, ...o }));
  const found = await Promise.all(shuffle(pages).slice(0, 8).map(async (name) => {
    try {
      const s = await ask({ page: name, prop: "sections" });
      const sec = s.parse.sections.find((x) => wanted(x.line) && /^\d+$/.test(x.index));
      if (!sec) return [];
      const t = await ask({ page: name, prop: "text", section: sec.index });
      return shuffle(bullets(t.parse.text)).slice(0, 2).map((text) => ({
        topic, kind: "deep", title: name.replace(" (Earth-616)", ""), text,
        link: root + path + encodeURIComponent(name.replaceAll(" ", "_")), time: 0,
      }));
    } catch { return []; }
  }));
  return found.flat();
}

async function wikipedia(topic) {
  const d = await getJSON("https://en.wikipedia.org/w/api.php?" + params({
    action: "query", generator: "search", gsrsearch: topic, gsrlimit: 6, prop: "extracts|info", inprop: "url",
    exintro: 1, explaintext: 1, exlimit: 6, format: "json", formatversion: 2, origin: "*" }));
  return (d.query?.pages ?? []).filter((p) => p.extract).sort((a, b) => a.index - b.index)
    .map((p) => ({ topic, kind: "wiki", title: p.title, text: p.extract.slice(0, 600), link: p.fullurl, time: 0 }));
}

const reply = (body, status, headers) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

export default {
  async fetch(request, env) {
    const cors = { "Access-Control-Allow-Origin": SITE, Vary: "Origin" };
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" } });
    }
    const origin = request.headers.get("Origin");
    if (origin && origin !== SITE) return new Response("Not allowed", { status: 403 });

    const topic = (new URL(request.url).searchParams.get("topic") ?? "").trim();
    if (!topic || topic.length > 60 || /[\u0000-\u001f<>]/.test(topic)) {
      return reply({ error: "Give a topic of 1 to 60 characters." }, 400, cors);
    }
    const known = KNOWN[plain(topic)];
    const tasks = {
      news: news(topic, known), videos: videos(topic, known), memes: memes(topic, env),
      deep: deep(topic, known), wiki: wikipedia(topic),
    };
    const done = {};
    await Promise.all(Object.entries(tasks).map(async ([k, p]) => {
      try { done[k] = await p; } catch (err) { console.log(topic, k, String(err)); done[k] = []; }
    }));

    // Wikipedia cards stand in when no fan wiki has trivia for the topic.
    const items = [...done.news, ...done.videos, ...done.memes, ...done.deep, ...(done.deep.length ? [] : done.wiki)];
    const missing = [];
    if (!done.news.length && !done.videos.length) missing.push("news");
    if (!done.memes.length) missing.push("memes");
    if (!done.deep.length) missing.push("deep");
    return reply({ topic, items, missing }, 200,
      { ...cors, "Cache-Control": items.length ? "public, max-age=3600" : "no-store" });
  },
};
