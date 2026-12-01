import {STANDARD_FORMAT,wordFormatting,pdfFormatting} from './formatting.js';
import {createBlankMaster} from './resume.js';
import {actionVerb} from './writing.js';

export const IMPORT_LIMITS = {bytes:10*1024*1024,pages:30,characters:200000};
let zipLibrary;
function stopped(signal){if(signal?.aborted)throw new DOMException('Import canceled.','AbortError');}
async function zipLoader(){
  if(globalThis.JSZip)return globalThis.JSZip;
  if(!zipLibrary)zipLibrary=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=new URL('./vendor/jszip.min.js',import.meta.url).href;
    script.onload=()=>globalThis.JSZip?resolve(globalThis.JSZip):reject(new Error('Word reader could not load.'));
    script.onerror=()=>{script.remove();reject(new Error('Word reader could not load. Try again or upload plain text.'));};document.head.appendChild(script);
  }).catch(error=>{zipLibrary=undefined;throw error;});
  return zipLibrary;
}
async function pdfLoader(){const pdf=await import('./vendor/pdfjs/pdf.mjs');pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.mjs',import.meta.url).href;return pdf;}
function bytesOf(file){if(typeof file.arrayBuffer==='function')return file.arrayBuffer();return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('The file could not be read.'));reader.readAsArrayBuffer(file);});}
export function validateResumeFile(file){
  if(!file)throw new Error('Choose a resume file.');
  const extension=String(file.name||'').split('.').pop().toLowerCase();
  if(!['pdf','docx','txt','rtf'].includes(extension))throw new Error('Choose a PDF, Word .docx, or plain-text .txt or rich-text .rtf file. Convert older .doc files to .docx first.');
  if(!file.size||file.size>IMPORT_LIMITS.bytes)throw new Error('Choose a nonempty file no larger than 10 MB.');
  return extension;
}
export function wordXmlText(xml){
  // Only extract paragraph text. Never insert document markup into the page.
  const decode=text=>text.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi,entity=>{
    const named={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};if(named[entity])return named[entity];
    const hex=entity.startsWith('&#x');const n=parseInt(entity.slice(hex?3:2,-1),hex?16:10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';
  });
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(match=>{
    const paragraph=match[0].replace(/<w:(?:tab|br|cr)\b[^>]*\/>/g,' ');
    const text=[...paragraph.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(m=>decode(m[1])).join('');
    return text&&/<w:numPr(?:\s|>)/.test(paragraph)?'• '+text:text;
  }).filter(Boolean).join('\n');
}
function checkZipSizes(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let total=0;
  for(let i=0;i+46<=bytes.length;i++)if(view.getUint32(i,true)===0x02014b50){total+=view.getUint32(i+24,true);if(total>30*1024*1024)throw new Error('This Word document expands beyond the import limit. Save a simpler .docx or plain-text copy.');i+=45+view.getUint16(i+28,true)+view.getUint16(i+30,true)+view.getUint16(i+32,true);}
}
export async function extractResumeText(file,{signal,loadZip=zipLoader,loadPDF=pdfLoader,onFormatting=()=>{}}={}){
  const extension=validateResumeFile(file);stopped(signal);const bytes=new Uint8Array(await bytesOf(file));stopped(signal);let text;
  if(extension==='rtf'){
    const raw=new TextDecoder('windows-1252').decode(bytes);if(!/^\s*\{\\rtf/.test(raw))throw new Error('This is not a valid rich-text RTF file.');text=rtfText(raw);onFormatting({...STANDARD_FORMAT,source:'professional',layoutNote:'Professional single-column formatting is used for plain and rich text.'});
  }else if(extension==='txt'){
    if(bytes.includes(0))throw new Error('Save your resume as UTF-8 plain text before uploading.');
    text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);onFormatting({...STANDARD_FORMAT,source:'professional',layoutNote:'Professional single-column formatting is used for plain and rich text.'});
  }else if(extension==='docx'){
    if(bytes[0]!==0x50||bytes[1]!==0x4b)throw new Error('This is not a valid Word .docx file.');
    checkZipSizes(bytes);const zip=await loadZip();stopped(signal);
    const archive=await zip.loadAsync(bytes);const documentFile=archive.file('word/document.xml');
    if(!documentFile)throw new Error('This file does not contain a Word document.');
    const xml=await documentFile.async('string');text=wordXmlText(xml);
    const styles=await archive.file('word/styles.xml')?.async('string')||'',numbering=await archive.file('word/numbering.xml')?.async('string')||'';onFormatting(wordFormatting(xml,styles,numbering,text));
  }else{
    if(!new TextDecoder().decode(bytes.slice(0,1024)).includes('%PDF-'))throw new Error('This is not a valid PDF file.');
    const pdf=await loadPDF();stopped(signal);
    const task=pdf.getDocument({data:bytes,isEvalSupported:false,useWasm:false,disableFontFace:true,useSystemFonts:true,standardFontDataUrl:new URL('./vendor/pdfjs/standard_fonts/',import.meta.url).href});
    const abort=()=>{void task.destroy().catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});
    try{
      const document=await task.promise;
      if(document.numPages>IMPORT_LIMITS.pages)throw new Error('Upload a resume of 30 pages or fewer.');
      const pages=[];let firstStyle;
      for(let p=1;p<=document.numPages;p++){
        stopped(signal);const page=await document.getPage(p),content=await page.getTextContent(),rows=[];
        for(const item of content.items){
          if(typeof item.str!=='string'||!item.str.trim())continue;
          const y=item.transform?.[5]||0,x=item.transform?.[4]||0;
          let row=rows.find(row=>Math.abs(row.y-y)<3);
          if(!row){row={y,items:[]};rows.push(row);}row.items.push({x,text:item.str});
        }
        // PDF drawing order can put a list marker after its text. Geometry restores
        // the visual reading order so a final bullet cannot acquire a trailing dash.
        pages.push(rows.sort((a,b)=>b.y-a.y).map(row=>row.items.sort((a,b)=>a.x-b.x).map(item=>item.text).join(' ').trim()).join('\n'));if(p===1)firstStyle={items:content.items,styles:content.styles,viewport:page.getViewport({scale:1})};page.cleanup();
      }
      text=pages.join('\n');if(firstStyle)onFormatting(pdfFormatting(firstStyle.items,firstStyle.styles,firstStyle.viewport,text));
    }catch(error){stopped(signal);if(error.name==='PasswordException')throw new Error('Remove the PDF password before uploading.');throw error;}
    finally{signal?.removeEventListener('abort',abort);await task.destroy();}
  }
  stopped(signal);text=text.replace(/\r\n?/g,'\n').replace(/\u0000/g,'').trim();
  if(text.length>IMPORT_LIMITS.characters)throw new Error('The extracted resume is too long. Upload a shorter document.');
  if(!text.trim())throw new Error('No usable resume text was found. Scanned or image-only PDFs need a text-based PDF, Word, or plain-text copy.');
  return text;
}

