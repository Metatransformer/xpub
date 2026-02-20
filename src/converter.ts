import { marked, Renderer, Tokens } from 'marked';
import hljs from 'highlight.js';
import * as path from 'path';
import * as fs from 'fs';

interface ConvertResult {
  html: string;
  title: string;
}

export async function convertMarkdown(
  markdown: string,
  imagesDir: string,
  coverImage?: string
): Promise<ConvertResult> {
  // Extract title from first # heading
  const titleMatch = markdown.match(/^#\s+(.+)$/m);
  const title = titleMatch ? titleMatch[1] : 'Untitled';

  // Collect tables for screenshot
  const tables: { index: number; html: string; id: string }[] = [];
  let tableCount = 0;

  const renderer = new Renderer();

  renderer.table = function (token: Tokens.Table): string {
    const id = `table-${tableCount++}`;
    // Build HTML from token
    let tableHtml = '<table>';
    // Header
    tableHtml += '<thead><tr>';
    for (const cell of token.header) {
      const align = cell.align ? ` style="text-align:${cell.align}"` : '';
      tableHtml += `<th${align}>${this.parser.parseInline(cell.tokens)}</th>`;
    }
    tableHtml += '</tr></thead>';
    // Body
    tableHtml += '<tbody>';
    for (const row of token.rows) {
      tableHtml += '<tr>';
      for (const cell of row) {
        const align = cell.align ? ` style="text-align:${cell.align}"` : '';
        tableHtml += `<td${align}>${this.parser.parseInline(cell.tokens)}</td>`;
      }
      tableHtml += '</tr>';
    }
    tableHtml += '</tbody></table>';

    tables.push({ index: tables.length, html: tableHtml, id });
    return `<!--TABLE:${id}-->`;
  };

  renderer.code = function (token: Tokens.Code): string {
    const lang = token.lang || '';
    let highlighted: string;
    if (lang && hljs.getLanguage(lang)) {
      highlighted = hljs.highlight(token.text, { language: lang }).value;
    } else {
      highlighted = hljs.highlightAuto(token.text).value;
    }
    return `<pre><code class="hljs${lang ? ` language-${lang}` : ''}">${highlighted}</code></pre>`;
  };

  marked.setOptions({ async: false });
  let html = marked.parse(markdown, { renderer }) as string;

  // Render tables as images
  if (tables.length > 0) {
    const puppeteer = await import('puppeteer');
    const browser = await puppeteer.default.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    for (const table of tables) {
      const imgPath = path.join(imagesDir, `${table.id}.png`);
      const page = await browser.newPage();
      await page.setViewport({ width: 1200, height: 800 });

      const tablePageHtml = `<!DOCTYPE html><html><head><style>
body{margin:0;padding:24px;background:#1a1a2e;display:inline-block;}
table{border-collapse:collapse;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:15px;color:#e0e0e0;}
th{background:#16213e;color:#e94560;font-weight:600;padding:12px 20px;text-align:left;border-bottom:2px solid #0f3460;}
td{padding:10px 20px;border-bottom:1px solid #233554;}
tr:nth-child(even) td{background:rgba(255,255,255,0.03);}
tr:hover td{background:rgba(233,69,96,0.08);}
td:nth-child(n){font-variant-numeric:tabular-nums;}
</style></head><body>${table.html}</body></html>`;

      await page.setContent(tablePageHtml, { waitUntil: 'networkidle0' });
      const body = await page.$('body');
      if (body) {
        await body.screenshot({ path: imgPath, type: 'png' });
      }
      await page.close();
      console.log(`  📊 Table image: ${imgPath}`);

      // Replace placeholder with img tag (use file:// for local preview)
      html = html.replace(
        `<!--TABLE:${table.id}-->`,
        `<img src="file://${imgPath}" alt="Table" style="max-width:100%;border-radius:8px;margin:1em 0;" />`
      );
    }

    await browser.close();
  }

  // Add cover image if provided
  if (coverImage) {
    const coverPath = path.resolve(coverImage);
    html = `<img src="file://${coverPath}" alt="Cover" style="width:100%;border-radius:8px;margin-bottom:2em;" />\n` + html;
  }

  return { html, title };
}
