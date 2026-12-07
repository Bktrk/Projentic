#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let mut args = std::env::args().skip(1);
    if args.next().as_deref() == Some("fps") {
        if let Err(error) = projentic_lib::run_fps_cli(args.next().as_deref()) {
            eprintln!("{error}");
            std::process::exit(1);
        }
        return;
    }
    projentic_lib::run();
}
