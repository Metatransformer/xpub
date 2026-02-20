#!/usr/bin/env node

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { convertMarkdown } from './converter';

const program = new Command();

program
  .name('xpub')
  .description('Convert Markdown to X Articles-ready output')
  .version('1.0.0')
  .argument('<file>', 'Markdown file to convert')
  .option('--clipboard', 'Copy rich text to clipboard')
  .option('--html', 'Output raw HTML to stdout')
  .option('--images-dir <dir>', 'Save table images to specific directory')
  .option('--cover <image>', 'Cover image path')
  .action(async (file: string, opts: any) => {
    try {
      const mdPath = path.resolve(file);
      if (!fs.existsSync(mdPath)) {
        console.error(`File not found: ${mdPath}`);
        process.exit(1);
      }

      const markdown = fs.readFileSync(mdPath, 'utf-8');
      const imagesDir = opts.imagesDir
        ? path.resolve(opts.imagesDir)
        : path.join(os.tmpdir(), `xpub-${Date.now()}`);

      fs.mkdirSync(imagesDir, { recursive: true });

      console.log('Converting markdown...');
      const { html, title } = await convertMarkdown(markdown, imagesDir, opts.cover);

      if (opts.html) {
        process.stdout.write(html);
        return;
      }

      if (opts.clipboard) {
        // Use osascript for rich text clipboard on macOS
        const fullHtml = wrapHtml(html, title);
        const tmpFile = path.join(os.tmpdir(), `xpub-clip-${Date.now()}.html`);
        fs.writeFileSync(tmpFile, fullHtml);
        const { execSync } = require('child_process');
        // Convert HTML to RTF via textutil, then copy RTF to clipboard
        const rtfFile = tmpFile.replace('.html', '.rtf');
        execSync(`textutil -convert rtf -output "${rtfFile}" "${tmpFile}"`);
        execSync(`osascript -e 'set the clipboard to (read (POSIX file "${rtfFile}") as «class RTF »)'`);
        fs.unlinkSync(tmpFile);
        fs.unlinkSync(rtfFile);
        console.log('✅ Rich text copied to clipboard!');
        return;
      }

      // Default: open preview in browser
      const previewHtml = generatePreview(html, title, imagesDir);
      const previewPath = path.join(os.tmpdir(), `xpub-preview-${Date.now()}.html`);
      fs.writeFileSync(previewPath, previewHtml);
      console.log(`📄 Table images saved to: ${imagesDir}`);
      console.log(`🌐 Opening preview...`);
      const open = (await import('open')).default;
      await open(previewPath);
    } catch (err: any) {
      console.error('Error:', err.message);
      process.exit(1);
    }
  });

program.parse();

function wrapHtml(html: string, title: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:Georgia,serif;max-width:680px;margin:40px auto;padding:0 20px;line-height:1.7;color:#0f1419;}
h1,h2,h3{font-family:-apple-system,BlinkMacSystemFont,sans-serif;}
img{max-width:100%;height:auto;}
pre{background:#f5f5f5;padding:16px;border-radius:8px;overflow-x:auto;}
code{font-family:'SF Mono',Menlo,monospace;font-size:0.9em;}
blockquote{border-left:3px solid #ccc;margin-left:0;padding-left:16px;color:#536471;}
hr{border:none;border-top:1px solid #e0e0e0;margin:2em 0;}
a{color:#1d9bf0;}
</style></head><body>${html}</body></html>`;
}

function generatePreview(html: string, title: string, imagesDir: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>xpub: ${title}</title>
<style>
*{box-sizing:border-box;}
body{font-family:Georgia,'Times New Roman',serif;max-width:700px;margin:0 auto;padding:40px 20px 80px;
  line-height:1.8;color:#e7e9ea;background:#000;}
h1{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:2em;font-weight:800;margin-top:0;}
h2{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:1.5em;font-weight:700;margin-top:2em;border-bottom:1px solid #333;padding-bottom:8px;}
h3{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:1.2em;font-weight:600;margin-top:1.5em;}
img{max-width:100%;height:auto;border-radius:8px;margin:1em 0;}
pre{background:#161b22;padding:16px;border-radius:8px;overflow-x:auto;border:1px solid #30363d;}
code{font-family:'SF Mono',Menlo,'Courier New',monospace;font-size:0.88em;}
p code{background:#161b22;padding:2px 6px;border-radius:4px;}
blockquote{border-left:3px solid #1d9bf0;margin-left:0;padding-left:16px;color:#8b98a5;}
hr{border:none;border-top:1px solid #333;margin:2em 0;}
a{color:#1d9bf0;text-decoration:none;}
a:hover{text-decoration:underline;}
strong{color:#fff;}
ul,ol{padding-left:24px;}
li{margin-bottom:4px;}
.copy-btn{position:fixed;bottom:20px;right:20px;background:#1d9bf0;color:#fff;border:none;
  padding:12px 24px;border-radius:24px;font-size:16px;font-weight:600;cursor:pointer;
  box-shadow:0 4px 12px rgba(29,155,240,0.4);z-index:1000;}
.copy-btn:hover{background:#1a8cd8;}
.copy-btn.copied{background:#00ba7c;}
#article{padding:0;}
</style></head><body>
<div id="article">${html}</div>
<button class="copy-btn" onclick="copyArticle()">📋 Copy Article</button>
<script>
async function copyArticle(){
  const el=document.getElementById('article');
  const range=document.createRange();
  range.selectNodeContents(el);
  const sel=window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  try{
    // Use clipboard API with HTML
    const html=el.innerHTML;
    const text=el.innerText;
    const blob=new Blob([html],{type:'text/html'});
    const textBlob=new Blob([text],{type:'text/plain'});
    await navigator.clipboard.write([new ClipboardItem({'text/html':blob,'text/plain':textBlob})]);
    const btn=document.querySelector('.copy-btn');
    btn.textContent='✅ Copied!';
    btn.classList.add('copied');
    setTimeout(()=>{btn.textContent='📋 Copy Article';btn.classList.remove('copied');},2000);
  }catch(e){document.execCommand('copy');}
}
</script></body></html>`;
}
