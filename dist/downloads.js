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

const TRANSFER_PREFIX='lw-resume-studio-transfer-';
export function downloadPageUrl(payload,host=globalThis) {
  validateDownloadPayload(payload);
  const token=host.crypto?.randomUUID?.();
  if(!token||!host.sessionStorage)throw new Error('Private browser handoff is unavailable. Save your file directly from this window.');
  const bytes=new TextEncoder().encode(JSON.stringify(payload));
  if(bytes.length>MAX_TRANSFER)throw new Error('This document is too large to open in another tab. Save it directly from this window.');
  host.sessionStorage.setItem(TRANSFER_PREFIX+token,JSON.stringify({expires:Date.now()+5*60*1000,payload}));
  const url=new URL('./download.html',import.meta.url);url.hash='transfer='+token;return url.href;
}
export function configurePrivateHandoff(link,payload,status,host=globalThis) {
  link.href=new URL('./download.html',import.meta.url).href;
  const click=event=>{
    event.preventDefault();let url;
    try{
      url=downloadPageUrl(payload,host);
      const opened=host.open?.(url,'_blank');
      if(!opened)throw new Error('The browser blocked the download tab. Allow this popup or save directly here.');
      // The new tab inherits an independent copy of this origin's sessionStorage.
      host.sessionStorage.removeItem(TRANSFER_PREFIX+new URL(url).hash.slice(10));
      status.textContent='Private download tab opened. Finish saving there.';
    }catch(error){status.textContent=error.message||'Save your file directly from this window.';}
  };
  link.addEventListener('click',click);return ()=>link.removeEventListener('click',click);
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

// Keep a real download link available. Native downloads have no completion signal.
// The picker is invoked immediately on the next click, after the file is prepared.
export function configureSaveLink(link,status,blob,payload,host=globalThis) {
  const url=URL.createObjectURL(blob);
  let busy=false, nativeOnly=!canChooseLocation(host);
  link.href=url;link.download=payload.name;
  link.textContent=nativeOnly?'Download file':'Save file…';
  const click=async event=>{
    if (busy) {event.preventDefault();return;}
    if (nativeOnly) {status.textContent='Download requested. Check your browser’s downloads for '+payload.name+'.';return;}
    event.preventDefault();busy=true;link.setAttribute('aria-disabled','true');
    link.setAttribute('aria-busy','true');status.textContent='Saving your file. Please wait.';
    let stream;
    try {
      const type=exportFileType(payload);
      const handle=await host.showSaveFilePicker({suggestedName:payload.name,startIn:'downloads',types:[{description:type.label,accept:{[type.mime]:['.'+exportExtension(payload)]}}]});
      stream=await handle.createWritable();
      await stream.write(blob);await stream.close();stream=null;
      status.textContent='File saved: '+(handle.name||payload.name)+'.';
    } catch (error) {
      if (stream?.abort) {try {await stream.abort();} catch {}}
      if (error.name==='AbortError') status.textContent='Saving was canceled. Choose Save file to try again.';
      else {nativeOnly=true;link.textContent='Download file';status.textContent='Could not save to the selected folder. Choose Download file to use your browser’s download manager.';}
    } finally {busy=false;link.removeAttribute('aria-disabled');link.removeAttribute('aria-busy');}
  };
  link.addEventListener('click',click);
  return ()=>{link.removeEventListener('click',click);URL.revokeObjectURL(url);};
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

// The URL carries only a random identifier, never resume or cover-letter contents.
export function readDownloadTransfer(host=globalThis) {
  const key='lw-resume-studio-export-v1',hash=host.location.hash;
  if(hash){
    host.history.replaceState(null,'',host.location.pathname+host.location.search);
    if(!/^#transfer=[a-f0-9-]{36}$/i.test(hash))throw new Error('This private download link is invalid. Return to Le Resume Studio and prepare a file again.');
    const transferKey=TRANSFER_PREFIX+hash.slice(10);
    try{
      const record=JSON.parse(host.sessionStorage.getItem(transferKey));host.sessionStorage.removeItem(transferKey);
      if(!record||record.expires<Date.now())throw new Error('expired');
      const payload=validateDownloadPayload(record.payload);host.sessionStorage.setItem(key,JSON.stringify(payload));return payload;
    }catch{throw new Error('This private download belongs to another browser session or has expired. Return to Le Resume Studio and prepare your own file.');}
  }
  try{const saved=host.sessionStorage.getItem(key);if(saved)return validateDownloadPayload(JSON.parse(saved));}catch{}
  throw new Error('Return to Le Resume Studio, open your saved version, and choose Word, PDF, or plain text.');
}
