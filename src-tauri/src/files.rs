// ENGMODEL-OWNER-UNIT: FU-SND-STUDIO
//! Files that the user saves: they go to the folder for downloads, beside what is there.

use std::fs::{remove_file, File, OpenOptions};
use std::io::{Error, ErrorKind, Result, Write};
use std::path::{Path, PathBuf};

/// Names to try before giving up.
const TRIES: u32 = 1000;

/// Writes a file under a name that is free, and gives back where it is. On an error nothing is left.
// TRLC-LINKS: REQ-SND-673
pub fn save(folder: &Path, name: &str, data: &[u8]) -> Result<PathBuf> {
    let (mut file, path) = create(folder, name)?;
    let written = file.write_all(data).and_then(|()| file.sync_all());
    if let Err(e) = written {
        // The error of the writing is the one that counts.
        let _left = remove_file(&path);
        return Err(e);
    }
    Ok(path)
}
// TRLC-LINKS: REQ-SND-673
fn create(folder: &Path, name: &str) -> Result<(File, PathBuf)> {
    let plain = Path::new(name);
    if plain.file_name() != Some(plain.as_os_str()) {
        return Err(Error::new(
            ErrorKind::InvalidInput,
            "The name of the file is not a plain name.",
        ));
    }
    for n in 1..=TRIES {
        let path = folder.join(numbered(plain, n));
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => return Ok((file, path)),
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e),
        }
    }
    Err(ErrorKind::AlreadyExists.into())
}
/// `a.ohx`, then `a (2).ohx`.
// TRLC-LINKS: REQ-SND-673
fn numbered(name: &Path, n: u32) -> String {
    let part = |s: Option<&std::ffi::OsStr>| s.unwrap_or_default().to_string_lossy().into_owned();
    let (stem, ext) = (part(name.file_stem()), part(name.extension()));
    let end = if ext.is_empty() {
        ext
    } else {
        format!(".{ext}")
    };
    if n == 1 {
        format!("{stem}{end}")
    } else {
        format!("{stem} ({n}){end}")
    }
}

#[cfg(test)]
mod tests {
    use super::save;
    use std::fs::{read, read_dir};

    // TRLC-LINKS: REQ-SND-673
    #[test]
    fn a_file_goes_beside_what_is_there() {
        let folder = tempfile::tempdir().unwrap();
        let first = save(folder.path(), "a.ohx", b"one").unwrap();
        let second = save(folder.path(), "a.ohx", b"two").unwrap();
        assert_eq!(first, folder.path().join("a.ohx"));
        assert_eq!(second, folder.path().join("a (2).ohx"));
        assert_eq!(
            (read(first).unwrap(), read(second).unwrap()),
            (b"one".to_vec(), b"two".to_vec())
        );
    }
    // TRLC-LINKS: REQ-SND-673
    #[test]
    fn a_name_with_a_folder_is_refused() {
        let folder = tempfile::tempdir().unwrap();
        for name in ["../a", "/a", "b/a", "", ".."] {
            assert!(save(folder.path(), name, b"x").is_err(), "{name}");
        }
        assert_eq!(read_dir(folder.path()).unwrap().count(), 0);
    }
    // TRLC-LINKS: REQ-SND-673
    #[test]
    fn a_folder_that_is_missing_is_an_error() {
        let folder = tempfile::tempdir().unwrap();
        assert!(save(&folder.path().join("gone"), "a", b"x").is_err());
    }
}
