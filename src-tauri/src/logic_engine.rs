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
    "this", "that", "from", "of", "in", "to", "my", "a", "an", "is", "by", "on", "edit",
];

// Exact token matches for Anime, Manga, Cartoons, VTubers, and Animated Games.
const ANIME_TOKENS: &[&str] = &[
    "anime", "manga", "cartoon", "cartoons", "animated", "animation", "vtuber", "vt", "ciri",
    "goku", "vegeta", "broly", "gogeta", "frieza", "gohan", "piccolo", "jiren", "dbz",
    "kamehameha", "saiyan", "ssbk", "ssbe", "hazbin", "alastor", "pochita", "denji", "makima",
    "csm", "oshi", "onk", "akane", "kurokawa", "hoshino", "arima", "kamiki", "samejima",
    "jujutsu", "kaisen", "gojo", "sukuna", "megumi", "nobara", "sakamoto", "dandadan", "okarun",
    "ayanokoji", "kiyotaka", "tougen", "ichinose", "maomao", "nazuna", "nanakusa", "frieren",
    "mha", "afo", "toga", "deku", "bakugo", "izuku", "anya", "forger", "loid", "pokemon",
    "pikachu", "ketchum", "omniverse", "vilgax", "beyblade", "boboiboy", "mechabot", "miraculous",
    "ladybug", "gudetama", "minions", "minion", "funkin", "fnf", "selever", "mordecai", "rigby",
    "spongebob", "naruto", "sasuke", "luffy", "zoro", "tanjiro", "nezuko", "amogus", "wuwa",
    "augusta", "boothill", "rumi", "huntrix", "jojo", "shinchan", "doraemon", "simpsons",
    "shrek", "garfield", "peppa", "papazola", "fireforce", "touhou", "haruhi", "suzumiya",
    "cyborg", "ironmouse", "uzi", "フリーザ", "推しの子",
];

