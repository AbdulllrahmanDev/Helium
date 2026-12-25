//! Turns repeated transcriptions of a growing recording into text that only
//! ever grows.
//!
//! The engine hears the current stretch of speech again and again, and may
//! change its mind about the last words. A word is handed out once two passes
//! in a row agree on it, and is never taken back, so text that already went
//! into another program's field is neither rewritten nor repeated.

const FRAME: usize = 480; // 30 ms at 16 kHz
pub const SAMPLE_RATE: usize = 16_000;

/// A word as compared between passes: case, punctuation, Arabic diacritics and
/// spelling variants of alef, yeh and teh marbuta don't make it a new word.
fn comparable(word: &str) -> String {
    word.chars()
        .filter(|c| c.is_alphanumeric() && !matches!(c, '\u{0640}' | '\u{064B}'..='\u{065F}' | '\u{0670}'))
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'أ' | 'إ' | 'آ' | 'ٱ' => 'ا',
            'ى' => 'ي',
            'ة' => 'ه',
            other => other,
        })
        .collect()
}

fn same_word(a: &str, b: &str) -> bool {
    let (a, b) = (comparable(a), comparable(b));
    a == b
}

/// What it costs to take `new` for `old`: nothing for the same word, little for
/// one that only sounds alike, and as much as a missing word otherwise.
fn replace_cost(old: &str, new: &str) -> usize {
    let (old, new): (Vec<char>, Vec<char>) =
        (comparable(old).chars().collect(), comparable(new).chars().collect());
    if old == new {
        return 0;
    }
    let same_start = old.iter().zip(&new).take_while(|(a, b)| a == b).count();
    let same_end = old.iter().rev().zip(new.iter().rev()).take_while(|(a, b)| a == b).count();
    let longest = old.len().max(new.len());
    if (same_start + same_end).min(longest) * 2 >= longest {
        1
    } else {
        2
    }
}

/// How many leading words of `words` retell what was already handed out.
fn covered_by(delivered: &[String], words: &[String]) -> usize {
    if delivered.is_empty() {
        return 0;
    }
    // Edit distance of all delivered words against every prefix of `words`.
    let mut row: Vec<usize> = (0..=words.len()).map(|n| n * 2).collect();
    for (i, old) in delivered.iter().enumerate() {
        let mut diagonal = row[0];
        row[0] = (i + 1) * 2;
        for (j, new) in words.iter().enumerate() {
            let replace = diagonal + replace_cost(old, new);
            diagonal = row[j + 1];
            row[j + 1] = replace.min(row[j] + 2).min(diagonal + 2);
        }
    }
    let expected = delivered.len();
    (0..=words.len())
        .min_by_key(|&k| (row[k], k.abs_diff(expected)))
        .unwrap_or(0)
}

#[derive(Default)]
pub struct Transcript {
    /// Everything handed out so far, over all segments.
    text: String,
    /// Words of the current segment that were handed out.
    delivered: Vec<String>,
    /// The rest of the latest pass, which may still change.
    pending: Vec<String>,
}

impl Transcript {
    /// Takes a new pass over the current segment. Returns the text that became
    /// certain, ready to be appended.
    pub fn update(&mut self, hypothesis: &str) -> String {
        let rest = self.rest_of(hypothesis);
        let agreed = rest
            .iter()
            .zip(&self.pending)
            .take_while(|(a, b)| same_word(a, b))
            .count();
        // The last word may be cut off in the middle.
        let certain = agreed.min(rest.len().saturating_sub(1));
        self.hand_out(rest, certain)
    }

    /// Takes the last pass over the current segment and starts the next one.
    pub fn finish_segment(&mut self, hypothesis: &str) -> String {
        let mut rest = self.rest_of(hypothesis);
        if hypothesis.trim().is_empty() {
            rest = std::mem::take(&mut self.pending);
        }
        let all = rest.len();
        let out = self.hand_out(rest, all);
        self.delivered.clear();
        self.pending.clear();
        out
    }

    pub fn text(&self) -> &str {
        &self.text
    }

    pub fn partial(&self) -> String {
        self.pending.join(" ")
    }

    fn rest_of(&self, hypothesis: &str) -> Vec<String> {
        let mut words: Vec<String> = hypothesis.split_whitespace().map(str::to_string).collect();
        let covered = covered_by(&self.delivered, &words);
        words.drain(..covered);
        words
    }

    fn hand_out(&mut self, mut rest: Vec<String>, count: usize) -> String {
        self.pending = rest.split_off(count);
        if rest.is_empty() {
            return String::new();
        }
        let mut out = rest.join(" ");
        if !self.text.is_empty() {
            out.insert(0, ' ');
        }
        self.text.push_str(&out);
        self.delivered.append(&mut rest);
        out
    }
}

