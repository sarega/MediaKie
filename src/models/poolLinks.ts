import type {ProductionAsset} from './assets';

// Only this reference is saved in an active project. Folder paths and the list
// of approved files stay in the desktop workspace's private link registry.
export type FolderLink={id:string;version:string;name:string;binId:string;count:number;updatedAt:string};
export type LinkedClip=ProductionAsset&{relative:string[];state:'linked'|'offline'|'changed'};
export type LinkReport={link:FolderLink;clips:LinkedClip[];folders:string[][];skipped:number;offline:boolean};
