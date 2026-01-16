import { readFile, writeFile } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { consola } from 'consola';

import type { ExtractionResult, ExtractionMetadata, PageMetadata, ExtractorOptions } from './types.js';
import { createOutputStructure, createPageDirectory } from './utils/fs.js';
import { getSvgFilename, getTableFilename, getImageFilename } from './utils/naming.js';
import { extractSvgFromPage, hasVectorContent } from './extractors/svg.js';
import { extractTablesFromPage, tableToCSV, hasTableContent } from './extractors/table.js';
import { extractImagesFromPage, imageToPngBuffer, hasImages } from './extractors/image.js';

// Concurrency limit for parallel page processing
const CONCURRENCY_LIMIT = 8;

/**
 * Process a single page and return extracted elements
 */
async function processPage(
  pdf: PDFDocumentProxy,
  pageNum: number,
  outputPath: string,
  options: ExtractorOptions
): Promise<{ metadata: PageMetadata; elements: ExtractionResult['elements'] }> {
  const page = await pdf.getPage(pageNum);
  const viewport = page.getViewport({ scale: 1.0 });
  
  const pageMetadata: PageMetadata = {
    pageNumber: pageNum,
    width: viewport.width,
    height: viewport.height,
    svgCount: 0,
    tableCount: 0,
  };
  
  const elements: ExtractionResult['elements'] = [];
  const pageDir = await createPageDirectory(outputPath, pageNum);
  
  // Extract SVG/vector graphics
  if (options.extractSvg) {
    const operatorList = await page.getOperatorList();
    
    if (hasVectorContent(operatorList)) {
      const svgContent = await extractSvgFromPage(page);
      
      // Write SVG files in parallel
      await Promise.all(svgContent.map(async (svg, i) => {
        const filename = getSvgFilename(i + 1);
        const filepath = join(pageDir, filename);
        await writeFile(filepath, svg, 'utf-8');
        
        elements.push({
          type: 'svg',
          pageNumber: pageNum,
          index: i + 1,
          filename,
        });
        
        pageMetadata.svgCount++;
      }));
    }
    
    // Extract embedded images (raster drawings)
    if (hasImages(operatorList)) {
      const images = await extractImagesFromPage(page, operatorList);
      
      await Promise.all(images.map(async (img, i) => {
        const filename = getImageFilename(i + 1);
        const filepath = join(pageDir, filename);
        const pngBuffer = imageToPngBuffer(img);
        await writeFile(filepath, pngBuffer);
        
        elements.push({
          type: 'image',
          pageNumber: pageNum,
          index: i + 1,
          filename,
        });
      }));
    }
  }
  
  // Extract tables
  if (options.extractTables) {
    const textContent = await page.getTextContent();
    
    const textItems = textContent.items.filter(
      (item): item is { str: string; transform: number[]; width: number; height: number; dir: string; fontName: string; hasEOL: boolean } =>
        'str' in item && 'transform' in item
    );
    
    const filteredContent = { items: textItems };
    
    if (hasTableContent(filteredContent)) {
      const tables = await extractTablesFromPage(filteredContent);
      
      await Promise.all(tables.map(async (table, i) => {
        const filename = getTableFilename(i + 1);
        const filepath = join(pageDir, filename);
        const csvContent = tableToCSV(table);
        await writeFile(filepath, csvContent, 'utf-8');
        
        elements.push({
          type: 'table',
          pageNumber: pageNum,
          index: i + 1,
          filename,
        });
        
        pageMetadata.tableCount++;
      }));
    }
  }
  
  return { metadata: pageMetadata, elements };
}

/**
 * Process pages in parallel with concurrency limit
 */
async function processPagesBatched<T>(
  items: number[],
  processor: (pageNum: number) => Promise<T>,
  concurrency: number,
  onProgress: (completed: number, total: number) => void
): Promise<T[]> {
  const results: T[] = [];
  let completed = 0;
  
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    const batchResults = await Promise.all(batch.map(processor));
    results.push(...batchResults);
    completed += batch.length;
    onProgress(completed, items.length);
  }
  
  return results;
}

