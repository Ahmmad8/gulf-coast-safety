// Print the checklist drafts to PDF. Dev tool, not part of the website.
// Run after python3 tools/build_checklists.py:  node tools/checklists_pdf.js
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const src = path.join(root, '_checklist-drafts', 'html');
const out = path.join(root, '_checklist-drafts', 'pdf');
(async () => {
  fs.mkdirSync(out, {recursive: true});
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const f of fs.readdirSync(src).filter(x => x.endsWith('.html')).sort()) {
    await p.goto('file://' + path.join(src, f), {waitUntil: 'networkidle'});
    await p.evaluate(() => document.fonts.ready);
    const es = f.endsWith('-es.html');
    await p.pdf({
      path: path.join(out, f.replace('.html', '.pdf')), format: 'Letter', printBackground: true,
      margin: {top: '0.45in', bottom: '0.6in', left: '0.45in', right: '0.45in'},
      displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: `<div style="width:100%;font:600 8px Arial,sans-serif;color:#5b6470;padding:0 0.45in;display:flex;justify-content:space-between;letter-spacing:.6px"><span>${es ? 'BORRADOR: PENDIENTE DE REVISIÓN DE SEGURIDAD DEL DUEÑO' : 'DRAFT: PENDING OWNER SAFETY REVIEW'}</span><span>${es ? 'Página' : 'Page'} <span class="pageNumber"></span> ${es ? 'de' : 'of'} <span class="totalPages"></span></span></div>`
    });
    console.log('pdf', f);
  }
  await b.close();
})();
