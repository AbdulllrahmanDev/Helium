//! One pass of speech recognition, local or cloud, within a time limit.

use super::live::Ears;
use super::*;
use std::collections::HashMap;

/// Whisper reads 30 s windows, 50 steps per second, and takes as long for one
/// second of speech as for thirty unless the window is cut to size.
const WINDOW_STEPS: usize = 1500;
/// Longest time a three second clip may take for the text to keep up.
const LIVE_BUDGET_MS: u64 = 3_500;
/// Below this the engine is guessing, often because the language is wrong.
const CONFIDENT: f32 = -0.45;

pub(super) fn window_steps(samples: usize) -> usize {
    let needed = samples * 60 / segments::SAMPLE_RATE + 96;
    needed.next_multiple_of(64).clamp(320, WINDOW_STEPS)
}

fn request_timeout(samples: usize) -> Duration {
    let seconds = samples as f32 / segments::SAMPLE_RATE as f32;
    Duration::from_secs_f32((8.0 + 1.5 * seconds).min(20.0))
}

/// The chosen model, or the first of its fallbacks that keeps up with speech
/// here. `speeds` holds measured times; heavy models need one to be trusted.
fn pick_model(chosen: &str, present: &[&str], speeds: &HashMap<String, u64>) -> &'static str {
    let chosen = model_spec(chosen);
    let candidates: Vec<&'static str> = std::iter::once(chosen.id)
        .chain(chosen.fallbacks.iter().copied())
        .filter(|id| present.contains(id))
        .collect();
    candidates
        .iter()
        .find(|id| {
            speeds
                .get(**id)
                .map_or(!model_spec(id).heavy, |&ms| ms <= LIVE_BUDGET_MS)
        })
        .or(candidates.last())
        .copied()
        .unwrap_or(chosen.id)
}

fn speeds_path(app: &AppHandle) -> PathBuf {
    voice_base_dir(app).join("speed.json")
}

fn load_speeds(app: &AppHandle) -> HashMap<String, u64> {
    crate::json_store::load(&speeds_path(app)).unwrap_or_default()
}

/// The model dictation would run on if `chosen` were set, and how long `chosen`
/// took when it was timed.
pub(super) fn model_in_use(app: &AppHandle, chosen: &str) -> (&'static str, Option<u64>) {
    let present: Vec<&str> = models::MODELS
        .iter()
        .map(|m| m.id)
        .filter(|id| resolve_model_path(app, id).is_some())
        .collect();
    let speeds = load_speeds(app);
    (pick_model(chosen, &present, &speeds), speeds.get(chosen).copied())
}

/// The model dictation runs on; can be another than the one in the settings.
pub(super) fn live_model(app: &AppHandle) -> &'static str {
    model_in_use(app, &configured_model_id(app)).0
}

/// Whether the chosen model can be timed and never was.
pub(super) fn needs_measuring(app: &AppHandle) -> bool {
    let model = configured_model_id(app);
    is_runtime_ready(app)
        && resolve_model_path(app, &model).is_some()
        && !load_speeds(app).contains_key(&model)
}

/// Times the chosen model once, so a computer that is fast enough gets it.
/// Returns whether it had to be measured.
pub(super) async fn measure_chosen_model(app: &AppHandle, again: bool) -> Result<bool, String> {
    let model = configured_model_id(app);
    if resolve_model_path(app, &model).is_none()
        || (!again && load_speeds(app).contains_key(&model))
    {
        return Ok(false);
    }
    let port = ensure_whisper_server(app, &model).await?;
    let silence = vec![0i16; segments::SAMPLE_RATE * 3];
    let mut best = u64::MAX;
    for _ in 0..2 {
        if VOICE_RECORDING_ACTIVE.load(Ordering::Acquire) {
            // Sharing the processor, it would look slower than it is.
            return Err("الإملاء يعمل الآن — أعد التجربة بعد انتهائه".to_string());
        }
        let started = Instant::now();
        // Too slow to finish counts as measured, with the time it was given.
        // English, because Arabic decoding can get stuck on silence.
        match ask_local(port, &silence, "en", None).await {
            Ok(_) => {}
            Err(LocalError::TooSlow) => stop_whisper_server(),
            Err(LocalError::Failed(e)) => return Err(e),
        }
        best = best.min(started.elapsed().as_millis() as u64);
        if best > LIVE_BUDGET_MS * 2 {
            break;
        }
    }
    if VOICE_RECORDING_ACTIVE.load(Ordering::Acquire) {
        return Err("بدأ الإملاء أثناء قياس السرعة — أعد التجربة بعد انتهائه".to_string());
    }
    let mut speeds = load_speeds(app);
    speeds.insert(model, best);
    crate::json_store::save(&speeds_path(app), &speeds)?;
    Ok(true)
}

