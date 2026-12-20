fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=native/monitor.m");
        println!("cargo:rerun-if-changed=native/compositor.m");
        cc::Build::new()
            .file("native/monitor.m")
            .file("native/compositor.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .flag("-Wno-deprecated-declarations")
            .compile("mk_monitor");
        for framework in [
            "AppKit",
            "AVFoundation",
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
