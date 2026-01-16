import { readFile, writeFile } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';
// Use legacy build for Bun/Node compatibility
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import type { ExtractionResult, ExtractionMetadata, PageMetadata, ExtractorOptions } from './types.js';
import { createOutputStructure, createPageDirectory } from './utils/fs.js';
import { getSvgFilename, getTableFilename } from './utils/naming.js';
import { extractSvgFromPage, hasVectorContent } from './extractors/svg.js';
import { extractTablesFromPage, tableToCSV, hasTableContent } from './extractors/table.js';

/**
 * Main PDF extractor - orchestrates extraction of all elements from a PDF
 */
export async function extractPDF(
  pdfPath: string,
  outputBase: string,
  options: ExtractorOptions = { extractSvg: true, extractTables: true, verbose: false }
): Promise<ExtractionResult> {
  const log = options.verbose ? console.log.bind(console) : () => {};
  
  log(`\n📄 Processing: ${basename(pdfPath)}`);
  
  // Load PDF document - convert to Uint8Array for pdfjs-dist
  const pdfBuffer = await readFile(pdfPath);
  const pdfData = new Uint8Array(pdfBuffer);
  
  // Configure for Bun/Node: disable worker
  const pdf = await pdfjsLib.getDocument({
    data: pdfData,
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    useWorkerFetch: false,
  }).promise;
  
  const pdfName = basename(pdfPath, extname(pdfPath));
  const outputPath = await createOutputStructure(pdfPath, outputBase);
  
  log(`📁 Output folder: ${outputPath}`);
  log(`📑 Total pages: ${pdf.numPages}`);
  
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
  
  // Process each page
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    log(`\n  📃 Page ${pageNum}/${pdf.numPages}`);
    
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.0 });
    
    const pageMetadata: PageMetadata = {
      pageNumber: pageNum,
      width: viewport.width,
      height: viewport.height,
      svgCount: 0,
      tableCount: 0,
    };
    
    // Create page directory
    const pageDir = await createPageDirectory(outputPath, pageNum);
    
    // Extract SVG/vector graphics
    if (options.extractSvg) {
      const operatorList = await page.getOperatorList();
      
      if (hasVectorContent(operatorList)) {
        const svgContent = await extractSvgFromPage(operatorList, {
          width: viewport.width,
          height: viewport.height,
        });
        
        for (let i = 0; i < svgContent.length; i++) {
          const filename = getSvgFilename(i + 1);
          const filepath = join(pageDir, filename);
          await writeFile(filepath, svgContent[i], 'utf-8');
          
          result.elements.push({
            type: 'svg',
            pageNumber: pageNum,
            index: i + 1,
            filename,
          });
          
          pageMetadata.svgCount++;
          log(`    ✅ Extracted: ${filename}`);
        }
      }
    }
    
    // Extract tables
    if (options.extractTables) {
      const textContent = await page.getTextContent();
      
      // Filter to only TextItem (not TextMarkedContent)
      const textItems = textContent.items.filter(
        (item): item is { str: string; transform: number[]; width: number; height: number; dir: string; fontName: string; hasEOL: boolean } => 
          'str' in item && 'transform' in item
      );
      
      const filteredContent = { items: textItems };
      
      if (hasTableContent(filteredContent)) {
        const tables = await extractTablesFromPage(filteredContent);
        
        for (let i = 0; i < tables.length; i++) {
          const filename = getTableFilename(i + 1);
          const filepath = join(pageDir, filename);
          const csvContent = tableToCSV(tables[i]);
          await writeFile(filepath, csvContent, 'utf-8');
          
          result.elements.push({
            type: 'table',
            pageNumber: pageNum,
            index: i + 1,
            filename,
          });
          
          pageMetadata.tableCount++;
          log(`    ✅ Extracted: ${filename}`);
        }
      }
    }
    
    metadata.pages.push(pageMetadata);
  }
  
  // Write metadata file
  const metadataPath = join(outputPath, 'metadata.json');
  await writeFile(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');
  log(`\n📋 Wrote metadata: metadata.json`);
  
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
    console.log('No PDF files found in input directory.');
    return [];
  }
  
  console.log(`Found ${pdfFiles.length} PDF file(s) to process.`);
  
  const results: ExtractionResult[] = [];
  
  for (const pdfPath of pdfFiles) {
    try {
      const result = await extractPDF(pdfPath, outputDir, options);
      results.push(result);
    } catch (error) {
      console.error(`Error processing ${basename(pdfPath)}:`, error);
    }
  }
  
  return results;
}
