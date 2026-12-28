// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! The window, and the commands that `src/lib/shell.ts` calls.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use sound_studio::files;
use sound_studio::link::{Link, Message};
use sound_studio::practice::{self, Step};
use std::sync::Mutex;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

/// The open USB link; one unit at a time.
#[derive(Default)]
struct Usb(Mutex<Option<Link>>);

// TRLC-LINKS: REQ-SND-752
#[tauri::command(async)]
fn usb_open(on: Channel<Message>, usb: State<Usb>) -> Result<(), String> {
    let mut link = held(&usb)?;
    *link = None; // the one before has the interface as long as it is there
    *link = Some(Link::open(move |m| on.send(m).is_ok())?);
    Ok(())
}
// TRLC-LINKS: REQ-SND-752
#[tauri::command(async)]
fn usb_send(frame: Vec<u8>, usb: State<Usb>) -> Result<(), String> {
    let mut link = held(&usb)?;
    link.as_mut().ok_or("No unit is connected.")?.send(&frame)
}
// TRLC-LINKS: REQ-SND-734, REQ-SND-752
#[tauri::command(async)]
fn usb_close(usb: State<Usb>) -> Result<(), String> {
    *held(&usb)? = None;
    Ok(())
}
// TRLC-LINKS: REQ-SND-752
fn held<'a>(usb: &'a State<Usb>) -> Result<std::sync::MutexGuard<'a, Option<Link>>, String> {
    usb.0.lock().map_err(|e| e.to_string())
}

// TRLC-LINKS: REQ-SND-750, REQ-SND-751
#[tauri::command(async)]
fn practice_update(package: Option<Vec<u8>>, cut: bool, on: Channel<Step>) -> Result<(), String> {
    practice::run(package.as_deref(), cut, move |s| {
        // A closed window takes no more messages; the run then ends by itself.
        let _closed = on.send(s);
    })
}
// TRLC-LINKS: REQ-SND-751
#[tauri::command]
fn practice_update_stop() {
    practice::stop();
}

/// Gives back where the file is.
// TRLC-LINKS: REQ-SND-673
#[tauri::command(async)]
fn save_file(name: String, data: Vec<u8>, app: AppHandle) -> Result<String, String> {
    let folder = app.path().download_dir().map_err(|e| e.to_string())?;
    let path = files::save(&folder, &name, &data).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

// ENGMODEL-LINKS: IF-SND-STUDIO-UI
// TRLC-LINKS: REQ-SND-700
fn main() {
    tauri::Builder::default()
        .manage(Usb::default())
        .invoke_handler(tauri::generate_handler![
            usb_open,
            usb_send,
            usb_close,
            practice_update,
            practice_update_stop,
            save_file
        ])
        .run(tauri::generate_context!())
        .expect("the window of the app could not be opened");
}
