use std::collections::HashMap;
use std::sync::LazyLock;

pub struct ClassificationResult {
    pub clean_title: String,
    pub universe: String,
    pub primary_vibe: String,
    pub auto_tags: Vec<String>,
}

const NOISE_TOKENS: &[&str] = &[
    "gif", "mp4", "webm", "webp", "png", "apng", "tenor", "giphy", "klipy", "media", "final",
    "copy", "download", "hd", "4k", "1080p", "720p", "v1", "v2", "the", "and", "for", "with",
    "this", "that", "from", "of", "in", "to", "my", "a", "an", "is",
];

// Exact token matches only. Short or ambiguous words live in ANIME_PHRASES instead.
const ANIME_TOKENS: &[&str] = &[
    "anime", "manga", "cartoon", "cartoons", "animated", "animation", "vtuber", "vt", "ciri",
    "goku", "vegeta", "broly", "gogeta", "frieza", "gohan", "piccolo", "dbz", "kamehameha",
    "saiyan", "hazbin", "alastor", "pochita", "denji", "makima", "csm", "oshi", "onk", "akane",
    "kurokawa", "hoshino", "arima", "kamiki", "jujutsu", "kaisen", "gojo", "sukuna", "megumi",
    "nobara", "sakamoto", "dandadan", "okarun", "ayanokoji", "kiyotaka", "tougen", "maomao",
    "nazuna", "frieren", "mha", "afo", "toga", "deku", "bakugo", "izuku", "anya", "forger",
    "loid", "pokemon", "pikachu", "ketchum", "omniverse", "vilgax", "beyblade", "boboiboy",
    "mechabot", "miraculous", "ladybug", "gudetama", "minions", "minion", "funkin", "fnf",
    "selever", "mordecai", "rigby", "spongebob", "naruto", "sasuke", "luffy", "zoro", "tanjiro",
    "nezuko", "amogus", "wuwa", "augusta", "boothill", "rumi", "huntrix", "jojo", "shinchan",
    "doraemon", "simpsons", "shrek", "garfield", "peppa", "papazola", "fireforce",
    "フリーザ", "推しの子",
];

// Multi word phrases matched against the space joined token stream.
const ANIME_PHRASES: &[&str] = &[
    "all might", "ben 10", "ash ketchum", "dragon ball", "spy x family", "spy family",
    "murder drones", "regular show", "demon hunters", "kpop demon", "chainsaw man",
    "brawl stars", "among us", "friday night funkin", "poppy playtime", "dress up darling",
    "apothecary diaries", "classroom elite", "hazbin hotel", "oshi no ko", "sakamoto days",
    "tom jerry", "aoi todo", "radio demon", "taro sakamoto", "tougen anki",
];

#[derive(Clone, Copy)]
struct VibeRule {
    id: &'static str,
    words: &'static [&'static str],
}

