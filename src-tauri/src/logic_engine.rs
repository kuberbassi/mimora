use std::collections::HashMap;
use std::sync::LazyLock;

pub struct ClassificationResult {
    pub clean_title: String,
    pub universe: String,
    pub primary_vibe: String,
    pub auto_tags: Vec<String>,
}

const NOISE_TOKENS: &[&str] = &[
    "gif", "mp4", "webm", "webp", "png", "apng", "jpg", "jpeg", "tenor", "giphy", "klipy",
    "media", "final", "copy", "download", "export", "exported", "rendered", "trimmed", "img",
    "pxl", "screen", "recording", "capcut", "noaudio", "hd", "4k", "2160p", "1080p", "720p",
    "480p", "360p", "60fps", "30fps", "120fps", "24fps", "v1", "v2", "the", "and", "for",
    "with", "this", "that", "from", "of", "in", "to", "my", "a", "an", "is", "by", "on", "edit",
];

// Exact token matches for Anime, Manga, Cartoons, VTubers, and Animated Games.
const ANIME_TOKENS: &[&str] = &[
    "anime", "manga", "cartoon", "cartoons", "animated", "animation", "vtuber", "vt", "ciri",
    "goku", "vegeta", "broly", "gogeta", "frieza", "gohan", "piccolo", "jiren", "dbz",
    "kamehameha", "saiyan", "ssbk", "ssbe", "ssb", "beerus", "hazbin", "alastor", "pochita",
    "denji", "makima", "reze", "csm", "oshi", "onk", "akane", "kurokawa", "hoshino", "arima",
    "kamiki", "samejima", "jujutsu", "kaisen", "gojo", "sukuna", "megumi", "nobara", "yuji",
    "choso", "sakamoto", "dandadan", "okarun", "momo", "ayase", "ayanokoji", "kiyotaka",
    "tougen", "ichinose", "maomao", "jinshi", "nazuna", "nanakusa", "frieren", "fern", "mha",
    "afo", "toga", "deku", "bakugo", "izuku", "anya", "forger", "loid", "pokemon", "pikachu",
    "ketchum", "charizard", "dragonite", "tandemaus", "snorlax", "omniverse", "vilgax",
    "beyblade", "boboiboy", "mechabot", "miraculous", "ladybug", "gudetama", "minions",
    "minion", "funkin", "fnf", "selever", "whitty", "sarvente", "tankman", "mordecai", "rigby",
    "spongebob", "patrick", "naruto", "sasuke", "madara", "orochimaru", "luffy", "zoro",
    "tanjiro", "nezuko", "zenitsu", "amogus", "wuwa", "augusta", "boothill", "rumi", "huntrix",
    "jojo", "jotaro", "dio", "giorno", "bucciarati", "pucci", "shinchan", "doraemon",
    "simpsons", "shrek", "garfield", "peppa", "papazola", "fireforce", "touhou", "haruhi",
    "suzumiya", "cyborg", "ironmouse", "uzi", "umaru", "himouto", "konata", "bocchi", "nijika",
    "hitori", "hiroi", "ryo", "neferpitou", "hisoka", "leorio", "killua", "chrollo", "kurapika",
    "hxh", "cheng", "xiaoshi", "guang", "edward", "alphonse", "elric", "fmab", "winry",
    "bendy", "cuphead", "mugman", "sans", "frisk", "undertale", "hololive", "gigi", "murin",
    "pekora", "ado", "overlord", "ainz", "albedo", "demiurge", "gachiakuta", "riyo", "diablo",
    "rimuru", "shuna", "tensura", "slime", "taiga", "toradora", "sakuta", "marin", "kitagawa",
    "renge", "miyauchi", "iruma", "suzuki", "mikey", "lelouch", "ryuk", "subaru", "felix",
    "rem", "ram", "kanna", "chibi", "neko", "catgirl", "garnet", "gumball", "darwin", "johnny",
    "dukey", "thorfinn", "vinland", "guts", "berserk", "nagi", "isagi", "klein", "moretti",
    "scott", "pilgrim", "kirito", "rikka", "chuunibyou", "kaguya", "shinji", "evangelion",
    "miku", "hatsune", "chino", "gochiusa", "sagiri", "botan", "kagerou", "bandori", "mob",
    "shigeo", "asta", "nero", "yami", "liebe", "puppycat", "chillet", "palworld", "cerberus",
    "helltaker", "mcqueen", "mater", "tmnt", "michelangelo", "leonardo", "raphael", "elsa",
    "hades", "hercules", "dante", "arlecchino", "nadeshiko", "mahiru", "kotaro", "zenigata",
    "lupin", "elizabeth", "gintama", "invincible", "david", "martinez", "edgerunners",
    "cyberpunk", "rebecca", "kda", "akali", "フリーザ", "推しの子",
];

