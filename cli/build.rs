use std::fs;
use std::path::Path;

/// rust-embed needs the web-dist folder to exist at compile time. The real UI
/// is copied in by scripts/build-web-into-cli.sh; when it hasn't been, drop in
/// a placeholder so `cargo build` works on a fresh clone without Node.
fn main() {
    let dir = Path::new("web-dist");
    if !dir.exists() {
        fs::create_dir_all(dir).expect("create web-dist");
    }
    let index = dir.join("index.html");
    if !index.exists() {
        fs::write(
            index,
            "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Prompt2Prompt</title></head>\
             <body style=\"font-family:system-ui;background:#0b0d10;color:#e8ecef;padding:3rem\">\
             <h1>Web UI not bundled</h1>\
             <p>This binary was built without the web UI. From the repo root run:</p>\
             <pre>cd web &amp;&amp; npm ci &amp;&amp; cd ..\n./scripts/build-web-into-cli.sh\ncd cli &amp;&amp; cargo build --release</pre>\
             <p>The API endpoints under <code>/api</code> still work.</p></body></html>",
        )
        .expect("write placeholder index.html");
    }
    println!("cargo:rerun-if-changed=web-dist");
}
