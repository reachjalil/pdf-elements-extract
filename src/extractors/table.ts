import type { TableData } from '../types.js';

/**
 * Table Extractor - Detects and extracts tabular data from PDF pages
 * 
 * Uses text positioning heuristics to identify table structures:
 * - Detects aligned text items forming rows/columns
 * - Groups text by vertical position for rows
 * - Groups text by horizontal alignment for columns
 */

interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Extracts tables from a page's text content
 */
export async function extractTablesFromPage(
  textContent: { items: Array<{ str: string; transform: number[]; width: number; height: number }> }
): Promise<TableData[]> {
  const tables: TableData[] = [];
  
  // Convert text content items to our format
  const textItems: TextItem[] = textContent.items
    .filter(item => item.str.trim().length > 0)
    .map(item => ({
      str: item.str,
      x: item.transform[4],
      y: item.transform[5],
      width: item.width,
      height: item.height,
    }));
  
  if (textItems.length < 4) {
    return tables; // Not enough items for a table
  }
  
  // Group items by Y position (rows)
  const rowGroups = groupByPosition(textItems, 'y', 5);
  
  if (rowGroups.length < 2) {
    return tables; // Need at least 2 rows for a table
  }
  
  // Check if we have consistent column structure
  const columnCounts = rowGroups.map(row => row.length);
  const avgColumns = columnCounts.reduce((a, b) => a + b, 0) / columnCounts.length;
  
  // Filter rows that have similar column counts (within 20% of average)
  const tableRows = rowGroups.filter(row => 
    row.length >= avgColumns * 0.8 && row.length <= avgColumns * 1.2
  );
  
  if (tableRows.length < 2) {
    return tables;
  }
  
  // Sort rows by Y position (top to bottom, PDF coordinates are often inverted)
  tableRows.sort((a, b) => b[0].y - a[0].y);
  
  // Convert to table format
  const rows: string[][] = tableRows.map(row => {
    // Sort items in row by X position (left to right)
    row.sort((a, b) => a.x - b.x);
    return row.map(item => item.str.trim());
  });
  
  if (rows.length >= 2 && rows[0].length >= 2) {
    tables.push({
      rows: rows.slice(1), // Data rows
      headers: rows[0],     // First row as headers
    });
  }
  
  return tables;
}

/**
 * Groups text items by position with a tolerance threshold
 */
function groupByPosition(
  items: TextItem[],
  axis: 'x' | 'y',
  tolerance: number
): TextItem[][] {
  if (items.length === 0) return [];
  
  // Sort by position
  const sorted = [...items].sort((a, b) => a[axis] - b[axis]);
  
  const groups: TextItem[][] = [];
  let currentGroup: TextItem[] = [sorted[0]];
  let groupPosition = sorted[0][axis];
  
  for (let i = 1; i < sorted.length; i++) {
    const item = sorted[i];
    if (Math.abs(item[axis] - groupPosition) <= tolerance) {
      currentGroup.push(item);
    } else {
      if (currentGroup.length > 0) {
        groups.push(currentGroup);
      }
      currentGroup = [item];
      groupPosition = item[axis];
    }
  }
  
  if (currentGroup.length > 0) {
    groups.push(currentGroup);
  }
  
  return groups;
}

/**
 * Converts table data to CSV format
 */
export function tableToCSV(table: TableData): string {
  const escapeCSV = (str: string): string => {
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  
  const lines: string[] = [];
  
  if (table.headers) {
    lines.push(table.headers.map(escapeCSV).join(','));
  }
  
  for (const row of table.rows) {
    lines.push(row.map(escapeCSV).join(','));
  }
  
  return lines.join('\n');
}

/**
 * Checks if text content likely contains tabular data
 */
export function hasTableContent(
  textContent: { items: Array<{ str: string; transform: number[] }> }
): boolean {
  const items = textContent.items.filter(item => item.str.trim().length > 0);
  
  if (items.length < 6) return false;
  
  // Check for aligned Y positions (indicating rows)
  const yPositions = items.map(item => Math.round(item.transform[5] / 5) * 5);
  const uniqueYs = new Set(yPositions);
  
  // Check for aligned X positions (indicating columns)
  const xPositions = items.map(item => Math.round(item.transform[4] / 10) * 10);
  const uniqueXs = new Set(xPositions);
  
  // A table likely has multiple rows with multiple items per row
  return uniqueYs.size >= 2 && uniqueXs.size >= 2 && items.length >= uniqueYs.size * 2;
}
