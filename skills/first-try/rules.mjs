// What a first-time visitor may do. Looking is fine. Sending, buying, joining
// and deleting are not. Every refusal is one plain sentence.

const ACCESS_NAME = /^(access|api|auth|code|credential|id_?token|invit|jwt|key|magic|otp|pass|secret|session|sig|token|x-amz-|x-goog-)/i;
const ACCESS_LINK = "This link looks private: it carries a key, a code or an invitation. Use the public address instead.";

/** Long and random, like a key. Words joined by dashes are not. */
function looksRandom(s) {
  return s.length >= 20 && !/[-_ .]/.test(s) && /\d/.test(s) && /[a-z]/i.test(s);
}

function privateAddress(host) {
  const h = host.replace(/^\[|\]$/g, "");
  if (/^(10|127)\.|^192\.168\.|^169\.254\.|^0\.|^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return /^(f[cd][0-9a-f]{2}|fe80):/i.test(h) || h === "::1" || h === "::";
}

/** Why this address may not be opened, or undefined. Never repeats the address. */
export function linkRefusal(address) {
  let u;
  try {
    u = new URL(address);
  } catch {
    return "That isn't a web address. It should start with https://";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "Only web pages can be opened.";
  if (u.username || u.password) return ACCESS_LINK;
  const pairs = [...u.searchParams, ...new URLSearchParams(u.hash.slice(1))];
  if (pairs.some(([k, v]) => (ACCESS_NAME.test(k) && v) || looksRandom(v))) return ACCESS_LINK;
  if (u.pathname.split("/").some(looksRandom)) return ACCESS_LINK;
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (!local && privateAddress(u.hostname)) return "That address is inside a private network.";
  return undefined;
}

/** The given site and its subdomains. */
export function sameSite(start, next) {
  const root = new URL(start).hostname.replace(/^www\./, "");
  const host = new URL(next).hostname;
  return host === root || host.endsWith(`.${root}`);
}

const FINAL =
  /\b(sign ?up|register|join|create (an |my )?(free )?account|log ?in|sign ?in|buy|pay|purchase|order now|place (my |your )?order|subscribe|donate|send|submit|post|publish|delete|remove|book|confirm|checkout|check out)\b/i;

export function tapRefusal(el) {
  if (/^(mailto|tel|sms|javascript|data|file):/i.test(el.href ?? "")) return "That link opens another app. Say what you would expect it to do instead.";
  if (el.tag === "a" && el.href) return undefined;
  if (el.type === "submit" && el.inForm && !el.searchForm) return "That sends a form. This visit only looks, so stop here.";
  if (FINAL.test(el.name ?? "") && !el.searchForm) return "That sends, buys or joins something. This visit only looks, so stop here.";
  return undefined;
}

export function typeRefusal(el) {
  const personal = "That field asks for something personal. This visit never fills those in.";
  if (["password", "email", "tel", "file"].includes(el.type)) return personal;
  if (/^(cc-|current-|new-|one-time|tel|email|street|postal|bday)/.test(el.autocomplete ?? "")) return personal;
  if (/\b(card|cvc|cvv|iban|password|e-?mail|phone|address|social security|passport)\b/i.test(el.name ?? "")) return personal;
  return undefined;
}

export function keyRefusal(key, focus) {
  if (/\+/.test(key)) return "Only single keys, not shortcuts.";
  if (key === "Enter" && focus.inForm && !focus.searchForm) return "Enter would send a form. This visit only looks.";
  return undefined;
}
