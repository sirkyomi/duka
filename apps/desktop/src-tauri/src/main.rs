#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod canvas_browser;
mod recent;
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{ChildStdin, Command, Stdio},
    sync::Mutex,
};
use tauri::{ipc::Channel, Manager};

#[derive(Default)]
struct Workspace {
    recovery: Mutex<Option<PathBuf>>,
    folder: Mutex<Option<PathBuf>>,
    running: Mutex<Option<ChildStdin>>,
    serial: Mutex<()>,
}

#[tauri::command]
fn stamp(state: tauri::State<Workspace>) -> Option<String> {
    let guard = state.folder.try_lock().ok()?;
    let path = guard.as_ref()?.join(".duka/project.json");
    let time = path.metadata().ok()?.modified().ok()?;
    Some(
        time.duration_since(std::time::UNIX_EPOCH)
            .ok()?
            .as_nanos()
            .to_string(),
    )
}

#[tauri::command]
fn cancel(state: tauri::State<Workspace>) {
    if let Some(input) = state.running.lock().unwrap().as_mut() {
        let _ = writeln!(input, "cancel");
    }
}

fn run(
    app: tauri::AppHandle,
    action: String,
    data: Value,
    progress: Channel<String>,
) -> Result<Value, String> {
    let shared = app
        .path()
        .local_data_dir()
        .map_err(|e| e.to_string())?
        .join("duka");
    if action == "recent" {
        return Ok(json!(recent::read(&shared)));
    }
    let state = app.state::<Workspace>();
    let _exclusive = state
        .serial
        .try_lock()
        .map_err(|_| "Duka ist beschäftigt.")?;
    let recent_path = || {
        data["recentPath"]
            .as_str()
            .map(std::path::Path::new)
            .ok_or("Kein Projekt gewählt.")
    };
    if action == "forgetRecent" {
        return recent::update(&shared, recent_path()?, false)
            .map(|paths| json!(paths))
            .map_err(|_| "Projektliste konnte nicht gespeichert werden.".into());
    }
    let is_en = data["locale"].as_str() == Some("en");
    let mut folder = state.folder.lock().unwrap();
    let mut selected = folder.clone();
    let switching = matches!(action.as_str(), "open" | "create" | "reopen" | "recover");
    let mut recovery = state.recovery.lock().unwrap();
    if action == "recoveryList" {
        let title = if is_en {
            "Select a quiet backup of the project folder"
        } else {
            "Ruhende Sicherung des Projektordners wählen"
        };
        *recovery = rfd::FileDialog::new().set_title(title).pick_folder();
        if recovery.is_none() {
            return Ok(Value::Null);
        }
    } else if action == "reopen" {
        selected = Some(recent::resolve(&shared, recent_path()?)?);
    } else if switching {
        let title = if action == "open" {
            if is_en {
                "Open Duka project"
            } else {
                "Duka-Projekt öffnen"
            }
        } else if action == "recover" {
            if is_en {
                "Choose an empty folder outside the backup"
            } else {
                "Leeren Ordner außerhalb der Sicherung wählen"
            }
        } else if is_en {
            "Choose folder for new project"
        } else {
            "Ordner für neues Projekt wählen"
        };
        selected = rfd::FileDialog::new().set_title(title).pick_folder();
        if selected.is_none() {
            return Ok(Value::Null);
        }
    }
    let export_path = if action == "export" {
        let format = match data["format"].as_str() {
            Some(ext @ ("png" | "svg" | "html" | "jsx")) => ext,
            _ => {
                return Err(if is_en {
                    "Unknown export format.".into()
                } else {
                    "Unbekanntes Exportformat.".into()
                })
            }
        };
        let title = if is_en {
            "Export screen"
        } else {
            "Screen exportieren"
        };
        let Some(mut path) = rfd::FileDialog::new()
            .set_title(title)
            .add_filter(format.to_uppercase(), &[format])
            .set_file_name(format!(
                "Duka-{}.{}",
                data["version"].as_u64().unwrap_or_default(),
                format
            ))
            .save_file()
        else {
            return Ok(Value::Null);
        };
        if path.extension().is_none() {
            path.set_extension(format);
        }
        Some(path)
    } else {
        None
    };
    let root = app.path().resource_dir().map_err(|e| e.to_string())?;
    let mut child = host_command(&root, "host/main.mjs")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Duka-Laufzeit: {e}"))?;
    let mut input = child.stdin.take().unwrap();
    let host_action = if action == "reopen" {
        "open"
    } else {
        action.as_str()
    };
    let browser_bridge = if action == "generate" {
        canvas_browser::ensure_bridge_started(&app)
            .ok()
            .map(|(port, token)| json!({ "port": port, "token": token }))
    } else {
        None
    };
    let request = json!({"action":host_action,"source":recovery.as_ref(),"exportPath":export_path,"data":data,"folder":selected,"shared":shared,"browserBridge":browser_bridge});
    let mut slot = state.running.lock().unwrap();
    writeln!(input, "{request}").map_err(|e| e.to_string())?;
    *slot = Some(input);
    drop(slot);
    let mut result = Err("Duka-Prozess wurde unterbrochen.".to_string());
    for line in BufReader::new(child.stdout.take().unwrap())
        .lines()
        .map_while(Result::ok)
    {
        let Ok(message) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if let Some(status) = message["progress"].as_str() {
            let _ = progress.send(status.to_owned());
        } else if let Some(error) = message["error"].as_str() {
            result = Err(error.to_owned());
        } else if let Some(value) = message.get("result") {
            result = Ok(value.clone());
        }
    }
    state.running.lock().unwrap().take();
    let status = child.wait().map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("Duka-Prozess fehlgeschlagen.".into());
    }
    if let Ok(value) = &mut result {
        if switching {
            if let Some(path) = selected.as_ref() {
                value["openedPath"] = json!(path);
                match recent::update(&shared, path, true) {
                    Ok(paths) => value["recent"] = json!(paths),
                    Err(_) => {
                        value["recentError"] = json!(
                            "Projekt geöffnet. Die Projektliste konnte nicht gespeichert werden."
                        )
                    }
                }
            }
        }
        *folder = selected;
    }
    result
}

