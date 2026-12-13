"""Pulls single tips and trivia bullets from fan wikis, a different handful each run."""
import json, random, re, time, urllib.parse, urllib.request
from html.parser import HTMLParser

WIKIS = {
    "Warframe": ("https://wiki.warframe.com/api.php", "https://wiki.warframe.com/w/", [
        "Wukong", "Voruna", "Mesa", "Saryn", "Rhino", "Octavia", "Nova", "Wisp", "Revenant", "Kullervo",
        "Arca Plasmor", "Kuva Bramma", "Glaive", "Condition Overload", "Arcane Enhancement", "Archon Shard",
        "Arbitrations", "Void Fissure", "The Steel Path", "Kuva Lich", "Eidolon Teralyst", "Helminth"]),
    "Destiny": ("https://www.destinypedia.com/api.php", "https://www.destinypedia.com/", [
        "Gjallarhorn", "Vex Mythoclast", "Thorn", "The Last Word", "Ace of Spades", "Outbreak Perfected",
        "Vault of Glass", "King's Fall", "Last Wish", "Cayde-6", "Eris Morn", "Toland, the Shattered",
        "Osiris", "Savathûn", "Oryx", "Rasputin", "Ahamkara", "Xûr", "Mara Sov", "The Drifter"]),
    "Marvel": ("https://marvel.fandom.com/api.php", "https://marvel.fandom.com/wiki/", [
        "Victor von Doom (Earth-616)", "Steven Rogers (Earth-616)", "Anthony Stark (Earth-616)",
        "Thor Odinson (Earth-616)", "Peter Parker (Earth-616)", "James Howlett (Earth-616)",
        "Reed Richards (Earth-616)", "Stephen Strange (Earth-616)", "Wade Wilson (Earth-616)",
        "Max Eisenhardt (Earth-616)", "Charles Xavier (Earth-616)", "Norrin Radd (Earth-616)",
        "Benjamin Grimm (Earth-616)", "Bruce Banner (Earth-616)", "Loki Laufeyson (Earth-616)",
        "Wanda Maximoff (Earth-616)", "Vision (Earth-616)", "Scott Summers (Earth-616)"]),
}
HEADINGS = ("trivia", "tips", "tips & tricks", "tips and tricks")


class Bullets(HTMLParser):
    """Collects the text of list items that sit under a tips or trivia heading."""
    def __init__(self):
        super().__init__()
        self.on, self.level, self.head, self.items, self.depth, self.skip = False, 9, None, [], 0, 0

    def handle_starttag(self, tag, attrs):
        if tag in ("h2", "h3", "h4"):
            self.head = (int(tag[1]), [])
        elif tag == "li" and self.on:
            self.depth += 1
            if self.depth == 1:
                self.items.append("")
        elif tag in ("sup", "style", "script") or ("class", "mw-editsection") in attrs:
            self.skip += 1
            self.stack = tag

    def handle_endtag(self, tag):
        if tag in ("h2", "h3", "h4") and self.head:
            level, words = self.head
            name = "".join(words).replace("[edit]", "").strip().lower()
            if name in HEADINGS:
                self.on, self.level = True, level
            elif level <= self.level:
                self.on, self.level = False, 9
            self.head = None
        elif tag == "li" and self.depth:
            self.depth -= 1
        elif self.skip and tag == self.stack:
            self.skip -= 1

    def handle_data(self, data):
        if self.skip:
            return
        if self.head:
            self.head[1].append(data)
        elif self.on and self.depth == 1:
            self.items[-1] += data


def bullets(page_html):
    p = Bullets()
    p.feed(page_html)
    tidy = (re.sub(r"\s+", " ", t).strip() for t in p.items)
    return [t for t in tidy if 60 <= len(t) <= 500]


def deep(topic, want=12):
    api, base, pages = WIKIS[topic]
    found, errors = [], 0
    for name in random.sample(pages, len(pages)):
        query = urllib.parse.urlencode({"action": "parse", "page": name, "prop": "text",
                                        "redirects": 1, "format": "json", "formatversion": 2})
        try:
            req = urllib.request.Request(api + "?" + query, headers={"User-Agent": "interest-me feed"})
            with urllib.request.urlopen(req, timeout=30) as r:
                page = json.load(r)["parse"]["text"]
        except Exception as err:
            errors += 1
            print(topic, "skipped", name, err)
            if errors >= 4:
                break
            continue
        facts = bullets(page)
        for text in random.sample(facts, min(2, len(facts))):
            found.append({"topic": topic, "kind": "deep", "title": name.replace(" (Earth-616)", ""),
                          "text": text, "link": base + urllib.parse.quote(name.replace(" ", "_")), "time": 0})
        if len(found) >= want:
            break
        time.sleep(1)
    return found