const VIBE_RULES: &[VibeRule] = &[
    VibeRule {
        id: "laugh",
        words: &[
            "lol", "lmao", "lmfao", "rofl", "haha", "hehe", "kek", "laugh", "laughing", "wheeze",
            "cackle", "giggle", "funny", "comedy", "meme", "hilarious", "dead", "chuckle",
            "snicker", "risitas", "pepe", "troll", "joke", "silly", "carryminati", "carry",
            "minati", "kapil", "sharma", "bassi", "ashish", "chanchalani", "auauau", "hee",
        ],
    },
    VibeRule {
        id: "hype",
        words: &[
            "hype", "pog", "poggers", "letsgo", "win", "winning", "victory", "celebrate",
            "celebration", "party", "dance", "dancing", "vibe", "vibing", "clutch", "goat", "chad",
            "gigachad", "sigma", "fire", "lit", "epic", "confetti", "cheering", "cheer", "excited",
            "boom", "flex", "aura", "peak", "cinema", "absolute", "kamehameha", "gogeta", "broly",
            "saiyan", "bruno", "mars", "magic", "michael", "jackson", "blackpink", "jump", "kpop",
            "davie504", "davie", "bmw", "rev", "badass", "diljit", "dosanjh", "badshah", "bohemia",
            "gojo",
        ],
    },
    VibeRule {
        id: "sarcasm",
        words: &[
            "sarcasm", "sarcastic", "side", "sideeye", "sus", "suspicious", "doubt", "clown",
            "bruh", "eyeroll", "really", "sure", "cap", "nocap", "facepalm", "smh", "cringe",
            "awkward", "stare", "blink", "judging", "judge", "uno", "reverse", "smug", "cope",
            "seethe", "ratio", "mid", "nervous", "sweat", "bored", "glasses", "adjusting",
            "ayanokoji", "amogus", "smirk", "mistake", "spelling", "tone", "brains",
        ],
    },
    VibeRule {
        id: "shock",
        words: &[
            "shock", "shocked", "wtf", "omg", "what", "panik", "panic", "explode", "explosion",
            "scream", "screaming", "confused", "confusion", "nani", "surprised", "surprise", "gasp",
            "jaw", "mindblown", "crazy", "insane", "chaotic", "chaos", "elmo", "disaster", "run",
            "scared", "spook", "horror", "wait", "stressed", "vomit", "kill", "bang", "gun",
            "vilgax", "frieza",
        ],
    },
    VibeRule {
        id: "sad",
        words: &[
            "sad", "cry", "crying", "tears", "rip", "pain", "oof", "depressed", "depression",
            "lonely", "broken", "heartbreak", "violin", "despair", "disappointed", "sigh", "sob",
            "sobbing", "hurt", "sorry", "defeat", "lose", "loser", "rain", "toot", "gaya", "tired",
            "exhausted",
        ],
    },
    VibeRule {
        id: "love",
        words: &[
            "love", "heart", "hearts", "hug", "hugging", "cute", "adorable", "pat", "headpat", "aww",
            "blush", "kiss", "besos", "wholesome", "happy", "smile", "cat", "kitten", "puppy", "dog",
            "cub", "bear", "penguin", "sweet", "care", "comfy", "cozy", "thank", "thanks", "ty",
            "ily", "pretty", "wink", "anya", "pochita", "beloved", "pyaar", "baby", "darling",
        ],
    },
    VibeRule {
        id: "reply",
        words: &[
            "yes", "no", "nope", "yep", "yeah", "nah", "nod", "nodding", "thumbs", "thumbsup", "ok",
            "okay", "salute", "bye", "goodbye", "hello", "hi", "hey", "wave", "waving", "agree",
            "agreed", "respect", "deal", "done", "welcome", "please", "pls", "understand", "noted",
            "true", "facts", "based", "real", "approve", "approved", "awesome", "ready", "cool",
            "chinta", "attention",
        ],
    },
];