#[tauri::command]
async fn request(
    app: tauri::AppHandle,
    action: String,
    data: Value,
    progress: Channel<String>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || run(app, action, data, progress))
        .await
        .map_err(|e| e.to_string())?
}

fn normalize_root(root: &std::path::Path) -> PathBuf {
    #[cfg(windows)]
    if let Some(raw) = root.to_str() {
        if let Some(rest) = raw.strip_prefix(r"\\?\") {
            let bytes = rest.as_bytes();
            if bytes.len() >= 3
                && bytes[0].is_ascii_alphabetic()
                && bytes[1] == b':'
                && (bytes[2] == b'\\' || bytes[2] == b'/')
            {
                return PathBuf::from(rest);
            }
        }
    }
    root.to_path_buf()
}

fn host_command(root: &std::path::Path, script: &str) -> Command {
    let root = normalize_root(root);
    let runtime = if cfg!(windows) { "node.exe" } else { "node" };
    let mut command = Command::new(root.join("seed").join(runtime));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    command
        .current_dir(&root)
        .arg(root.join(script))
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH");
    command
}

fn main() {
    let context = tauri::generate_context!();
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--self-test")) {
        let root =
            tauri::utils::platform::resource_dir(context.package_info(), &Default::default())
                .expect("Duka resources");
        let status = host_command(&root, "host/selftest.mjs")
            .stdin(Stdio::null())
            .status()
            .expect("Duka self-test");
        std::process::exit(status.code().unwrap_or(1));
    }
    let app = tauri::Builder::default()
        .manage(Workspace::default())
        .manage(canvas_browser::CanvasBrowserState::default())
        .invoke_handler(tauri::generate_handler![
            request,
            cancel,
            stamp,
            canvas_browser::canvas_browser_subscribe,
            canvas_browser::canvas_browser_create,
            canvas_browser::canvas_browser_sync,
            canvas_browser::canvas_browser_navigate,
            canvas_browser::canvas_browser_nav_action,
            canvas_browser::canvas_browser_capture,
            canvas_browser::canvas_browser_close,
            canvas_browser::canvas_browser_close_all
        ])
        .build(context)
        .expect("Duka konnte nicht starten");
    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            canvas_browser::close_all_browsers(app_handle);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::normalize_root;
    use std::path::Path;

    #[test]
    fn strips_windows_verbatim_drive_prefix() {
        let input = Path::new(r"\\?\C:\Program Files\Duka Café");
        let output = normalize_root(input);
        #[cfg(windows)]
        assert_eq!(output, Path::new(r"C:\Program Files\Duka Café"));
        #[cfg(not(windows))]
        assert_eq!(output, input);
    }
}