const sectionNames={summary:/^(professional (?:summary|profile)|summary|profile|career (?:summary|objective)|objective|about me)$/i,competencies:/^(core competencies|competencies|areas of expertise|expertise|key skills|skills|professional skills)$/i,skills:/^(technical skills|technical proficiencies|tools and technologies)$/i,roles:/^(professional experience|work experience|employment history|work history|experience|career history)$/i,education:/^(education|education and certifications|certifications|qualifications)$/i};
const datePattern=/\b(?:19|20)\d{2}\b/;
const clean=line=>line.replace(/^\s*[•●▪◦*-]\s*/,'').trim();
export function parseResumeText(text){
  const resume=createBlankMaster(),sections={intro:[],summary:[],competencies:[],skills:[],roles:[],education:[]};let section='intro';
  for(const raw of text.replace(/\r\n?/g,'\n').split('\n')){
    const line=raw.trim();if(!line)continue;const heading=line.replace(/[:\s]+$/,'');
    const match=Object.keys(sectionNames).find(key=>sectionNames[key].test(heading));
    if(match){section=match;continue;}sections[section].push(line);
  }
  const intro=sections.intro;resume.name=(intro.find(line=>!/@|https?:|linkedin\.com|\d{3}/i.test(line))||'').slice(0,250);
  resume.email=text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]||'';
  resume.phone=intro.join(' ').match(/(?:\+\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}/)?.[0]||'';
  const linkedin=text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w%-]+\/?/i)?.[0];resume.linkedin=linkedin?(linkedin.startsWith('http')?linkedin:'https://'+linkedin):'';
  resume.summary=sections.summary.map(clean).join(' ');
  resume.competencies=[...new Set(sections.competencies.flatMap(line=>clean(line).split(/\s*[|;,•]\s*/)).filter(Boolean))];
  for(const line of sections.skills){const split=clean(line).split(':');resume.skills.push({group:split.length>1?split.shift().trim():'Skills',items:split.join(':').split(/\s*[|;,•]\s*/).map(s=>s.trim()).filter(Boolean)});}
  if(resume.skills.length>20)resume.skills=[{group:'Skills',items:resume.skills.flatMap(s=>s.items)}];
  if(!resume.competencies.length)resume.competencies=[...new Set(resume.skills.flatMap(s=>s.items))];
  resume.roles=parseEmploymentHistory(sections.roles);
  // Preserve unlabeled source text without demanding named resume sections.
  if(!resume.summary)resume.summary=intro.filter(line=>line!==resume.name&&!line.includes(resume.email||'\u0000')&&!line.includes(resume.phone||'\u0000')&&!/linkedin\.com/i.test(line)).map(clean).join(' ');
  if(!resume.summary&&!resume.roles.length&&!resume.competencies.length&&!resume.skills.length&&!sections.education.length)resume.summary=text.trim();
  // Common labeled or line-separated education; missing dates remain blank.
  let education=null,pending=[];
  const qualification=/\b(?:bachelor|master|doctor|associate|degree|diploma|certificate|certification|BSc|BS|BA|MBA|PhD)\b/i;
  for(const line of sections.education){
    const parts=line.split(/\s*[|·]\s*|\s+[–—]\s+/);
    if(parts.length>=2){const dates=parts.find(p=>datePattern.test(p)||/in progress|expected|completed/i.test(p))||'';const other=parts.filter(p=>p!==dates);resume.education.push({school:other[0]||'',qualification:other[1]||'',dates});education=null;pending=[];}
    else if(datePattern.test(line)||/in progress|expected|completed/i.test(line)){education={school:pending.find(p=>!qualification.test(p))||'',qualification:pending.find(p=>qualification.test(p))||'',dates:line};resume.education.push(education);pending=[];}
    else if(education&&!education.qualification&&qualification.test(line))education.qualification=line;
    else pending.push(line);
  }
  if(pending.length)resume.education.push({school:pending.find(p=>!qualification.test(p))||'',qualification:pending.find(p=>qualification.test(p))||'',dates:''});
  resume.source='Uploaded master resume';resume.importedText=text;
  return resume;
}

