use std::{
    env, fs,
    io::{self, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
};

#[allow(dead_code)]
#[rustfmt::skip]
mod js_fallback;

const START: &str = "// ==UserScript==";
const END: &str = "// ==/UserScript==";
const STUB: &str =
    "\n// Metadata-only file for Tampermonkey/Violentmonkey update checks.\nvoid 0;\n";

struct Build {
    entry: String,
    outdir: Option<String>,
    metadata_only: bool,
}

fn metadata_build(args: &[String]) -> Option<Build> {
    let mut entry = None;
    let mut outdir = None;
    let mut meta = false;
    let mut metadata_only = false;
    let mut args = args.iter();
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--meta" if !meta => meta = true,
            "--meta-only" if !metadata_only => metadata_only = true,
            "--outdir" if outdir.is_none() => {
                let value = args.next()?;
                if value.is_empty() || value.starts_with('-') {
                    return None;
                }
                outdir = Some(value.clone());
            }
            _ if arg.starts_with("--outdir=") && outdir.is_none() && arg.len() > 9 => {
                outdir = Some(arg[9..].to_owned())
            }
            _ if entry.is_none()
                && !arg.starts_with('-')
                && arg.ends_with(".user.ts")
                && !arg.contains('*') =>
            {
                entry = Some(arg.clone())
            }
            _ => return None,
        }
    }
    if (!meta && !metadata_only)
        || (!metadata_only && entry.as_deref().is_some_and(|p: &str| p.contains('\\')))
    {
        return None;
    }
    Some(Build {
        entry: entry?,
        outdir,
        metadata_only,
    })
}

fn banner(source: &str) -> Option<&str> {
    let start = source.find(START)?;
    let length = START.len() + source[start + START.len()..].find(END)? + END.len();
    let end = start + length;
    Some(&source[start..end + usize::from(source[end..].starts_with('\n'))])
}

fn start_compiler(root: &Path, build: &Build) -> io::Result<Child> {
    #[cfg(windows)]
    let program = js_fallback::runtime_path("bun").ok_or(io::ErrorKind::NotFound)?;
    #[cfg(not(windows))]
    let program = "bun";
    let mut command = Command::new(program);
    command.arg(root.join("compile.mjs")).arg(&build.entry);
    if let Some(dir) = &build.outdir {
        command.arg(format!("--outdir={dir}"));
    }
    command.stdin(Stdio::piped()).spawn()
}

fn compile(root: &Path, build: &Build, banner: &str) -> Result<i32, String> {
    let mut child = match start_compiler(root, build) {
        Ok(child) => child,
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            eprintln!("userbuild requires Bun to compile a userscript; --meta-only runs on Node.");
            return Ok(127);
        }
        Err(e) => return Err(e.to_string()),
    };
    let wrote = child
        .stdin
        .take()
        .expect("piped stdin")
        .write_all(banner.as_bytes());
    let status = child.wait().map_err(|e| e.to_string())?;
    if !status.success() {
        return Ok(status.code().unwrap_or(1));
    }
    wrote.map_err(|e| e.to_string())?;
    Ok(0)
}

fn run(build: &Build) -> Result<i32, String> {
    let data = match fs::read(&build.entry) {
        Ok(data) => data,
        Err(_) if !build.metadata_only => js_fallback::run("dist/cli.mjs"),
        Err(_) => return Err(format!("cannot read userscript: {}", build.entry)),
    };
    let source = String::from_utf8_lossy(&data);
    let banner = match banner(&source) {
        Some(s) => s,
        None if !build.metadata_only => js_fallback::run("dist/cli.mjs"),
        None => return Err(format!("no userscript meta found in {}", build.entry)),
    };
    if !build.metadata_only {
        let root = js_fallback::package_root()
            .ok_or("Install the npm package to use the Bun compiler.")?;
        let code = compile(&root, build, banner)?;
        if code != 0 {
            return Ok(code);
        }
    }
    let output = PathBuf::from(build.outdir.as_deref().unwrap_or("."));
    let name = Path::new(&build.entry)
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(|s| s.strip_suffix(".user.ts"))
        .ok_or("Invalid userscript file name")?;
    fs::create_dir_all(&output).map_err(|e| e.to_string())?;
    fs::write(
        output.join(format!("{name}.meta.js")),
        format!("{banner}{STUB}"),
    )
    .map_err(|e| e.to_string())?;
    Ok(0)
}

fn main() {
    let args: Option<Vec<_>> = env::args_os()
        .skip(1)
        .map(|v| v.into_string().ok())
        .collect();
    let Some(build) = args.as_deref().and_then(metadata_build) else {
        js_fallback::run("dist/cli.mjs");
    };
    match run(&build) {
        Ok(code) => std::process::exit(code),
        Err(message) => {
            eprintln!("{message}");
            std::process::exit(1);
        }
    }
}
