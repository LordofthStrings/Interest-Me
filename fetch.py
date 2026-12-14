"""Collects official news and videos into site/feed.json. No comments are ever pulled in."""
import html, json, os, re, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from deep import WIKIS, deep

STEAM = {"Warframe": 230410, "Destiny": 1085660}
YOUTUBE = {"Marvel": "UCvC4D8onUfXzvjTOM-dBfEA", "Star Wars": "UCZGYJFUizSax-yElQaFDp5Q"}
LIVE = "https://lordofthstrings.github.io/Interest-Me/feed.json"
IMG_HOST = "https://clan.cloudflare.steamstatic.com/images"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "interest-me feed"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def clean(body):
    """Turn Steam's markup into plain text and find the first picture."""
    body = body.replace("{STEAM_CLAN_IMAGE}", IMG_HOST)
    m = re.search(r'https://[^\s\[\]"]+\.(?:png|jpe?g|gif)', body)
    body = re.sub(r"\[img[^\]]*\].*?\[/img\]|\[previewyoutube.*?\[/previewyoutube\]", "", body, flags=re.S)
    body = re.sub(r"\[\*\]", "\n• ", body)
    body = re.sub(r"\[/?(p|h\d|list|olist)[^\]]*\]|<br\s*/?>", "\n", body)
    body = re.sub(r"\[/?[a-z*]+[^\]]*\]|<[^>]+>", "", body)
    body = re.sub(r"\n\s*\n+", "\n\n", html.unescape(body)).strip()
    return body, m.group(0) if m else None


def steam(topic, appid):
    url = ("https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/"
           f"?appid={appid}&count=15&maxlength=0&feeds=steam_community_announcements")
    for n in json.loads(get(url))["appnews"]["newsitems"]:
        text, image = clean(n["contents"])
        yield {"topic": topic, "title": n["title"], "text": text[:4000], "image": image, "time": n["date"]}


def youtube(topic, channel):
    ns = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}
    root = ET.fromstring(get(f"https://www.youtube.com/feeds/videos.xml?channel_id={channel}"))
    for e in root.findall("a:entry", ns):
        vid = e.findtext("yt:videoId", namespaces=ns)
        stamp = e.findtext("a:published", namespaces=ns)[:19]
        yield {"topic": topic, "title": e.findtext("a:title", namespaces=ns), "video": vid,
               "image": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
               "time": int(time.mktime(time.strptime(stamp, "%Y-%m-%dT%H:%M:%S")))}


def memes(topic, tag):
    """Picture posts from Tumblr's official tag search. Only the picture and poster are kept."""
    query = urllib.parse.urlencode({"tag": tag, "api_key": os.environ["TUMBLR_KEY"]})
    for post in json.loads(get("https://api.tumblr.com/v2/tagged?" + query))["response"]:
        if post.get("photos"):
            image = post["photos"][0]["original_size"]["url"]
        else:
            m = re.search(r'<img[^>]+src="(https://[^"]+)"', post.get("body", ""))
            image = m.group(1) if m else None
        if image:
            yield {"topic": topic, "kind": "meme", "title": "", "by": post["blog_name"], "from": "Tumblr",
                   "image": image, "time": post["timestamp"]}


def previous(topic):
    """The memes already on the live page, used when Tumblr fails this time."""
    try:
        return [i for i in json.loads(get(LIVE))["items"] if i.get("kind") == "meme" and i["topic"] == topic]
    except Exception:
        return []


def read_topics():
    """Topics from topics.txt, using the built-in spelling where one exists."""
    known = {t.lower(): t for t in [*STEAM, *YOUTUBE, *WIKIS]}
    with open("topics.txt") as f:
        lines = [x.strip() for x in f if x.strip() and not x.startswith("#")]
    return list({x.lower(): known.get(x.lower(), x) for x in lines}.values())


def plain(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def steam_id(topic):
    """A game on Steam with exactly this name, so added games get official news."""
    if topic in STEAM:
        return STEAM[topic]
    query = urllib.parse.urlencode({"term": topic, "cc": "us", "l": "en"})
    for game in json.loads(get("https://store.steampowered.com/api/storesearch/?" + query))["items"]:
        if plain(game["name"]) == plain(topic):
            return game["id"]


def collect(topic, kind, fetch):
    try:
        got = list(fetch())
        print(topic, kind, len(got))
        return got
    except Exception as err:
        print(f"::warning::{topic} {kind} failed: {err}")
        return previous(topic) if kind == "memes" else []


topics = read_topics()
items = []
for topic in topics:
    try:
        appid = steam_id(topic)
    except Exception as err:
        appid = None
        print(f"::warning::{topic} Steam lookup failed: {err}")
    if appid:
        items += collect(topic, "news", lambda: steam(topic, appid))
    if topic in YOUTUBE:
        items += collect(topic, "videos", lambda: youtube(topic, YOUTUBE[topic]))
    items += collect(topic, "memes", lambda: memes(topic, topic.lower() + " memes"))
    items += collect(topic, "deep", lambda: deep(topic))
if topics and not items:
    sys.exit("Nothing came through, keeping the last published feed.")
items.sort(key=lambda i: i["time"], reverse=True)
with open("site/feed.json", "w") as f:
    json.dump({"topics": topics, "items": items}, f)
