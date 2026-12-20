#!/bin/bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -f "$tmp/probe" "$tmp/fixture.mp4"; rmdir "$tmp"' EXIT
clang -fobjc-arc -fblocks -Wno-deprecated-declarations -O2 src-tauri/native/probe.m -framework Foundation -framework AVFoundation -framework CoreMedia -framework CoreVideo -framework CoreGraphics -framework VideoToolbox -framework CoreImage -framework QuartzCore -framework Metal -o "$tmp/probe"
ffmpeg -v error -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=3" -c:v libx264 -preset veryfast -g 60 -sc_threshold 0 -pix_fmt yuv420p "$tmp/fixture.mp4"
"$tmp/probe" "$tmp/fixture.mp4" hardware
"$tmp/probe" "$tmp/fixture.mp4" software
