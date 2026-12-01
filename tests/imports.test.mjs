import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {extractResumeText,parseResumeText,validateResumeFile,wordXmlText} from '../dist/imports.js';
import {createBlankMaster} from '../dist/resume.js';
import {resumeText,tailorResume} from '../dist/engine.js';
import {createDocx,createPdf} from '../dist/exports.js';
import {setup,withFormData} from './dom-adapter.mjs';
const own={...createBlankMaster(),name:'Avery Taylor',email:'avery@example.com',phone:'(202) 555-0148',linkedin:'https://www.linkedin.com/in/example',summary:'Business analyst supporting reports and requirements.',competencies:['SQL','Requirements Analysis'],roles:[{employer:'Example Company',title:'Business Analyst',dates:'2022 to Present',bullets:['Analyzed requirements and SQL reports.','Documented processes for stakeholders.']}],skills:[{group:'Data',items:['SQL','Reporting']}],education:[{school:'Example University',dates:'2020',qualification:'Bachelor of Science'}]};
const plain=resumeText(own),key='lw-resume-studio-master-v1';
const file=(text,name='resume.txt')=>Object.assign(new Blob([text]),{name});

test('Plain-text import preserves facts, roles, skills and education without adding qualifications',async()=>{
  const text=await extractResumeText(file(plain));const draft=parseResumeText(text);
  assert.equal(draft.name,'AVERY TAYLOR');assert.equal(draft.email,own.email);
  assert.deepEqual(draft.roles.map(({headerOrder,...facts})=>facts),own.roles);assert.deepEqual(draft.roles[0].headerOrder,['title','employer','dates']);assert.deepEqual(draft.skills,own.skills);assert.deepEqual(draft.education,own.education);
  assert.deepEqual(draft.competencies,own.competencies);assert.equal(draft.summary,own.summary);assert.equal(draft.importedText,plain.trim());
});
test('File validation rejects unsupported, empty, oversized and disguised files and unreadable text',async()=>{
  for(const [input,message] of [[{name:'a.doc',size:80},/docx/],[{name:'a.txt',size:0},/nonempty/],[{name:'a.pdf',size:11*1024*1024},/10 MB/]])assert.throws(()=>validateResumeFile(input),message);
  await assert.rejects(extractResumeText(file('this is not a PDF'.repeat(3),'resume.pdf')),/valid PDF/);
  await assert.rejects(extractResumeText(file('this is not Word'.repeat(3),'resume.docx')),/valid Word/);
  await assert.rejects(extractResumeText(file('   ')),/usable resume text/);
});
test('Word extraction decodes text and preserves paragraphs without rendering markup',()=>{
  assert.equal(wordXmlText('<w:document><w:p><w:r><w:t>Avery &amp; Taylor</w:t></w:r></w:p><w:p><w:r><w:t>&lt;script&gt;</w:t></w:r></w:p></w:document>'),'Avery & Taylor\n<script>');
});
test('Actual generated Word and PDF resumes can be extracted and reviewed',async()=>{
  vm.runInThisContext(await fs.readFile(new URL('../dist/vendor/docx.js',import.meta.url),'utf8'));
  vm.runInThisContext(await fs.readFile(new URL('../dist/vendor/pdf-lib.min.js',import.meta.url),'utf8'));
  vm.runInThisContext(await fs.readFile(new URL('../dist/vendor/jszip.min.js',import.meta.url),'utf8'));
  // Text extraction does not render canvas. A constructor is sufficient for PDF.js's unused rendering constant.
  globalThis.DOMMatrix ||= class DOMMatrix {};
  const zip=globalThis.JSZip;const pdf=await import('../dist/vendor/pdfjs/pdf.mjs');
  const fonts=await Promise.all(['NimbusSans-Regular','NimbusSans-Bold'].map(n=>fs.readFile(new URL('../dist/vendor/'+n+'.cff',import.meta.url))));
  for(const [format,blob] of [['docx',await createDocx(own)],['pdf',new Blob([await createPdf(own,globalThis.PDFLib,fonts)])]]){
    const imported=await extractResumeText(Object.assign(blob,{name:'resume.'+format}),{loadZip:async()=>zip,loadPDF:async()=>pdf});
    assert.match(imported,/AVERY TAYLOR/);assert.match(imported,/Example Company/);assert.match(imported,/Analyzed requirements/);
    const parsed=parseResumeText(imported);assert.equal(parsed.email,own.email);assert.equal(parsed.roles[0].employer,'Example Company');assert.equal(parsed.roles[0].title,'Business Analyst');assert.ok(parsed.roles[0].bullets.length>=2);
  }
});
test('Uploading saves automatically and deletion stays blank after reopening',async()=>{
  let ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');ui.get('master-upload').files=[file(plain)];await ui.get('master-upload').dispatch('change');
  assert.equal(JSON.parse(ui.values.get(key)).source,'Uploaded master resume');assert.equal(ui.get('tailor-button').disabled,false);assert.equal(ui.get('master-import-text').value,plain.trim());assert.equal(ui.doc.activeElement,ui.get('restore-master'));
  await ui.get('restore-master').dispatch('click');assert.equal(ui.values.has(key),false);assert.equal(ui.get('master-import-text').value,'');
  ui=await setup(Object.fromEntries(ui.values),false,{fresh:true});await ui.get('open-master').dispatch('click');assert.equal(ui.get('master-import-preview').hidden,true);
});
test('Clearing while an upload is pending prevents old file contents from repopulating the master',async()=>{
  const ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');
  let finish;const pending=new Promise(resolve=>{finish=resolve;});
  ui.get('master-upload').files=[{name:'resume.txt',size:100,arrayBuffer:()=>pending}];
  const importing=ui.get('master-upload').dispatch('change');assert.equal(ui.get('master-upload').disabled,true);
  await ui.get('restore-master').dispatch('click');finish(new TextEncoder().encode(plain).buffer);await importing;
  assert.equal(ui.values.has(key),false);assert.equal(ui.get('master-import-text').value,'');assert.equal(ui.doc.getElementById('master-editor'),null);
});
test('Bad uploads preserve a saved master and focus the file input with an accessible error',async()=>{
  const ui=await setup({[key]:JSON.stringify(own)},false,{fresh:true});await ui.get('open-master').dispatch('click');
  ui.get('master-upload').files=[file('unreadable','resume.doc')];await ui.get('master-upload').dispatch('change');
  assert.deepEqual(JSON.parse(ui.values.get(key)),own);assert.equal(ui.doc.activeElement,ui.get('master-upload'));assert.equal(ui.get('master-import-error').hidden,false);assert.equal(ui.get('master-upload').disabled,false);
});

