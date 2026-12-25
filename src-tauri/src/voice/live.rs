//! A dictation from the first word to the saved text.
//!
//! Speech is transcribed while it is being recorded. Text that is certain is
//! typed at the caret right away; without a text field it is shown in the notch
//! and saved as one note at the end. Every way out ends in "done", "idle" or
//! "error", and text that was already recognised is never thrown away.

use super::engine::Engine;
use super::focus::{self, choose_route, Focus, Route};
use super::segments::{find_speech, quietest_cut, Transcript, SAMPLE_RATE};
use super::*;

const POLL: Duration = Duration::from_millis(100);
/// A pause this long ends a sentence.
const PAUSE: usize = SAMPLE_RATE * 6 / 10;
/// Longest stretch heard in one pass.
const LONGEST: usize = SAMPLE_RATE * 10;
/// Kept after the last word, so its ending isn't clipped.
const TAIL: usize = SAMPLE_RATE / 5;
/// From letting go of the shortcut to a result, whatever happens.
const FINISH_LIMIT: Duration = Duration::from_secs(30);

/// What turns speech into words.
pub(super) trait Ears {
    /// New speech needed before the same stretch is worth another pass.
    fn stride(&self) -> usize;
    fn new_segment(&mut self);
    async fn hear(&mut self, samples: &[i16]) -> Result<String, String>;
}

/// What the words are written on.
trait Page {
    /// Takes a pass over the current stretch; returns what became certain.
    fn write(&self, heard: &str, closing: bool) -> String;
    async fn deliver(&self, text: String);
    fn show(&self, finishing: bool);
}

static LATEST: AtomicU64 = AtomicU64::new(0);
/// The latest dictation until its result is shown, also after the recording.
static RUNNING: Mutex<Option<(Context, tokio::task::AbortHandle)>> = Mutex::new(None);

struct Shared {
    transcript: Transcript,
    destination: String,
    route: Option<Route>,
    /// Window the text is typed into.
    window: isize,
    /// Certain text that is not in the field yet.
    untyped: String,
    /// Typing has to wait until the shortcut is let go.
    hold_typing: bool,
    closed: bool,
}

/// What the recording side keeps of a running dictation.
pub(super) struct Dictation {
    id: u64,
    app: AppHandle,
    started_at: Instant,
    shared: Arc<Mutex<Shared>>,
    finishing: Arc<AtomicBool>,
    task: tauri::async_runtime::JoinHandle<()>,
}

/// Everything the background task needs.
#[derive(Clone)]
struct Context {
    id: u64,
    app: AppHandle,
    started_at: Instant,
    shared: Arc<Mutex<Shared>>,
}

impl Context {
    /// Reports to the notch, unless a newer dictation has taken it over.
    fn emit(&self, status: &str, error: Option<String>, note_id: Option<String>) {
        if LATEST.load(Ordering::Acquire) != self.id {
            return;
        }
        // Held while sending, so nothing can follow the final state.
        let shared = lock_recover(&self.shared);
        if shared.closed && matches!(status, "recording" | "transcribing") {
            return;
        }
        let chat = shared.destination == "ai-chat";
        emit_voice_state(
            &self.app,
            VoiceStatePayload {
                status: status.to_string(),
                target: shared.route.map_or_else(
                    || shared.destination.clone(),
                    |r| if r == Route::Field { "paste" } else { r.as_str() }.to_string(),
                ),
                route: shared.route.map(Route::as_str).unwrap_or_default().to_string(),
                // The chat box appends what it is sent; see `deliver`.
                final_text: if chat { String::new() } else { shared.transcript.text().to_string() },
                partial_text: shared.transcript.partial(),
                elapsed_ms: self.started_at.elapsed().as_millis() as u64,
                note_id,
                error,
                ..Default::default()
            },
        );
    }

    async fn find_route(&self) {
        let destination = lock_recover(&self.shared).destination.clone();
        let focus = if destination == "paste" {
            focus::probe().await
        } else {
            Focus::NotEditable
        };
        lock_recover(&self.shared).route = Some(choose_route(&destination, focus));
    }

