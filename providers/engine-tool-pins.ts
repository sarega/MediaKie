// The Mac runtime relinks dylibs and signs each executable. Keep the
// packaged pins separate from the Homebrew tool hashes.
export const bundledEngineTools={
  node:'d2f6e75ab94026636cfa082fe44705b54e917decd7bde5b11f8d41a102a97680',
  ffmpeg:'57007335616e3834bc8db1cb26cc492f1397e524294d71578ab23b351d1cf0bc',
  ffprobe:'8c2156331b2826a04e44d738bf3db0e03a43ad7675e8a69b5b081ecafbe6ca0f',
} as const;
