//! Decides where dictated text goes: the text field that has the caret, or a
//! note when there is none.

use std::time::Duration;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationTextPattern, IUIAutomationValuePattern,
    UIA_ComboBoxControlTypeId, UIA_DocumentControlTypeId, UIA_EditControlTypeId,
    UIA_IsReadOnlyAttributeId, UIA_TextPatternId, UIA_ValuePatternId, UIA_CONTROLTYPE_ID,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetForegroundWindow, GetGUIThreadInfo, GetWindowThreadProcessId, GUITHREADINFO,
};

/// Another program can take arbitrarily long to answer; dictation can't.
const PROBE_TIMEOUT: Duration = Duration::from_millis(900);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Focus {
    Editable,
    NotEditable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Route {
    /// Typed at the caret.
    Field,
    /// Shown in the notch and kept as a note.
    Note,
    Shelf,
    Task,
    Chat,
}

impl Route {
    pub fn as_str(self) -> &'static str {
        match self {
            Route::Field => "field",
            Route::Note => "note",
            Route::Shelf => "shelf",
            Route::Task => "task",
            Route::Chat => "ai-chat",
        }
    }
}

/// Destinations the user chose by name are kept. "At the caret" needs a field;
/// without one the text goes into a note instead of getting lost.
pub fn choose_route(destination: &str, focus: Focus) -> Route {
    match destination {
        "ai-chat" => Route::Chat,
        "note" => Route::Note,
        "shelf" => Route::Shelf,
        "task" => Route::Task,
        _ => match focus {
            Focus::Editable => Route::Field,
            Focus::NotEditable => Route::Note,
        },
    }
}

/// What could be learned about the focused control.
#[derive(Debug, Default, Clone)]
struct Facts {
    control: Option<UIA_CONTROLTYPE_ID>,
    enabled: bool,
    /// The control's value can't be changed. None: it doesn't say.
    value_read_only: Option<bool>,
    /// The text around the caret can't be changed. None: it doesn't say.
    text_read_only: Option<bool>,
    /// The program shows a system caret.
    caret: bool,
    class: String,
}

fn classify(facts: &Facts) -> Focus {
    // Terminals take typing without calling themselves editable.
    const TERMINALS: [&str; 5] = [
        "ConsoleWindowClass",
        "TermControl",
        "CASCADIA_HOSTING_WINDOW_CLASS",
        "mintty",
        "PuTTY",
    ];
    if TERMINALS.contains(&facts.class.as_str()) {
        return Focus::Editable;
    }
    let editable = match facts.control {
        Some(_) if !facts.enabled => false,
        // A page is a document too, and says it is read-only.
        Some(c) if c == UIA_EditControlTypeId => {
            facts.value_read_only != Some(true) && facts.text_read_only != Some(true)
        }
        Some(c) if c == UIA_DocumentControlTypeId => {
            facts.text_read_only == Some(false) || facts.value_read_only == Some(false)
        }
        Some(c) if c == UIA_ComboBoxControlTypeId => {
            facts.value_read_only == Some(false) && facts.text_read_only != Some(true)
        }
        // Rich editors in web pages are often plain groups.
        Some(_) => facts.text_read_only == Some(false),
        None => false,
    };
    let read_only = facts.value_read_only == Some(true) || facts.text_read_only == Some(true);
    if editable || (facts.caret && !read_only) {
        Focus::Editable
    } else {
        Focus::NotEditable
    }
}

fn class_of(hwnd: HWND) -> String {
    let mut buf = [0u16; 128];
    let len = unsafe { GetClassNameW(hwnd, &mut buf) }.max(0) as usize;
    String::from_utf16_lossy(&buf[..len])
}

fn read_facts(foreground: HWND) -> Facts {
    let mut facts = Facts {
        class: class_of(foreground),
        ..Default::default()
    };
    unsafe {
        let mut info = GUITHREADINFO {
            cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
            ..Default::default()
        };
        let thread = GetWindowThreadProcessId(foreground, None);
        if thread != 0 && GetGUIThreadInfo(thread, &mut info).is_ok() {
            facts.caret = !info.hwndCaret.is_invalid();
        }

        let _com = crate::utils::ComGuard::new_mta();
        let Ok(automation) = windows::Win32::System::Com::CoCreateInstance::<_, IUIAutomation>(
            &CUIAutomation,
            None,
            windows::Win32::System::Com::CLSCTX_INPROC_SERVER,
        ) else {
            return facts;
        };
        let Ok(element) = automation.GetFocusedElement() else {
            return facts;
        };
        facts.control = element.CurrentControlType().ok();
        facts.enabled = element.CurrentIsEnabled().is_ok_and(|v| v.as_bool());
        if let Ok(class) = element.CurrentClassName() {
            if class == "TermControl" {
                facts.class = class.to_string();
            }
        }
        facts.value_read_only = element
            .GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId)
            .and_then(|p| p.CurrentIsReadOnly())
            .ok()
            .map(|v| v.as_bool());
        facts.text_read_only = element
            .GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId)
            .and_then(|p| p.GetSelection())
            .and_then(|ranges| ranges.GetElement(0))
            .and_then(|range| range.GetAttributeValue(UIA_IsReadOnlyAttributeId))
            .ok()
            .and_then(|v| bool::try_from(&v).ok());
    }
    facts
}