// Multi-word phrases matched against space-joined tokens.
const ANIME_PHRASES: &[&str] = &[
    "all might", "ben 10", "ash ketchum", "dragon ball", "spy x family", "spy family",
    "murder drones", "regular show", "demon hunters", "kpop demon", "chainsaw man",
    "brawl stars", "among us", "friday night funkin", "poppy playtime", "dress up darling",
    "apothecary diaries", "classroom elite", "hazbin hotel", "oshi no ko", "sakamoto days",
    "tom jerry", "aoi todo", "radio demon", "taro sakamoto", "tougen anki", "teen titans",
    "demon slayer", "call night", "chill guy",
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
            "minati", "ajey", "nagar", "kapil", "sharma", "bassi", "ashish", "chanchalani",
            "golmaal", "sanjay", "mishra", "babbulicious", "babbu", "auauau", "hee", "grrr",
        ],
    },
    VibeRule {
        id: "hype",
        words: &[
            "hype", "pog", "poggers", "letsgo", "win", "winning", "victory", "celebrate",
            "celebration", "party", "dance", "dancing", "vibe", "vibing", "clutch", "goat", "chad",
            "gigachad", "sigma", "fire", "lit", "epic", "confetti", "cheering", "cheer", "excited",
            "boom", "flex", "aura", "peak", "cinema", "absolute", "kamehameha", "gogeta", "broly",
            "saiyan", "goku", "vegeta", "jiren", "ultra", "ssbk", "ssbe", "jhakaas", "dhurandhar",
            "akshaye", "khanna", "bruno", "mars", "magic", "michael", "jackson", "blackpink",
            "jump", "kpop", "davie504", "davie", "slap", "bass", "bmw", "rev", "badass",
            "diljit", "dosanjh", "badshah", "bohemia", "gojo", "todo", "haruhi", "gangnam",
            "psy", "boboiboy", "omniverse", "beyblade", "tougen", "shiki", "tanjiro", "slayer",
        ],
    },
    VibeRule {
        id: "sarcasm",
        words: &[
            "sarcasm", "sarcastic", "side", "sideeye", "sus", "suspicious", "doubt", "clown",
            "bruh", "eyeroll", "really", "sure", "cap", "nocap", "facepalm", "smh", "cringe",
            "awkward", "stare", "blink", "judging", "judge", "uno", "reverse", "smug", "cope",
            "seethe", "ratio", "mid", "nervous", "sweat", "bored", "glasses", "adjusting",
            "ayanokoji", "kiyotaka", "amogus", "among", "smirk", "mistake", "spelling", "tone",
            "brains", "bateman", "patrick", "shady", "chill", "sakamoto", "chewing", "tuf",
            "annoying", "orange", "madisynn",
        ],
    },
    VibeRule {
        id: "shock",
        words: &[
            "shock", "shocked", "wtf", "omg", "what", "panik", "panic", "explode", "explosion",
            "scream", "screaming", "confused", "confusion", "nani", "surprised", "surprise", "gasp",
            "jaw", "mindblown", "crazy", "insane", "chaotic", "chaos", "elmo", "disaster", "run",
            "scared", "spook", "horror", "wait", "stressed", "vomit", "kill", "bang", "gun",
            "glock", "vilgax", "frieza", "alastor", "hazbin", "radio", "demon", "chainsaw",
            "murder", "drones", "uzi", "madness", "dandadan", "okarun", "sukuna", "afo",
        ],
    },
    VibeRule {
        id: "sad",
        words: &[
            "sad", "cry", "crying", "tears", "rip", "pain", "oof", "depressed", "depression",
            "lonely", "broken", "heartbreak", "violin", "despair", "disappointed", "sigh", "sob",
            "sobbing", "hurt", "sorry", "defeat", "lose", "loser", "rain", "toot", "gaya", "tired",
            "exhausted", "gudetama", "lazy", "quit", "brkar",
        ],
    },
    VibeRule {
        id: "love",
        words: &[
            "love", "heart", "hearts", "hug", "hugging", "cute", "adorable", "pat", "headpat", "aww",
            "blush", "kiss", "besos", "wholesome", "happy", "smile", "cat", "kitten", "kittens",
            "meow", "puppy", "dog", "cub", "bear", "penguin", "duck", "sweet", "care", "comfy",
            "cozy", "thank", "thanks", "ty", "ily", "pretty", "wink", "anya", "forger", "pochita",
            "beloved", "pyaar", "baby", "darling", "akane", "kurokawa", "aqua", "kana", "ciri",
            "yummy", "rumi", "nazuna", "maomao",
        ],
    },
    VibeRule {
        id: "reply",
        words: &[
            "yes", "no", "nope", "yep", "yeah", "nah", "nod", "nodding", "thumbs", "thumbsup", "ok",
            "okay", "salute", "bye", "goodbye", "hello", "hi", "hey", "hola", "wave", "waving",
            "agree", "agreed", "respect", "deal", "done", "welcome", "please", "pls", "understand",
            "noted", "true", "facts", "based", "real", "approve", "approved", "awesome", "ready",
            "cool", "chinta", "karo", "attention", "samajgaya", "theek", "hai", "morning", "good",
            "focused", "stay", "miyagi", "might", "marshmello", "roord", "davie", "tea", "hat",
        ],
    },
    VibeRule {
        id: "me_irl",
        words: &[
            "irl", "meirl", "pov", "sleep", "sleeping", "bed", "nap", "wake", "waking", "coffee",
            "chai", "eat", "eating", "cooking", "food", "hungry", "gaming", "gamer", "game",
            "coding", "programming", "typing", "laptop", "computer", "work", "working", "office",
            "study", "studying", "exam", "homework", "driving", "car", "walking", "running", "gym",
            "workout", "shower", "phone", "scrolling", "doomscrolling", "waiting", "chilling",
            "relax", "listening", "music", "headphones", "busy", "overtime", "zoning", "daydream",
        ],
    },
];