    /// Types what is waiting, if the caret still is in a text field. When it
    /// isn't, the text keeps waiting for the user to come back.
    async fn type_pending(&self, last_chance: bool) {
        let window = {
            let shared = lock_recover(&self.shared);
            if shared.untyped.is_empty() || (shared.hold_typing && !last_chance) {
                return;
            }
            shared.window
        };
        let current = focus::foreground_window();
        if current != window {
            if focus::probe().await != Focus::Editable {
                return;
            }
            lock_recover(&self.shared).window = current;
        }
        let text = std::mem::take(&mut lock_recover(&self.shared).untyped);
        let typed = {
            let text = text.clone();
            tokio::task::spawn_blocking(move || typing::type_text(&text))
                .await
                .unwrap_or(false)
        };
        if !typed {
            lock_recover(&self.shared).untyped.insert_str(0, &text);
        }
    }

    /// Puts the text where it belongs and reports the end. Runs once.
    async fn close(&self, error: Option<String>) {
        if std::mem::replace(&mut lock_recover(&self.shared).closed, true) {
            return;
        }
        self.settle(error, false).await;
    }

    /// The work of `close`, for whoever set `closed`. When the user `asked` to
    /// stop, having no text is no error.
    async fn settle(&self, error: Option<String>, asked: bool) {
        let route = lock_recover(&self.shared).route;
        if route == Some(Route::Field) {
            self.type_pending(true).await;
        }
        let (text, route) = {
            let mut shared = lock_recover(&self.shared);
            let lost_field = route == Some(Route::Field) && !shared.untyped.is_empty();
            if route.is_none() || lost_field {
                shared.route = Some(choose_route(&shared.destination, Focus::NotEditable));
            }
            (shared.transcript.text().trim().to_string(), shared.route)
        };
        if text.is_empty() {
            let tapped = self.started_at.elapsed() < Duration::from_millis(900);
            match error {
                Some(e) => self.emit("error", Some(e), None),
                None if tapped || asked => self.emit("idle", None, None),
                None => self.emit(
                    "error",
                    Some("لم أسمع كلامًا — تأكد من الميكروفون الافتراضي وجرّب مرة أخرى".to_string()),
                    None,
                ),
            }
            return;
        }

        let mut note_id = None;
        let mut error = error;
        match route {
            Some(Route::Note) => {
                match crate::tasks::add_note(&self.app, note_title(&text), text, false) {
                    Ok(snapshot) => note_id = snapshot.notes.first().map(|n| n.id.clone()),
                    Err(e) => error = Some(format!("تعذر حفظ الملاحظة: {e}")),
                }
            }
            Some(Route::Task) => {
                if let Err(e) = crate::tasks::add_task(&self.app, text, String::new(), None) {
                    error = Some(format!("تعذر حفظ المهمة: {e}"));
                }
            }
            Some(Route::Shelf) => {
                let _ = tokio::task::spawn_blocking(move || {
                    crate::translator::automation::write_clipboard_unicode(&text)
                })
                .await;
            }
            _ => {}
        }
        let status = if error.is_some() { "error" } else { "done" };
        self.emit(status, error, note_id);
    }
}

impl Page for Context {
    fn write(&self, heard: &str, closing: bool) -> String {
        let transcript = &mut lock_recover(&self.shared).transcript;
        if closing {
            transcript.finish_segment(heard)
        } else {
            transcript.update(heard)
        }
    }

    /// Hands on text that will not change any more.
    async fn deliver(&self, text: String) {
        if text.is_empty() {
            return;
        }
        let route = {
            let mut shared = lock_recover(&self.shared);
            shared.untyped.push_str(&text);
            shared.route
        };
        match route {
            Some(Route::Field) => self.type_pending(false).await,
            Some(Route::Chat) => emit_voice_state(
                &self.app,
                VoiceStatePayload {
                    status: "recording".to_string(),
                    target: "ai-chat".to_string(),
                    final_text: text.trim().to_string(),
                    elapsed_ms: self.started_at.elapsed().as_millis() as u64,
                    ..Default::default()
                },
            ),
            _ => {}
        }
    }

    fn show(&self, finishing: bool) {
        self.emit(if finishing { "transcribing" } else { "recording" }, None, None);
    }
}

/// The first words, cut between words.
fn note_title(text: &str) -> String {
    let mut title = String::new();
    for word in text.split_whitespace() {
        if !title.is_empty() && title.chars().count() + 1 + word.chars().count() > 48 {
            break;
        }
        if !title.is_empty() {
            title.push(' ');
        }
        title.push_str(word);
    }
    title.chars().take(64).collect()
}

