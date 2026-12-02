import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {MASTER_RESUME} from './fixtures/master-resume.js';
import {tailorResume} from '../dist/engine.js';
import {createDownloadPayload,encodeDownloadPayload,decodeDownloadPayload,downloadPageUrl,createExportBlob,configureSaveLink,configureFolderButton,readDownloadTransfer,receiveDownloadTransfer,documentText,configurePrivateHandoff} from '../dist/downloads.js';
import {startDownloadPage} from '../dist/download-page.js';

const version=tailorResume(MASTER_RESUME,'Our Billing Analyst manages WIP, AR, billing recommendations, reports, forecasts and month-end close. Track realization and utilization and advise partners on engagement economics.',{title:'Billing Analyst',company:'Example & Company'});
version.resume.summary='An edited summary — including Unicode: café.';
version.coverLetter.paragraphs[0]='My edited opening — I would welcome a conversation about this role.';
version.coverLetter.edited=true;

class Element {
  constructor(){this.events=new Map();this.attrs={};this.textContent='';this.hidden=true;}
  addEventListener(type,handler){this.events.set(type,handler);}
  removeEventListener(type,handler){if(this.events.get(type)===handler)this.events.delete(type);}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
  click(){const event={prevented:false,preventDefault(){this.prevented=true;}};return {event,promise:this.events.get('click')(event)};}
}
function hostFor(payload,embedded=false){
  const host={};host.self=host;host.top=embedded?{}:host;
  const stored=new Map();
  host.crypto=globalThis.crypto;host.location={hash:'',pathname:'/download.html',search:''};
  host.history={replaceState:(_state,_title,path)=>{assert.equal(path,'/download.html');host.location.hash='';}};
  host.sessionStorage={setItem:(k,v)=>stored.set(k,v),getItem:k=>stored.get(k),removeItem:k=>stored.delete(k)};
  host.location.hash=new URL(downloadPageUrl(payload,host)).hash;
  return host;
}

