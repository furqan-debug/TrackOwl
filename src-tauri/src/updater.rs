// updater.rs — Phase 5: Auto-updater using tauri-plugin-updater
// Replaces: electron-updater (autoUpdater.checkForUpdatesAndNotify)
//
// Flow:
//   1. On app start (after 10s delay), check GitHub Releases for a newer version
//   2. If update available → show notification + dialog prompt
//   3. User clicks "Update" → download in background, show progress, restart

use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct UpdateStatus {
    pub available: bool,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub platform: String,
}

/// Check for updates via the endpoint configured in tauri.conf.json.
/// Emits "update-available" event to the frontend if a newer version exists.
/// Call this once on startup (in a background thread after a short delay).
pub async fn check_for_updates(app: AppHandle) {
    // Wait 3s after launch so we don't slow down startup
    tokio::time::sleep(std::time::Duration::from_secs(3)).await;

    loop {
        let updater: tauri_plugin_updater::Updater = match app.updater() {
            Ok(u) => u,
            Err(e) => {
                eprintln!("[updater] Failed to get updater: {}", e);
                tokio::time::sleep(std::time::Duration::from_secs(900)).await;
                continue;
            }
        };

        match updater.check().await {
            Ok(Some(update)) => {
                let status = UpdateStatus {
                    available: true,
                    version: Some(update.version.clone()),
                    notes: update.body.clone(),
                    platform: std::env::consts::OS.to_string(),
                };

                println!(
                    "[updater] ✅ Update available: v{} → v{}",
                    update.current_version,
                    update.version
                );

                // Emit to React frontend — the UI will show an update banner / forced overlay
                let _ = app.emit("update-available", &status);

                // Show native notification
                #[cfg(not(debug_assertions))]
                {
                    use tauri_plugin_notification::NotificationExt;
                    let _ = app
                        .notification()
                        .builder()
                        .title("TrackOwl — Update Available")
                        .body(format!(
                            "Version {} is ready. Open TrackOwl to install.",
                            update.version
                        ))
                        .show();
                }

                // Stop loop once update is detected
                break;
            }
            Ok(None) => {
                println!("[updater] App is up to date.");
            }
            Err(e) => {
                eprintln!("[updater] Update check failed: {}", e);
            }
        };

        // Check again every 15 minutes
        tokio::time::sleep(std::time::Duration::from_secs(900)).await;
    }
}

/// Download and install the pending update.
/// Called when the user confirms the update dialog in the frontend.
/// Emits "update-progress" events (0–100) then restarts the app.
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;

    let update = updater.check().await.map_err(|e| e.to_string())?;

    let update = match update {
        Some(u) => u,
        None => return Err("No update available".to_string()),
    };

    println!("[updater] Downloading v{}...", update.version);

    #[cfg(target_os = "linux")]
    if std::env::var_os("APPIMAGE").is_none() {
        return install_linux_package_update(&app, &update.version).await;
    }

    let mut downloaded = 0;
    let install_res: Result<(), tauri_plugin_updater::Error> = update
        .download_and_install(
            |chunk_length: usize, content_length: Option<u64>| {
                downloaded += chunk_length;
                if let Some(total) = content_length {
                    let pct = (downloaded as f64 / total as f64 * 100.0) as u32;
                    let _ = app.emit("update-progress", pct);
                }
            },
            || {
                println!("[updater] Download complete — restarting...");
                let _ = app.emit("update-progress", 100u32);
            },
        )
        .await;
    
    install_res.map_err(|e| e.to_string())?;

    app.restart();
}