test('Every final accomplishment stays with its role, including short text and years, before the next heading',()=>{
  const text=`Avery Taylor\nSUMMARY\nBusiness analyst supporting reporting.\nSKILLS\nReporting\nEXPERIENCE\nSenior Analyst\nExample Company\n2022 to Present\n• Analyzed reports.\nWon recognition in 2023.\nAnalyst\nEarlier Company\n2020 to 2022\n• Reviewed requirements.\nClient support\nEDUCATION\nExample University\n2020\nBachelor of Science`;
  const draft=parseResumeText(text);
  assert.equal(draft.roles.length,2);assert.deepEqual(draft.roles[0].bullets,['Analyzed reports.','Won recognition in 2023.']);assert.deepEqual(draft.roles[1].bullets,['Reviewed requirements.','Client support']);
  assert.deepEqual(draft.roles.map(r=>[r.title,r.employer,r.dates]),[['Senior Analyst','Example Company','2022 to Present'],['Analyst','Earlier Company','2020 to 2022']]);
  const result=tailorResume(draft,'Our Analyst supports reporting, reviews requirements and provides client support. Analyze reports and document processes for business stakeholders.',{length:'detailed'});
  assert.deepEqual(result.resume.roles.map(r=>[r.title,r.employer,r.dates]),draft.roles.map(r=>[r.title,r.employer,r.dates]));
  assert.ok(result.resume.roles[0].bullets.some(b=>b.includes('2023')));assert.ok(!result.resume.roles[1].bullets.some(b=>b.includes('2023')));
  assert.match(resumeText(result.resume),/Senior Analyst\nExample Company\n2022 to Present/);
});
test('Word numbering identifies a final list paragraph even when its text resembles a date or heading',()=>{
  const paragraph=text=>`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
  const extracted=wordXmlText(`<w:document>${paragraph('2020 to 2022')}${paragraph('Technical skills')}</w:document>`);
  assert.equal(extracted,'• 2020 to 2022\n• Technical skills');
  const draft=parseResumeText('Avery Taylor\nEXPERIENCE\nAnalyst\nExample Company\n2023 to Present\n'+extracted);
  assert.deepEqual(draft.roles[0].bullets,['2020 to 2022','Technical skills']);assert.equal(draft.roles.length,1);
});
test('Company-first and inline headings preserve their imported field order and all final bullets',()=>{
  const draft=parseResumeText('Avery Taylor\nEXPERIENCE\nExample Company\nSenior Analyst\n2022 to Present\n• First role accomplishment.\nFinal task\nCoordinator | Earlier Company | 2020 – 2022\n• Earlier accomplishment.\nLast task');
  assert.deepEqual(draft.roles[0].headerOrder,['employer','title','dates']);assert.deepEqual(draft.roles[1].headerOrder,['title','employer','dates']);
  assert.match(resumeText(draft),/Example Company\nSenior Analyst\n2022 to Present/);assert.match(resumeText(draft),/Coordinator\nEarlier Company\n2020 – 2022/);
  assert.equal(draft.roles[0].bullets.at(-1),'Final task');assert.equal(draft.roles[1].bullets.at(-1),'Last task');
});

test('Word, PDF and text exports retain the source role/company/year heading order and final accomplishment',async()=>{
  const zip=globalThis.JSZip,pdf=await import('../dist/vendor/pdfjs/pdf.mjs');const fonts=await Promise.all(['NimbusSans-Regular','NimbusSans-Bold'].map(n=>fs.readFile(new URL('../dist/vendor/'+n+'.cff',import.meta.url))));
  for(const order of [['title','employer','dates'],['employer','title','dates']]){
    const r={...own,roles:[{...own.roles[0],headerOrder:order,bullets:['Analyzed reports.','Final responsibility.']}]};
    for(const [ext,blob] of [['txt',new Blob([resumeText(r)])],['docx',await createDocx(r)],['pdf',new Blob([await createPdf(r,globalThis.PDFLib,fonts)])]]){
      const text=await extractResumeText(Object.assign(blob,{name:'fictional.'+ext}),{loadZip:async()=>zip,loadPDF:async()=>pdf});
      const start=text.indexOf('PROFESSIONAL EXPERIENCE');const body=text.slice(start);
      assert.ok(body.indexOf(r.roles[0][order[0]])<body.indexOf(r.roles[0][order[1]]));assert.ok(body.indexOf(r.roles[0][order[1]])<body.indexOf(r.roles[0].dates));
      const parsed=parseResumeText(text);assert.deepEqual(parsed.roles[0].headerOrder,order);assert.equal(parsed.roles[0].bullets.at(-1),'Final responsibility.');
    }
  }
});


test('Uploads reject used filenames including capitalization changes and retain the master',async()=>{
  const ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');const input=ui.get('master-upload');
  const select=async name=>{input.files=[file(plain,name)];await input.dispatch('change');};
  await select('resume.txt');const first=ui.values.get(key);
  await select('RESUME.TXT');assert.equal(ui.values.get(key),first);assert.match(ui.get('master-import-error').textContent,/unique filename/);assert.equal(input.disabled,false);
  await select('resume-v2.txt');assert.equal(JSON.parse(ui.values.get(key)).importedFileName,'resume-v2.txt');
  const second=ui.values.get(key);await select('resume.txt');assert.equal(ui.values.get(key),second);
  assert.equal(ui.get('history-count').textContent,'0');
});
test('Failed uploads do not reserve a filename and Clear Master Resume clears filename history',async()=>{
  const ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');const input=ui.get('master-upload');
  const select=async text=>{input.files=[file(text,'resume.txt')];await input.dispatch('change');};
  await select('   ');await select(plain);assert.equal(JSON.parse(ui.values.get(key)).importedFileName,'resume.txt');
  await ui.get('restore-master').dispatch('click');await select(plain);assert.equal(ui.get('master-import-error').hidden,true);
});
test('Filename history survives reopening this browser workspace',async()=>{
  const ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');ui.get('master-upload').files=[file(plain,'resume.txt')];await ui.get('master-upload').dispatch('change');
  const again=await setup(Object.fromEntries(ui.values),false,{fresh:true});await again.get('open-master').dispatch('click');again.get('master-upload').files=[file(plain,'resume.txt')];await again.get('master-upload').dispatch('change');assert.match(again.get('master-import-error').textContent,/unique filename/);
});

 test('Uploads accept short and unstructured resumes without required sections and support both exports',async()=>{
  for(const text of ['SQL','SKILLS\nSQL, Reporting','EDUCATION\nExample University','EXPERIENCE\nAnalyst\nExample Company\n2020 to 2022','I analyze reports and document requirements.','EXPERIENCE\nAnalyst\nExample Company\n2020 to 2022\n• '+('Analyzed reports and documented requirements. '.repeat(25))]){
    const ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');ui.get('master-upload').files=[file(text)];await ui.get('master-upload').dispatch('change');
    assert.equal(ui.get('master-import-error').hidden,true,text);assert.equal(ui.get('tailor-button').disabled,false);assert.equal(ui.get('restore-master').disabled,false);assert.equal(ui.get('master-import-text').value,text.trim());
    const master=JSON.parse(ui.values.get(key));const result=tailorResume(master,'Our analyst will analyze reports, document requirements and support business stakeholders through clear reporting and collaboration.');
    assert.equal(result.coverLetter.paragraphs.some(p=>p.includes('undefined')),false);
    const {createDownloadPayload}=await import('../dist/downloads.js');for(const kind of ['resume','cover'])assert.ok(createDownloadPayload(result,kind,'txt'));
    assert.ok((await createDocx(result.resume)).size>0);
    const fonts=await Promise.all(['NimbusSans-Regular','NimbusSans-Bold'].map(n=>fs.readFile(new URL('../dist/vendor/'+n+'.cff',import.meta.url))));assert.ok((await createPdf(result.resume,globalThis.PDFLib,fonts)).length>0);
    const reopened=await setup(Object.fromEntries(ui.values),false,{fresh:true});assert.equal(reopened.get('tailor-button').disabled,false);
    await reopened.get('open-master').dispatch('click');await reopened.get('restore-master').dispatch('click');assert.equal(reopened.get('tailor-button').disabled,true);
  }
 });

test('Clear Master Resume empties all visible text boxes immediately before storage completion',async()=>{
  const ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');ui.get('master-upload').files=[file(plain)];await ui.get('master-upload').dispatch('change');
  ui.get('job-description').value='Fictional job description';ui.get('extra-keywords').value='Reporting';ui.get('copy-text').value='Fictional copied text';
  const clearing=ui.get('restore-master').dispatch('click');
  for(const id of ['master-import-text','job-description','extra-keywords','copy-text'])assert.equal(ui.get(id).value,'',id);
  assert.equal(ui.get('master-import-preview').hidden,true);assert.equal(ui.get('tailor-button').disabled,true);
  await clearing;assert.equal(ui.values.has(key),false);
});

test('Master review uses the original section layout and clearing removes every displayed and saved source field',async()=>{
  const ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');
  ui.get('master-upload').files=[file(plain,'fictional-master.txt')];await ui.get('master-upload').dispatch('change');
  const review=ui.get('master-review');assert.equal(review.hidden,false);
  for(const text of ['Contact details','Professional summary','Core competencies','Experience','Technical skills','Education','Business Analyst','Example Company','2022 to Present','Documented processes for stakeholders.'])assert.ok(review.textContent.includes(text),text);
  assert.equal(review.querySelectorAll('input').length,0);assert.equal(ui.get('master-source-name').textContent,'fictional-master.txt');
  await ui.get('restore-master').dispatch('click');
  assert.equal(ui.get('master-dialog').open,true);assert.equal(ui.get('master-empty').hidden,false);assert.equal(review.innerHTML,'');assert.equal(review.hidden,true);assert.equal(ui.get('master-source-name').textContent,'');
  const stored=JSON.stringify(Object.fromEntries(ui.values));for(const text of ['Avery','example.com','Example Company','fictional-master.txt','importedText'])assert.ok(!stored.includes(text),text);
  await ui.get('open-master').dispatch('click');assert.equal(review.innerHTML,'');
});
test('Master deletion failure keeps the clear control available and a retry removes the saved data',async()=>{
  const values=new Map([[key,JSON.stringify(own)]]);let fail=true;
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(fail&&k===key)throw new Error('Storage denied');values.set(k,v);},removeItem:k=>{if(fail&&k===key)throw new Error('Removal denied');values.delete(k);}};
  const ui=await setup({},false,{fresh:true,storage});await ui.get('open-master').dispatch('click');await ui.get('restore-master').dispatch('click');
  assert.equal(ui.get('master-review').innerHTML,'');assert.equal(ui.get('restore-master').disabled,false);assert.match(ui.get('master-import-status').textContent,/could not be confirmed/);
  fail=false;await ui.get('restore-master').dispatch('click');assert.equal(values.has(key),false);assert.equal(ui.get('restore-master').disabled,true);
});
test('Master clearing in another tab invalidates the local source and all displayed content',async()=>{
  const ui=await setup({[key]:JSON.stringify(own)},false,{fresh:true});await ui.get('open-master').dispatch('click');
  await ui.page.dispatch('storage',{key,newValue:JSON.stringify(createBlankMaster()),storageArea:globalThis.localStorage});
  assert.equal(ui.get('master-review').innerHTML,'');assert.equal(ui.get('master-import-text').value,'');assert.equal(ui.get('master-empty').hidden,false);assert.equal(ui.get('tailor-button').disabled,true);
  await ui.get('open-master').dispatch('click');assert.equal(ui.get('master-review').hidden,true);
});

test('Every detected role receives a separate expanded Experience section, including roles at the same company',async()=>{
  const text='Avery Taylor\nEXPERIENCE\nSenior Analyst | Example Company | 2023 to Present\n• Led reporting reviews.\n• Final senior responsibility.\nAnalyst | Example Company | 2020 to 2023\n• Analyzed reports.\n• Final analyst responsibility.\nCoordinator | Earlier Company | 2018 to 2020\n• Coordinated meetings.';
  const ui=await setup({},false,{fresh:true});await ui.get('open-master').dispatch('click');ui.get('master-upload').files=[file(text,'fictional-roles.txt')];await ui.get('master-upload').dispatch('change');
  const roles=ui.get('master-review').querySelectorAll('.master-role');assert.equal(roles.length,3);
  for(const [i,title] of ['Senior Analyst','Analyst','Coordinator'].entries()){
    assert.equal(ui.get('master-role-heading-'+i).textContent,title);assert.equal(roles[i].getAttribute('aria-labelledby'),'master-role-heading-'+i);
    assert.equal(roles[i].querySelectorAll('details').length,0);
  }
  assert.ok(roles[0].textContent.includes('Final senior responsibility.'));assert.ok(!roles[1].textContent.includes('Final senior responsibility.'));
  assert.ok(roles[1].textContent.includes('Final analyst responsibility.'));assert.ok(!roles[2].textContent.includes('Final analyst responsibility.'));
  await ui.get('restore-master').dispatch('click');assert.equal(ui.get('master-review').querySelectorAll('.master-role').length,0);assert.equal(ui.values.has(key),false);assert.equal(ui.values.get('lw-resume-studio-master-cleared-v1'),'true');
});

test('Combined two-line employment headings retain each job and its final accomplishment',()=>{
  const draft=parseResumeText('Avery Taylor\nEXPERIENCE\nSenior Analyst | Example Company\n2023 to Present\n• Led reporting reviews.\nFinal responsibility\nExample Services Inc. | 2020 – 2023\nBusiness Analyst\n• Analyzed reports.\nLast task\nCoordinator at Earlier Company\n2018 to 2020\n• Coordinated meetings.');
  assert.deepEqual(draft.roles.map(r=>[r.title,r.employer,r.dates]),[['Senior Analyst','Example Company','2023 to Present'],['Business Analyst','Example Services Inc.','2020 – 2023'],['Coordinator','Earlier Company','2018 to 2020']]);
  assert.equal(draft.roles[0].bullets.at(-1),'Final responsibility');assert.equal(draft.roles[1].bullets.at(-1),'Last task');
});
test('Every uploaded job survives both tailoring lengths and Word PDF and text exports regardless of relevance',async()=>{
  const source={...own,roles:Array.from({length:7},(_,i)=>({title:['Analyst','Coordinator','Assistant'][i%3],employer:'Example Employer '+i,dates:`${2010+i} to ${2011+i}`,bullets:i===6?[]:['Reviewed reporting records.','Final responsibility '+i+'.']}))};
  const {auditEmploymentHistory}=await import('../dist/engine.js');
  const fonts=await Promise.all(['NimbusSans-Regular','NimbusSans-Bold'].map(n=>fs.readFile(new URL('../dist/vendor/'+n+'.cff',import.meta.url))));
  const pdf=await import('../dist/vendor/pdfjs/pdf.mjs');
  for(const length of ['balanced','detailed']){
    const result=tailorResume(source,'We need an analyst with SQL, reporting and requirements analysis skills to document business processes and support stakeholders.',{length});
    assert.deepEqual(result.employmentAudit,{expected:7,retained:7,complete:true});
    for(const [ext,blob] of [['txt',new Blob([resumeText(result.resume)])],['docx',await createDocx(result.resume)],['pdf',new Blob([await createPdf(result.resume,globalThis.PDFLib,fonts)])]]){
      const text=await extractResumeText(Object.assign(blob,{name:'fictional-all-jobs.'+ext}),{loadZip:async()=>globalThis.JSZip,loadPDF:async()=>pdf});
      for(const role of source.roles){assert.ok(text.includes(role.employer),ext+' '+role.employer);assert.ok(text.includes(role.dates),ext+' '+role.dates);}
    }
    const broken=structuredClone(result.resume);broken.roles.pop();assert.equal(auditEmploymentHistory(broken,source).complete,false);
  }
});

const employmentPages=[
  [
    ['Meridian Example Group'],
    ['Senior Systems Analyst, Enterprise Services','2021 to 2025'],
    ['• Produced weekly reports for operations teams to'],
    ['identify recurring support issues.'],
    ['Billing Analyst, Client Services','2018 to 2021'],
    ['• Maintained invoices and documented findings and'],
    ['coordinated corrections.'],
    ['Harborview Credit'],
    ['Loan Operations Analyst','2016 to 2018'],
    ['• Reconciled loan reports.'],
    ['Summit Example Finance'],
    ['Servicing Specialist','2014 to 2016'],
    ['• Reviewed service requests.'],
  ],
  [
    ['Harborview Credit'],
    ['Mortgage Loan Closer','2014'],
    ['• Validated closing records.'],
    ['Harborview Credit'],
    ['Foreclosure Review Analyst','2012 to 2014'],
    ['• Reviewed cases involving cross-'],
    ['department approvals.'],
    ['Harborview Credit'],
    ['Quality Assurance','2010 to 2012'],
    ['• Checked that documentation was complete.'],
  ],
];
const expectedJobs=[
  ['Senior Systems Analyst, Enterprise Services','Meridian Example Group','2021 to 2025'],
  ['Billing Analyst, Client Services','Meridian Example Group','2018 to 2021'],
  ['Loan Operations Analyst','Harborview Credit','2016 to 2018'],
  ['Servicing Specialist','Summit Example Finance','2014 to 2016'],
  ['Mortgage Loan Closer','Harborview Credit','2014'],
  ['Foreclosure Review Analyst','Harborview Credit','2012 to 2014'],
  ['Quality Assurance','Harborview Credit','2010 to 2012'],
];
const applicantRows=[['Avery Taylor'],['avery@example.com'],['PROFESSIONAL EXPERIENCE']];
const jobFacts=roles=>roles.map(({title,employer,dates})=>[title,employer,dates]);
const groupedText=[...applicantRows,...employmentPages.flat()].map(row=>row.join(' ')).join('\n');

test('PDF extraction retains separate jobs when dates align to the right and a company heading covers multiple roles',async()=>{
  const {PDFDocument,StandardFonts}=globalThis.PDFLib;
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
  for(const rows of [[...applicantRows,...employmentPages[0]],employmentPages[1]]){
    const page=pdf.addPage([612,792]);
    for(const [line,[label,dates]] of rows.entries()){
      const y=742-line*18;
      page.drawText(label,{x:52,y,font,size:10});
      if(dates)page.drawText(dates,{x:495,y,font,size:10});
    }
  }
  const vendor=await import('../dist/vendor/pdfjs/pdf.mjs');
  const text=await extractResumeText(file(await pdf.save(),'fictional-right-aligned-dates.pdf'),{loadPDF:async()=>vendor});
  const master=parseResumeText(text);
  assert.deepEqual(jobFacts(master.roles),expectedJobs);
  assert.deepEqual(master.roles[0].bullets,['Produced weekly reports for operations teams to identify recurring support issues.']);
  assert.deepEqual(master.roles[1].bullets,['Maintained invoices and documented findings and coordinated corrections.']);
  assert.deepEqual(master.roles[5].bullets,['Reviewed cases involving cross-department approvals.']);
  const posting='The systems analyst supports loan operations, quality assurance, reporting, and technical documentation. Review business requirements and support process improvements.';
  for(const length of ['balanced','detailed']){
    const tailored=tailorResume(master,posting,{length});
    assert.deepEqual(jobFacts(tailored.resume.roles),expectedJobs);
    assert.deepEqual(tailored.employmentAudit,{expected:7,retained:7,complete:true});
  }
});

test('Opening a browser with an older imported master restores all jobs without changing saved drafts',async()=>{
  const oldRole={title:'Senior Systems Analyst, Enterprise Services 2021 to 2025',employer:'Meridian Example Group',dates:'',bullets:['Old imported text.']};
  const old={...own,source:'Uploaded master resume',importedText:groupedText,
    importedFileName:'fictional-resume.pdf',uploadedFileNames:['fictional-resume.pdf'],roles:[oldRole]};
  const historyKey='lw-resume-studio-history-v1';
  const history=JSON.stringify([{id:'example',master:old,resume:old,keywords:[]}]);
  const ui=await setup({[key]:JSON.stringify(old),[historyKey]:history},false,{fresh:true});
  await ui.get('open-master').dispatch('click');
  assert.equal(ui.get('master-review').querySelectorAll('.master-role').length,7);
  const master=JSON.parse(ui.values.get(key));
  assert.deepEqual(jobFacts(master.roles),expectedJobs);
  assert.deepEqual(master.uploadedFileNames,old.uploadedFileNames);
  assert.equal(ui.values.get(historyKey),history);
  ui.get('job-description').value='The systems analyst supports reporting and loan operations. Review requirements and document business processes for stakeholders.';
  await ui.get('tailor-form').dispatch('submit');
  assert.match(ui.get('preview-notice').textContent,/7 of 7 source jobs retained/);
});
