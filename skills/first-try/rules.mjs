// What a first-time visitor may do. Looking is fine. Sending, buying, joining
// and deleting are not. Every refusal is one plain sentence.

import { BlockList, isIP } from "node:net";

const ACCESS_NAME = /^(access|api|auth|code|credential|id_?token|invit|jwt|key|magic|otp|pass|secret|session|sig|token|x-amz-|x-goog-)/i;
const ORDINARY_NAME = /^((keyword|author|passenger)s?|sign-?_?up|keyboard|accessib(le|ility)|accessor(y|ies)|codec|passenger_?(count|type)|author_?(id|name)|api-?_?version)$/i;
const ORDINARY_COUNT = /^(sessions|tokens)=\d{1,6}$/i;
/** What networks hang on a link when someone shares it or taps an ad. It counts clicks and opens nothing. */
const CLICK_NAME = /^(utm_\w+|[a-z]{0,3}clid|msclkid|gbraid|wbraid|igshi?d?|srsltid|mc_[ce]id|_hs\w+)$/i;
const ACCESS_LINK = "This link looks private: it carries a key, a code or an invitation. Use the public address instead.";
const RANDOM_LINK = "That address has a long random part, as private links do. Use the public address, or start from the front page and go on from there.";

/** Long and random, like a key. Words joined by dashes are not. */
function looksRandom(s) {
  return s.length >= 20 && !/[-_ .]/.test(s) && /\d/.test(s) && /[a-z]/i.test(s);
}

/** The parts of a path in plain letters. In an address, 日本 is written %E6%97%A5%E6%9C%AC, which looks like a key. */
const parts = (path) => path.split("/").map((part) => {
  try { return decodeURIComponent(part); } catch { return part; }
});

const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]]) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10]]) PRIVATE.addSubnet(net, bits, "ipv6");

function privateAddress(host) {
  const h = host.replace(/^\[|\]$/g, "");
  const family = isIP(h);
  return family > 0 && PRIVATE.check(h, family === 6 ? "ipv6" : "ipv4");
}

export const isLocal = (host) => /^(127\.0\.0\.1|(.+\.)?localhost)\.?$/i.test(host);
const NETWORK = "That address is inside a private network.";

