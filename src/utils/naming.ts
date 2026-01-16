import { padNumber } from './fs.js';

/**
 * Naming convention utilities for extracted elements
 * 
 * Convention: {type}-{3-digit-index}.{ext}
 * Examples:
 *   - svg-001.svg
 *   - svg-002.svg
 *   - table-001.csv
 */

export interface NamingConfig {
  svgPrefix: string;
  tablePrefix: string;
  imagePrefix: string;
  pagePrefix: string;
}

const DEFAULT_CONFIG: NamingConfig = {
  svgPrefix: 'svg',
  tablePrefix: 'table',
  imagePrefix: 'image',
  pagePrefix: 'page',
};

/**
 * Generates page folder name
 */
export function getPageFolderName(pageNumber: number): string {
  return `${DEFAULT_CONFIG.pagePrefix}-${padNumber(pageNumber)}`;
}

/**
 * Generates SVG filename
 */
export function getSvgFilename(index: number): string {
  return `${DEFAULT_CONFIG.svgPrefix}-${padNumber(index)}.svg`;
}

/**
 * Generates table/CSV filename
 */
export function getTableFilename(index: number): string {
  return `${DEFAULT_CONFIG.tablePrefix}-${padNumber(index)}.csv`;
}

/**
 * Generates image filename
 */
export function getImageFilename(index: number, ext: string = 'png'): string {
  return `${DEFAULT_CONFIG.imagePrefix}-${padNumber(index)}.${ext}`;
}

/**
 * Parses a filename to extract type and index
 */
export function parseFilename(filename: string): { type: string; index: number } | null {
  const match = filename.match(/^(svg|table|image)-(\d+)\./);
  if (!match) return null;
  return {
    type: match[1],
    index: parseInt(match[2], 10),
  };
}
