// Pure text helpers, kept apart from the network code so they can be tested alone.
export const IMG_HOST = "https://clan.cloudflare.steamstatic.com/images";
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(n); } catch { return all; }
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
}

export const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// Steam announcements use their own markup. Returns [plain text, first picture].
export function cleanSteam(body) {
  body = body.replaceAll("{STEAM_CLAN_IMAGE}", IMG_HOST);
  const pic = body.match(/https:\/\/[^\s\[\]"]+\.(?:png|jpe?g|gif)/);
  body = body.replace(/\[img[^\]]*\][\s\S]*?\[\/img\]|\[previewyoutube[\s\S]*?\[\/previewyoutube\]/g, "");
  body = body.replace(/\[\*\]/g, "\n• ");
  body = body.replace(/\[\/?(?:p|h\d|list|olist)[^\]]*\]|<br\s*\/?>/g, "\n");
  body = body.replace(/\[\/?[a-z*]+[^\]]*\]|<[^>]+>/g, "");
  body = decode(body).replace(/\n\s*\n+/g, "\n\n").trim();
  return [body, pic ? pic[0] : null];
}

export const wanted = (heading) =>
  /^(trivia|tips|behind the scenes)/i.test(decode(heading.replace(/<[^>]+>/g, "")).trim());

// Top-level bullet points of a wiki section's HTML, as plain sentences.
export function bullets(html) {
  html = html.replace(/<(sup|style|script)\b[\s\S]*?<\/\1>/gi, "")
             .replace(/<span class="mw-editsection[\s\S]*?<\/span>\s*<\/span>/g, "");
  let depth = 0, cur = null;
  const items = [];
  for (const t of html.split(/(<\/?(?:ul|ol|li)\b[^>]*>)/i)) {
    const m = /^<(\/?)(ul|ol|li)\b/i.exec(t);
    if (!m) { if (cur !== null && depth === 1) cur += t; continue; }
    const close = m[1] === "/", tag = m[2].toLowerCase();
    if (tag === "li") {
      if (!close && depth === 1) cur = "";
      else if (close && depth === 1 && cur !== null) { items.push(cur); cur = null; }
    } else depth += close ? -1 : 1;
  }
  return items
    .map((t) => decode(t.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim())
    .filter((t) => t.length >= 60 && t.length <= 500);
}
