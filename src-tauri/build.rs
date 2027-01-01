fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=native/agent-window.m");
        println!("cargo:rerun-if-changed=native/pool-import.m");
        println!("cargo:rerun-if-changed=native/monitor.m");
        println!("cargo:rerun-if-changed=native/workshop-speech.m");
        println!("cargo:rerun-if-changed=Info.plist");
        println!("cargo:rerun-if-changed=native/reverse-scrub.h");
        println!("cargo:rerun-if-changed=native/reverse-scrub.m");
        println!("cargo:rerun-if-changed=native/compositor.m");
        println!("cargo:rerun-if-changed=native/automation.h");
        println!("cargo:rerun-if-changed=native/timeline-mixer.m");
        cc::Build::new()
            .file("native/timeline-mixer.m")
            .file("native/agent-window.m")
            .file("native/pool-import.m")
            .file("native/monitor.m")
            .file("native/reverse-scrub.m")
            .file("native/compositor.m")
            .file("native/workshop-speech.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .flag("-Wno-deprecated-declarations")
            .compile("mk_monitor");
        for framework in [
            "AppKit",
            "AVFoundation",
            "Speech",
            "CoreMedia",
            "CoreVideo",
            "CoreImage",
            "Metal",
            "QuartzCore",
            "CoreGraphics",
        ] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
    }
    tauri_build::build();
}
