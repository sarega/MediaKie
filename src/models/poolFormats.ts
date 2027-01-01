import type {ProductionAsset} from './assets';

// File picker, dropped folders, server staging and linked folders accept the
// same media. Project ZIPs still go through the separate archive review.
type Format={kind:ProductionAsset['kind'];ext:string};
export const poolFormats:Record<string,Format>={
  'image/png':{kind:'image',ext:'png'},'image/jpeg':{kind:'image',ext:'jpg'},
  'image/webp':{kind:'image',ext:'webp'},'image/gif':{kind:'image',ext:'gif'},
  'image/bmp':{kind:'image',ext:'bmp'},'image/tiff':{kind:'image',ext:'tiff'},
  'image/heic':{kind:'image',ext:'heic'},'image/heif':{kind:'image',ext:'heif'},
  'image/avif':{kind:'image',ext:'avif'},
  'video/mp4':{kind:'video',ext:'mp4'},'video/quicktime':{kind:'video',ext:'mov'},
  'video/webm':{kind:'video',ext:'webm'},'video/x-matroska':{kind:'video',ext:'mkv'},
  'video/x-msvideo':{kind:'video',ext:'avi'},'video/x-m4v':{kind:'video',ext:'m4v'},
  'audio/mpeg':{kind:'audio',ext:'mp3'},'audio/wav':{kind:'audio',ext:'wav'},
  'audio/ogg':{kind:'audio',ext:'ogg'},'audio/flac':{kind:'audio',ext:'flac'},
  'audio/mp4':{kind:'audio',ext:'m4a'},'audio/aac':{kind:'audio',ext:'aac'},
  'audio/aiff':{kind:'audio',ext:'aiff'},'audio/opus':{kind:'audio',ext:'opus'},
  'model/gltf-binary':{kind:'archive',ext:'glb'},
};
export const poolMime:Record<string,string>={
  ...Object.fromEntries(Object.entries(poolFormats).map(([mime,f])=>[f.ext,mime])),
  jpeg:'image/jpeg',tif:'image/tiff',aif:'audio/aiff',
};
