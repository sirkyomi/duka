use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};

pub fn read(dir: &Path) -> Vec<PathBuf> {
    let Ok(bytes) = fs::read(dir.join("recent.json")) else {
        return vec![];
    };
    serde_json::from_slice::<Vec<PathBuf>>(&bytes)
        .unwrap_or_default()
        .into_iter()
        .filter(|p| p.is_absolute())
        .take(6)
        .collect()
}

pub fn resolve(dir: &Path, path: &Path) -> Result<PathBuf, String> {
    let p = read(dir)
        .into_iter()
        .find(|p| p == path)
        .ok_or("Bitte das Projekt über „Projekt öffnen“ auswählen.")?;
    if !p.join(".duka/project.json").is_file() || p.is_symlink() {
        return Err("Projekt nicht mehr am bisherigen Ort. Wähle den Ordner über „Projekt öffnen“ erneut aus.".into());
    }
    Ok(p)
}

pub fn update(dir: &Path, path: &Path, add: bool) -> io::Result<Vec<PathBuf>> {
    let mut paths = read(dir);
    paths.retain(|p| p != path);
    if add {
        paths.insert(0, path.to_owned());
        paths.truncate(6);
    }
    fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("recent-{}.tmp", std::process::id()));
    let mut opts = fs::OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut file = opts.open(&tmp)?;
    let result = file.write_all(&serde_json::to_vec(&paths)?);
    drop(file);
    if let Err(e) = result.and_then(|_| fs::rename(&tmp, dir.join("recent.json"))) {
        let _ = fs::remove_file(tmp);
        return Err(e);
    }
    Ok(paths)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn remembered_paths_only() {
        let dir = std::env::temp_dir().join(format!(
            "duka-recent-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        let item = |i: usize| dir.join(format!("work {i}/Design"));
        for i in 0..8 {
            update(&dir, &item(i), true).unwrap();
        }
        assert_eq!(read(&dir).len(), 6);
        let target = item(3);
        let index = target.join(".duka/project.json");
        assert!(resolve(&dir, &target).is_err());
        fs::create_dir_all(index.parent().unwrap()).unwrap();
        fs::write(&index, "{}").unwrap();
        assert_eq!(resolve(&dir, &target).unwrap(), target);
        assert_eq!(update(&dir, &target, true).unwrap()[0], target);
        assert_eq!(update(&dir, &target, false).unwrap().len(), 5);
        assert!(resolve(&dir, &target).is_err());
        assert!(index.exists());
        fs::write(dir.join("recent.json"), "broken").unwrap();
        assert!(read(&dir).is_empty());
        fs::remove_dir_all(dir).unwrap();
    }
}
