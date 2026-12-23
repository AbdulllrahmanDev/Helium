//! Process list snapshots and process tree termination.

use std::collections::{HashMap, HashSet, VecDeque};
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};

pub struct ProcessEntry {
    pub pid: u32,
    pub parent_pid: u32,
    /// Lowercase executable name, such as `code.exe`.
    pub exe: String,
}

/// Every running process, or `None` if Windows refused the snapshot.
pub fn snapshot() -> Option<Vec<ProcessEntry>> {
    let mut processes = Vec::new();
    unsafe {
        let handle = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut more = Process32FirstW(handle, &mut entry).is_ok();
        while more {
            let len = entry
                .szExeFile
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(entry.szExeFile.len());
            processes.push(ProcessEntry {
                pid: entry.th32ProcessID,
                parent_pid: entry.th32ParentProcessID,
                exe: String::from_utf16_lossy(&entry.szExeFile[..len]).to_lowercase(),
            });
            more = Process32NextW(handle, &mut entry).is_ok();
        }
        let _ = CloseHandle(handle);
    }
    (!processes.is_empty()).then_some(processes)
}

/// `root_pid` and its descendants, children before parents.
fn descendants_first(root_pid: u32, processes: &[ProcessEntry]) -> Vec<u32> {
    let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
    for p in processes {
        children.entry(p.parent_pid).or_default().push(p.pid);
    }

    let mut order = Vec::new();
    let mut visited = HashSet::from([root_pid]);
    let mut queue = VecDeque::from([root_pid]);
    while let Some(pid) = queue.pop_front() {
        order.push(pid);
        for &kid in children.get(&pid).into_iter().flatten() {
            if visited.insert(kid) {
                queue.push_back(kid);
            }
        }
    }
    order.reverse();
    order
}

/// Ends a process and everything it started, children first so their handles
/// close cleanly.
pub fn terminate_tree(root_pid: u32) {
    let processes = snapshot().unwrap_or_default();
    for pid in descendants_first(root_pid, &processes) {
        unsafe {
            if let Ok(handle) = OpenProcess(PROCESS_TERMINATE, false, pid) {
                let _ = TerminateProcess(handle, 1);
                let _ = CloseHandle(handle);
            }
        }
    }
}

/// Ends a child process with its whole tree and reaps it.
pub fn kill_child_tree(child: &mut std::process::Child) {
    // Once a child has been reaped its PID can belong to another process.
    if matches!(child.try_wait(), Ok(Some(_))) {
        return;
    }
    terminate_tree(child.id());
    let _ = child.kill();
    let _ = child.wait();
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(pid: u32, parent_pid: u32) -> ProcessEntry {
        ProcessEntry {
            pid,
            parent_pid,
            exe: String::new(),
        }
    }

    #[test]
    fn orders_children_before_parents_and_ignores_strangers() {
        let list = [entry(10, 1), entry(11, 10), entry(12, 11), entry(99, 1)];
        assert_eq!(descendants_first(10, &list), vec![12, 11, 10]);
    }

    #[test]
    fn survives_parent_cycles_from_reused_pids() {
        let list = [entry(10, 11), entry(11, 10)];
        assert_eq!(descendants_first(10, &list), vec![11, 10]);
    }

    #[test]
    fn snapshot_contains_this_process() {
        let me = std::process::id();
        assert!(snapshot().unwrap().iter().any(|p| p.pid == me));
    }
}
