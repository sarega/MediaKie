import {execFile} from 'node:child_process';
import {X509Certificate,randomBytes} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {createSecureContext} from 'node:tls';
import {isIPv4} from 'node:net';

const run=promisify(execFile);
export type CameraTLS={
  cert:Buffer;key:Buffer;expires:number;
  publicRoot?:{der:Buffer;fingerprint:string;expires:string};
};

// Local pairing only. No Keychain changes, no shared signing key, no trust
// profile served over the network. A pre-provisioned LAN certificate wins.
export async function issueCameraTLS(address:string):Promise<CameraTLS>{
  if(!isIPv4(address))throw Error('Invalid camera address');
  const {MEDIAKIE_CAMERA_CERT:certFile,MEDIAKIE_CAMERA_KEY:keyFile}=process.env;
  if(certFile||keyFile){
    if(!certFile||!keyFile)throw Error('Supply both the camera certificate and its key.');
    const cert=await readFile(certFile),key=await readFile(keyFile);
    const leaf=new X509Certificate(cert),expires=Date.parse(leaf.validTo);
    if(!leaf.checkIP(address)||expires<=Date.now()||Date.parse(leaf.validFrom)>Date.now())throw Error('Check the camera certificate and IP address.');
    createSecureContext({cert,key});
    return {cert,key,expires};
  }
  const dir=await mkdtemp(join(tmpdir(),'mk-camera-identity-'));
  const ssl=(...args:string[])=>run(process.platform==='darwin'?'/usr/bin/openssl':'openssl',args,{cwd:dir,timeout:15000});
  try{
    const suffix=randomBytes(4).toString('hex');
    const cn='Kai Camera '+suffix;
    const config=['[req]','prompt=no','distinguished_name=dn','[dn]','CN='+cn,
      '[authority]','basicConstraints=critical,CA:true,pathlen:0','keyUsage=critical,keyCertSign,cRLSign','subjectKeyIdentifier=hash',
      '[camera]','basicConstraints=critical,CA:false','keyUsage=critical,digitalSignature,keyEncipherment',
      'extendedKeyUsage=serverAuth','subjectAltName=IP:'+address,'subjectKeyIdentifier=hash','authorityKeyIdentifier=keyid'].join('\n');
    await writeFile(join(dir,'camera.cnf'),config+'\n',{mode:0o600});
    const base=['req','-new','-config','camera.cnf','-newkey','rsa:2048','-sha256','-nodes'];
    await ssl(...base,'-x509','-days','1','-extensions','authority','-keyout','authority.key','-out','authority.pem');
    await ssl(...base,'-subj','/CN='+address,'-keyout','camera.key','-out','camera.req');
    await ssl('x509','-req','-sha256','-in','camera.req','-CA','authority.pem','-CAkey','authority.key',
      '-set_serial','0x'+randomBytes(16).toString('hex'),'-days','1','-extfile','camera.cnf','-extensions','camera','-out','camera.pem');
    const root=new X509Certificate(await readFile(join(dir,'authority.pem')));
    const cert=await readFile(join(dir,'camera.pem')),key=await readFile(join(dir,'camera.key'));
    const leaf=new X509Certificate(cert);
    if(!leaf.checkIP(address)||!leaf.verify(root.publicKey))throw Error('The camera certificate is invalid.');
    createSecureContext({cert,key});
    return {cert,key,expires:Date.parse(root.validTo),publicRoot:{der:root.raw,fingerprint:root.fingerprint256,expires:root.validTo}};
  }finally{
    // Destroy the issuer immediately. Only the server leaf key remains in memory.
    await rm(dir,{recursive:true,force:true});
  }
}

// Save just the public certificate where the owner can AirDrop it from Finder.
export async function revealCameraCertificate(root:CameraTLS['publicRoot']){
  if(!root||process.platform!=='darwin')throw Error('No temporary camera certificate.');
  const dir=await mkdtemp(join(tmpdir(),'mk-camera-public-'));
  try{
    const file=join(dir,'Kai Camera '+root.fingerprint.replaceAll(':','').slice(0,8)+'.cer');
    await writeFile(file,root.der,{mode:0o600,flag:'wx'});
    await run('/usr/bin/open',['-R',file],{timeout:5000});
    setTimeout(()=>void rm(dir,{recursive:true,force:true}).catch(()=>{}),15*60000).unref();
  }catch(e){await rm(dir,{recursive:true,force:true});throw e;}
}