#[derive(Debug, Default, Clone, PartialEq)]
pub(super) struct Reply {
    pub text: String,
    language: String,
    confidence: f32,
}

impl Reply {
    fn is_convincing(&self) -> bool {
        self.confidence > CONFIDENT
    }
}

#[derive(Debug)]
pub(super) enum LocalError {
    TooSlow,
    Failed(String),
}

fn parse_reply(body: &str) -> Reply {
    let json: serde_json::Value = serde_json::from_str(body).unwrap_or_default();
    let scores: Vec<f32> = json["segments"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|s| s["avg_logprob"].as_f64())
        .map(|v| v as f32)
        .collect();
    let mut confidence = if scores.is_empty() {
        0.0
    } else {
        scores.iter().sum::<f32>() / scores.len() as f32
    };
    let (text, looped) = segments::collapse_loops(&parse_whisper_response(body));
    if looped {
        // The engine is very sure of a word it repeats forever.
        confidence -= 1.0;
    }
    Reply {
        text,
        language: json["language"].as_str().unwrap_or_default().to_string(),
        confidence,
    }
}

pub(super) async fn ask_local(
    port: u16,
    samples: &[i16],
    language: &str,
    prompt: Option<&str>,
) -> Result<Reply, LocalError> {
    let _guard = ActiveRequestGuard::enter();
    let wav = encode_wav_16k_mono(samples);
    let (content_type, body) =
        local_multipart(&wav, language, prompt, window_steps(samples.len()), "verbose_json");
    let failed = |e: reqwest::Error| {
        if e.is_timeout() {
            LocalError::TooSlow
        } else {
            LocalError::Failed(format!("فشل الاتصال بـ whisper-server: {}", e.without_url()))
        }
    };
    let response = local_client(request_timeout(samples.len()))
        .map_err(LocalError::Failed)?
        .post(format!("http://127.0.0.1:{port}/inference"))
        .header(reqwest::header::CONTENT_TYPE, content_type)
        .body(body)
        .send()
        .await
        .map_err(failed)?;
    let status = response.status();
    let body = response.text().await.map_err(failed)?;
    if !status.is_success() {
        return Err(LocalError::Failed(format!("خطأ من Whisper ({status})")));
    }
    Ok(parse_reply(&body))
}

/// Recognises the speech of one dictation, remembering its language.
pub(super) struct Engine {
    app: AppHandle,
    cloud: bool,
    mode: String,
    /// Language of the latest speech; empty before the first.
    language: String,
    /// Length of the clip the language was decided on, 0 in a new segment.
    decided_on: usize,
}

impl Engine {
    pub fn new(app: &AppHandle) -> Self {
        Self {
            app: app.clone(),
            cloud: configured_voice_engine(app) == "groq",
            mode: configured_language(app),
            language: String::new(),
            decided_on: 0,
        }
    }

}

impl Ears for Engine {
    /// The cloud service allows about twenty requests a minute.
    fn stride(&self) -> usize {
        let ms = if self.cloud { 3_200 } else { 700 };
        segments::SAMPLE_RATE * ms / 1000
    }

    /// The next stretch of speech may be in another language.
    fn new_segment(&mut self) {
        self.decided_on = 0;
    }

    async fn hear(&mut self, samples: &[i16]) -> Result<String, String> {
        let text = if self.cloud {
            transcribe_audio(&self.app, None, samples, &self.mode).await?
        } else {
            self.hear_local(samples).await?
        };
        let (text, _) = segments::collapse_loops(&text);
        let (_, prompt) = whisper_lang_and_prompt(&self.mode);
        if segments::is_phantom(&text) || segments::is_echo(&text, prompt.unwrap_or_default()) {
            return Ok(String::new());
        }
        Ok(text)
    }
}

impl Engine {
    async fn hear_local(&mut self, samples: &[i16]) -> Result<String, String> {
        // Decided on a syllable, the language is checked again on more speech.
        let settled = self.decided_on > 0 && samples.len() < self.decided_on * 2;
        let reply = match self.mode.as_str() {
            "ar-en" => {
                // Models trained on mixed speech write the English words too.
                let arabic_first = model_spec(live_model(&self.app)).arabic && !settled;
                let first = if self.language == "en" && !arabic_first { "en" } else { "ar" };
                let guess = self.ask(samples, first).await?;
                if settled || guess.is_convincing() {
                    self.language = first.to_string();
                    guess
                } else {
                    let other = if first == "ar" { "en" } else { "ar" };
                    let second = self.ask(samples, other).await?;
                    let (language, best) = if second.confidence > guess.confidence {
                        (other, second)
                    } else {
                        (first, guess)
                    };
                    self.language = language.to_string();
                    best
                }
            }
            "auto" => {
                let language = if settled && !self.language.is_empty() {
                    self.language.clone()
                } else {
                    "auto".to_string()
                };
                let reply = self.ask(samples, &language).await?;
                self.language = reply.language.clone();
                reply
            }
            fixed => {
                let fixed = fixed.to_string();
                self.ask(samples, &fixed).await?
            }
        };
        if !settled {
            self.decided_on = samples.len();
        }
        Ok(reply.text)
    }