/// Where the speech in a recording is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Speech {
    pub present: bool,
    /// Sample right after the last frame with speech.
    pub end: usize,
}

fn frame_levels(samples: &[i16]) -> Vec<f32> {
    samples
        .chunks(FRAME)
        .map(|frame| {
            let sum: f64 = frame.iter().map(|&s| (s as f64 / 32768.0).powi(2)).sum();
            (sum / frame.len() as f64).sqrt() as f32
        })
        .collect()
}

/// Finds speech relative to the room's own noise, so a quiet microphone works
/// as well as a loud one.
pub fn find_speech(samples: &[i16]) -> Speech {
    let levels = frame_levels(samples);
    if levels.is_empty() {
        return Speech::default();
    }
    let mut sorted = levels.clone();
    sorted.sort_by(f32::total_cmp);
    let floor = sorted[sorted.len() / 10];
    let threshold = (floor * 3.0).clamp(0.0015, 0.006);
    let loud = levels.iter().filter(|&&l| l > threshold).count();
    let last = levels.iter().rposition(|&l| l > threshold);
    Speech {
        present: loud >= 5,
        end: last.map_or(0, |i| ((i + 1) * FRAME).min(samples.len())),
    }
}

/// The quietest place in the last three seconds: where to cut speech that goes
/// on without a pause, instead of in the middle of a word.
pub fn quietest_cut(samples: &[i16]) -> usize {
    let from = samples.len().saturating_sub(SAMPLE_RATE * 3) / FRAME;
    let levels = frame_levels(samples);
    // Three frames together: a single quiet one is often inside a word.
    let best = levels[from.min(levels.len())..]
        .windows(3)
        .enumerate()
        .min_by(|(_, a), (_, b)| a.iter().sum::<f32>().total_cmp(&b.iter().sum::<f32>()))
        .map(|(i, _)| from + i + 1);
    best.map_or(samples.len(), |i| (i * FRAME).min(samples.len()))
}

/// Cuts a syllable repeated within a word, as in "كيكيكيكيكيكي".
fn collapse_syllables(word: &str) -> Option<String> {
    let chars: Vec<char> = word.chars().collect();
    for size in 2..=4 {
        for start in 0..chars.len().saturating_sub(size * 6 - 1) {
            let unit = &chars[start..start + size];
            let repeats = chars[start..].chunks_exact(size).take_while(|c| *c == unit).count();
            if repeats >= 6 {
                return Some(chars[..start + size].iter().collect());
            }
        }
    }
    None
}

/// Cuts a word or phrase the engine got stuck on down to one occurrence.
/// Returns whether it was stuck.
pub fn collapse_loops(text: &str) -> (String, bool) {
    let words: Vec<&str> = text.split_whitespace().collect();
    let mut out: Vec<&str> = Vec::with_capacity(words.len());
    let mut looped = false;
    let mut i = 0;
    'words: while i < words.len() {
        for size in 1..=6 {
            let mut repeats = 1;
            while i + (repeats + 1) * size <= words.len()
                && (0..size).all(|k| same_word(words[i + k], words[i + repeats * size + k]))
            {
                repeats += 1;
            }
            if repeats >= 4 {
                out.extend(&words[i..i + size]);
                i += repeats * size;
                looped = true;
                continue 'words;
            }
        }
        out.push(words[i]);
        i += 1;
    }
    let out: Vec<String> = out
        .into_iter()
        .map(|word| match collapse_syllables(word) {
            Some(short) => {
                looped = true;
                short
            }
            None => word.to_string(),
        })
        .collect();
    (out.join(" "), looped)
}

/// Lines Whisper learned from video subtitles and writes over noise.
pub fn is_phantom(text: &str) -> bool {
    const PHANTOMS: [&str; 11] = [
        "ترجمة نانسي قنقر",
        "اشتركوا في القناة",
        "اشترك في القناة",
        "لا تنسوا الاشتراك في القناة",
        "شكرا للمشاهدة",
        "شكرا على المشاهدة",
        "Thanks for watching",
        "Thank you for watching",
        "Please subscribe",
        "Subtitles by the Amara.org community",
        "you",
    ];
    let flat = |s: &str| s.split_whitespace().map(comparable).collect::<Vec<_>>().join(" ");
    // "(bells ringing)": a caption for a sound, not something said.
    let caption = [('(', ')'), ('[', ']'), ('*', '*')]
        .iter()
        .any(|(open, close)| text.trim().starts_with(*open) && text.trim().ends_with(*close));
    if caption {
        return true;
    }
    let text = flat(text);
    PHANTOMS.iter().any(|p| flat(p) == text)
}