#[cfg(target_os = "linux")]
async fn install_linux_package_update(app: &AppHandle, version: &str) -> Result<(), String> {
    use std::io::{Read, Write};
    use std::process::Command;

    enum LinuxPkgKind {
        Deb,
        Rpm,
    }

    let is_deb = Command::new("dpkg")
        .args(["-s", "track-owl"])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
        || Command::new("dpkg")
            .args(["-s", "digireps-tracker"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);

    let is_rpm = !is_deb
        && (Command::new("rpm")
            .args(["-q", "track-owl"])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false)
            || Command::new("rpm")
                .args(["-q", "digireps-tracker"])
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false));

    let pkg_kind = if is_deb {
        LinuxPkgKind::Deb
    } else if is_rpm {
        LinuxPkgKind::Rpm
    } else {
        return Err(
            "Automatic updates on Linux require an AppImage, .deb, or .rpm installation. Please download the latest release manually."
                .to_string(),
        );
    };

    let (url, filename) = match pkg_kind {
        LinuxPkgKind::Deb => (
            format!(
                "https://github.com/furqan-debug/TrackOwl/releases/download/v{}/TrackOwl_{}_amd64.deb",
                version, version
            ),
            format!("TrackOwl_{}_amd64.deb", version),
        ),
        LinuxPkgKind::Rpm => (
            format!(
                "https://github.com/furqan-debug/TrackOwl/releases/download/v{}/TrackOwl-{}-1.x86_64.rpm",
                version, version
            ),
            format!("TrackOwl-{}-1.x86_64.rpm", version),
        ),
    };

    let dest_path = std::env::temp_dir().join(&filename);
    let dest_str = dest_path.to_string_lossy().to_string();
    let app_clone = app.clone();
    let url_clone = url.clone();
    let dest_clone = dest_path.clone();

    println!("[updater] Downloading Linux package from {}", url);

    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let resp = ureq::get(&url_clone)
            .call()
            .map_err(|e| format!("Failed to download update package: {}", e))?;

        let total_size: Option<u64> = resp
            .header("Content-Length")
            .and_then(|s| s.parse::<u64>().ok());

        let mut reader = resp.into_reader();
        let mut file = std::fs::File::create(&dest_clone)
            .map_err(|e| format!("Failed to create temp installer file: {}", e))?;

        let mut buf = [0u8; 65536];
        let mut downloaded: u64 = 0;

        loop {
            let n = reader
                .read(&mut buf)
                .map_err(|e| format!("Download interrupted: {}", e))?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n])
                .map_err(|e| format!("Failed to write update file: {}", e))?;
            downloaded += n as u64;

            if let Some(total) = total_size {
                if total > 0 {
                    // Cap download phase at 90% so 90->100 represents package installation
                    let pct = ((downloaded as f64 / total as f64) * 90.0) as u32;
                    let _ = app_clone.emit("update-progress", pct.min(90));
                }
            }
        }

        Ok(())
    })
    .await
    .map_err(|e| format!("Download task failed: {}", e))??;

    let _ = app.emit("update-progress", 95u32);
    println!("[updater] Installing Linux package via pkexec: {}", dest_str);

    let install_result = tokio::task::spawn_blocking(move || -> Result<(), String> {
        let output = match pkg_kind {
            LinuxPkgKind::Deb => Command::new("pkexec")
                .args(["dpkg", "-i", &dest_str])
                .output(),
            LinuxPkgKind::Rpm => Command::new("pkexec")
                .args(["rpm", "-Uvh", "--replacepkgs", &dest_str])
                .output(),
        };

        let _ = std::fs::remove_file(&dest_path);

        match output {
            Ok(out) if out.status.success() => Ok(()),
            Ok(out) => {
                let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
                if out.status.code() == Some(126) {
                    Err("Authentication was cancelled. Please retry and enter your password to install the update.".to_string())
                } else if stderr.is_empty() {
                    Err(format!("Package installer exited with status {}", out.status))
                } else {
                    Err(format!("Package installation failed: {}", stderr))
                }
            }
            Err(e) => Err(format!(
                "Could not launch pkexec to install the update ({}). Please download and install manually.",
                e
            )),
        }
    })
    .await
    .map_err(|e| format!("Install task failed: {}", e))?;

    install_result?;

    println!("[updater] Linux package installed — restarting...");
    let _ = app.emit("update-progress", 100u32);
    app.restart();
}
