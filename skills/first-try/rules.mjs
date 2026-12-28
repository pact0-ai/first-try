// What a first-time visitor may do. Looking is fine. Sending, buying, joining
// and deleting are not. Every refusal is one plain sentence.

import { BlockList, isIP } from "node:net";

const ACCESS_NAME = /^(access|api|auth|code|credential|id_?token|invit|jwt|key|magic|otp|pass|secret|session|sig|token|x-amz-|x-goog-)/i;
const ACCESS_LINK = "This link looks private: it carries a key, a code or an invitation. Use the public address instead.";

/** Long and random, like a key. Words joined by dashes are not. */
function looksRandom(s) {
  return s.length >= 20 && !/[-_ .]/.test(s) && /\d/.test(s) && /[a-z]/i.test(s);
}

const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]]) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10]]) PRIVATE.addSubnet(net, bits, "ipv6");

function privateAddress(host) {
  const h = host.replace(/^\[|\]$/g, "");
  const family = isIP(h);
  return family > 0 && PRIVATE.check(h, family === 6 ? "ipv6" : "ipv4");
}

const isLocal = (host) => /^(127\.0\.0\.1|(.+\.)?localhost)\.?$/i.test(host);
const NETWORK = "That address is inside a private network.";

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
  if (!isLocal(u.hostname) && privateAddress(u.hostname)) return NETWORK;
  return undefined;
}

/** The same question for what a name points to. */
export function addressRefusal(host, addresses) {
  return !isLocal(host) && addresses.some(privateAddress) ? NETWORK : undefined;
}

/** Why the place a link ended up may not be visited. */
export function landingRefusal(link, landed) {
  if (isLocal(new URL(landed).hostname) && !isLocal(new URL(link).hostname)) return "That link leads to this computer.";
  return linkRefusal(landed);
}

/** The given site and its subdomains. On this computer, the same port too. */
export function sameSite(start, next) {
  const [from, to] = [new URL(start), new URL(next)];
  if (isLocal(from.hostname)) return from.host === to.host;
  const root = from.hostname.replace(/^www\./, "");
  const host = to.hostname;
  return host === root || host.endsWith(`.${root}`);
}

/** The folder of one visit. An address may hold characters that mean something to a shell, so only plain ones stay. */
export const folderName = (link, at) => `${new URL(link).hostname.replace(/[^\w.-]/g, "_")}-${at.toISOString().slice(0, 19).replace(/[T:]/g, "-")}`;

const FINAL =
  /\b(sign ?up|register|join|create (an |my )?(free )?account|log ?in|sign ?in|buy|pay|purchase|order now|place (my |your )?order|subscribe|donate|send|submit|post|publish|delete|remove|book|confirm|checkout|check out)\b/i;

const FINAL_ELSEWHERE =
  /(^|\s)(köp(a|er)?|beställ\w*|registrera|skicka|(jetzt )?kaufen|bestellen|anmelden|registrieren|senden|acheter|achetez|commander|s'inscrire|envoyer|envoyez|comprar|registrarse|enviar|suscribirse)(?![\p{L}])/iu;

/** A frame, or a part the page keeps sealed: nobody can tell what is inside. */
export const unreadable = (el) => ["iframe", "frame", "object", "embed"].includes(el.tag) || !!el.sealed;

/** A form that only asks you to choose, is in the build on this computer, and stays there. */
const ownChoice = (el, start) => el.choiceForm && start && isLocal(new URL(start).hostname) && [el.at, el.sendsTo].every((u) => u && sameSite(start, u));

/** `start` is where the visit began. */
export function tapRefusal(el, start) {
  if (/^(mailto|tel|sms|javascript|data|file):/i.test(el.href ?? "")) return "That link opens another app. Say what you would expect it to do instead.";
  if (el.tag === "a" && el.href && el.goes !== false) return undefined;
  if ((el.type === "submit" || el.type === "image") && el.inForm && !el.searchForm && !ownChoice(el, start)) return "That sends a form. This visit only looks, so stop here.";
  const words = `${el.name ?? ""} ${el.words ?? ""}`;
  if ((FINAL.test(words) || FINAL_ELSEWHERE.test(words)) && !el.searchForm) return "That sends, buys or joins something. This visit only looks, so stop here.";
  return undefined;
}

export function typeRefusal(el) {
  const personal = "That field asks for something personal. This visit never fills those in.";
  if (["password", "email", "tel", "file"].includes(el.type)) return personal;
  if (/^(cc-|current-|new-|one-time|tel|email|street|postal|bday)/.test(el.autocomplete ?? "")) return personal;
  if (/\b(card|cvc|cvv|iban|password|e-?mail|phone|address|social security|passport)\b/i.test(`${el.name ?? ""} ${el.words ?? ""}`)) return personal;
  return undefined;
}

const KEY = /^(Arrow(Up|Down|Left|Right)|Enter|NumpadEnter|Space|Escape|Tab|Backspace|Home|End|PageUp|PageDown|Shift|[^\p{Cc}])$/u;

/** Enter and Space press whatever has the focus, so the rule for a tap applies. */
export function keyRefusal(key, focus) {
  if (!KEY.test(key)) return "Only single keys, such as ArrowLeft, Space or a letter.";
  const enter = key === "Enter" || key === "NumpadEnter";
  if (!enter && key !== "Space" && key !== " ") return undefined;
  // A frame from another site hides what has the focus. Embedded games need Space.
  if (focus.sealed) return "This visit can't see into that part of the page, so it won't press it.";
  if (unreadable(focus)) return enter ? "Enter could send a form in that frame. This visit only looks." : undefined;
  const text = focus.tag === "textarea" || (focus.tag === "input" && !/^(submit|image|button|reset|checkbox|radio)$/.test(focus.type ?? ""));
  if (!text && !["body", "html", "canvas"].includes(focus.tag)) {
    const why = tapRefusal(focus);
    if (why) return why;
  }
  if (enter && focus.inForm && !focus.searchForm) return "Enter would send a form. This visit only looks.";
  return undefined;
}