const datePrefix=String.raw`(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+|\d{1,2}[/.-])?`;
const datedYear=datePrefix+'(?:19|20)\\d{2}';
const dateText=datedYear+'(?:\\s*(?:to|[-–—])\\s*(?:'+datedYear+'|present|current|now))?';
const employmentDate=new RegExp('^'+dateText+'$','i');
const dateAtEnd=new RegExp('^(.+?)\\s+('+dateText+')$','i');
const isBullet=line=>/^[•●▪◦*-]\s*/.test(line);
const titlePattern=/\b(?:analyst|manager|director|officer|specialist|engineer|developer|coordinator|administrator|assistant|associate|consultant|supervisor|lead|leader|head|president|intern|designer|technician|accountant|representative|advisor|adviser|clerk|nurse|teacher|professor|scientist|recruiter|architect|executive|operator|cashier|agent|counsel|paralegal|attorney|founder|closer|quality assurance)\b/i;
const companyPattern=/\b(?:company|corporation|corp|inc|llc|university|bank|ltd|limited)\.?$/i;
const headingLabel=line=>line&&!isBullet(line)&&!employmentDate.test(line)&&line.length<=120&&
  (!/[.!?]$/.test(line)||/\b(?:inc|corp|co|ltd)\.$/i.test(line))&&
  !/^(?:Achieved|Accomplished|Analyzed|Managed|Led|Built|Oversaw|Supported|Support|Documented|Wrote|Created|Developed|Set goals|Maintained|Delivered|Provided|Coordinated|Reduced|Increased|Improved)\b/i.test(line);
