import {createExportBlob,receiveDownloadTransfer,configureSaveLink,configureFolderButton,configureShareButton,configurePrivateHandoff,documentText,isEmbedded,exportFileType} from './downloads.js';
import {trackViewport} from './browser.js';
import {reviewATSFile} from './ats.js';

export async function startDownloadPage(doc=globalThis.document,host=globalThis,make=createExportBlob) {
  const $=id=>doc.getElementById(id);
  $('download-content').setAttribute('aria-busy','true');
  try {
    const payload=await receiveDownloadTransfer(host);
    $('file-title').textContent=payload.kind==='both'?'Save both documents':payload.kind==='cover'?'Save your cover letter':'Save your resume';
    $('file-name').textContent=payload.name;
    $('file-type').textContent=exportFileType(payload).label;
    $('document-text').textContent=documentText(payload);
    const embedded=isEmbedded(host);
    const releaseHandoff=embedded?configurePrivateHandoff($('file-browser'),payload,$('file-status'),host):()=>{};
    $('file-browser').hidden=!embedded;
    $('file-save').setAttribute('aria-describedby','file-name file-type file-guidance');
    const blob=await make(payload);
    $('file-ats-note').textContent=reviewATSFile(payload,blob).note;
    const releaseSave=configureSaveLink($('file-save'),$('file-status'),blob,payload);
    const releaseFolder=configureFolderButton($('file-folder'),$('file-status'),blob,payload,host);
    const releaseShare=configureShareButton($('file-share'),$('file-status'),blob,payload,host);
    const cleanup=()=>{releaseSave();releaseFolder();releaseShare();releaseHandoff();};
    $('file-save').hidden=false;
    $('file-status').textContent=embedded?'Open the download page in a browser tab, then save your file.':'Your file is ready. Choose Download file below.';
    $('file-guidance').textContent='Your browser handles the download. Choose a folder and Share file appear when supported.';
    host.addEventListener?.('pagehide',event=>{if(!event.persisted)cleanup();});
    return {payload,cleanup};
  } catch(error) {
    $('file-status').textContent='The document could not be prepared.';
    $('file-error').textContent=error.message||'Return to Le Resume Studio and choose a format again.';
    $('file-error').hidden=false;
    $('file-save').hidden=true;$('file-browser').hidden=true;$('file-share').hidden=true;
    return {error};
  } finally {
    $('download-content').setAttribute('aria-busy','false');
  }
}
if (globalThis.document?.body?.dataset.page==='download') {trackViewport();startDownloadPage();}