/** Why this address may not be opened, or undefined. Never repeats the address. `fresh`: the site itself has just made it up. */
export function linkRefusal(address, fresh = false) {
  let u;
  try {
    u = new URL(address);
  } catch {
    return "That isn't a web address. It should start with https://";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "Only web pages can be opened. The address should start with http:// or https://";
  if (u.username || u.password) return ACCESS_LINK;
  const pairs = [...u.searchParams, ...new URLSearchParams(u.hash.slice(1))], path = parts(u.pathname);
  if (pairs.some(([k, v]) => ACCESS_NAME.test(k) && !ORDINARY_NAME.test(k) && !ORDINARY_COUNT.test(`${k}=${v}`) && v)) return ACCESS_LINK;
  if (path.some((part, i) => /^(shared_)?invit(es?|ations?)$/i.test(part) && /\d/.test(path[i + 1] ?? ""))) return ACCESS_LINK;
  if (!fresh && [...path, ...pairs.filter(([k]) => !CLICK_NAME.test(k)).map(([, v]) => v)].some(looksRandom)) return RANDOM_LINK;
  if (!isLocal(u.hostname) && privateAddress(u.hostname)) return NETWORK;
  return undefined;
}

/** The same question for what a name points to. */
export function addressRefusal(host, addresses) {
  return !isLocal(host) && addresses.some(privateAddress) ? NETWORK : undefined;
}

/** Why the place a link ended up may not be visited. A site may give every visitor a fresh address, such as a new board. */
export function landingRefusal(link, landed) {
  if (isLocal(new URL(landed).hostname) && !isLocal(new URL(link).hostname)) return "That link leads to this computer.";
  return linkRefusal(landed, sameSite(link, landed));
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

/** Whole words, in any alphabet. */
const anyOf = (list) => new RegExp(`(?<!\\p{L})(${list.join("|")})(?!\\p{L})`, "giu");
const MY = "(an? |my |your |the |this |\\d+ )?";
const ORDER = "(orders?|purchase|payment|booking|reservation|appointment|registration|subscription|membership|donation|bid|offer)";

/** What a button says when a press sends, buys, joins or deletes. */
const FINAL = anyOf([
  "sign[- ]?(me |us )?(up|in)", "log[- ]?in", "register", "enroll?", "join", "rsvp", "(un)?subscribe", "become an? \\p{L}+",
  `(create|open|set up|get|make|delete|remove|close|cancel|deactivate) ${MY}((free|new) )*(account|profile)`,
  `remove ${MY}(member|user|friend|post|comment|review|listing|project|board|team|workspace)`,
  "buy", "pay", "purchase", "checkout", "check out", "donate", "(((pre|re)-?)?order|reserve|rent|hire|bid|apply) now",
  `(place|make|complete|finish|finali[sz]e|confirm|authori[sz]e|process|request|schedule|cancel) ${MY}${ORDER}`,
  `reserve ${MY}(free )?(table|spots?|seats?|rooms?|places?|tickets?)`, "reserve (an?|my|your)",
  "book", "send", "submit", "post", "publish", "delete", "destroy( this|(?![ _-]?\\p{L}))", "confirm", "(add|leave) (a |my |your )?(comment|review|reply)",
  // Swedish, German, French and Spanish: the commonest only.
  "köp(a|er)?", "(för)?beställ(a|er)?", "betala", "boka", "förhandsboka", "reservera", "registrera", "(slutför|genomför|bekräfta) (köp|bokning|beställning)(et|en)?",
  "skapa (\\p{L}+ )?konto", "bli medlem", "anmäl (dig|mig)", "logga in", "skicka", "publicera", "prenumerera", "radera", "ta bort",
  "kaufen", "(vor)?bestellen", "(be)?zahlen", "buchen", "reservieren", "anmelden", "registrieren", "einloggen", "(kauf|bestellung|buchung|zahlung|reservierung|abo) (abschließen|aufgeben|bestätigen)",
  "(\\p{L}+ )?(konto|account) (erstellen|anlegen|löschen)", "mitglied werden", "senden", "absenden", "abschicken", "veröffentlichen", "abonnieren", "löschen",
  "acheter", "achetez", "(pré)?commander", "je (commande|réserve|paie|paye|m['’]inscris|m['’]abonne|me connecte)", "payer", "payez", "réserver", "réservez", "(s|m)['’]inscrire", "inscrivez-vous", "se connecter",
  "(créer|ouvrir) (un |mon |votre )?compte", "(passer|valider|confirmer|finaliser) (la |ma |l['’])?(commande|achat|réservation)", "envoyer", "envoyez", "publier", "s['’]abonner", "supprimer",
  "comprar?( ahora)?", "pagar?( ahora)?", "reservar?( ahora| tu \\p{L}+)?", "registr(arse|arme|ate)", "regístrate", "inscrib(irse|irme)", "inscríbete", "(crear|abrir) (una |mi |tu )?cuenta", "iniciar sesión",
  "(finalizar|confirmar|realizar|completar|hacer) (la |mi |un )?(compra|pedido|reserva|pago)", "enviar", "publicar", "suscribi(rse|rme)", "suscríbete", "eliminar",
]);

/** These count when they are all the button says, with a price or a word such as "today": "Order a cake" and "Order by price" lead to a page. */
const FINAL_ALONE = /^((are you |bist du |sind sie |är du )?(really |ganz |helt )?(sure|sicher|säker)$|((pre|re) ?)?order|reserve|comment|reply|(up|down)?vote|follow)( (for|it|this|one|yours|again|another|now|today|online|here|pickup|delivery|items?|month|kr|sek|usd|eur|gbp|dollars?|euros?|pounds?|\d+))*$/;

const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)";

/** The same words where they mean something else. They are taken out before the rest is judged. */
const HARMLESS = anyOf([
  "(without|no|skip|don['’]?t|utan|ohne|sans|sin)(?!\\p{L})((?! - | (and|och|und|et|y) )[^,;:–—&])*", "(log ?in|sign ?in|sign ?up|register|pay|book) later", "(später|plus tard|más tarde|senare) \\p{L}+",
  `check ?out:?(?= (our|the|this|these|how|what|some|more|add|mon|tue|wed|thu|fri|sat|sun|${MONTH}|\\d+([/.-]\\d| ${MONTH})))`,
  "pay(?=: (high|low))", "pay[- ](monthly|yearly|annually|weekly|as[- ]you[- ]go|range)", "(calculate|gross|net|take-home) pay", "a payer",
  "(confirm|submit)(?= (all|and close|(my |your )?(age|choices?|preferences|selections?|settings|answers?|guess|word|move)|i am)(?!\\p{L}))",
  "(?<!destroy )(next|previous|prev|older|newer|blog|read|full|view|latest|open|this|a|the|edit) post", "post(?= (details?|type|office|card|code|title|vs)(?!\\p{L}))", "(post|delete)(?= ?/)", "\\p{L}+(?= dates?(?!\\p{L}))",
  "(address|audio|(the|our|my|your|sign|read|open|view|show|create|update|save|edit|write in|(add|back|go|return) to) guest|e-?|comic|colou?r(ing)?|cook|note|photo|phone|next|open|read) ?book", "(?<!(reserve|borrow|order|rent|hire|request|destroy) )(the|a|this|my|your) book", "guest book(?= entr(y|ies)(?!\\p{L}))", "book(?= (of|club|cover|title|reviews?|details?|list|series)(?!\\p{L})| \\d+$)",
  "join(?= (a |the |this )?(game|room|lobby|match|conversation|discussion)| [\\d.,]+)", "send (to back|backwards?)", "undo \\p{L}+", "delete(?= (last )?(letter|digit|character)(?!\\p{L}))",
  "buy (or|and) (rent|sell)", "köpa? eller hyra", "kaufen oder mieten", "acheter ou louer", "comprar o alquilar",
  "(ta bort|supprimer|eliminar)(?= (\\p{L}+ ){0,2}filt)", "filter löschen",
  "(open|close|show|hide|toggle|view) ((the|my|your|this|user) )*(profile|account) (menu|panel|settings|options|switcher|details|navigation|dropdown|drawer|page|overview)", "((open|show|hide|toggle|view) ((the|my|your|this|user) )*|close ((the|this|user) )*)profile",
]);

/** Someone asks the visitor to do it: "Do you want to pay?" A visitor's own "What if I want to pay later?" is a question. */
const OFFER = /(?<!\b(i|we)(['’]d)? )\b(want|wanna|like|wish|prefer|love|care|ready|agree|sure|certain|vill (du|ni)|möchte(n|st)|willst|wollen sie|voulez|veux-tu|souhaitez|quier(es?|en)|desea)\b/iu;
const ASKS = /^(how|what|when|where|who|why|which|så|hur|vad|när|var|varför|wie|was|wann|wo|warum|comment|quand|où|pourquoi|cómo|qué|cuándo|dónde)(?!\p{L})/iu;
/** Words that only ask once more before the deed: "Really delete?" */
const AGAIN = /^((yes|ok(ay)?|sure|really|truly|permanently|definitely|just|and|again|once more|(click|tap|press|hold)( here)?|ja|wirklich|endgültig|verkligen|permanent|oui|vraiment|définitivement|sí|realmente|definitivamente)(?!\p{L})\W*(to |att |zu |de )?)+/u;
/** An invitation worded as a question: "Why not subscribe?" A yes answers that, and a button that says it does it. */
const INVITES = /^(why (not|don['’]?t (we|you))|how about|what about|what if we|shall (we|i)|varför inte|vad sägs om|ska vi|warum nicht|wie wäre es|(wollen|sollen) wir|pourquoi pas|et si (on|nous)|por qué no(?= \p{L}+[aei]r(?!\p{L}))|qué tal si)(?!\p{L})/iu;
/** What is left of a sentence without its harmless parts. The "don't" of an invitation says no to nothing. */
const plain = (said) => said.replace(INVITES, " ").replace(HARMLESS, " ");
/** A question to read about, such as "How do I pay?". Pressing it opens the answer. "Delete it?" and an offer do what they ask. */
const isQuestion = (said) => (/\?[^\p{L}]*$/u.test(said) || (ASKS.test(said) && !/[,!?–—]| - /.test(said))) && !OFFER.test(said) && !INVITES.test(said) && said.replace(AGAIN, "").search(FINAL) !== 0;

/** Every label and every sentence on it alone, from its first letter on. */
const sentences = (words) => words.toLowerCase().split(/[|\n]|(?<=[.?!])\s/).map((s) => s.slice(Math.max(0, s.search(/\p{L}/u))).trim());

/** Words that say nothing about a thing on a list. "Delete everything" and "Delete it forever" name none. */
const FILLER = anyOf(["for", "it", "this", "that", "one", "all", "them", "now", "today", "here", "online", "again", "me", "my", "your", "the", "an?", "and", "or", "with", "to", "cart", "order", "card", "account", "payment", "\\d+",
  "every(thing|one)?", "any(thing)?", "each", "both", "these", "those", "permanently", "forever", "immediately", "instantly", "right away", "automatically", "always", "selected", "items?", "entry", "entries", "data", "history", "profile",
  "allt", "alla", "den", "det", "nu", "direkt", "för", "alltid", "kontot?", "mitt", "mina?", "permanent", "alles?", "jetzt", "sofort", "endgültig", "dauerhaft", "für", "immer", "meine?n?", "d[ai]s", "die",
  "tout(es?)?", "tous", "maintenant", "définitivement", "compte", "mon", "l[ea]s?", "tod[oa]s?", "ahora", "permanentemente", "para", "siempre", "cuenta", "mi", "el", "los"]);
/** How often, for how much, and what everybody gets. On a box to tick, as in "Pay monthly", none of these is a thing either. */
const COMMON = anyOf(["o[fn]", "in", "by", "at", "per", "users?", "month(ly)?", "year(ly)?", "annually", "week(ly)?", "day", "daily", "free", "plan", "trial", "newsletters?", "updates?", "news", "e-?mails?", "eur(os?)?", "usd", "dollars?", "gbp", "pounds?", "sek", "chf", "kr(onor)?"]);

/** Besides the deed, it names a thing: "Buy milk", not "Buy it now". */
const namesThing = (said, more = "") => /\p{L}{2}/u.test(said.toLowerCase().replace(AGAIN, "").replace(FINAL, " ").replace(FILLER, " ").replace(more, " "));

/** "Publish this article" points at what is on the page. "Pay this month's rent" doesn't. */
const POINTS = /(?<!\p{L})(this|these|d(en|et|e) här|denna|detta|dessa|dies(e[mnrs]?)?|cet(te)?|ces?|est[aeo]s?)(?!\p{L})(?! (week|month|year|morning|afternoon|evening|weekend|spring|summer|autumn|fall|winter|vecka|månad|år|woche|monat|jahr|wochenende|abend|semaine|mois|année|soir|matin|semana|mes|año|tarde|noche|mañana|fin)(?!\p{L}))/iu;
/** A box to tick may be called after a thing, such as "Buy milk" on a list. Only a bare "Delete it" says what the tick does. */
const isTask = (said) => namesThing(said, COMMON) && !POINTS.test(said);

/**
 * What the visitor wrote itself comes back on the page, such as a to-do called "Buy milk". Ticking that off buys nothing. A
 * button is judged by all it says, also if the visitor was asked to write the same words first, as in "Delete my board".
 * Other words the visitor wrote don't matter here: without "sign", nobody would know what "Sign up" does.
 */
export function withoutEcho(from, typed = []) {
  // React keeps what is typed as the field's own first value, as if the page had put it there.
  const theirs = (f) => (typed.includes(f.holds) ? { ...f, holds: "" } : f), el = theirs(from.asksFor ? { ...from, asksFor: from.asksFor.map(theirs) } : from);
  const own = el.presses ? [] : typed.filter((s) => s.search(FINAL) >= 0 && namesThing(s));
  const clean = (words = "") => own.reduce((all, s) => all.replace(new RegExp(`(?<![\\p{L}\\d])${s.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}(?![\\p{L}\\d])`, "giu"), " "), words);
  return own.length ? { ...el, name: clean(el.name), words: clean(el.words) } : el;
}

/** A frame, or a part the page keeps sealed: nobody can tell what is inside. */
export const unreadable = (el) => ["iframe", "frame", "object", "embed"].includes(el.tag) || !!el.sealed;

const SENDS = "That sends a form. This visit only looks, so stop here.";
/**
 * A field for who gets it: a message to somebody is more than an entry on this computer. "To" alone can also be a place, a
 * day or a currency, so it counts beside a longer text or a button that sends. A day never does, nor a language to translate to.
 */
const GETS = /^\W*(b?cc|recipients?|invite(es)?|empfänger|mottagare|destinataires?|destinatarios?)\W*$/iu, TO = /^\W*(to|send to|an|till|à|para)\W*$/iu;
const POSTS = /(?<!\p{L})(send|skicka|(ab)?senden|(ab)?schicken|envoyer|enviar)(?!\p{L})/iu;
const getsIt = ({ asksFor, name }) => {
  const message = POSTS.test(name ?? "") || (!/translat|übersetz|översätt|tradu/i.test(name ?? "") && asksFor.some((f) => f.type === "textarea"));
  const named = (rule, among = asksFor) => among.some((f) => [f.name, ...(f.words ?? "").split("|")].some((s) => rule.test(s ?? "")));
  return named(GETS) || (message && named(TO, asksFor.filter((f) => !/^(date|time|datetime-local|month|week|range)$/.test(f.type))));
};
/** A form whose button turns to somebody, whatever its fields are called. */
const REACHES = /\b(re-?)?invite\b|\badd (a |as (a )?)?friends?\b|\bbjud in\b|\beinladen\b|\binviter\b|\binvitar\b/i;
const isChoice = (el) => /^(radio|checkbox|select-one|select-multiple)$/.test(el.type ?? "");
/** It asks for something personal, or for who gets it. */
const reaches = (el) => REACHES.test(el.name ?? "") || getsIt(el) || el.asksFor.some((f) => !isChoice(f) && typeRefusal(f));

/** On this computer: a page of the very site the visit was asked to try, which is a build that runs here. */
const atHome = (el, start) => !!start && isLocal(new URL(start).hostname) && !!el.at && sameSite(start, el.at);

/**
 * Why a form may not be sent, or undefined. On a live site none may. In a build on this computer an ordinary one may, if it
 * stays there. It may not ask for something personal, even if that is left empty, and what it does must be there to read.
 */
function formRefusal(el, start) {
  if (!start || !isLocal(new URL(start).hostname)) return SENDS;
  // React writes a script where the address stands, for a form it handles itself. That one stays on the page.
  const to = /^javascript:/i.test(el.sendsTo ?? "") ? el.at : el.sendsTo;
  if ([el.at, to].some((u) => u && !sameSite(start, u))) return "That form belongs to another site or goes to one, so this visit doesn't send it.";
  if (!el.at || !to || !el.asksFor) return SENDS;
  if (reaches(el)) return "That form asks for something personal, or for who gets it, so this visit doesn't send it.";
  return el.asksFor.length || /\p{L}/u.test(el.name ?? "") ? undefined : "That sends a form and doesn't say what it does, so this visit leaves it.";
}

/** "Submit" is what many call the button of any form. In a search it says nothing. */
const SEARCHES = /^(submit|send|skicka|absenden|senden|envoyer|enviar)( (the |my |your )?(search|query))?\W*$/;
/** Nor does it in a build on this computer, also with a word for what the form holds. A code, a link or a text is sent to somebody. */
const SAVES = new RegExp(`^(${["submit( (the |my |your |an? )?(form|message|question|answers?|guess|word|feedback|prompt|note|text|code|score|entry|idea|suggestion|request|report|ticket|link|url|name|details|data|quiz|test|poll|survey|rating|response|task|todo|item|btn|button))?", "(btn|button) submit",
  "(add|create|save|update|edit|new) ((an?|the|my|your|new) ){0,2}(blog )?(post|book)", "send( (the |my |your |an? )?(form|message|question|answers?|guess|word|feedback|prompt|note))?",
  "skicka( in| (ett )?meddelandet?| formuläret?)?", "((die |eine )?nachricht |(das )?formular )?(ab)?(senden|schicken)", "envoyer( (le |un )?(message|formulaire))?", "enviar( (el |un )?(mensaje|formulario))?"].join("|")})\\W*$`);

/** May a press on this send the form around it? */
const passes = (el, start) => !!el.inForm && !el.searchForm && !formRefusal(el, start);

/** Something to choose or to switch on, also one made by hand. */
const isToggle = (el) => isChoice(el) || /^((menuitem)?(checkbox|radio)|switch|option)$/.test(el.role ?? "");

/** In the code, such a field is called after its record: book[status], post_category. That books and posts nothing. */
const RECORD = /(?<!\p{L})(book|post)s?(?=\[(?!(now|today|again|to|on|it|this)(?!\p{L}))|[ _-]+(ids?|status|state|categor(y|ies)|shel(f|ves)|rating|stars?|titles?|types?|kind|tags?|genres?|authors?|languages?|formats?|colou?rs?|size|level|year|month|date|pages?|lists?|visibility|read)(?!\p{L}))/giu;
/** Its words, which end with that name, once as it is and once with blanks in it. */
const wordsOf = (el) => (isToggle(el) ? (el.words ?? "").replace(/\|[^|]*\|[^|]*$/, (code) => code.replace(RECORD, " ")) : (el.words ?? ""));

/** A box to tick, as on a list. A switch is a setting, and does what it says. */
const isBox = (el) => (el.role ? el.role === "checkbox" : el.type === "checkbox");

/** The button that Enter presses in the form around it. */
const first = (el) => ({ tag: "button", name: el.enters, words: el.enters, asked: el.entersAsked, searchForm: el.searchForm, asksFor: el.asksFor, at: el.at });

/**
 * The same, also for a choice. That one may send its form at once, and nobody can see whether it does. So the choice, what it
 * is called and the form's button all have to be harmless.
 */
export function maySend(el, start) {
  if (!isToggle(el)) return passes(el, start);
  const own = { ...el, tag: "option", inForm: false, name: [el.choice, el.name].filter(Boolean).join("|") };
  return passes({ ...el, name: `${own.name}|${el.enters ?? ""}` }, start) && !tapRefusal(own, start) && !(el.enters && tapRefusal(first(el), start));
}

/**
 * And for a key. In a field or on a choice, Enter presses the form's button. Elsewhere Enter and Space press what has the
 * focus. An arrow chooses something nobody has judged, and a letter is only written.
 */
export function keyMaySend(key, focus, start) {
  const enter = /^(Enter|NumpadEnter)$/.test(key), writes = isField(focus);
  if (enter && (writes || isChoice(focus))) return passes({ ...focus, name: focus.enters }, start);
  return (enter || /^(Space| )$/.test(key)) && !writes && maySend(focus, start);
}

/** A field to write in. A press only puts the visitor there. */
const isField = (el) => el.tag === "textarea" || (el.tag === "input" && !/^(submit|image|button|reset|checkbox|radio)$/.test(el.type ?? ""));

/** `start` is where the visit began. */
export function tapRefusal(el, start) {
  if (/^(?!(https?|blob|javascript):)[a-z][a-z0-9+.-]*:/i.test(el.href ?? "")) return "That link opens another app. Say what you would expect it to do instead.";
  if (el.tag === "a" && el.href && el.goes !== false) return undefined;
  if (isField(el)) return undefined;
  // In a form, a choice waits for the form's own button, unless it has an action of its own.
  if (/^(checkbox|radio)$/.test(el.type ?? "") && el.inForm && !el.acts) return undefined;
  const form = el.inForm && !el.searchForm && formRefusal(el, start);
  if (form && /^(submit|image)$/.test(el.type ?? "")) return form;
  const name = (el.name ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  // A question on the page is there to read, also over two lines. A box the browser opens asks one too, and there OK does it.
  const read = (said) => el.tag && (isQuestion(said) || (ASKS.test(name) && !INVITES.test(name) && name.endsWith("?") && name.includes(said)));
  const does = (said) => !read(said) && (el.tag ? plain(said) : said).search(FINAL) >= 0;
  const alone = (label) => FINAL_ALONE.test(label.replace(/[^\p{L}\d]+/gu, " ").trim());
  // Outside a form it is judged with the fields it stands among.
  const own = atHome(el, start) && !form && !!el.asksFor && !reaches(el);
  const judged = sentences(`${name}|${wordsOf(el)}`).filter((said) => !((el.searchForm && SEARCHES.test(said)) || (own && SAVES.test(said.replace(/[_-]+/g, " ")))));
  // Beside a yes, a question is not there to read. It says what the yes does. "How do you want to pay?" can't be answered with one.
  const agrees = sentences(el.asked ?? "").some((said) => !(ASKS.test(said) && !INVITES.test(said) && /\?\W*$/.test(said)) && plain(said).search(FINAL) >= 0);
  const ticks = isBox(el) && atHome(el, start);
  if (judged.some((said) => does(said) && !(ticks && isTask(said))) || agrees || name.split("|").some(alone)) return "Judging by its words, that sends, buys, joins or deletes something. This visit doesn't do that, so leave it.";
  return undefined;
}

/**
 * In a form, a choice waits for the form's own button. Elsewhere, or if the list has an action of its own, it may act
 * at once. Even there "Buy" or "Book" alone is a kind of thing, as in "Buy or rent".
 */
export const choiceRefusal = (list, choice, start) =>
  ((list.inForm && !list.acts) || /^\W*(buy|book|post)\W*$/i.test(choice) ? undefined : tapRefusal({ tag: "option", name: choice }, start));

/** What a field asks for when it asks for something personal. */
const PERSONAL = anyOf([
  "e?mail(?! (subject|body|text|template|draft))", "pass(word|code|phrase)(?! (length|strength))", "pin", "(one-time|verification|security) code",
  "(phone|mobile|telephone)(?! (model|name|brand|case|size))", "(whatsapp|contact|account|routing) number", "tel", "sort code", "iban",
  "(home|street|delivery|billing|shipping|postal|mailing) address", "(credit|debit|bank) card", "card ?(number|no|nr|#|details|holder|expir\\p{L}*|security|cvc|cvv)", "(number|name) on (the |your )?(front of (the |your )?)?card", "expir\\p{L}*( date)? (of|on) (the |your )?card", "cvv2?", "cvc2?", "mm ?/ ?(yy(yy)?|aa(aa)?|jj(jj)?|åå(åå)?)", "valid thru", "ssn", "social security", "passport", "(licen[sc]e|national insurance|tax|medicare) (number|id)",
  "kort(nummer|nr|innehavare)", "(namn|nummer)(et)? på (kortet|ditt kort)", "lösenord", "e-?post(adress)?", "mejl(adress)?", "mailadress", "(mobil|telefon)(nummer|nr)?", "personnummer",
  "(kredit|debit|bank|giro|ec)-?karten?\\p{L}*", "karten(nummer|nr|inhaber\\p{L}*|daten|prüf\\p{L}+|sicherheits\\p{L}+|ablauf\\p{L}*|gültig\\p{L}*)", "passwort", "kennwort", "e?mailadresse", "handynummer", "rufnummer", "carte bancaire", "numéro de carte", "(nom sur|titulaire de) la carte", "mot de passe", "courriel", "téléphone",
  "contraseña", "correo", "teléfono", "móvil", "celular",
]);
/**
 * In German and Spanish a card on a board is called the same as a bank card. It is one if the same words speak of its number
 * or its date. "Bank" or "data" has to stand right beside it: an example in the field may be about any bank.
 */
const word = (list) => `(?<!\\p{L})(${list})(?!\\p{L})`, GAP = "[^\\p{L}|]+";
const CARD = word("karten?|tarjeta"), OF = `((de|la|tu|su|mi|en|el|der|die|ihrer|deiner|meiner|auf|in|wie|como|que|aparecen?|figuran?|steht)${GAP})*`;
const NUMBER = word("nummer|n[uú]m(ero)?|ablaufdatum|gültig\\p{L}*|(sicherheits|prüf|bezahl)\\p{L}+|visa|mastercard|maestro|prepaid|venc\\p{L}+|caducidad|expir\\p{L}+|válida|seguridad|dígitos");
const MONEY = word("ablauf|zahlung|daten|kredit|bank|cr[eé]dito|d[eé]bito|bancaria|pago|datos|(vor|nach)?name,? \\(?(wie )?(er )?(auf|in)|nombre( completo| y apellidos?)?,? ?\\(?((tal )?(como|que) )?((aparecen?|figuran?|(está )?impreso) )?en");
const NO = `(${word("nr|nro|n[º°]")}${GAP}${OF}|${word("no")}${GAP}((de|la|tu|su|mi)${GAP})*)`; // "no" is also just a no
const HOLDER = word("inhaber\\p{L}*|titular|sicherheitscode|cv[cv]2?");
const BANKCARD = new RegExp(`${CARD}[^|]{0,80}${NUMBER}|${NUMBER}[^|]{0,80}${CARD}|(${MONEY}${GAP}${OF}|${NO})${CARD}|${CARD}${GAP}((de )?${MONEY}|${word("nr|nro|n[ºo°]")})|^(?=.*${CARD}).*${HOLDER}`, "isu");
const PERSONAL_ALONE = /^((your |my )?card|(ditt |mitt )?kort|(ihre |deine |meine )?karte|(tu |su |mi )?tarjeta|handy|portable)\W*$/;
/** A home, unless the field is after an address on the web or any place: "City or address". In "Street, city" the city is a part of the home. */
const HOME = anyOf(["address", "(gatu)?adress", "adresse", "anschrift", "straße", "dirección", "domicilio"]);
const WEB = anyOf(["url", "webb?", "website", "site", "sidan", "page", "ip", "mac", "wallet", "contract", "server", "domain"]);
const TOWN = "(?<!\\p{L})(city|town|place|postcode|postal code|zip( code)?|landmark|stad|ort|stadt|plz|ville|ciudad)(?!\\p{L})", OR = "(?<!\\p{L})(or|eller|oder|ou|o)(?!\\p{L})", ADDRESS = "(address|adresse?|dirección)";
const PLACE = new RegExp(`${TOWN} ${OR}|${OR} (an? |your |the )?${TOWN}|${TOWN} ?\\/ ?${ADDRESS}|${ADDRESS} ?\\/ ?${TOWN}`, "iu"), STREET = /str(eet|aße|asse)|gat(a|u)|(?<!\p{L})(rue|calle)(?!\p{L})/iu;
const LOOKUP = /^\W*(search|find|filter|sök|hitta|suche|finde|cherche|recherche|trouve|busca|encuentra)/i;

export function typeRefusal(el) {
  const personal = "That field asks for something personal. This visit never fills those in.";
  if (["password", "email", "tel", "file"].includes(el.type)) return personal;
  if (/^(cc-|current-|new-|one-time|tel|email|street|postal|bday)/.test(el.autocomplete ?? "")) return personal;
  const words = [el.name, el.words, el.holds, el.into].join(" | ");
  if (/\S@\w+\.\w/.test(words) || words.search(PERSONAL) >= 0 || BANKCARD.test(words) || sentences(words).some((said) => PERSONAL_ALONE.test(said))) return personal;
  const looksUp = el.type === "search" || LOOKUP.test(el.name ?? "") || words.search(WEB) >= 0 || (PLACE.test(words) && !STREET.test(words));
  return words.search(HOME) >= 0 && !looksUp ? personal : undefined;
}

const KEY = /^(Arrow(Up|Down|Left|Right)|Enter|NumpadEnter|Space|Escape|Tab|Backspace|Home|End|PageUp|PageDown|Shift|[^\p{Cc}])$/u;

export const oneKey = (key) => KEY.test(key);

/** Enter and Space press whatever has the focus, so the rule for a tap applies. A letter goes into a field that has it. */
export function keyRefusal(key, focus, start) {
  if (!oneKey(key)) return "Only single keys, such as ArrowLeft, Space or a letter.";
  const enter = key === "Enter" || key === "NumpadEnter";
  const text = isField(focus);
  if ((text || focus.into) && [...key].length === 1) return typeRefusal(focus);
  if (!enter && key !== "Space" && key !== " ") return undefined;
  // A frame from another site hides what has the focus. Embedded games need Space.
  if (focus.sealed) return "This visit can't see into that part of the page, so it won't press it.";
  if (unreadable(focus)) return enter ? "Enter could send a form in that frame. This visit only looks." : undefined;
  if (!text && !["body", "html", "canvas"].includes(focus.tag)) {
    const why = tapRefusal(focus, start);
    if (why) return why;
  }
  // On a link or another button, Enter only presses that, and it was judged above.
  const sending = enter && (!focus.tag || text || /^(submit|image|checkbox|radio)$/.test(focus.type ?? ""));
  const form = sending && focus.inForm && !focus.searchForm && formRefusal({ ...focus, name: focus.enters }, start);
  if (form) return form === SENDS ? "Enter would send a form. This visit only looks." : form;
  // In a field or on a choice, Enter presses the first button of its form. What is left here is a search, or a form that only closes a dialog.
  return enter && (text || /^(checkbox|radio)$/.test(focus.type ?? "")) && focus.enters ? tapRefusal(first(focus), start) : undefined;
}