static SYNONYMS: LazyLock<HashMap<&'static str, &'static [&'static str]>> = LazyLock::new(|| {
    let mut m: HashMap<&'static str, &'static [&'static str]> = HashMap::new();
    m.insert("stupid", &["clown", "facepalm", "bruh", "smh", "brains", "mistake"]);
    m.insert("nonsense", &["clown", "facepalm", "bruh", "sus", "confused"]);
    m.insert("dumb", &["clown", "facepalm", "bruh", "smh", "brains"]);
    m.insert("awkward", &["stare", "blink", "sweat", "nervous", "cringe"]);
    m.insert("silence", &["stare", "blink", "awkward"]);
    m.insert("funny", &["lol", "lmao", "haha", "laugh", "wheeze", "meme", "carryminati"]);
    m.insert("laugh", &["lol", "lmao", "haha", "hehe", "wheeze", "funny"]);
    m.insert("happy", &["celebrate", "dance", "party", "smile", "win"]);
    m.insert("win", &["victory", "celebrate", "pog", "letsgo", "chad", "goat", "cinema"]);
    m.insert("angry", &["rage", "mad", "explode", "fire", "scream"]);
    m.insert("mad", &["angry", "rage", "explode", "scream"]);
    m.insert("scared", &["panic", "panik", "scream", "run", "horror", "stressed"]);
    m.insert("confused", &["what", "wtf", "nani", "blink", "stare"]);
    m.insert("suspicious", &["sus", "sideeye", "doubt", "judging"]);
    m.insert("sus", &["suspicious", "sideeye", "doubt", "amogus"]);
    m.insert("sad", &["cry", "crying", "tears", "oof", "pain", "rip", "sob"]);
    m.insert("love", &["heart", "hug", "cute", "kiss", "aww", "wholesome", "besos"]);
    m.insert("thanks", &["thank", "ty", "wholesome", "salute", "respect"]);
    m.insert("bye", &["goodbye", "wave", "peace"]);
    m.insert("hi", &["hello", "hey", "wave"]);
    m.insert("agree", &["yes", "nod", "thumbs", "based", "facts", "true", "real", "approved"]);
    m.insert("no", &["nope", "nah", "uno", "reverse"]);
    m.insert("fire", &["lit", "elmo", "chaos", "explode", "hype"]);
    m.insert("anime", &["goku", "gojo", "alastor", "anya", "pochita", "sakamoto", "dandadan"]);
    m.insert("desi", &["carryminati", "kapil", "diljit", "arpit", "ashish", "bassi", "amitabh"]);
    m.insert("indian", &["carryminati", "kapil", "diljit", "arpit", "ashish", "bassi", "amitabh"]);
    m.insert("dance", &["dancing", "bruno", "michael", "kpop", "blackpink", "party"]);
    m
});

pub fn decode_percent(input: &str) -> String {
    let once = percent_decode_once(input);
    if once.contains('%') {
        percent_decode_once(&once)
    } else {
        once
    }
}

