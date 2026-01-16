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
import chalk from 'chalk';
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
  .action(async (file, options) => {
    console.log(chalk.bold.blue('\n🔍 PDF Elements Extractor\n'));
    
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
          console.error(chalk.red(`❌ File not found: ${pdfPath}`));
          console.log(chalk.gray(`\nPlace PDF files in: ${INPUT_DIR}`));
          process.exit(1);
        }
        
        const result = await extractPDF(pdfPath, OUTPUT_DIR, extractorOptions);
        printSummary([result]);
      } else {
        // Process all PDFs
        console.log(chalk.gray(`Input folder: ${INPUT_DIR}`));
        console.log(chalk.gray(`Output folder: ${OUTPUT_DIR}\n`));
        
        const results = await extractAllPDFs(INPUT_DIR, OUTPUT_DIR, extractorOptions);
        
        if (results.length > 0) {
          printSummary(results);
        }
      }
    } catch (error) {
      console.error(chalk.red('\n❌ Error:'), error);
      process.exit(1);
    }
  });

function printSummary(results: Awaited<ReturnType<typeof extractPDF>>[]) {
  console.log(chalk.bold.green('\n✨ Extraction Complete!\n'));
  
  let totalSvg = 0;
  let totalTables = 0;
  
  for (const result of results) {
    const svgCount = result.elements.filter(e => e.type === 'svg').length;
    const tableCount = result.elements.filter(e => e.type === 'table').length;
    
    totalSvg += svgCount;
    totalTables += tableCount;
    
    console.log(chalk.cyan(`📄 ${result.pdfName}`));
    console.log(chalk.gray(`   Pages: ${result.totalPages} | SVGs: ${svgCount} | Tables: ${tableCount}`));
    console.log(chalk.gray(`   Output: ${result.outputPath}\n`));
  }
  
  console.log(chalk.bold('─'.repeat(40)));
  console.log(chalk.bold(`Total: ${totalSvg} SVG files, ${totalTables} CSV files`));
}

program.parse();