const titleCased=line=>line.split(/\s+/).every(word=>/\p{Lu}/u.test(word)||/^(?:and|of|the|for|in|on|&|\d+)$/i.test(word));

function attachedDate(text){
  const match=text.match(dateAtEnd);
  if(!match||/\b(?:in|on|since|during|from)$/i.test(match[1]))return null;
  return [match[1].replace(/(?:\s+[-–—]|,)\s*$/,'').trim(),match[2]];
}

function splitHeaderLine(line){
  return line.split(/\s*[|·\t]\s*/).flatMap(part=>{
    if(employmentDate.test(part))return [part];
    const dated=attachedDate(part),label=dated?dated[0]:part;
    const fields=label.split(/\s{2,}|\s+at\s+|\s+[–—]\s+/i).map(field=>field.trim()).filter(Boolean);
    return dated?[...fields,dated[1]]:fields;
  });
}

function employmentHeading(entries,index,previous){
  let inherited,commaHeading;
  for(let consumed=1;consumed<=3;consumed++){
    const lines=entries.slice(index,index+consumed);
    if(lines.length!==consumed||lines.some(isBullet))break;
    const parts=lines.flatMap(splitHeaderLine);
    const dateIndex=parts.findIndex(part=>employmentDate.test(part));
    if(dateIndex<0)continue;
    const dates=parts[dateIndex];
    const labels=parts.map((text,i)=>({text,i})).filter(label=>label.i!==dateIndex);
    if(!labels.every(label=>headingLabel(label.text)))continue;

    if(parts.length===3){
      const recognized=labels.find(label=>titlePattern.test(label.text)&&!companyPattern.test(label.text));
      const datedLabel=lines.map(attachedDate).find(pair=>pair&&pair[1]===dates)?.[0];
      const attached=labels.find(label=>label.text===datedLabel);
      const title=recognized||attached||labels[0];
      const employer=labels.find(label=>label.i!==title.i);
      // A continuation above a same-company title is not a new employer.
      if((consumed<3&&!recognized&&!labels.every(label=>titleCased(label.text)))||
        (attached===title&&consumed===2&&!titleCased(employer.text)))continue;
      const headerOrder=parts.map((_,i)=>i===dateIndex?'dates':i===title.i?'title':'employer');
      return {consumed,role:{title:title.text,employer:employer.text,dates,bullets:[],headerOrder}};
    }

    if(parts.length===2){
      const title=labels[0].text;
      const pair=title.split(/,\s+/);
      if(!commaHeading&&pair.length===2&&titlePattern.test(pair[0])&&(!previous?.employer||companyPattern.test(pair[1]))){
        commaHeading={consumed,role:{title:pair[0],employer:pair[1],dates,bullets:[],headerOrder:['title','employer','dates']}};
      }
      if(!inherited&&previous?.employer&&titlePattern.test(title)&&!companyPattern.test(title)){
        inherited={consumed,role:{title,employer:previous.employer,dates,bullets:[],headerOrder:['employer','title','dates']}};
      }
    }
  }
  return commaHeading||inherited;
}