test('New-tab transfers preserve manual edits, Unicode, file choice, and filenames',()=>{
  for(const kind of ['resume','cover']) for(const format of ['docx','pdf','txt']){
    const payload=createDownloadPayload(version,kind,format);
    const host=hostFor(payload),url=new URL('https://example.invalid/download.html'+host.location.hash);
    assert.equal(url.pathname.endsWith('/download.html'),true);
    assert.equal(url.search,'');
    const restored=readDownloadTransfer(host);
    assert.deepEqual(restored,payload);
    assert.ok(restored.name.endsWith('.'+format));
    assert.ok(documentText(restored).includes(kind==='cover'?version.coverLetter.paragraphs[0]:version.resume.summary));
    assert.ok(!JSON.stringify(restored).includes('Our Billing Analyst manages'));
    assert.ok(!Object.hasOwn(restored,'master'));
    if(kind==='cover'){assert.ok(!Object.hasOwn(restored.resume,'roles'));assert.ok(!Object.hasOwn(restored.letter,'evidence'));}
  }
});
test('Invalid transfers fail with a useful error instead of generating a different document',()=>{
  for(const hash of ['','#document=','document=abc','#document=%%%','#document=e30','#document='+btoa('{"format":"exe"}')])assert.throws(()=>decodeDownloadPayload(hash),/download|Resume Studio/);
  const bad=createDownloadPayload(version,'resume','txt');bad.resume.roles=[null];
  assert.throws(()=>encodeDownloadPayload(bad),/incomplete/);
});
test('A handoff clears document contents from the URL and survives a tab refresh',()=>{
  const payload=createDownloadPayload(version,'cover','docx'),host=hostFor(payload);
  assert.deepEqual(readDownloadTransfer(host),payload);
  assert.equal(host.location.hash,'');
  // No localStorage or original app state exists in the receiving context.
  assert.equal(host.localStorage,undefined);
  assert.deepEqual(readDownloadTransfer(host),payload);
  host.location.hash='#document=e30';
  assert.throws(()=>readDownloadTransfer(host),/invalid/);
  assert.equal(host.location.hash,'');
});
test('All six handoff exports create actual files from the selected snapshot',async()=>{
  vm.runInThisContext(await fs.readFile(new URL('../dist/vendor/pdf-lib.min.js',import.meta.url),'utf8'));
  vm.runInThisContext(await fs.readFile(new URL('../dist/vendor/docx.js',import.meta.url),'utf8'));
  const fonts=await Promise.all(['NimbusSans-Regular','NimbusSans-Bold'].map(n=>fs.readFile(new URL('../dist/vendor/'+n+'.cff',import.meta.url))));
  for(const kind of ['resume','cover'])for(const format of ['pdf','docx','txt']){
    const payload=readDownloadTransfer(hostFor(createDownloadPayload(version,kind,format)));
    const blob=await createExportBlob(payload,{pdf:globalThis.PDFLib,docx:globalThis.docx,fonts});
    assert.ok(blob.size>100);
    const bytes=new Uint8Array(await blob.arrayBuffer());
    if(format==='pdf'){
      assert.equal(new TextDecoder().decode(bytes.slice(0,5)),'%PDF-');
      const pdf=await globalThis.PDFLib.PDFDocument.load(bytes);assert.ok(pdf.getPageCount()>=1);
    }else if(format==='docx'){assert.deepEqual([...bytes.slice(0,2)],[0x50,0x4b]);assert.ok(blob.size>5000);}
    else assert.ok((await blob.text()).includes(kind==='cover'?version.coverLetter.paragraphs[0]:version.resume.summary));
  }
});
test('The save picker starts directly on a click and confirms saving only after close',async()=>{
  const payload=createDownloadPayload(version,'resume','txt'),blob=new Blob(['File contents']),link=new Element(),status=new Element();
  const host=hostFor(payload),events=[];
  let releaseClose,atClose;
  const closeReached=new Promise(resolve=>{atClose=resolve;});
  const closeDone=new Promise(resolve=>{releaseClose=resolve;});
  host.showSaveFilePicker=options=>{
    events.push('picker');assert.equal(options.startIn,'downloads');assert.equal(options.suggestedName,payload.name);
    return Promise.resolve({name:'Chosen_Name.txt',createWritable:async()=>({write:async data=>{assert.equal(data,blob);events.push('write');},close:async()=>{events.push('close');atClose();await closeDone;}})});
  };
  const cleanup=configureFolderButton(link,status,blob,payload,host);
  const {promise}=link.click();
  assert.deepEqual(events,['picker']);
  await closeReached;
  assert.equal(link.attrs['aria-busy'],'true');assert.equal(link.disabled,true);
  assert.doesNotMatch(status.textContent,/File saved/);
  releaseClose();await promise;
  assert.deepEqual(events,['picker','write','close']);assert.equal(status.textContent,'File saved: Chosen_Name.txt.');
  assert.equal(link.disabled,false);
  assert.equal(link.attrs['aria-busy'],undefined);
  cleanup();assert.equal(link.events.size,0);
});
test('Ordinary and embedded download links never claim the browser saved a file',async()=>{
  const payload=createDownloadPayload(version,'resume','txt'),blob=new Blob(['File contents']);
  for(const embedded of [false,true]){
    const host=hostFor(payload,embedded),link=new Element(),status=new Element();
    host.showSaveFilePicker=()=>assert.fail('Direct download must skip the save picker.');
    const cleanup=configureSaveLink(link,status,blob,payload);
    const folder=new Element(),releaseFolder=configureFolderButton(folder,status,blob,payload,host);
    assert.equal(folder.hidden,embedded);assert.equal(link.textContent,'Download file');
    const {event,promise}=link.click();await promise;
    assert.equal(event.prevented,false);assert.match(status.textContent,/Download requested/);assert.doesNotMatch(status.textContent,/File saved/);
    assert.equal(link.download,payload.name);
    assert.equal(await(await fetch(link.href)).text(),'File contents');
    cleanup();releaseFolder();
  }
});
test('Canceled folder selection leaves the direct download available',async()=>{
  const payload=createDownloadPayload(version,'resume','txt'),host=hostFor(payload),link=new Element(),folder=new Element(),status=new Element(),blob=new Blob(['x']);
  host.showSaveFilePicker=()=>Promise.reject(new DOMException('Canceled','AbortError'));
  const direct=configureSaveLink(link,status,blob,payload);
  const cleanup=configureFolderButton(folder,status,blob,payload,host);
  await folder.click().promise;
  assert.match(status.textContent,/canceled/);assert.equal(link.textContent,'Download file');
  assert.equal(folder.disabled,false);assert.equal(await(await fetch(link.href)).text(),'x');
  direct();cleanup();
});
test('A failed folder write aborts the stream while the direct download remains usable',async()=>{
  const payload=createDownloadPayload(version,'resume','txt'),host=hostFor(payload),link=new Element(),folder=new Element(),status=new Element(),blob=new Blob(['x']);
  let aborted=false;
  host.showSaveFilePicker=async()=>({createWritable:async()=>({write:async()=>{throw new Error('Disk full');},abort:async()=>{aborted=true;}})});
  const direct=configureSaveLink(link,status,blob,payload);
  const cleanup=configureFolderButton(folder,status,blob,payload,host);
  await folder.click().promise;assert.equal(aborted,true);assert.doesNotMatch(status.textContent,/File saved/);
  const fallback=link.click();await fallback.promise;assert.equal(fallback.event.prevented,false);
  assert.match(status.textContent,/Download requested/);direct();cleanup();
});
test('The standalone page prepares the exact selected file and keeps it available after Back',async()=>{
  const payload=createDownloadPayload(version,'cover','txt'),host=hostFor(payload),elements=new Map();let onPageHide;
  host.addEventListener=(type,fn)=>{assert.equal(type,'pagehide');onPageHide=fn;};
  const doc={getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);}};
  const result=await startDownloadPage(doc,host);
  assert.deepEqual(result.payload,payload);assert.equal(elements.get('file-name').textContent,payload.name);
  assert.equal(elements.get('download-content').attrs['aria-busy'],'false');
  assert.equal(elements.get('file-save').attrs['aria-describedby'],'file-name file-type file-guidance');
  assert.equal(elements.get('document-text').textContent,documentText(payload));
  assert.equal(elements.get('file-save').hidden,false);assert.equal(elements.get('file-browser').hidden,true);
  assert.doesNotMatch(elements.get('file-status').textContent,/File saved|Download requested/);
  onPageHide({persisted:true});
  assert.ok((await(await fetch(elements.get('file-save').href)).text()).includes(version.coverLetter.paragraphs[0]));
  result.cleanup();
});
test('A malformed standalone link shows an error and disables saving',async()=>{
  const host=hostFor(createDownloadPayload(version,'resume','txt'));host.location.hash='#document=e30';
  const elements=new Map(),doc={getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);}};
  const result=await startDownloadPage(doc,host,()=>assert.fail('Invalid links must not export.'));
  assert.equal(elements.get('download-content').attrs['aria-busy'],'false');
  assert.ok(result.error);assert.equal(elements.get('file-error').hidden,false);assert.match(elements.get('file-error').textContent,/invalid/);assert.equal(elements.get('file-save').hidden,true);
});


