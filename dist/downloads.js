import {resumeText, coverLetterText} from './engine.js';
import {createDocx, createPdf, createCoverDocx, createCoverPdf} from './exports.js';
import {cloneData,hasOwn,loadExportLibrary} from './browser.js';
import {roleHeaderFields} from './resume.js';
import {getATSProfile} from './ats.js';

export const FILE_TYPES = {
  docx: {label:'Word document', mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'},
  pdf: {label:'PDF document', mime:'application/pdf'},
  txt: {label:'Plain text', mime:'text/plain'},
  zip: {label:'ZIP archive', mime:'application/zip'}
};
const MAX_TRANSFER = 600000;
const exportExtension = payload => payload.kind === 'both' ? 'zip' : payload.format;
export const exportFileType = payload => FILE_TYPES[exportExtension(payload)];
const text = value => typeof value === 'string' && value.length <= 20000;
const texts = values => Array.isArray(values) && values.length <= 200 && values.every(text);
const rows = (values, check) => Array.isArray(values) && values.length <= 100 && values.every(check);
const contact = r => r && text(r.name) && ['phone','email','linkedin'].every(k => text(r[k]));

export function validateDownloadPayload(p) {
  if (!p || p.version !== 1 || (!hasOwn(FILE_TYPES,p.format) || p.format==='zip') || !['resume','cover','both'].includes(p.kind) || !text(p.name) || p.name.length > 180 || !/^[a-zA-Z0-9_ -]+\.(docx|pdf|txt|zip)$/.test(p.name) || !p.name.endsWith('.'+exportExtension(p)) || !contact(p.resume)) throw new Error('This download link is incomplete. Choose a format again in Le Resume Studio.');
  const r=p.resume;
  if(p.ats!==undefined&&(typeof p.ats!=='string'||p.ats.length>100))throw new Error('The ATS preference is invalid. Choose a format again in Le Resume Studio.');
  if (p.kind!=='cover' && (!text(r.summary) || !texts(r.competencies) || !rows(r.roles,x=>x && ['employer','title','dates'].every(k=>text(x[k])) && texts(x.bullets)) || !rows(r.skills,x=>x && text(x.group) && texts(x.items)) || !rows(r.education,x=>x && ['school','qualification','dates'].every(k=>text(x[k]))))) throw new Error('The resume data is incomplete. Choose a format again in Le Resume Studio.');
  const c=p.letter;
  if (p.kind!=='resume' && (!c || !['date','company','subject','salutation','closing','signature'].every(k=>text(c[k])) || !texts(c.paragraphs) || !c.paragraphs.length)) throw new Error('The cover letter data is incomplete. Choose a format again in Le Resume Studio.');
  return p;
}

export function createDownloadPayload(version,kind,format) {
  const r=version.resume;
  const resume={name:r.name,phone:r.phone||'',email:r.email||'',linkedin:r.linkedin||''};
  if (kind!=='cover') Object.assign(resume,{summary:r.summary,competencies:r.competencies,roles:r.roles.map(role=>({employer:role.employer,title:role.title,dates:role.dates,bullets:role.bullets,headerOrder:roleHeaderFields(role)})),skills:r.skills.map(({group,items})=>({group,items})),...(r.formatting?{formatting:r.formatting}:{}),education:r.education.map(({school,qualification,dates})=>({school,qualification,dates}))});
  const c=version.coverLetter;
  const letter=kind!=='resume'?{date:c.date,company:c.company||'',subject:c.subject||'',salutation:c.salutation,paragraphs:c.paragraphs,closing:c.closing,signature:c.signature}:null;
  const coverName=[r.name,version.title||'Tailored',version.company,'Cover Letter'].filter(Boolean)
    .join('_').replace(/[^a-zA-Z0-9_\- ]/g,'').replace(/\s+/g,'_').slice(0,160);
  const name=kind==='both'?'Le Resume Studio - Application.zip'
    : (kind==='cover'?coverName:'Le Resume Studio')+'.'+format;
  return cloneData(validateDownloadPayload({version:1,kind,format,name,resume,letter,ats:getATSProfile(version.ats).id}));
}

export function encodeDownloadPayload(payload) {
  const bytes=new TextEncoder().encode(JSON.stringify(validateDownloadPayload(payload)));
  if (bytes.length > MAX_TRANSFER) throw new Error('This document is too large to open in another tab. Save it directly from this window.');
  return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}

export function decodeDownloadPayload(hash) {
  if (!hash.startsWith('#document=')) throw new Error('Open a document from Le Resume Studio to download it.');
  const encoded=hash.slice(10);
  if (!encoded || encoded.length > MAX_TRANSFER*4/3 || !/^[a-zA-Z0-9_-]+$/.test(encoded)) throw new Error('This download link is invalid. Choose a format again in Le Resume Studio.');
  try {
    const bytes=Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    return validateDownloadPayload(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
  } catch {throw new Error('This download link is invalid. Choose a format again in Le Resume Studio.');}
}

const DOWNLOAD_PAGE=new URL('./download.html',import.meta.url);
const TRANSFER_PREFIX='lw-resume-studio-transfer-';
const SNAPSHOT_KEY='lw-resume-studio-export-v1';
const TRANSFER_LIFETIME=5*60*1000;
const REQUEST='le-resume-studio:request-download';
const RESPONSE='le-resume-studio:receive-download';
const RECEIVED='le-resume-studio:download-ready';
const transferHash=/^#transfer=([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i;
const handoffError=()=>new Error('The download tab could not receive your file. Return to the open app and choose Download file or open the download page again.');

function transferEntry(payload,host) {
  const serialized=JSON.stringify(validateDownloadPayload(payload));
  if(new TextEncoder().encode(serialized).length>MAX_TRANSFER)throw new Error('This document is too large to open in another tab. Choose Download file here.');
  const token=host.crypto?.randomUUID?.();
  if(!token)throw new Error('This browser could not open a private download tab. Choose Download file here.');
  const url=new URL(DOWNLOAD_PAGE);
  url.hash='transfer='+token;
  return {token,url:url.href,expires:Date.now()+TRANSFER_LIFETIME,payload:JSON.parse(serialized)};
}

function writeSession(host,key,value) {
  try{host.sessionStorage?.setItem(key,JSON.stringify(value));}catch{}
}
function clearSession(host,key) {
  try{host.sessionStorage?.removeItem(key);}catch{}
}

export function downloadPageUrl(payload,host=globalThis) {
  const transfer=transferEntry(payload,host);
  writeSession(host,TRANSFER_PREFIX+transfer.token,{expires:transfer.expires,payload:transfer.payload});
  return transfer.url;
}

export function configurePrivateHandoff(link,payload,status,host=globalThis) {
  link.href=DOWNLOAD_PAGE.href;
  const origin=host.location?.origin||DOWNLOAD_PAGE.origin;
  let pending,timer;
  const discard=()=>{
    clearTimeout(timer);
    pending=undefined;
  };
  const onMessage=event=>{
    if(!pending||Date.now()>pending.expires||event.origin!==origin||
      event.source!==pending.opened||event.data?.token!==pending.token)return;
    if(event.data.type===RECEIVED){discard();return;}
    if(event.data.type!==REQUEST)return;
    try{
      pending.opened.postMessage({type:RESPONSE,token:pending.token,payload:pending.payload},origin);
      discard();
    }catch{status.textContent='This browser could not transfer the file. Choose Download file here.';}
  };
  host.addEventListener?.('message',onMessage);
  const click=event=>{
    event.preventDefault();
    discard();
    let transfer;
    try{
      transfer=transferEntry(payload,host);
      const {token,expires}=transfer;
      writeSession(host,TRANSFER_PREFIX+token,{expires,payload:transfer.payload});
      const opened=host.open?.(transfer.url,'_blank');
      if(!opened)throw new Error('Your browser blocked the download tab. Choose Download file here or allow the popup.');
      pending={...transfer,opened};
      timer=setTimeout(discard,TRANSFER_LIFETIME);
      timer.unref?.();
      status.textContent='Private download tab opened. Choose Download file there.';
    }catch(error){status.textContent=error.message||'Choose Download file here.';}
    finally{if(transfer)clearSession(host,TRANSFER_PREFIX+transfer.token);}
  };
  link.addEventListener('click',click);
  return ()=>{
    discard();
    host.removeEventListener?.('message',onMessage);
    link.removeEventListener('click',click);
  };
}

export function documentText(payload) {
  if (payload.kind==='cover') return coverLetterText(payload.letter,payload.resume);
  const resume=resumeText(payload.resume);
  return payload.kind==='both'?resume+'\n\n'+coverLetterText(payload.letter,payload.resume):resume;
}

async function createDocumentBlob(payload,dependencies) {
  const {resume:r,letter:c,kind,format}=payload;
  if (format==='docx') {
    const api=dependencies.docx||await loadExportLibrary('docx');
    return kind==='cover'?createCoverDocx(c,r,api):createDocx(r,api);
  }
  if (format==='pdf') {
    const api=dependencies.pdf||await loadExportLibrary('pdf');
    const bytes=kind==='cover'?await createCoverPdf(c,r,api,dependencies.fonts):await createPdf(r,api,dependencies.fonts);
    return new Blob([bytes],{type:FILE_TYPES.pdf.mime});
  }
  return new Blob([documentText(payload)],{type:'text/plain;charset=utf-8'});
}

export async function createExportBlob(payload,dependencies={}) {
  validateDownloadPayload(payload);
  if (payload.kind!=='both') return createDocumentBlob(payload,dependencies);

  const [JSZip,resume,cover] = await Promise.all([
    dependencies.zip||loadExportLibrary('zip'),
    createDocumentBlob({...payload,kind:'resume'},dependencies),
    createDocumentBlob({...payload,kind:'cover'},dependencies),
  ]);
  const zip=new JSZip();
  zip.file('Le Resume Studio.'+payload.format,await resume.arrayBuffer());
  zip.file('Le Resume Studio - Cover Letter.'+payload.format,await cover.arrayBuffer());
  return new Blob([await zip.generateAsync({type:'uint8array'})],{type:FILE_TYPES.zip.mime});
}

export function isEmbedded(host=globalThis) {
  try {return !!host.self && host.self !== host.top;} catch {return true;}
}
export function canChooseLocation(host=globalThis) {
  return !isEmbedded(host) && typeof host.showSaveFilePicker === 'function';
}

// Direct downloads stay available even when the optional folder picker fails.
export function configureSaveLink(link,status,blob,payload) {
  const url=URL.createObjectURL(blob);
  link.href=url;link.download=payload.name;link.textContent='Download file';
  const click=()=>{
    status.textContent='Download requested. Check your browser’s downloads for '+payload.name+'.';
  };
  link.addEventListener('click',click);
  return ()=>{link.removeEventListener('click',click);URL.revokeObjectURL(url);};
}

export function configureFolderButton(button,status,blob,payload,host=globalThis) {
  button.hidden=!canChooseLocation(host);
  button.disabled=false;
  if(button.hidden)return ()=>{};
  const click=async()=>{
    if(button.disabled)return;
    button.disabled=true;
    button.setAttribute('aria-busy','true');
    status.textContent='Saving your file. Please wait.';
    let stream;
    try {
      const type=exportFileType(payload);
      const handle=await host.showSaveFilePicker({suggestedName:payload.name,startIn:'downloads',types:[{description:type.label,accept:{[type.mime]:['.'+exportExtension(payload)]}}]});
      stream=await handle.createWritable();
      await stream.write(blob);await stream.close();stream=null;
      status.textContent='File saved: '+(handle.name||payload.name)+'.';
    } catch(error) {
      if(stream?.abort){try{await stream.abort();}catch{}}
      status.textContent=error.name==='AbortError'?'Folder selection canceled. Download file is still available.':'Could not save to that folder. Choose Download file or try another folder.';
    } finally {button.disabled=false;button.removeAttribute('aria-busy');}
  };
  button.addEventListener('click',click);
  return ()=>{button.removeEventListener('click',click);button.hidden=true;};
}

// Share the already-prepared file on the user's click, preserving activation.
// Some devices offer Save to Files here; downloads remain available everywhere.
export function configureShareButton(button,status,blob,payload,host=globalThis) {
  button.hidden=true;button.disabled=false;
  let file;
  try {
    if(isEmbedded(host)||typeof host.File!=='function'||typeof host.navigator?.canShare!=='function'||typeof host.navigator?.share!=='function')return ()=>{};
    file=new host.File([blob],payload.name,{type:exportFileType(payload).mime});
    if(!host.navigator.canShare({files:[file]}))return ()=>{};
  }catch{return ()=>{};}
  button.hidden=false;
  const click=async event=>{
    event.preventDefault();if(button.disabled)return;
    button.disabled=true;button.setAttribute('aria-busy','true');
    status.textContent='Opening your device’s share options. Choose a destination to save or share the file.';
    try {
      await host.navigator.share({files:[file],title:payload.name});
      status.textContent='Use your device’s share options to finish saving or sharing this file.';
    }catch(error) {
      status.textContent=error?.name==='AbortError'?'Sharing was canceled. Your file is still available to download.':'Sharing is unavailable here. Use Download file or open the download page in your browser.';
    }finally{button.disabled=false;button.removeAttribute('aria-busy');}
  };
  button.addEventListener('click',click);
  return ()=>{button.removeEventListener('click',click);button.hidden=true;};
}

// The address carries a one-use token. Only the receiving tab retains the snapshot.
export function readDownloadTransfer(host=globalThis) {
  const hash=host.location.hash;
  if(hash){
    try{host.history.replaceState(null,'',host.location.pathname+host.location.search);}catch{}
    const token=hash.match(transferHash)?.[1];
    if(!token)throw new Error('This private download link is invalid. Return to Le Resume Studio and prepare a file again.');
    const key=TRANSFER_PREFIX+token;
    try{
      const record=JSON.parse(host.sessionStorage.getItem(key));
      clearSession(host,key);
      if(record?.expires>Date.now()){
        const payload=validateDownloadPayload(record.payload);
        writeSession(host,SNAPSHOT_KEY,payload);
        return payload;
      }
    }catch{}
    throw new Error('This private download belongs to another browser session or has expired. Return to Le Resume Studio and prepare a file again.');
  }
  try{
    const saved=host.sessionStorage.getItem(SNAPSHOT_KEY);
    if(saved)return validateDownloadPayload(JSON.parse(saved));
  }catch{}
  throw new Error('Return to Le Resume Studio and select a document and format again.');
}

export async function receiveDownloadTransfer(host=globalThis) {
  const token=host.location.hash.match(transferHash)?.[1];
  const opener=host.opener,origin=host.location.origin||DOWNLOAD_PAGE.origin;
  try{
    const payload=readDownloadTransfer(host);
    if(token&&opener){try{opener.postMessage({type:RECEIVED,token},origin);}catch{}}
    return payload;
  }catch(error){if(!token||!opener||typeof host.addEventListener!=='function')throw error;}

  return new Promise((resolve,reject)=>{
    const close=()=>{
      clearTimeout(timeout);
      host.removeEventListener('message',onMessage);
    };
    const onMessage=event=>{
      if(event.origin!==origin||event.source!==opener||event.data?.type!==RESPONSE||event.data.token!==token)return;
      close();
      try{
        const payload=validateDownloadPayload(event.data.payload);
        writeSession(host,SNAPSHOT_KEY,payload);
        resolve(payload);
      }catch(error){reject(error);}
    };
    const timeout=setTimeout(()=>{close();reject(handoffError());},6000);
    host.addEventListener('message',onMessage);
    try{opener.postMessage({type:REQUEST,token},origin);}
    catch{close();reject(handoffError());}
  });
}