    async fn ask(&self, samples: &[i16], language: &str) -> Result<Reply, String> {
        let model = live_model(&self.app);
        let port = ensure_whisper_server(&self.app, model).await?;
        let prompt = match (self.mode.as_str(), language) {
            ("auto", _) => None,
            // They were trained without one.
            _ if model_spec(model).arabic => None,
            ("ar-en", "ar") => whisper_lang_and_prompt("ar-en").1,
            (_, language) => whisper_lang_and_prompt(language).1,
        };
        ask_local(port, samples, language, prompt).await.map_err(|e| {
            // It keeps working on an abandoned request, and every later one
            // would wait behind it.
            stop_whisper_server();
            match e {
                LocalError::TooSlow => {
                    "الموديل المحلي أبطأ من أن يلاحق الكلام على هذا الجهاز — اختر موديل Base أو Small من إعدادات الصوت".to_string()
                }
                LocalError::Failed(e) => e,
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn speeds(entries: &[(&str, u64)]) -> HashMap<String, u64> {
        entries.iter().map(|(k, v)| (k.to_string(), *v)).collect()
    }

    #[test]
    fn the_window_grows_with_the_clip() {
        assert_eq!(window_steps(0), 320);
        assert!(window_steps(16_000 * 6) >= 6 * 50 + 64);
        assert_eq!(window_steps(16_000 * 30), 1500);
        assert_eq!(window_steps(16_000 * 90), 1500);
    }

    #[test]
    fn a_model_too_slow_for_live_text_gives_way_to_a_smaller_one() {
        let all = ["turbo", "small", "base"];
        assert_eq!(pick_model("turbo", &all, &speeds(&[])), "small");
        assert_eq!(pick_model("turbo", &all, &speeds(&[("turbo", 9_000)])), "small");
        assert_eq!(pick_model("turbo", &all, &speeds(&[("turbo", 700)])), "turbo");
        assert_eq!(pick_model("small", &all, &speeds(&[("small", 5_000)])), "base");
        assert_eq!(pick_model("base", &all, &speeds(&[])), "base");
        // Never larger than chosen, and slow is better than nothing.
        assert_eq!(pick_model("base", &all, &speeds(&[("turbo", 100)])), "base");
        assert_eq!(pick_model("turbo", &["turbo"], &speeds(&[("turbo", 9_000)])), "turbo");
    }

    #[test]
    fn arabic_models_give_way_to_arabic_ones_first() {
        let all = ["base", "small", "turbo", "small-egy", "medium-egy", "turbo-ar"];
        assert_eq!(pick_model("turbo-ar", &all, &speeds(&[])), "small-egy");
        assert_eq!(pick_model("turbo-ar", &all, &speeds(&[("turbo-ar", 6_113), ("medium-egy", 3_000)])), "medium-egy");
        assert_eq!(pick_model("medium-egy", &all, &speeds(&[("medium-egy", 9_000)])), "small-egy");
        assert_eq!(pick_model("medium-egy", &["medium-egy", "small"], &speeds(&[("medium-egy", 9_000)])), "small");
        assert_eq!(pick_model("small-egy", &all, &speeds(&[("small-egy", 3_000)])), "small-egy");
        assert_eq!(pick_model("small-egy", &all, &speeds(&[("small-egy", 5_000)])), "small");
        // A model for every language does not turn into an Arabic one.
        assert_eq!(pick_model("turbo", &all, &speeds(&[("turbo", 6_113)])), "small");
        // Not downloaded yet: the best one that is.
        assert_eq!(pick_model("small-egy", &["base", "small"], &speeds(&[])), "small");
    }

    #[test]
    fn a_looping_reply_is_not_trusted() {
        let loops = r#"{"language":"arabic","text":" أجل أجل أجل أجل أجل","segments":[{"avg_logprob":-0.1}]}"#;
        let reply = parse_reply(loops);
        assert_eq!(reply.text, "أجل");
        assert!(!reply.is_convincing());
        let good = parse_reply(r#"{"language":"english","text":" Hi there","segments":[{"avg_logprob":-0.02}]}"#);
        assert_eq!((good.text.as_str(), good.language.as_str()), ("Hi there", "english"));
        assert!(good.is_convincing());
    }

    #[test]
    fn no_request_waits_longer_than_twenty_seconds() {
        assert!(request_timeout(16_000) < Duration::from_secs(10));
        assert_eq!(request_timeout(16_000 * 60), Duration::from_secs(20));
    }
}