test('Copied download URLs disclose no document text and cannot open in another browser session',()=>{
  const payload=createDownloadPayload(version,'resume','txt'),owner=hostFor(payload),other=hostFor(createDownloadPayload(version,'cover','txt'));
  const hash=owner.location.hash;assert.match(hash,/^#transfer=/);assert.doesNotMatch(hash,/document=|Resume|SQL|Taylor|Wilson|example/i);
  other.location.hash=hash;assert.throws(()=>readDownloadTransfer(other),/another browser session/);
  assert.deepEqual(readDownloadTransfer(owner),payload);
  owner.location.hash=hash;assert.throws(()=>readDownloadTransfer(owner),/another browser session/);
});
test('Private handoff pins the prepared snapshot to the opened tab and removes the parent transfer record',async()=>{
  const payload=createDownloadPayload(version,'resume','txt'),host=hostFor(payload),link=new Element(),status=new Element();let child;
  host.open=url=>{const copy=new Map();host.sessionStorage.setItem=(k,v)=>copy.set(k,v);return {};};
  const original=new Map();host.sessionStorage={setItem:(k,v)=>original.set(k,v),getItem:k=>original.get(k),removeItem:k=>original.delete(k)};
  host.open=url=>{const values=new Map(original);child={...host,location:{...host.location,hash:new URL(url).hash},sessionStorage:{setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k),removeItem:k=>values.delete(k)}};return {};};
  const release=configurePrivateHandoff(link,payload,status,host);const {promise}=link.click();await promise;
  assert.deepEqual(readDownloadTransfer(child),payload);assert.equal(original.size,0);assert.ok(!link.href.includes('#'));release();
});