/// Over noise the engine may also read out the prompt it was given.
pub fn is_echo(text: &str, prompt: &str) -> bool {
    let words = |s: &str| -> Vec<String> { s.split_whitespace().map(comparable).collect() };
    let (text, prompt) = (words(text), words(prompt));
    text.len() >= 4 && prompt.windows(text.len()).any(|part| part == text)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(ms: usize, amplitude: i16) -> Vec<i16> {
        (0..ms * 16)
            .map(|i| if i % 2 == 0 { amplitude } else { -amplitude })
            .collect()
    }

    #[test]
    fn hands_out_words_once_two_passes_agree() {
        let mut t = Transcript::default();
        assert_eq!(t.update("send the rep"), "");
        assert_eq!(t.partial(), "send the rep");
        assert_eq!(t.update("send the report before"), "send the");
        assert_eq!(t.partial(), "report before");
        assert_eq!(t.update("Send the report before noon"), " report before");
        assert_eq!(t.finish_segment("Send the report before noon."), " noon.");
        assert_eq!(t.text(), "send the report before noon.");
        assert_eq!(t.partial(), "");
    }

    #[test]
    fn a_corrected_pass_neither_repeats_nor_rewrites() {
        let mut t = Transcript::default();
        t.update("ابعت التقرير قبل الضهر");
        assert_eq!(t.update("ابعت التقرير قبل الضهر النهارده"), "ابعت التقرير قبل الضهر");
        // The engine now hears an earlier word differently and adds one.
        assert_eq!(
            t.finish_segment("إبعت لي التقرير قبل الظهر النهارده على Slack"),
            " النهارده على Slack"
        );
        assert_eq!(t.text(), "ابعت التقرير قبل الضهر النهارده على Slack");
    }

    #[test]
    fn segments_are_joined_with_one_space() {
        let mut t = Transcript::default();
        assert_eq!(t.finish_segment(" افتح الـ settings "), "افتح الـ settings");
        assert_eq!(t.finish_segment("وشغل الـ build"), " وشغل الـ build");
        assert_eq!(t.finish_segment(""), "");
        assert_eq!(t.text(), "افتح الـ settings وشغل الـ build");
    }

    #[test]
    fn a_repeated_sentence_in_the_next_segment_is_kept() {
        let mut t = Transcript::default();
        t.finish_segment("yes");
        assert_eq!(t.finish_segment("yes"), " yes");
    }

    #[test]
    fn an_empty_last_pass_keeps_the_pending_words() {
        let mut t = Transcript::default();
        t.update("hello world");
        assert_eq!(t.finish_segment(" "), "hello world");
    }

    #[test]
    fn a_shorter_pass_after_delivery_hands_out_nothing() {
        let mut t = Transcript::default();
        t.update("one two three four");
        t.update("one two three four five");
        assert_eq!(t.update("one two"), "");
        assert_eq!(t.finish_segment("one two three four five"), " five");
    }

    #[test]
    fn finds_speech_on_a_quiet_microphone_but_not_in_silence() {
        assert!(!find_speech(&[]).present);
        assert!(!find_speech(&tone(2000, 10)).present);
        // Well below what the old fixed threshold accepted.
        let mut quiet = tone(600, 8);
        quiet.extend(tone(600, 110));
        quiet.extend(tone(600, 8));
        let speech = find_speech(&quiet);
        assert!(speech.present);
        assert!(speech.end.abs_diff(1200 * 16) <= FRAME);
    }

    #[test]
    fn cuts_long_speech_in_a_gap() {
        let mut speech = tone(8000, 4000);
        speech.extend(tone(150, 5));
        speech.extend(tone(1500, 4000));
        let cut = quietest_cut(&speech);
        assert!((8000 * 16..=8150 * 16).contains(&cut), "{cut}");
    }

    #[test]
    fn collapses_loops_but_keeps_normal_repetition() {
        assert_eq!(collapse_loops("لا لا أجل أجل أجل أجل أجل"), ("لا لا أجل".into(), true));
        assert_eq!(collapse_loops("go on go on go on go on then"), ("go on then".into(), true));
        assert_eq!(collapse_loops("أعطيكيكيكيكيكيكيكي"), ("أعطيك".into(), true));
        assert_eq!(collapse_loops("هههههههه haha"), ("هههههههه haha".into(), false));
        assert_eq!(collapse_loops("very very good"), ("very very good".into(), false));
    }

    #[test]
    fn recognises_its_own_prompt() {
        let prompt = "one two three four five";
        assert!(is_echo("Two three four five.", prompt));
        assert!(!is_echo("three four", prompt));
        assert!(!is_echo("one two three four six", prompt));
    }

    #[test]
    fn recognises_phantom_lines_only_when_alone() {
        assert!(is_phantom("ترجمة نانسي قنقر"));
        assert!(is_phantom("Thanks for watching!"));
        assert!(is_phantom(" (bells ringing)"));
        assert!(!is_phantom("call him (today)"));
        assert!(!is_phantom("قل لهم اشتركوا في القناة بكرة"));
    }
}
