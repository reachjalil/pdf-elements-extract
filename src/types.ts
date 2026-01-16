/**
 * Type definitions for PDF Elements Extractor
 */

export interface ExtractedElement {
  type: 'svg' | 'table' | 'image' | 'text';
  pageNumber: number;
  index: number;
  filename: string;
  content?: string;
}

export interface ExtractionResult {
  pdfName: string;
  totalPages: number;
  elements: ExtractedElement[];
  outputPath: string;
  metadata: ExtractionMetadata;
}

export interface ExtractionMetadata {
  extractedAt: string;
  sourceFile: string;
  totalPages: number;
  pages: PageMetadata[];
}

export interface PageMetadata {
  pageNumber: number;
  width: number;
  height: number;
  svgCount: number;
  tableCount: number;
}

export interface SVGPathData {
  d: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  transform?: string;
}

export interface TableData {
  rows: string[][];
  headers?: string[];
}

export interface ExtractorOptions {
  extractSvg: boolean;
  extractTables: boolean;
  verbose: boolean;
}