test('Both documents download in one ZIP with a valid separately named file in every format',async()=>{
  for(const script of ['jszip.min.js','docx.js','pdf-lib.min.js']){
    vm.runInThisContext(await fs.readFile(new URL('../dist/vendor/'+script,import.meta.url),'utf8'));
  }
  const fonts=await Promise.all(['NimbusSans-Regular','NimbusSans-Bold'].map(n=>
    fs.readFile(new URL('../dist/vendor/'+n+'.cff',import.meta.url))));
  const {JSZip,docx,PDFLib}=globalThis;
  for(const format of ['docx','pdf','txt']){
    const payload=createDownloadPayload(version,'both',format);
    const transferred=readDownloadTransfer(hostFor(payload));
    assert.deepEqual(transferred,payload);
    assert.equal(payload.name,'Le Resume Studio - Application.zip');
    assert.ok(!Object.hasOwn(payload,'master'));
    assert.ok(!Object.hasOwn(payload.letter,'evidence'));
    const blob=await createExportBlob(transferred,{zip:JSZip,docx,pdf:PDFLib,fonts});
    assert.equal(blob.type,'application/zip');
    const zip=await JSZip.loadAsync(await blob.arrayBuffer(),{checkCRC32:true});
    const files=['Le Resume Studio.'+format,'Le Resume Studio - Cover Letter.'+format];
    assert.deepEqual(Object.keys(zip.files).sort(),files.slice().sort());
    const markers=[version.resume.summary,version.coverLetter.paragraphs[0]];
    for(const [index,name] of files.entries()){
      const bytes=await zip.file(name).async('uint8array');
      if(format==='txt')assert.ok(new TextDecoder().decode(bytes).includes(markers[index]));
      else if(format==='docx'){
        const doc=await JSZip.loadAsync(bytes);
        assert.ok((await doc.file('word/document.xml').async('string')).includes(markers[index]));
      }else assert.ok((await PDFLib.PDFDocument.load(bytes)).getPageCount()>0);
    }
  }
});

test('A bundle requires both documents and uses the ZIP type in the save picker',async()=>{
  const payload=createDownloadPayload(version,'both','txt');
  assert.throws(()=>encodeDownloadPayload({...payload,letter:null}),/cover letter data is incomplete/);
  assert.throws(()=>encodeDownloadPayload({...payload,resume:{...payload.resume,roles:null}}),/resume data is incomplete/);
  assert.throws(()=>encodeDownloadPayload({...payload,name:'Wrong.txt'}),/incomplete/);
  const host=hostFor(payload),link=new Element(),status=new Element();
  host.showSaveFilePicker=async options=>{
    assert.equal(options.suggestedName,payload.name);
    assert.deepEqual(options.types,[{description:'ZIP archive',accept:{'application/zip':['.zip']}}]);
    return {createWritable:async()=>({write:async()=>{},close:async()=>{}})};
  };
  const cleanup=configureFolderButton(link,status,new Blob(['test'],{type:'application/zip'}),payload,host);
  await link.click().promise;
  cleanup();
  assert.match(status.textContent,/^File saved/);
});

