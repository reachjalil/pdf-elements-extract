#!/usr/bin/env bun
/**
 * PDF Page Screenshot Tool
 * 
 * Renders PDF pages as PNG images for visual comparison with extracted SVGs
 * 
 * Usage:
 *   bun run src/screenshot.ts <pdf-file> [page-numbers...]
 *   bun run src/screenshot.ts input/file.pdf 1 2 5    # Specific pages
 *   bun run src/screenshot.ts input/file.pdf          # All pages
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas, Image } from 'canvas';
import { consola } from 'consola';

// Custom canvas factory for Node.js
class NodeCanvasFactory {
  create(width: number, height: number) {
    const canvas = createCanvas(width, height);
    return {
      canvas,
      context: canvas.getContext('2d'),
    };
  }
  
  reset(canvasAndContext: any, width: number, height: number) {
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }
  
  destroy(canvasAndContext: any) {
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  }
}

async function renderPageToImage(
  pdf: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>,
  pageNum: number,
  scale: number = 2.0
): Promise<Buffer> {
  const page = await pdf.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  
  // Create canvas using factory
  const canvasFactory = new NodeCanvasFactory();
  const { canvas, context } = canvasFactory.create(viewport.width, viewport.height);
  
  // Fill white background
  context.fillStyle = 'white';
  context.fillRect(0, 0, viewport.width, viewport.height);
  
  // Render PDF page - skip images that cause issues
  try {
    await page.render({
      canvasContext: context as any,
      viewport,
      canvasFactory: canvasFactory as any,
    }).promise;
  } catch (err: any) {
    // If image rendering fails, just render what we can
    consola.warn(`Page ${pageNum}: Some images couldn't be rendered`);
  }
  
  return canvas.toBuffer('image/png');
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    consola.info('Usage: bun run src/screenshot.ts <pdf-file> [page-numbers...]');
    consola.info('Example: bun run src/screenshot.ts input/file.pdf 1 2 5');
    process.exit(1);
  }
  
  const pdfPath = args[0];
  const requestedPages = args.slice(1).map(n => parseInt(n, 10)).filter(n => !isNaN(n));
  
  consola.start(`Loading: ${basename(pdfPath)}`);
  
  // Load PDF
  const pdfBuffer = await readFile(pdfPath);
  const pdfData = new Uint8Array(pdfBuffer);
  
  const pdf = await pdfjsLib.getDocument({
    data: pdfData,
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    useWorkerFetch: false,
  }).promise;
  
  consola.info(`Total pages: ${pdf.numPages}`);
  
  // Determine which pages to render
  const pagesToRender = requestedPages.length > 0 
    ? requestedPages.filter(p => p >= 1 && p <= pdf.numPages)
    : Array.from({ length: Math.min(pdf.numPages, 5) }, (_, i) => i + 1);
  
  // Create output directory
  const pdfName = basename(pdfPath, extname(pdfPath));
  const outputDir = join('output', pdfName, '_screenshots');
  await mkdir(outputDir, { recursive: true });
  
  consola.info(`Rendering ${pagesToRender.length} page(s) to: ${outputDir}`);
  
  // Render pages
  for (const pageNum of pagesToRender) {
    try {
      const startTime = Date.now();
      const imageBuffer = await renderPageToImage(pdf, pageNum);
      const filename = `page-${String(pageNum).padStart(3, '0')}.png`;
      await writeFile(join(outputDir, filename), imageBuffer);
      const elapsed = Date.now() - startTime;
      consola.success(`Page ${pageNum}: ${filename} (${elapsed}ms)`);
    } catch (err: any) {
      consola.error(`Page ${pageNum} failed: ${err.message}`);
    }
  }
  
  consola.box(`Screenshots saved to:\n${outputDir}`);
}

main().catch(err => {
  consola.error('Failed:', err);
  process.exit(1);
});