pub(super) fn start(
    app: &AppHandle,
    target: &str,
    samples: Arc<Mutex<Vec<i16>>>,
    started_at: Instant,
    hold_typing: bool,
    window: isize,
) -> Dictation {
    let context = Context {
        id: LATEST.fetch_add(1, Ordering::AcqRel) + 1,
        app: app.clone(),
        started_at,
        shared: Arc::new(Mutex::new(Shared {
            transcript: Transcript::default(),
            destination: resolve_destination(app, target),
            route: None,
            window,
            untyped: String::new(),
            hold_typing,
            closed: false,
        })),
    };
    context.emit("recording", None, None);
    let finishing = Arc::new(AtomicBool::new(false));
    let task = tauri::async_runtime::spawn(run(context.clone(), samples, finishing.clone()));
    *lock_recover(&RUNNING) = Some((context.clone(), task.inner().abort_handle()));
    Dictation {
        id: context.id,
        app: context.app,
        started_at,
        shared: context.shared,
        finishing,
        task,
    }
}

impl Dictation {
    fn context(&self) -> Context {
        Context {
            id: self.id,
            app: self.app.clone(),
            started_at: self.started_at,
            shared: self.shared.clone(),
        }
    }

    /// Call once the recording is complete. Returns the text.
    pub async fn finish(mut self) -> String {
        let context = self.context();
        context.emit("transcribing", None, None);
        self.finishing.store(true, Ordering::Release);
        if tokio::time::timeout(FINISH_LIMIT, &mut self.task).await.is_err() {
            self.task.abort();
            stop_whisper_server();
            {
                let mut shared = lock_recover(&self.shared);
                let rest = shared.transcript.finish_segment("");
                shared.untyped.push_str(&rest);
            }
            context
                .close(Some("استغرق التفريغ وقتًا أطول من اللازم".to_string()))
                .await;
        }
        let text = lock_recover(&self.shared).transcript.text().to_string();
        text
    }
}

/// Ends the running dictation without waiting for the engine. Words already
/// recognised still go where they belong. Returns false if nothing was running.
pub(super) async fn stop_now() -> bool {
    let Some((context, task)) = lock_recover(&RUNNING).take() else {
        return false;
    };
    {
        let mut shared = lock_recover(&context.shared);
        // From here on the task can't report a result of its own.
        if std::mem::replace(&mut shared.closed, true) {
            return false;
        }
        task.abort();
        let rest = shared.transcript.finish_segment("");
        shared.untyped.push_str(&rest);
    }
    if ACTIVE_REQUESTS.load(Ordering::Acquire) > 0 {
        // It would finish the abandoned request before any other.
        stop_whisper_server();
    }
    context.settle(None, true).await;
    true
}

async fn run(context: Context, samples: Arc<Mutex<Vec<i16>>>, finishing: Arc<AtomicBool>) {
    let router = {
        let context = context.clone();
        tauri::async_runtime::spawn(async move {
            context.find_route().await;
            // Shows the empty note right away when there is no field.
            context.emit("recording", None, None);
        })
    };
    let result = listen(Engine::new(&context.app), &context, &samples, &finishing).await;
    let _ = router.await;
    if result.is_err() && !finishing.load(Ordering::Acquire) {
        // Nobody stopped the recording yet, and it is pointless to go on.
        end_failed_recording(context.id);
    }
    let late = lock_recover(&LAST_CAPTURE_ERROR).take();
    context.close(result.err().or(late)).await;
    let mut running = lock_recover(&RUNNING);
    if running.as_ref().is_some_and(|(c, _)| c.id == context.id) {
        *running = None;
    }
}