test('A private download reaches its opened tab even when both tabs reject storage access',async()=>{
  const origin='https://studio.example',payload=createDownloadPayload(version,'both','txt');
  const parentHandlers=new Map(),childHandlers=new Map(),requests=[],responses=[];
  const listeners=handlers=>({
    addEventListener:(type,fn)=>handlers.set(type,fn),
    removeEventListener:(type,fn)=>{if(handlers.get(type)===fn)handlers.delete(type);},
  });
  const blockedStorage=host=>Object.defineProperty(host,'sessionStorage',{
    get(){throw new DOMException('Blocked storage','SecurityError');},
  });
  const child=blockedStorage({...listeners(childHandlers),location:{origin,hash:'',pathname:'/download.html',search:''}});
  child.history={replaceState:()=>{child.location.hash='';}};
  const opened={postMessage(data,target){
    assert.equal(target,origin);responses.push(data);
    queueMicrotask(()=>childHandlers.get('message')?.({data,origin,source:child.opener}));
  }};
  const parent=blockedStorage({
    ...listeners(parentHandlers),location:{origin},crypto:globalThis.crypto,
    open(url){child.location.hash=new URL(url).hash;return opened;},
  });
  child.opener={postMessage(data,target){
    assert.equal(target,origin);requests.push(data);
    queueMicrotask(()=>parentHandlers.get('message')?.({data,origin,source:opened}));
  }};
  const link=new Element(),status=new Element();
  const release=configurePrivateHandoff(link,payload,status,parent);
  try {
    link.click();
    assert.equal(child.location.hash.startsWith('#transfer='),true);
    assert.match(status.textContent,/tab opened/);
    const receive=receiveDownloadTransfer(child);
    const request=requests[0];
    assert.deepEqual(Object.keys(request).sort(),['token','type']);
    parentHandlers.get('message')({origin,source:{},data:request});
    parentHandlers.get('message')({origin:'https://elsewhere.example',source:opened,data:request});
    parentHandlers.get('message')({origin,source:opened,data:{...request,token:'wrong'}});
    assert.equal(responses.length,0);
    assert.deepEqual(await receive,payload);
    assert.equal(child.location.hash,'');assert.equal(responses.length,1);
    parentHandlers.get('message')({origin,source:opened,data:request});
    assert.equal(responses.length,1);
  }finally{release();}
  assert.equal(parentHandlers.size,0);assert.equal(childHandlers.size,0);
});

test('A blocked popup removes its temporary snapshot and keeps the direct download available',()=>{
  const payload=createDownloadPayload(version,'cover','txt'),link=new Element(),status=new Element(),keys=new Map();
  const host={crypto:globalThis.crypto,open:()=>null,sessionStorage:{
    setItem:(k,v)=>keys.set(k,v),getItem:k=>keys.get(k),removeItem:k=>keys.delete(k),
  }};
  const release=configurePrivateHandoff(link,payload,status,host);
  try {
    link.click();
    assert.match(status.textContent,/blocked the download tab.*Download file/);
    assert.equal(keys.size,0);
  }finally{release();}
});

test('A transferred file opens when the receiving tab cannot cache its snapshot',async()=>{
  const payload=createDownloadPayload(version,'cover','txt'),host=hostFor(payload);
  host.sessionStorage.setItem=()=>{throw new DOMException('Session is full','QuotaExceededError');};
  assert.deepEqual(await receiveDownloadTransfer(host),payload);
  assert.equal(host.location.hash,'');
});
