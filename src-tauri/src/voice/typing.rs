//! Types text at the caret as Unicode key events. The clipboard is not
//! involved, so there is nothing to save or restore.

use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, VIRTUAL_KEY, VK_LCONTROL, VK_LMENU,
    VK_LSHIFT, VK_LWIN, VK_RCONTROL, VK_RMENU, VK_RSHIFT, VK_RWIN,
};

/// Unassigned key: pressed before Win or Alt is let go, it keeps that release
/// from opening the Start menu or a menu bar.
const MASK_KEY: VIRTUAL_KEY = VIRTUAL_KEY(0xE8);
const UNITS_PER_BATCH: usize = 64;

fn key(vk: VIRTUAL_KEY, scan: u16, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: scan,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

/// Lets go of the modifiers of a shortcut that is still held: with them down,
/// the text would be read as shortcuts.
fn release_events(held: &[VIRTUAL_KEY]) -> Vec<INPUT> {
    if held.is_empty() {
        return Vec::new();
    }
    let mut events = vec![
        key(MASK_KEY, 0, KEYBD_EVENT_FLAGS(0)),
        key(MASK_KEY, 0, KEYEVENTF_KEYUP),
    ];
    for &vk in held {
        let extended = [VK_LWIN, VK_RWIN, VK_RCONTROL, VK_RMENU].contains(&vk);
        let flags = if extended {
            KEYEVENTF_KEYUP | KEYEVENTF_EXTENDEDKEY
        } else {
            KEYEVENTF_KEYUP
        };
        events.push(key(vk, 0, flags));
    }
    events
}

fn text_events(units: &[u16]) -> Vec<INPUT> {
    units
        .iter()
        .flat_map(|&unit| {
            [
                key(VIRTUAL_KEY(0), unit, KEYEVENTF_UNICODE),
                key(VIRTUAL_KEY(0), unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP),
            ]
        })
        .collect()
}

/// A line break could send a message or run a command, so it becomes a space.
fn typeable(text: &str) -> Vec<u16> {
    text.chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect::<String>()
        .encode_utf16()
        .collect()
}

/// Returns false when Windows took none or only some of the events.
pub fn type_text(text: &str) -> bool {
    let units = typeable(text);
    let held: Vec<VIRTUAL_KEY> = [
        VK_LWIN, VK_RWIN, VK_LMENU, VK_RMENU, VK_LCONTROL, VK_RCONTROL, VK_LSHIFT, VK_RSHIFT,
    ]
    .into_iter()
    .filter(|vk| (unsafe { GetAsyncKeyState(vk.0 as i32) } as u16 & 0x8000) != 0)
    .collect();
    let mut events = release_events(&held);
    for (i, batch) in units.chunks(UNITS_PER_BATCH).enumerate() {
        if i > 0 {
            // Some programs drop events that arrive faster than they read them.
            std::thread::sleep(std::time::Duration::from_millis(8));
        }
        events.extend(text_events(batch));
        // One call: no other key press can land between these events.
        let sent = unsafe { SendInput(&events, std::mem::size_of::<INPUT>() as i32) };
        if sent as usize != events.len() {
            return false;
        }
        events.clear();
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(input: &INPUT) -> (u16, u16, bool) {
        let ki = unsafe { input.Anonymous.ki };
        (ki.wVk.0, ki.wScan, ki.dwFlags.contains(KEYEVENTF_KEYUP))
    }

    #[test]
    fn a_held_shortcut_is_masked_before_it_is_released() {
        let events: Vec<_> = release_events(&[VK_LWIN, VK_LMENU]).iter().map(parts).collect();
        assert_eq!(
            events,
            [
                (MASK_KEY.0, 0, false),
                (MASK_KEY.0, 0, true),
                (VK_LWIN.0, 0, true),
                (VK_LMENU.0, 0, true),
            ]
        );
        assert!(release_events(&[]).is_empty());
    }

    #[test]
    fn arabic_and_emoji_are_typed_as_utf16_without_line_breaks() {
        assert_eq!(typeable("أ\nb"), [0x0623, 0x20, 0x62]);
        let events: Vec<_> = text_events(&typeable("😀")).iter().map(parts).collect();
        assert_eq!(
            events,
            [(0, 0xD83D, false), (0, 0xD83D, true), (0, 0xDE00, false), (0, 0xDE00, true)]
        );
    }
}
