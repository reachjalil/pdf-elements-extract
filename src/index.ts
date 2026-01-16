#!/usr/bin/env bun
/**
 * PDF Elements Extractor CLI
 * 
 * Usage:
 *   bun run src/index.ts                    # Process all PDFs in input/
 *   bun run src/index.ts <file.pdf>         # Process specific PDF from input/
 *   bun run src/index.ts --help             # Show help
 */

import { program } from 'commander';
import { consola } from 'consola';
import { join, resolve, basename } from 'node:path';
import { exists } from 'node:fs/promises';

import { extractPDF, extractAllPDFs } from './extractor.js';
import type { ExtractorOptions } from './types.js';

const INPUT_DIR = resolve(import.meta.dir, '../input');
const OUTPUT_DIR = resolve(import.meta.dir, '../output');

program
  .name('pdf-extract')
  .description('Extract SVG graphics and tables from PDF files')
  .version('1.0.0')
  .argument('[file]', 'Specific PDF file to process (from input/ folder)')
  .option('--all', 'Process all PDFs in input/ folder', true)
  .option('--no-svg', 'Skip SVG extraction')
  .option('--no-tables', 'Skip table extraction')
  .option('-v, --verbose', 'Verbose output', false)
  .option('-c, --concurrency <num>', 'Number of parallel workers', '8')
  .action(async (file, options) => {
    const extractorOptions: ExtractorOptions = {
      extractSvg: options.svg !== false,
      extractTables: options.tables !== false,
      verbose: options.verbose,
    };
    
    try {
      if (file) {
        // Process specific file
        const pdfPath = file.startsWith('/') ? file : join(INPUT_DIR, file);
        
        if (!await exists(pdfPath)) {
          consola.error(`File not found: ${pdfPath}`);
          consola.info(`Place PDF files in: ${INPUT_DIR}`);
          process.exit(1);
        }
        
        const result = await extractPDF(pdfPath, OUTPUT_DIR, extractorOptions);
        printSummary([result]);
      } else {
        // Process all PDFs
        const results = await extractAllPDFs(INPUT_DIR, OUTPUT_DIR, extractorOptions);
        
        if (results.length > 0) {
          printSummary(results);
        }
      }
    } catch (error) {
      consola.error('Extraction failed:', error);
      process.exit(1);
    }
  });

function printSummary(results: Awaited<ReturnType<typeof extractPDF>>[]) {
  let totalSvg = 0;
  let totalTables = 0;
  let totalImages = 0;
  
  for (const result of results) {
    totalSvg += result.elements.filter(e => e.type === 'svg').length;
    totalTables += result.elements.filter(e => e.type === 'table').length;
    totalImages += result.elements.filter(e => e.type === 'image').length;
  }
  
  console.log('');
  consola.success(`Total: ${totalSvg} SVGs, ${totalImages} images, ${totalTables} CSVs`);
}

program.parse();
