import type {Pack} from './engine-packs';

export const presetsPack:Pack={
  id:'bloodshot',title:'Bloodshot · Studio studies',version:'0.1.2-v1',folder:'bloodshot-0.1.2-v1',
  bytes:13642656,files:5,hash:'04e1ee7ed32a9a1f6ef2b344b0010ab37d66f7d691bd2299935a3de8334762cc',
  dependencies:'Metal · FFmpeg 9.0.2',license:'MIT · THIRD-PARTY-NOTICES.md',source:'SceneSpec/1',
  capabilities:['Island Run','Runabout','Reading Room','PNG','H.264','GLB']
};
export const compilerScratchBytes=1450*1024*1024;
export const compilerPack:Pack={
  id:'blood',title:'Blood · Scene compiler',version:'0.0.23-f3fc22cb0',folder:'blood-compiler-0.0.23-f3fc22cb0',
  bytes:278903421,files:2532,hash:'8c4c69a5e75eb39f95df4af3e968df89e34e9ad6494014f1160dba9fb28163e4',
  dependencies:'Bloodshot 0.1.2 · Apple clang · Metal · FFmpeg 9.0.2',license:'MIT · THIRD-PARTY-NOTICES.md',
  source:'SceneSpec/1',capabilities:['Camera Lab','PNG','H.264','GLB']
};
export const presetDigest='1679b40cdf0d3c30b2df264a3b6f866e12c3e583e2155bcdff8cd79af9da8a0c';
export const templateDigest='c65198ce82467914ab312179f2bb091f01896cb8625938b144937f798fa0f48d';
export const compilerDigest='afa1d66753c45e036ff0764befcddab2395ea34f7819cd72b9e70ff7fcab03e3';