static SYNONYMS: LazyLock<HashMap<&'static str, &'static [&'static str]>> = LazyLock::new(|| {
    let mut m: HashMap<&'static str, &'static [&'static str]> = HashMap::new();
    m.insert("stupid", &["clown", "facepalm", "bruh", "smh", "brains", "mistake", "sarcasm"]);
    m.insert("nonsense", &["clown", "facepalm", "bruh", "sus", "confused", "sarcasm"]);
    m.insert("dumb", &["clown", "facepalm", "bruh", "smh", "brains"]);
    m.insert("awkward", &["stare", "blink", "sweat", "nervous", "cringe", "sarcasm"]);
    m.insert("silence", &["stare", "blink", "awkward"]);
    m.insert("funny", &["lol", "lmao", "haha", "laugh", "wheeze", "meme", "carryminati", "golmaal"]);
    m.insert("laugh", &["lol", "lmao", "haha", "hehe", "wheeze", "funny"]);
    m.insert("happy", &["celebrate", "dance", "party", "smile", "win", "hype"]);
    m.insert("win", &["victory", "celebrate", "pog", "letsgo", "chad", "goat", "cinema", "jhakaas"]);
    m.insert("angry", &["rage", "mad", "explode", "fire", "scream", "shock"]);
    m.insert("mad", &["angry", "rage", "explode", "scream"]);
    m.insert("scared", &["panic", "panik", "scream", "run", "horror", "stressed"]);
    m.insert("confused", &["what", "wtf", "nani", "blink", "stare"]);
    m.insert("suspicious", &["sus", "sideeye", "doubt", "judging", "sarcasm"]);
    m.insert("sus", &["suspicious", "sideeye", "doubt", "amogus"]);
    m.insert("sad", &["cry", "crying", "tears", "oof", "pain", "rip", "sob", "gudetama"]);
    m.insert("love", &["heart", "hug", "cute", "kiss", "aww", "wholesome", "besos", "kitten"]);
    m.insert("thanks", &["thank", "ty", "wholesome", "salute", "respect"]);
    m.insert("bye", &["goodbye", "wave", "peace", "quit"]);
    m.insert("hi", &["hello", "hey", "hola", "wave", "welcome", "morning"]);
    m.insert("agree", &["yes", "nod", "thumbs", "based", "facts", "true", "real", "approved", "theek"]);
    m.insert("no", &["nope", "nah", "uno", "reverse"]);
    m.insert("fire", &["lit", "elmo", "chaos", "explode", "hype"]);
    m.insert("anime", &["goku", "gojo", "alastor", "anya", "pochita", "sakamoto", "dandadan", "oshi"]);
    m.insert("desi", &["carryminati", "kapil", "diljit", "arpit", "ashish", "bassi", "amitabh", "golmaal", "jhakaas"]);
    m.insert("indian", &["carryminati", "kapil", "diljit", "arpit", "ashish", "bassi", "amitabh", "golmaal", "jhakaas"]);
    m.insert("dance", &["dancing", "bruno", "michael", "kpop", "blackpink", "party", "gangnam"]);
    m.insert("irl", &["me_irl", "meirl", "pov", "coding", "gaming", "sleeping", "working", "coffee", "studying"]);
    m.insert("meirl", &["me_irl", "irl", "pov", "busy", "tired", "mood", "gaming", "coding"]);
    m.insert("coding", &["me_irl", "typing", "laptop", "computer", "work", "programming"]);
    m.insert("gaming", &["me_irl", "gamer", "game", "laptop", "computer"]);
    m.insert("sleeping", &["me_irl", "sleep", "bed", "nap", "tired"]);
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
        Some((s, "gif" | "mp4" | "webm" | "webp" | "png" | "apng")) => s,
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
        let stem = decoded
            .rsplit_once('.')
            .map(|(s, _)| s)
            .unwrap_or(decoded.as_str())
            .trim();
        // Give pure numeric or generic files a clean readable title
        if stem.chars().all(|c| c.is_ascii_digit()) {
            return format!("Clip {stem}");
        }
        if stem.eq_ignore_ascii_case("tenor") {
            return "Saved Reaction".to_string();
        }
        return stem.to_string();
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
                score += if pos < 3 { 5 } else { 4 };
            }
        }
        if score > 0 && best.is_none_or(|(_, s)| score > s) {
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

/// Target fields evaluated against a prepared query.
pub struct ScoreTarget<'a> {
    pub title: &'a str,
    pub filename: &'a str,
    pub primary_vibe: &'a str,
    pub universe: &'a str,
    pub tags: &'a [String],
    pub is_favorite: bool,
    pub use_count: i64,
}