// Multi-word phrases matched against space-joined tokens.
const ANIME_PHRASES: &[&str] = &[
    "all might", "ben 10", "ash ketchum", "dragon ball", "spy x family", "spy family",
    "murder drones", "regular show", "demon hunters", "kpop demon", "chainsaw man",
    "brawl stars", "among us", "friday night funkin", "poppy playtime", "dress up darling",
    "apothecary diaries", "classroom elite", "hazbin hotel", "oshi no ko", "sakamoto days",
    "tom jerry", "aoi todo", "radio demon", "taro sakamoto", "tougen anki", "teen titans",
    "demon slayer", "call night", "chill guy", "bocchi rock", "lucky star", "link click",
    "hunter x hunter", "tokyo revengers", "code geass", "death note", "re zero",
    "non non biyori", "steven universe", "lord mysteries", "girls last tour", "total drama",
    "sword art online", "bunny girl", "dragon maid", "blue lock", "yuru yuri", "yuru camp",
    "vinland saga", "black clover", "yu yu hakusho", "devil may cry",
];

#[derive(Clone, Copy)]
struct VibeRule {
    id: &'static str,
    primary_words: &'static [&'static str],
    words: &'static [&'static str],
}

const VIBE_RULES: &[VibeRule] = &[
    VibeRule {
        id: "tired",
        primary_words: &[
            "tired", "exhausted", "sleep", "sleeping", "sleepy", "nap", "napping", "yawn",
            "yawning", "bored", "lazy", "deflated", "eyebags", "burnout", "drowsy", "slobber",
            "slump", "drained", "weary", "collapsed", "fatigue", "dozing", "snooze", "slumber",
        ],
        words: &[
            "bed", "snorlax", "gudetama", "blanket", "futon", "pillow", "passed", "overtime",
            "zoning", "waking",
        ],
    },
    VibeRule {
        id: "relax",
        primary_words: &[
            "relax", "relaxing", "relaxed", "chill", "chilling", "chillin", "chillguy", "calm",
            "calmly", "peaceful", "serene", "cozy", "comfy", "coziness", "lofi", "meditate",
            "meditating", "meditation", "hammock", "resting", "unwinding", "daydreaming",
            "sunbathing",
        ],
        words: &[
            "tea", "afternoontea", "sip", "sips", "sipping", "sofa", "couch", "camp", "camping",
            "breeze", "sunlight", "sunset", "warmth", "yuru",
        ],
    },
    VibeRule {
        id: "rage",
        primary_words: &[
            "rage", "angry", "mad", "furious", "fury", "pissed", "fuming", "yell", "yelling",
            "tantrum", "baka", "gritting", "annoyed", "seething", "wrath", "smack", "slam",
            "punch", "punching", "berserk", "raging", "agitated", "triggered", "revenge",
            "glaring", "shouting", "hate", "violent", "violence", "bonk", "puffed",
        ],
        words: &["destroy", "bite", "biting", "snap"],
    },
    VibeRule {
        id: "dead",
        primary_words: &[
            "dead", "ded", "pikaded", "died", "dying", "death", "skull", "skulls", "skeleton",
            "skeletons", "coffin", "grave", "graveyard", "rip", "wasted", "fatality", "deceased",
            "corpse", "funeral", "tomb", "tombstone", "afterlife", "decaying", "marr",
        ],
        words: &["die", "doom", "reaper", "boned", "astronomia"],
    },
    VibeRule {
        id: "sad",
        primary_words: &[
            "sad", "cry", "crying", "tears", "rip", "pain", "oof", "depressed", "depression",
            "lonely", "broken", "heartbreak", "despair", "disappointed", "sigh", "sob",
            "sobbing", "hurt", "sorry", "defeat", "worried", "frown", "traumatized", "teary",
            "grief", "miserable", "hopeless",
        ],
        words: &["violin", "lose", "loser", "rain", "quit", "comforting", "alone", "brkar"],
    },
    VibeRule {
        id: "laugh",
        primary_words: &[
            "lol", "lmao", "lmfao", "rofl", "haha", "hehe", "kek", "laugh", "laughing", "wheeze",
            "cackle", "giggle", "comedy", "hilarious", "chuckle", "snicker", "risitas", "pepe",
            "joke", "derp", "tehehehe", "xd", "humorous",
        ],
        words: &[
            "carryminati", "carry", "minati", "ajey", "nagar", "kapil", "sharma", "bassi",
            "ashish", "chanchalani", "golmaal", "sanjay", "mishra", "babbulicious", "babbu",
            "auauau", "jethalal", "paresh", "rawal", "salman", "akshay", "arshad",
        ],
    },
    VibeRule {
        id: "shock",
        primary_words: &[
            "shock", "shocked", "wtf", "omg", "panik", "panic", "explode", "scream", "screaming",
            "confused", "confusion", "nani", "surprised", "surprise", "gasp", "gasping", "jaw",
            "mindblown", "crazy", "insane", "chaotic", "chaos", "scared", "spook", "horror",
            "creepy", "stressed", "vomit", "shook", "stunned", "speechless", "terrified",
        ],
        words: &[
            "what", "elmo", "disaster", "glitch", "ghost", "jumpscare", "glock", "vilgax",
            "frieza", "alastor", "sukuna", "afo", "dandadan", "okarun", "madness",
        ],
    },
    VibeRule {
        id: "serious",
        primary_words: &[
            "serious", "stare", "staring", "glare", "gaze", "intense", "focused", "cold",
            "brooding", "menacing", "dramatic", "solemn", "determined", "deadpan", "stoic",
            "pondering", "sigma", "seriousness",
        ],
        words: &[
            "silhouette", "shadow", "thinking", "monochrome", "smoking", "chrollo", "madara",
            "lelouch", "ayanokoji", "kiyotaka", "jotaro", "dio", "bucciarati", "pucci",
            "thorfinn", "guts", "kurapika", "batman", "homelander", "shelby", "villain",
            "assassin", "evil", "dark", "glasses", "adjusting",
        ],
    },
    VibeRule {
        id: "sarcasm",
        primary_words: &[
            "sarcasm", "sarcastic", "sideeye", "sus", "suspicious", "doubt", "clown", "bruh",
            "eyeroll", "cap", "nocap", "facepalm", "smh", "cringe", "awkward", "judging", "judge",
            "smug", "cope", "seethe", "ratio", "pout", "pouting", "wink", "unimpressed",
            "disgusted", "smirk",
        ],
        words: &[
            "side", "really", "sure", "blink", "uno", "reverse", "mid", "nervous", "sweat",
            "sweating", "mistake", "spelling", "tone", "brains", "bateman", "shady", "annoying",
            "orange", "madisynn", "jealous", "hmm",
        ],
    },
    VibeRule {
        id: "love",
        primary_words: &[
            "love", "heart", "hearts", "hug", "hugging", "adorable", "pat", "headpat", "aww",
            "blush", "blushing", "kiss", "besos", "wholesome", "ily", "beloved", "pyaar",
            "darling", "kawaii", "petting",
        ],
        words: &[
            "cute", "kitten", "kittens", "meow", "puppy", "cub", "sweet", "care",
            "thank", "thanks", "ty", "pretty", "anya", "forger", "pochita", "yummy",
            "bubu", "dudu", "plush", "plushie", "smile", "smiling",
        ],
    },
    VibeRule {
        id: "reply",
        primary_words: &[
            "yes", "no", "nope", "yep", "yeah", "nah", "nod", "nodding", "thumbs", "thumbsup",
            "ok", "okay", "salute", "bye", "goodbye", "hello", "hi", "hey", "hola", "wave",
            "waving", "agree", "agreed", "respect", "goodnight", "shrug", "gg", "gn", "morning",
        ],
        words: &[
            "deal", "done", "welcome", "please", "pls", "understand", "noted", "true", "facts",
            "based", "real", "approve", "approved", "awesome", "ready", "cool", "chinta", "karo",
            "attention", "samajgaya", "theek", "hai", "good", "marshmello", "hat", "roord",
        ],
    },
    VibeRule {
        id: "fun",
        primary_words: &[
            "fun", "funny", "silly", "goofy", "playful", "party", "dance", "dancing", "vibe",
            "vibing", "celebrate", "celebration", "confetti", "groovy", "bouncy", "happy",
            "cheer", "cheering", "troll", "prank", "karaoke", "wiggle", "cursed",
        ],
        words: &[
            "meme", "memes", "mario", "kart", "fortnite", "pickle", "bongo", "knuckles", "sing",
            "singing", "music", "band", "drums", "guitar", "concert", "kpop", "kda", "haruhi",
            "gangnam", "psy", "cat", "dog", "duck", "penguin", "monkey", "alien", "cuphead",
            "mugman", "bendy", "fnf", "nyanpasu", "ankha", "dj", "piano", "bass", "synthwave",
            "bruno", "mars", "michael", "jackson", "blackpink", "festival", "spin", "spinning",
            "jump", "jumping", "chibi",
        ],
    },
    VibeRule {
        id: "hype",
        primary_words: &[
            "hype", "pog", "poggers", "letsgo", "win", "winning", "victory", "clutch", "goat",
            "chad", "gigachad", "epic", "excited", "boom", "flex", "aura", "peak", "cinema",
            "absolute", "badass",
        ],
        words: &[
            "fire", "lit", "kamehameha", "gogeta", "broly", "saiyan", "goku", "vegeta", "jiren",
            "ultra", "ssbk", "ssbe", "ssb", "jhakaas", "dhurandhar", "magic", "davie504",
            "davie", "slap", "bmw", "nissan", "silvia", "drift", "drifting", "rev", "diljit",
            "dosanjh", "badshah", "bohemia", "gojo", "todo", "boboiboy", "omniverse", "beyblade",
            "tougen", "tanjiro", "slayer", "jinwoo", "solo", "leveling", "lightning", "thunder",
            "explosion", "slash", "sword", "blast", "orb", "energy", "power", "super", "race",
            "racing", "formula", "mcqueen", "fokin", "saitama", "combat", "battle", "tekken",
            "kaioken", "alchemy", "transmute", "fight", "fighting", "action", "motorcycle",
        ],
    },
    VibeRule {
        id: "me_irl",
        primary_words: &[
            "irl", "meirl", "pov", "coding", "programming", "typing", "homework", "studying",
            "doomscrolling", "daydream",
        ],
        words: &[
            "wake", "coffee", "chai", "eat", "eating", "cooking", "food", "hungry", "gaming",
            "gamer", "game", "keyboard", "laptop", "computer", "work", "working", "office",
            "study", "driving", "walking", "gym", "workout", "shower", "phone", "scrolling",
            "waiting", "listening", "headphones", "busy", "pizza", "apple",
            "snacks", "nachos", "snack", "desk", "exam", "reading",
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
    m.insert("sad", &["cry", "crying", "tears", "oof", "pain", "rip", "sob", "despair"]);
    m.insert("tired", &["sleep", "sleeping", "sleepy", "nap", "yawn", "exhausted", "bored", "lazy", "gudetama"]);
    m.insert("sleepy", &["tired", "sleep", "sleeping", "nap", "yawn", "exhausted"]);
    m.insert("rage", &["angry", "mad", "furious", "yell", "yelling", "punch", "baka", "gritting", "annoyed"]);
    m.insert("serious", &["stare", "staring", "glare", "gaze", "intense", "focused", "cold", "brooding", "stoic"]);
    m.insert("fun", &["silly", "goofy", "playful", "party", "dance", "dancing", "vibing", "happy", "chibi"]);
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

fn is_random_hex_suffix(raw: &str) -> bool {
    raw.len() == 8
        && raw.chars().all(|c| c.is_ascii_hexdigit())
        && raw.chars().any(|c| c.is_ascii_alphabetic())
        && raw.chars().any(|c| c.is_ascii_digit())
}

fn split_camel_case(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    let mut prev: Option<char> = None;
    for ch in input.chars() {
        if let Some(p) = prev {
            if (p.is_ascii_lowercase() || p.is_ascii_digit()) && ch.is_ascii_uppercase() {
                out.push(' ');
            }
        }
        out.push(ch);
        prev = Some(ch);
    }
    out
}

pub fn tokenize(input: &str) -> Vec<String> {
    let decoded = decode_percent(input);
    let spaced = split_camel_case(&decoded);
    let lower = spaced.to_lowercase();
    let stem = match lower.rsplit_once('.') {
        Some((s, "gif" | "mp4" | "webm" | "webp" | "png" | "apng" | "jpg" | "jpeg")) => s,
        _ => lower.as_str(),
    };

    let mut tokens: Vec<String> = Vec::new();
    for raw in stem.split(|c: char| !c.is_alphanumeric()) {
        if raw.is_empty() || NOISE_TOKENS.contains(&raw) || is_random_hex_suffix(raw) {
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

pub fn normalize_explicit_title(raw: &str) -> Option<String> {
    let cleaned = raw
        .replace('_', " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let trimmed = cleaned.trim().chars().take(160).collect::<String>();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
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
        if matches!(
            stem.to_lowercase().as_str(),
            "tenor" | "giphy" | "img" | "vid" | "screen" | "export"
        ) {
            return "Custom Reaction".to_string();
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

#[cfg(test)]
pub fn classify_and_tag(filename_or_title: &str, extra_tags: &[String]) -> ClassificationResult {
    classify_and_tag_with_title(filename_or_title, None, extra_tags)
}

pub fn classify_and_tag_with_title(
    filename_or_title: &str,
    explicit_title: Option<&str>,
    extra_tags: &[String],
) -> ClassificationResult {
    classify_custom_media(filename_or_title, explicit_title, None, None, extra_tags)
}

/// Normalizes a user-uploaded filename into a safe ASCII slug while keeping extension intact.
pub fn format_vault_filename(raw_name: &str) -> String {
    let decoded = decode_percent(raw_name);
    let (stem, ext) = decoded
        .rsplit_once('.')
        .map(|(s, e)| (s, e.to_ascii_lowercase()))
        .unwrap_or((decoded.as_str(), "gif".to_string()));
    let safe_ext = if ext.chars().all(|c| c.is_ascii_alphanumeric()) && !ext.is_empty() {
        ext
    } else {
        "gif".to_string()
    };
    let clean_slug: String = split_camel_case(stem)
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    let final_stem = if clean_slug.is_empty() {
        "custom-reaction"
    } else {
        clean_slug
            .get(..64)
            .unwrap_or(&clean_slug)
            .trim_end_matches('-')
    };
    format!("{final_stem}.{safe_ext}")
}

/// Classifies and auto-formats custom uploaded or URL media while respecting explicit overrides.
pub fn classify_custom_media(
    filename_or_title: &str,
    explicit_title: Option<&str>,
    explicit_universe: Option<&str>,
    explicit_vibe: Option<&str>,
    extra_tags: &[String],
) -> ClassificationResult {
    let preferred_title = explicit_title.and_then(normalize_explicit_title);
    let combined_text = match preferred_title.as_deref() {
        Some(t) => format!("{t} {filename_or_title}"),
        None => filename_or_title.to_string(),
    };
    let decoded = decode_percent(&combined_text);
    let mut tokens = tokenize(&combined_text);
    for t in extra_tags {
        for sub in tokenize(t) {
            if !tokens.contains(&sub) {
                tokens.push(sub);
            }
        }
    }

    let mut universe = detect_universe(&tokens, &decoded);
    if let Some(u) = explicit_universe.map(str::trim) {
        if matches!(u, "anime_cartoon" | "live_meme") {
            universe = if u == "anime_cartoon" {
                "anime_cartoon"
            } else {
                "live_meme"
            };
        }
    }

    let joined_tokens = format!(" {} ", tokens.join(" "));
    let is_devil_may_cry = joined_tokens.contains(" devil may cry ");
    let is_oshi_no_ko = joined_tokens.contains(" oshi no ko ");
    let is_death_note = joined_tokens.contains(" death note ");

    let mut best: Option<(&'static str, usize)> = None;
    for rule in VIBE_RULES {
        let mut score = 0usize;
        for (pos, token) in tokens.iter().enumerate() {
            let t = token.as_str();
            if rule.id == "sad" && t == "cry" && is_devil_may_cry {
                continue;
            }
            if rule.id == "reply" && t == "no" && is_oshi_no_ko {
                continue;
            }
            if rule.id == "dead" && t == "death" && is_death_note {
                continue;
            }
            if rule.primary_words.contains(&t) {
                score += if pos < 3 { 7 } else { 6 };
            } else if rule.words.contains(&t) {
                if t == "cute" && rule.id == "love" {
                    score += 2;
                } else {
                    score += if pos < 3 { 5 } else { 4 };
                }
            }
        }
        if score > 0 && best.is_none_or(|(_, s)| score > s) {
            best = Some((rule.id, score));
        }
    }
    let mut primary_vibe = best.map(|(id, _)| id).unwrap_or("general").to_string();
    if let Some(v) = explicit_vibe.map(str::trim) {
        if VIBE_RULES.iter().any(|r| r.id == v) || v == "general" {
            primary_vibe = v.to_string();
        }
    }

    let mut auto_tags = tokens;
    if primary_vibe != "general" && !auto_tags.contains(&primary_vibe) {
        auto_tags.push(primary_vibe.clone());
    }
    if universe == "anime_cartoon" && !auto_tags.iter().any(|t| t == "anime") {
        auto_tags.push("anime".to_string());
    }

    ClassificationResult {
        clean_title: preferred_title.unwrap_or_else(|| make_clean_title(filename_or_title)),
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
        candidates.extend_from_slice(rule.primary_words);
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
    fn new_moods_sort_cleanly() {
        assert_eq!(
            classify_and_tag("cute-anime-girl-feeling-tired-331fe397.gif", &[]).primary_vibe,
            "tired"
        );
        assert_eq!(classify_and_tag("deku-izuku-midoriya-dark-rage.webp", &[]).primary_vibe, "rage");
        assert_eq!(classify_and_tag("senku-dr-stone-looking-serious.webp", &[]).primary_vibe, "serious");
        assert_eq!(classify_and_tag("umaru-chan-dancing-party-chibi.webp", &[]).primary_vibe, "fun");
        assert_ne!(classify_and_tag("dante-devil-may-cry-guitar.webp", &[]).primary_vibe, "sad");
        assert_ne!(classify_and_tag("ai-hoshino-oshi-no-ko-star-eyes.webp", &[]).primary_vibe, "reply");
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

    #[test]
    fn explicit_klipy_title_and_hex_suffix_cleanup() {
        let stripped = make_clean_title("umamusume-samba-02ff3f2e.gif");
        assert_eq!(stripped, "Umamusume Samba");

        let explicit = classify_and_tag_with_title(
            "pa-san-96868008.gif",
            Some("PA-san Bocchi The Rock"),
            &["bocchi".into()],
        );
        assert_eq!(explicit.clean_title, "PA-san Bocchi The Rock");
        assert_eq!(explicit.universe, "anime_cartoon");
    }

    #[test]
    fn dead_mood_with_skeleton_and_death_note_guard() {
        assert_eq!(classify_and_tag("anime-skeletons-staring.webp", &[]).primary_vibe, "dead");
        assert_eq!(classify_and_tag("coffin-dance-astronomia-meme.webp", &[]).primary_vibe, "dead");
        assert_eq!(classify_and_tag("pikaded.mp4", &[]).primary_vibe, "dead");
        assert_eq!(classify_and_tag("skull-skull-meme.mp4", &[]).primary_vibe, "dead");
        assert_eq!(classify_and_tag("die-marr-jau.mp4", &[]).primary_vibe, "dead");
        assert_eq!(classify_and_tag("ryuk-death-note-laughing-dark.webp", &[]).primary_vibe, "laugh");
        assert_eq!(classify_and_tag("ryuk-death-note-eating-apple.webp", &[]).primary_vibe, "me_irl");
    }

    #[test]
    fn relax_mood_classifies_chill_tea_and_cozy_without_breaking_other_vibes() {
        assert_eq!(classify_and_tag("chill-guy-my-new-character.mp4", &[]).primary_vibe, "relax");
        assert_eq!(classify_and_tag("afternoon-tea.webm", &[]).primary_vibe, "relax");
        assert_eq!(classify_and_tag("umaru-chan-chilling-with-her-phone.webp", &[]).primary_vibe, "relax");
        assert_eq!(classify_and_tag("anime-hands-holding-strawberry-tea-cup.webp", &[]).primary_vibe, "relax");
        assert_eq!(classify_and_tag("anime-girl-brown-hair-sunlight-calm.webp", &[]).primary_vibe, "relax");
        assert_eq!(classify_and_tag("white-hair-anime-maid-leaning-sofa.webp", &[]).primary_vibe, "relax");
        assert_eq!(classify_and_tag("nadeshiko-kagamihara-yuru-camp-smile.webp", &[]).primary_vibe, "relax");
        assert_eq!(classify_and_tag("umaru-chan-sleeping-bed-cozy.webp", &[]).primary_vibe, "tired");
        assert_eq!(classify_and_tag("maomao-apothecary-diaries-collapsed-tea.webp", &[]).primary_vibe, "tired");
    }

    #[test]
    fn custom_upload_camel_case_and_overrides_format_cleanly() {
        let auto = classify_custom_media(
            "MyGojoHypeEdit_1080p_60fps_final.mp4",
            None,
            None,
            None,
            &[],
        );
        assert_eq!(auto.clean_title, "Gojo Hype");
        assert_eq!(auto.universe, "anime_cartoon");
        assert_eq!(auto.primary_vibe, "hype");
        assert_eq!(
            format_vault_filename("MyGojoHypeEdit (final)_60fps.MP4"),
            "my-gojo-hype-edit-final-60fps.mp4"
        );

        let overridden = classify_custom_media(
            "IMG_20261208_030512.mp4",
            Some("Late Night Meme"),
            Some("live_meme"),
            Some("relax"),
            &["custom".into()],
        );
        assert_eq!(overridden.clean_title, "Late Night Meme");
        assert_eq!(overridden.universe, "live_meme");
        assert_eq!(overridden.primary_vibe, "relax");
        assert!(overridden.auto_tags.iter().any(|t| t == "custom"));
    }
}