pub fn foreground_window() -> isize {
    unsafe { GetForegroundWindow() }.0 as isize
}

/// Looks at the focused control. Browsers only build the tree this reads once
/// someone asks, so "no field" is asked again before it is believed.
pub async fn probe() -> Focus {
    let (tx, rx) = tokio::sync::oneshot::channel();
    // Its own thread: a program that doesn't answer must not hold up a worker.
    std::thread::spawn(move || {
        let mut focus = Focus::NotEditable;
        for attempt in 0..3 {
            if attempt > 0 {
                std::thread::sleep(Duration::from_millis(180));
            }
            focus = classify(&read_facts(unsafe { GetForegroundWindow() }));
            if focus == Focus::Editable {
                break;
            }
        }
        let _ = tx.send(focus);
    });
    match tokio::time::timeout(PROBE_TIMEOUT, rx).await {
        Ok(Ok(focus)) => focus,
        _ => Focus::NotEditable,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::UI::Accessibility::{
        UIA_ButtonControlTypeId, UIA_GroupControlTypeId, UIA_ListItemControlTypeId,
    };

    fn control(id: UIA_CONTROLTYPE_ID) -> Facts {
        Facts {
            control: Some(id),
            enabled: true,
            ..Default::default()
        }
    }

    #[test]
    fn caret_destination_follows_the_focus() {
        assert_eq!(choose_route("paste", Focus::Editable), Route::Field);
        assert_eq!(choose_route("paste", Focus::NotEditable), Route::Note);
    }

    #[test]
    fn named_destinations_ignore_the_focus() {
        for focus in [Focus::Editable, Focus::NotEditable] {
            assert_eq!(choose_route("note", focus), Route::Note);
            assert_eq!(choose_route("shelf", focus), Route::Shelf);
            assert_eq!(choose_route("task", focus), Route::Task);
            assert_eq!(choose_route("ai-chat", focus), Route::Chat);
        }
    }

    #[test]
    fn text_fields_are_editable_unless_read_only() {
        assert_eq!(classify(&control(UIA_EditControlTypeId)), Focus::Editable);
        let locked = Facts { value_read_only: Some(true), ..control(UIA_EditControlTypeId) };
        assert_eq!(classify(&locked), Focus::NotEditable);
        let disabled = Facts { enabled: false, ..control(UIA_EditControlTypeId) };
        assert_eq!(classify(&disabled), Focus::NotEditable);
    }

    #[test]
    fn a_web_page_is_not_a_field_but_a_document_editor_is() {
        let page = Facts { value_read_only: Some(true), ..control(UIA_DocumentControlTypeId) };
        assert_eq!(classify(&page), Focus::NotEditable);
        assert_eq!(classify(&control(UIA_DocumentControlTypeId)), Focus::NotEditable);
        let word = Facts { text_read_only: Some(false), ..control(UIA_DocumentControlTypeId) };
        assert_eq!(classify(&word), Focus::Editable);
        let rich = Facts { text_read_only: Some(false), ..control(UIA_GroupControlTypeId) };
        assert_eq!(classify(&rich), Focus::Editable);
    }

    #[test]
    fn buttons_lists_and_nothing_are_not_fields() {
        assert_eq!(classify(&control(UIA_ButtonControlTypeId)), Focus::NotEditable);
        assert_eq!(classify(&control(UIA_ListItemControlTypeId)), Focus::NotEditable);
        assert_eq!(classify(&Facts::default()), Focus::NotEditable);
    }

    #[test]
    fn carets_and_terminals_count() {
        let caret = Facts { caret: true, ..Default::default() };
        assert_eq!(classify(&caret), Focus::Editable);
        let viewer = Facts { caret: true, text_read_only: Some(true), ..Default::default() };
        assert_eq!(classify(&viewer), Focus::NotEditable);
        let console = Facts { class: "ConsoleWindowClass".into(), ..Default::default() };
        assert_eq!(classify(&console), Focus::Editable);
    }
}