async fn listen(
    mut engine: impl Ears,
    page: &impl Page,
    samples: &Mutex<Vec<i16>>,
    finishing: &AtomicBool,
) -> Result<(), String> {
    // Where the current stretch starts, and how far into it was heard.
    let mut start = 0usize;
    let mut heard_to = 0usize;
    let mut heard = String::new();
    let mut failures = 0;
    loop {
        // Read before the samples: once set, the recording is complete.
        let finish = finishing.load(Ordering::Acquire);
        let (window, more) = {
            let all = lock_recover(samples);
            let end = all.len().min(start + LONGEST);
            (all[start..end].to_vec(), all.len() > end)
        };
        let speech = find_speech(&window);
        if !speech.present {
            if !heard.is_empty() {
                let rest = page.write(&heard, true);
                heard.clear();
                page.deliver(rest).await;
            }
            // The start of a word may be in the last bit.
            let keep = SAMPLE_RATE / 2;
            if window.len() > keep * 3 {
                start += window.len() - keep;
                heard_to = 0;
            }
            if finish && !more {
                return Ok(());
            }
            if !more {
                tokio::time::sleep(POLL).await;
            }
            continue;
        }

        let paused = window.len() - speech.end >= PAUSE;
        let full = window.len() >= LONGEST;
        let last = finish && !more;
        let closing = paused || full || last;
        if !closing && speech.end < heard_to + engine.stride() {
            tokio::time::sleep(POLL).await;
            continue;
        }
        let cut = if paused || last {
            (speech.end + TAIL).min(window.len())
        } else if full {
            quietest_cut(&window)
        } else {
            window.len()
        };

        // Only silence since the last pass: it already has every word.
        let already_heard = (paused || last) && !heard.is_empty() && cut <= heard_to + TAIL * 2;
        let hypothesis = if already_heard {
            Ok(std::mem::take(&mut heard))
        } else {
            engine.hear(&window[..cut]).await
        };
        match hypothesis {
            Ok(text) => {
                failures = 0;
                let certain = page.write(&text, closing);
                if closing {
                    start += cut;
                    heard_to = 0;
                    heard.clear();
                    engine.new_segment();
                } else {
                    heard_to = speech.end;
                    heard = text;
                }
                page.deliver(certain).await;
                page.show(finishing.load(Ordering::Acquire));
                if last {
                    return Ok(());
                }
            }
            Err(e) => {
                failures += 1;
                if failures >= 2 {
                    // Better the words of the last pass than none.
                    let rest = page.write("", true);
                    page.deliver(rest).await;
                    return Err(e);
                }
                tokio::time::sleep(POLL * 3).await;
            }
        }
    }
}

