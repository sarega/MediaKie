export const isPixverse7=(id:string)=>id.startsWith('pixverse-v7/');
export const pixverse7Kind=(key:string):'image'|'video'|'audio'|undefined=>key==='image_urls'||key==='reference_image_urls'?'image':key==='reference_video_urls'?'video':key==='reference_audio_urls'?'audio':undefined;
export const pixverse7Media={
 image:{maxMB:20,mimes:{jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}},
 video:{maxMB:50,mimes:{mp4:'video/mp4',mov:'video/quicktime'}},
 audio:{maxMB:15,mimes:{mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav'}}
};
export function pixverse7FileType(kind:keyof typeof pixverse7Media,mime:string,name=''){
 const formats:Record<string,string>=pixverse7Media[kind].mimes;
 const type=({'audio/x-m4a':'audio/mp4','audio/x-wav':'audio/wav','image/jpg':'image/jpeg'} as Record<string,string>)[mime]||mime;
 return Object.values(formats).includes(type)?type:formats[name.split('.').at(-1)?.toLowerCase()||''];
}
