import { mkdir, exists } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';

/**
 * Pads a number with leading zeros
 */
export function padNumber(num: number, length: number = 3): string {
  return num.toString().padStart(length, '0');
}

/**
 * Creates the output directory structure for a PDF
 * Returns the base output path
 */
export async function createOutputStructure(
  pdfPath: string,
  outputBase: string
): Promise<string> {
  const pdfName = basename(pdfPath, extname(pdfPath));
  const outputPath = join(outputBase, pdfName);
  
  await mkdir(outputPath, { recursive: true });
  
  return outputPath;
}

/**
 * Creates a page directory within the output structure
 */
export async function createPageDirectory(
  outputPath: string,
  pageNumber: number
): Promise<string> {
  const pageDir = join(outputPath, `page-${padNumber(pageNumber)}`);
  await mkdir(pageDir, { recursive: true });
  return pageDir;
}

/**
 * Generates a filename following the naming convention
 * Format: {type}-{3-digit-index}.{ext}
 */
export function generateFilename(
  type: 'svg' | 'table' | 'image',
  index: number
): string {
  const ext = type === 'table' ? 'csv' : type;
  return `${type}-${padNumber(index)}.${ext}`;
}

/**
 * Gets all PDF files from a directory
 */
export async function getPdfFiles(directory: string): Promise<string[]> {
  const { readdir } = await import('node:fs/promises');
  const files = await readdir(directory);
  return files
    .filter(file => file.toLowerCase().endsWith('.pdf'))
    .map(file => join(directory, file));
}

/**
 * Checks if a path exists
 */
export async function pathExists(path: string): Promise<boolean> {
  return exists(path);
}