function parseEmploymentHistory(entries){
  const roles=[],pending=[];
  let role,markedBullet=false;
  for(let i=0;i<entries.length;){
    const heading=employmentHeading(entries,i,role);
    if(heading){
      role=heading.role;roles.push(role);pending.length=0;markedBullet=false;
      i+=heading.consumed;continue;
    }
    const line=entries[i++],marked=isBullet(line);
    if(!role){
      if(!marked){pending.push(line);continue;}
      const title=pending.find(item=>titlePattern.test(item))||pending[0]||'';
      const employer=pending.find(item=>item!==title)||'';
      role={title,employer,dates:'',bullets:[],headerOrder:['title','employer','dates']};
      roles.push(role);pending.length=0;
    }

    const last=role.bullets.length-1,prior=role.bullets[last];
    if(!marked&&markedBullet&&prior&&!/[.!?]["')]?$/.test(prior)&&
      (prior.endsWith('-')||/^\p{Ll}/u.test(line)||!actionVerb(line))){
      role.bullets[last]+= (prior.endsWith('-')?'':' ')+line;
      continue;
    }
    role.bullets.push(clean(line));
    markedBullet=marked;
  }
  if(!roles.length&&pending.length)roles.push({employer:'',title:'',dates:'',bullets:pending.map(clean)});
  return roles;
}

// Refresh older imports only when the same stored source supplies additional complete jobs.
export function recoverImportedEmployment(master){
  if(master.source!=='Uploaded master resume'||typeof master.importedText!=='string'||
    !master.importedText||master.importedText.length>IMPORT_LIMITS.characters)return master;
  const roles=parseResumeText(master.importedText).roles;
  const complete=role=>Boolean(role.title&&role.employer&&role.dates);
  const known=master.roles.filter(complete);
  if(roles.length<=master.roles.length||roles.filter(complete).length<=known.length)return master;
  const sameRole=(a,b)=>a.title===b.title&&a.employer===b.employer&&a.dates===b.dates;
  if(!known.every(role=>roles.some(candidate=>sameRole(role,candidate))))return master;
  return {...master,roles};
}

// Decode RTF text only; ignore embedded objects, pictures, metadata and field instructions.
export function rtfText(input){
  let out='',state={skip:false,uc:1},stack=[],fallback=0;
  const destinations=new Set(['fonttbl','colortbl','stylesheet','info','pict','object','header','footer','fldinst']);
  for(let i=0;i<input.length;){
    const c=input[i++];if(c==='{'){stack.push({...state});continue;}if(c==='}'){state=stack.pop()||{skip:false,uc:1};continue;}
    if(c!=='\\'){if(!state.skip&&c!=='\n'&&c!=='\r'){if(fallback)fallback--;else out+=c;}continue;}
    const tail=input.slice(i);if(tail[0]==='*'){state.skip=true;i++;continue;}
    if(tail[0]==="'"&&/^[\da-f]{2}/i.test(tail.slice(1,3))){if(!state.skip){if(fallback)fallback--;else out+=new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(tail.slice(1,3),16)));}i+=3;continue;}
    if(/[\\{}~]/.test(tail[0]||'')){if(!state.skip){if(fallback)fallback--;else out+=tail[0]==='~'?' ':tail[0];}i++;continue;}
    const match=tail.match(/^([a-z]+)(-?\d+)? ?/i);if(!match){i++;continue;}i+=match[0].length;const word=match[1],n=Number(match[2]);
    if(destinations.has(word))state.skip=true;if(word==='bin'){i+=Math.max(0,n);continue;}if(word==='uc'){state.uc=Math.max(0,Math.min(16,n));continue;}
    if(state.skip)continue;if(word==='u'){out+=String.fromCharCode(n<0?n+65536:n);fallback=state.uc;}else if(word==='par'||word==='line')out+='\n';else if(word==='tab')out+=' ';else if(word==='bullet')out+='•';else if(word==='emdash')out+='—';else if(word==='endash')out+='–';
  }return out.trim();
}