fn percent_decode_once(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((h << 4) | l);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

pub fn tokenize(input: &str) -> Vec<String> {
    let lower = decode_percent(input).to_lowercase();
    let stem = match lower.rsplit_once('.') {
        Some((s, ext)) if matches!(ext, "gif" | "mp4" | "webm" | "webp" | "png" | "apng") => s,
        _ => lower.as_str(),
    };

    let mut tokens: Vec<String> = Vec::new();
    for raw in stem.split(|c: char| !c.is_alphanumeric()) {
        if raw.is_empty() || NOISE_TOKENS.contains(&raw) {
            continue;
        }
        if raw.len() >= 3 && raw.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        if !tokens.iter().any(|t| t == raw) {
            tokens.push(raw.to_string());
        }
    }
    tokens
}

pub fn make_clean_title(filename: &str) -> String {
    let tokens = tokenize(filename);
    if tokens.is_empty() {
        let decoded = decode_percent(filename);
        return decoded
            .rsplit_once('.')
            .map(|(s, _)| s.to_string())
            .unwrap_or(decoded);
    }
    tokens
        .iter()
        .map(|t| {
            let mut c = t.chars();
            match c.next() {
                Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn has_japanese(s: &str) -> bool {
    s.chars().any(|c| {
        let u = c as u32;
        (0x3040..=0x30FF).contains(&u) || (0x4E00..=0x9FFF).contains(&u)
    })
}

pub fn detect_universe(tokens: &[String], decoded_raw: &str) -> &'static str {
    if has_japanese(decoded_raw) {
        return "anime_cartoon";
    }
    if tokens.iter().any(|t| ANIME_TOKENS.contains(&t.as_str())) {
        return "anime_cartoon";
    }
    let joined = format!(" {} ", tokens.join(" "));
    if ANIME_PHRASES
        .iter()
        .any(|p| joined.contains(&format!(" {p} ")))
    {
        return "anime_cartoon";
    }
    "live_meme"
}

pub fn classify_and_tag(filename_or_title: &str, extra_tags: &[String]) -> ClassificationResult {
    let decoded = decode_percent(filename_or_title);
    let mut tokens = tokenize(filename_or_title);
    for t in extra_tags {
        for sub in tokenize(t) {
            if !tokens.contains(&sub) {
                tokens.push(sub);
            }
        }
    }

    let universe = detect_universe(&tokens, &decoded);

    let mut best: Option<(&'static str, usize)> = None;
    for rule in VIBE_RULES {
        let mut score = 0usize;
        for (pos, token) in tokens.iter().enumerate() {
            if rule.words.contains(&token.as_str()) {
                // Earlier words in a slug usually carry the intent, so weight them a bit more.
                score += if pos < 3 { 5 } else { 4 };
            }
        }
        if score > 0 && best.map_or(true, |(_, s)| score > s) {
            best = Some((rule.id, score));
        }
    }
    let primary_vibe = best.map(|(id, _)| id).unwrap_or("general").to_string();

    let mut auto_tags = tokens;
    if primary_vibe != "general" && !auto_tags.contains(&primary_vibe) {
        auto_tags.push(primary_vibe.clone());
    }
    if universe == "anime_cartoon" && !auto_tags.iter().any(|t| t == "anime") {
        auto_tags.push("anime".to_string());
    }

    ClassificationResult {
        clean_title: make_clean_title(filename_or_title),
        universe: universe.to_string(),
        primary_vibe,
        auto_tags,
    }
}

/// A search query parsed once and reused for every library item.
pub struct PreparedQuery {
    raw: String,
    terms: Vec<(String, f32)>,
}

impl PreparedQuery {
    pub fn new(query: &str) -> Option<Self> {
        let raw = query.trim().to_lowercase();
        if raw.is_empty() {
            return None;
        }
        let tokens = tokenize(&raw);
        let mut terms: Vec<(String, f32)> = Vec::new();
        for t in &tokens {
            if !terms.iter().any(|(x, _)| x == t) {
                terms.push((t.clone(), 1.0));
            }
            if let Some(syns) = SYNONYMS.get(t.as_str()) {
                for s in *syns {
                    if !terms.iter().any(|(x, _)| x == s) {
                        terms.push((s.to_string(), 0.55));
                    }
                }
            }
        }
        if terms.is_empty() {
            terms.push((raw.clone(), 1.0));
        }
        Some(Self { raw, terms })
    }

    pub fn score(
        &self,
        title: &str,
        filename: &str,
        primary_vibe: &str,
        universe: &str,
        tags: &[String],
        is_favorite: bool,
        use_count: i64,
    ) -> f32 {
        let title_l = title.to_lowercase();
        let file_l = filename.to_lowercase();
        let mut score = 0.0_f32;

        if title_l == self.raw {
            score += 120.0;
        } else if title_l.contains(&self.raw) || file_l.contains(&self.raw) {
            score += 65.0;
        }
        if primary_vibe == self.raw {
            score += 45.0;
        }
        if (self.raw == "anime" || self.raw == "cartoon") && universe == "anime_cartoon" {
            score += 40.0;
        }

        for (term, w) in &self.terms {
            if tags.iter().any(|t| t == term) {
                score += 35.0 * w;
            } else if tags.iter().any(|t| t.starts_with(term.as_str())) {
                score += 22.0 * w;
            } else if term.len() >= 3 && tags.iter().any(|t| t.contains(term.as_str())) {
                score += 12.0 * w;
            }
            if title_l.split_whitespace().any(|x| x == term) {
                score += 28.0 * w;
            }
            if primary_vibe == term {
                score += 25.0 * w;
            }
        }

        if score == 0.0 && self.raw.len() >= 3 && is_subsequence(&self.raw, &title_l) {
            score += 8.0;
        }
        if score > 0.0 {
            if is_favorite {
                score += 6.0;
            }
            score += (use_count as f32).min(20.0) * 0.25;
        }
        score
    }
}

fn is_subsequence(needle: &str, haystack: &str) -> bool {
    let mut it = needle.chars().filter(|c| !c.is_whitespace());
    let mut cur = match it.next() {
        Some(c) => c,
        None => return true,
    };
    for h in haystack.chars() {
        if h == cur {
            match it.next() {
                Some(n) => cur = n,
                None => return true,
            }
        }
    }
    false
}