/// Whether a running recording belongs to dictation `id`.
pub(super) fn is_dictation(dictation: Option<&Dictation>, id: u64) -> bool {
    dictation.is_some_and(|d| d.id == id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct Paper {
        transcript: Mutex<Transcript>,
        typed: Mutex<Vec<(Instant, String)>>,
        shown: Mutex<Vec<(Instant, String)>>,
    }

    impl Paper {
        fn text(&self) -> String {
            lock_recover(&self.typed).iter().map(|(_, t)| t.as_str()).collect()
        }
    }

    impl Page for Paper {
        fn write(&self, heard: &str, closing: bool) -> String {
            let mut t = lock_recover(&self.transcript);
            if closing { t.finish_segment(heard) } else { t.update(heard) }
        }
        async fn deliver(&self, text: String) {
            if !text.is_empty() {
                lock_recover(&self.typed).push((Instant::now(), text));
            }
        }
        fn show(&self, _finishing: bool) {
            let t = lock_recover(&self.transcript);
            let line = format!("{}|{}", t.text(), t.partial());
            lock_recover(&self.shown).push((Instant::now(), line));
        }
    }

    /// Hears one numbered word per 100 ms of loud audio.
    struct Counter {
        fail: bool,
        passes: usize,
    }

    impl Ears for Counter {
        fn stride(&self) -> usize {
            SAMPLE_RATE / 5
        }
        fn new_segment(&mut self) {}
        async fn hear(&mut self, samples: &[i16]) -> Result<String, String> {
            self.passes += 1;
            if self.fail {
                return Err("offline".into());
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
            let mut words: Vec<String> = samples
                .chunks(1600)
                .filter(|c| c.len() == 1600 && c.iter().all(|s| s.abs() > 1000))
                .map(|c| format!("w{}", c[0].abs()))
                .collect();
            words.dedup();
            Ok(words.join(" "))
        }
    }

    /// `words` numbered words starting at `from`, 100 ms each.
    fn speech(from: i16, words: i16) -> Vec<i16> {
        (from..from + words)
            .flat_map(|w| (0..1600).map(move |i| if i % 2 == 0 { 2000 + w } else { -2000 - w }))
            .collect()
    }

    fn runtime() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap()
    }

    /// Records `audio` at its real speed while listening to it.
    async fn dictate(ears: impl Ears, audio: Vec<i16>, paper: &Paper) -> (Result<(), String>, Instant) {
        let samples = Mutex::new(Vec::new());
        let finishing = AtomicBool::new(false);
        let released = Mutex::new(Instant::now());
        let speak = async {
            for piece in audio.chunks(SAMPLE_RATE / 20) {
                lock_recover(&samples).extend_from_slice(piece);
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            *lock_recover(&released) = Instant::now();
            finishing.store(true, Ordering::Release);
        };
        let limit = Duration::from_secs(60);
        let listening = tokio::time::timeout(limit, listen(ears, paper, &samples, &finishing));
        let (result, ()) = futures_util::join!(listening, speak);
        let at = *lock_recover(&released);
        (result.expect("must end by itself"), at)
    }

    #[test]
    fn words_appear_while_speaking_and_once() {
        let mut audio = vec![0i16; 4800];
        audio.extend(speech(1, 15));
        audio.extend(vec![0i16; 12_800]);
        audio.extend(speech(20, 6));
        let paper = Paper::default();
        let ears = Counter { fail: false, passes: 0 };
        let (result, released) = runtime().block_on(dictate(ears, audio, &paper));
        assert_eq!(result, Ok(()));
        let expected: Vec<String> =
            (1..16).chain(20..26).map(|w| format!("w{}", 2000 + w)).collect();
        // The fake can miss the word a stretch starts in the middle of.
        let text = paper.text();
        let words: Vec<&str> = text.split(' ').collect();
        assert!(words.len() + 4 >= expected.len(), "{text}");
        assert!(words.windows(2).all(|w| w[0] < w[1]), "repeated or out of order: {text}");
        let typed = lock_recover(&paper.typed);
        assert!(typed.iter().filter(|(at, _)| *at < released).count() >= 3);
    }

    #[test]
    fn a_failing_engine_ends_with_its_error() {
        let paper = Paper::default();
        let ears = Counter { fail: true, passes: 0 };
        let (result, _) = runtime().block_on(dictate(ears, speech(1, 12), &paper));
        assert_eq!(result, Err("offline".to_string()));
    }

    #[test]
    fn silence_ends_without_asking_the_engine() {
        let paper = Paper::default();
        let ears = Counter { fail: true, passes: 0 };
        let (result, _) = runtime().block_on(dictate(ears, vec![3; SAMPLE_RATE], &paper));
        assert_eq!(result, Ok(()));
        assert_eq!(paper.text(), "");
    }

    struct Whisper {
        port: u16,
        language: String,
    }

    impl Ears for Whisper {
        fn stride(&self) -> usize {
            SAMPLE_RATE * 7 / 10
        }
        fn new_segment(&mut self) {}
        async fn hear(&mut self, samples: &[i16]) -> Result<String, String> {
            super::super::engine::ask_local(self.port, samples, &self.language, None)
                .await
                .map(|r| r.text)
                .map_err(|e| format!("{e:?}"))
        }
    }

    /// Needs a running whisper-server; prints when each word became visible.
    /// HELIUM_TEST_PORT, HELIUM_TEST_WAV (16 kHz mono), HELIUM_TEST_LANG.
    #[test]
    #[ignore]
    fn streams_a_real_recording() {
        let var = |name: &str| std::env::var(name).unwrap();
        let wav = std::fs::read(var("HELIUM_TEST_WAV")).unwrap();
        let audio: Vec<i16> = wav[44..]
            .chunks_exact(2)
            .map(|b| i16::from_le_bytes([b[0], b[1]]))
            .collect();
        let ears = Whisper {
            port: var("HELIUM_TEST_PORT").parse().unwrap(),
            language: var("HELIUM_TEST_LANG"),
        };
        let seconds = audio.len() as f32 / SAMPLE_RATE as f32;
        let paper = Paper::default();
        let begun = Instant::now();
        let (result, released) = runtime().block_on(dictate(ears, audio, &paper));
        let ended = begun.elapsed().as_secs_f32();
        println!("audio {seconds:.1}s, result {result:?}, done {ended:.1}s, after release {:.1}s",
            ended - released.duration_since(begun).as_secs_f32());
        for (at, line) in lock_recover(&paper.shown).iter() {
            println!("shown {:.1}s  {line}", at.duration_since(begun).as_secs_f32());
        }
        println!("typed: {}", paper.text());
        assert_eq!(result, Ok(()));
    }

    #[test]
    fn titles_end_at_a_word() {
        assert_eq!(note_title("  كلام   قصير "), "كلام قصير");
        let long = "one two three four five six seven eight nine ten eleven twelve";
        let title = note_title(long);
        assert!(long.starts_with(&title) && title.chars().count() <= 48);
        assert!(title.ends_with("ten"), "{title}");
        assert_eq!(note_title(&"x".repeat(100)).len(), 64);
    }
}