/**
 * Main PDF extractor - orchestrates extraction of all elements from a PDF
 */
export async function extractPDF(
  pdfPath: string,
  outputBase: string,
  options: ExtractorOptions = { extractSvg: true, extractTables: true, verbose: false }
): Promise<ExtractionResult> {
  const startTime = Date.now();
  const pdfName = basename(pdfPath, extname(pdfPath));
  
  consola.start(`Processing: ${pdfName}`);
  
  // Load PDF document
  const pdfBuffer = await readFile(pdfPath);
  const pdfData = new Uint8Array(pdfBuffer);
  
  const pdf = await pdfjsLib.getDocument({
    data: pdfData,
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    useWorkerFetch: false,
  }).promise;
  
  const outputPath = await createOutputStructure(pdfPath, outputBase);
  
  consola.info(`Pages: ${pdf.numPages} | Output: ${outputPath}`);
  
  const metadata: ExtractionMetadata = {
    extractedAt: new Date().toISOString(),
    sourceFile: basename(pdfPath),
    totalPages: pdf.numPages,
    pages: [],
  };
  
  const result: ExtractionResult = {
    pdfName,
    totalPages: pdf.numPages,
    elements: [],
    outputPath,
    metadata,
  };
  
  // Process pages in parallel with progress tracking
  const pageNumbers = Array.from({ length: pdf.numPages }, (_, i) => i + 1);
  
  const pageResults = await processPagesBatched(
    pageNumbers,
    (pageNum) => processPage(pdf, pageNum, outputPath, options),
    CONCURRENCY_LIMIT,
    (completed, total) => {
      const percent = Math.round((completed / total) * 100);
      const bar = '█'.repeat(Math.floor(percent / 5)) + '░'.repeat(20 - Math.floor(percent / 5));
      process.stdout.write(`\r  ${bar} ${percent}% (${completed}/${total} pages)`);
    }
  );
  
  // Clear progress line
  process.stdout.write('\r' + ' '.repeat(60) + '\r');
  
  // Aggregate results
  for (const { metadata: pageMeta, elements } of pageResults) {
    metadata.pages.push(pageMeta);
    result.elements.push(...elements);
  }
  
  // Sort pages by page number
  metadata.pages.sort((a, b) => a.pageNumber - b.pageNumber);
  
  // Write metadata file
  const metadataPath = join(outputPath, 'metadata.json');
  await writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');
  
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  const svgCount = result.elements.filter(e => e.type === 'svg').length;
  const tableCount = result.elements.filter(e => e.type === 'table').length;
  const imageCount = result.elements.filter(e => e.type === 'image').length;
  
  consola.success(`Done in ${elapsed}s → ${svgCount} SVGs, ${imageCount} images, ${tableCount} tables`);
  
  return result;
}

/**
 * Extracts from all PDFs in a directory
 */
export async function extractAllPDFs(
  inputDir: string,
  outputDir: string,
  options: ExtractorOptions
): Promise<ExtractionResult[]> {
  const { getPdfFiles } = await import('./utils/fs.js');
  const pdfFiles = await getPdfFiles(inputDir);
  
  if (pdfFiles.length === 0) {
    consola.warn('No PDF files found in input directory.');
    return [];
  }
  
  consola.info(`Found ${pdfFiles.length} PDF file(s) to process`);
  consola.box(`PDF Elements Extractor\n${CONCURRENCY_LIMIT} parallel workers`);
  
  const results: ExtractionResult[] = [];
  
  for (const pdfPath of pdfFiles) {
    try {
      const result = await extractPDF(pdfPath, outputDir, options);
      results.push(result);
    } catch (error) {
      consola.error(`Failed: ${basename(pdfPath)}`, error);
    }
  }
  
  return results;
}