/// A search query parsed once and reused across every item, with typo tolerance.
pub struct PreparedQuery {
    pub raw: String,
    pub tokens: Vec<String>,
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
        Some(Self { raw, tokens, terms })
    }

    pub fn score(&self, target: &ScoreTarget<'_>) -> f32 {
        let title_l = target.title.to_lowercase();
        let file_l = target.filename.to_lowercase();
        let primary_vibe = target.primary_vibe;
        let universe = target.universe;
        let tags = target.tags;
        let is_favorite = target.is_favorite;
        let use_count = target.use_count;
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

        // Typo tolerance: bounded Levenshtein edit distance against tags & title words
        if score == 0.0 {
            for qt in &self.tokens {
                if qt.len() < 4 {
                    continue;
                }
                let max_ed = if qt.len() >= 6 { 2 } else { 1 };
                for tag in tags {
                    if tag.len() >= 3 && levenshtein_within(qt, tag, max_ed) {
                        score += 18.0;
                        break;
                    }
                }
                for w in title_l.split_whitespace() {
                    if w.len() >= 3 && levenshtein_within(qt, w, max_ed) {
                        score += 16.0;
                        break;
                    }
                }
            }
        }

        if score == 0.0 && self.raw.len() >= 4 && is_subsequence(&self.raw, &title_l) {
            score += 6.0;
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

/// Suggests a close correction when a user types a misspelled query.
pub fn suggest_correction(query: &str, vocabulary: &[String]) -> Option<String> {
    let q = query.trim().to_lowercase();
    if q.len() < 3 {
        return None;
    }
    let max_ed = if q.len() >= 6 { 2 } else { 1 };
    let mut best: Option<(usize, String)> = None;

    let mut candidates: Vec<&str> = Vec::new();
    for rule in VIBE_RULES {
        candidates.push(rule.id);
        candidates.extend_from_slice(rule.words);
    }
    for k in SYNONYMS.keys() {
        candidates.push(k);
    }
    for v in vocabulary {
        candidates.push(v.as_str());
    }

    for cand in candidates {
        if cand == q || cand.len() < 3 {
            continue;
        }
        if let Some(d) = edit_distance_bounded(&q, cand, max_ed) {
            if d > 0 && best.as_ref().is_none_or(|(bd, _)| d < *bd) {
                best = Some((d, cand.to_string()));
            }
        }
    }
    best.map(|(_, w)| w)
}

fn levenshtein_within(a: &str, b: &str, max_dist: usize) -> bool {
    edit_distance_bounded(a, b, max_dist).is_some()
}

fn edit_distance_bounded(a: &str, b: &str, max_dist: usize) -> Option<usize> {
    let ac: Vec<char> = a.chars().collect();
    let bc: Vec<char> = b.chars().collect();
    if ac.len().abs_diff(bc.len()) > max_dist {
        return None;
    }
    let mut prev: Vec<usize> = (0..=bc.len()).collect();
    let mut curr = vec![0usize; bc.len() + 1];
    for (i, &ca) in ac.iter().enumerate() {
        curr[0] = i + 1;
        let mut row_min = curr[0];
        for (j, &cb) in bc.iter().enumerate() {
            let cost = usize::from(ca != cb);
            curr[j + 1] = (prev[j + 1] + 1).min(curr[j] + 1).min(prev[j] + cost);
            row_min = row_min.min(curr[j + 1]);
        }
        if row_min > max_dist {
            return None;
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    let dist = prev[bc.len()];
    (dist <= max_dist).then_some(dist)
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn non_anime_stays_live_meme() {
        assert_eq!(classify_and_tag("24k-magic-bruno-mars.webm", &[]).universe, "live_meme");
        assert_eq!(classify_and_tag("ashish-chanchalani.mp4", &[]).universe, "live_meme");
        assert_eq!(classify_and_tag("carry-minati-ajey-nagar.webm", &[]).universe, "live_meme");
        assert_eq!(classify_and_tag("late-night-coding-coffee.gif", &[]).primary_vibe, "me_irl");
    }

    #[test]
    fn anime_cartoon_combines_properly() {
        assert_eq!(classify_and_tag("alastor-hazbin-hotel.webm", &[]).universe, "anime_cartoon");
        assert_eq!(classify_and_tag("ben-10-omniverse.webm", &[]).universe, "anime_cartoon");
        assert_eq!(classify_and_tag("%E3%83%95%E3%83%AA%E3%83%BC%E3%82%B6.mp4", &[]).universe, "anime_cartoon");
    }

    #[test]
    fn typo_tolerance_and_suggestion_work() {
        let pq = PreparedQuery::new("gokku").unwrap();
        let tags = vec!["goku".to_string()];
        let s = pq.score(&ScoreTarget {
            title: "Goku Ultra",
            filename: "goku-ultra.webm",
            primary_vibe: "hype",
            universe: "anime_cartoon",
            tags: &tags,
            is_favorite: false,
            use_count: 0,
        });
        assert!(s > 0.0);
        assert_eq!(suggest_correction("gokku", &["goku".into()]), Some("goku".into()));
    }
}
