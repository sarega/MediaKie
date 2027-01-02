import {ui} from '../i18n';
import React,{lazy,Suspense} from 'react';
const Viewer=lazy(()=>import('./ModelArchivePreview').then(m=>({default:m.ModelArchivePreview})));
export function Seed3dPreview(props:{url:string;format?:string;storageError?:string;localReview?:boolean}){
 return <Suspense fallback={<p role="status" className="p-4 text-sm text-neutral-400">{ui('Loading 3D preview…')}</p>}><Viewer {...props}/></Suspense>;
}
