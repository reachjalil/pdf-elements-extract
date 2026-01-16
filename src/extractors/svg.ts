import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * SVG Extractor - Extracts vector graphics from PDF pages
 * 
 * Handles the constructPath operator format used by pdfjs-dist:
 * - args[0]: Array of opcodes (13=moveTo, 14=lineTo, 15=curveTo, etc.)
 * - args[1]: Array of coordinates (consumed sequentially based on opcode)
 * - args[2]: Bounding box [minX, minY, maxX, maxY]
 */

const OPS = pdfjsLib.OPS;

interface GraphicsState {
  strokeColor: string;
  fillColor: string;
  lineWidth: number;
}

interface PathGroup {
  d: string;
  stroke: string;
  fill: string;
  strokeWidth: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/**
 * Extracts SVG content from a PDF page's operator list
 */
export async function extractSvgFromPage(
  operatorList: { fnArray: number[]; argsArray: unknown[][] },
  viewport: { width: number; height: number; scale?: number }
): Promise<string[]> {
  const pathGroups: PathGroup[] = [];
  let pendingPaths: { d: string; bounds: number[] }[] = [];
  
  const state: GraphicsState = {
    strokeColor: '#000000',
    fillColor: 'none',
    lineWidth: 1,
  };
  
  const stateStack: GraphicsState[] = [];
  const { fnArray, argsArray } = operatorList;
  
  // PDF coordinates are typically in 1/72 inch units (scaled up)
  // We need to normalize them based on the viewport
  const scale = viewport.scale || 1.0;
  
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i];
    const args = argsArray[i] || [];
    
    switch (op) {
      case OPS.constructPath: {
        // constructPath format: [ops[], coords[], minMax[]]
        const opsArray = args[0] as number[];
        const coords = args[1] as number[];
        const minMax = args[2] as number[] | undefined;
        
        if (opsArray && coords) {
          const pathD = buildPathFromConstructPath(opsArray, coords, scale);
          if (pathD) {
            pendingPaths.push({
              d: pathD,
              bounds: minMax || [0, 0, 0, 0],
            });
          }
        }
        break;
      }
      
      case OPS.stroke:
      case OPS.closeStroke:
        // Finalize pending paths with stroke
        for (const path of pendingPaths) {
          pathGroups.push({
            d: path.d,
            stroke: state.strokeColor,
            fill: 'none',
            strokeWidth: state.lineWidth,
            bounds: {
              minX: path.bounds[0],
              minY: path.bounds[1],
              maxX: path.bounds[2],
              maxY: path.bounds[3],
            },
          });
        }
        pendingPaths = [];
        break;
        
      case OPS.fill:
      case OPS.eoFill:
        // Finalize pending paths with fill
        for (const path of pendingPaths) {
          pathGroups.push({
            d: path.d,
            stroke: 'none',
            fill: state.fillColor !== 'none' ? state.fillColor : '#000000',
            strokeWidth: 0,
            bounds: {
              minX: path.bounds[0],
              minY: path.bounds[1],
              maxX: path.bounds[2],
              maxY: path.bounds[3],
            },
          });
        }
        pendingPaths = [];
        break;
        
      case OPS.fillStroke:
      case OPS.eoFillStroke:
      case OPS.closeFillStroke:
      case OPS.closeEOFillStroke:
        // Finalize with both fill and stroke
        for (const path of pendingPaths) {
          pathGroups.push({
            d: path.d,
            stroke: state.strokeColor,
            fill: state.fillColor !== 'none' ? state.fillColor : '#000000',
            strokeWidth: state.lineWidth,
            bounds: {
              minX: path.bounds[0],
              minY: path.bounds[1],
              maxX: path.bounds[2],
              maxY: path.bounds[3],
            },
          });
        }
        pendingPaths = [];
        break;
        
      case OPS.endPath:
        pendingPaths = [];
        break;
        
      // Graphics state
      case OPS.save:
        stateStack.push({ ...state });
        break;
        
      case OPS.restore:
        if (stateStack.length > 0) {
          Object.assign(state, stateStack.pop());
        }
        break;
        
      // Colors
      case OPS.setStrokeRGBColor:
        state.strokeColor = rgbToHex(args[0] as number, args[1] as number, args[2] as number);
        break;
        
      case OPS.setFillRGBColor:
        state.fillColor = rgbToHex(args[0] as number, args[1] as number, args[2] as number);
        break;
        
      case OPS.setStrokeGray:
        const sg = args[0] as number;
        state.strokeColor = rgbToHex(sg, sg, sg);
        break;
        
      case OPS.setFillGray:
        const fg = args[0] as number;
        state.fillColor = rgbToHex(fg, fg, fg);
        break;
        
      // Line style
      case OPS.setLineWidth:
        state.lineWidth = (args[0] as number) / scale;
        break;
    }
  }
  
  // If we have path groups, create SVG(s)
  if (pathGroups.length === 0) {
    return [];
  }
  
  // Create a single SVG with all paths for the page
  const svgContent = createSvgDocument(pathGroups, viewport);
  return svgContent ? [svgContent] : [];
}

/**
 * Builds SVG path 'd' attribute from constructPath operator data
 */
function buildPathFromConstructPath(
  ops: number[],
  coords: number[],
  scale: number
): string {
  let d = '';
  let coordIdx = 0;
  
  for (const op of ops) {
    switch (op) {
      case OPS.moveTo: {
        const x = coords[coordIdx++] / scale;
        const y = coords[coordIdx++] / scale;
        d += `M ${x.toFixed(2)} ${y.toFixed(2)} `;
        break;
      }
      case OPS.lineTo: {
        const x = coords[coordIdx++] / scale;
        const y = coords[coordIdx++] / scale;
        d += `L ${x.toFixed(2)} ${y.toFixed(2)} `;
        break;
      }
      case OPS.curveTo: {
        const x1 = coords[coordIdx++] / scale;
        const y1 = coords[coordIdx++] / scale;
        const x2 = coords[coordIdx++] / scale;
        const y2 = coords[coordIdx++] / scale;
        const x3 = coords[coordIdx++] / scale;
        const y3 = coords[coordIdx++] / scale;
        d += `C ${x1.toFixed(2)} ${y1.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)} ${x3.toFixed(2)} ${y3.toFixed(2)} `;
        break;
      }
      case OPS.curveTo2: {
        const x1 = coords[coordIdx++] / scale;
        const y1 = coords[coordIdx++] / scale;
        const x2 = coords[coordIdx++] / scale;
        const y2 = coords[coordIdx++] / scale;
        d += `Q ${x1.toFixed(2)} ${y1.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)} `;
        break;
      }
      case OPS.curveTo3: {
        const x1 = coords[coordIdx++] / scale;
        const y1 = coords[coordIdx++] / scale;
        const x2 = coords[coordIdx++] / scale;
        const y2 = coords[coordIdx++] / scale;
        d += `S ${x1.toFixed(2)} ${y1.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)} `;
        break;
      }
      case OPS.rectangle: {
        const x = coords[coordIdx++] / scale;
        const y = coords[coordIdx++] / scale;
        const w = coords[coordIdx++] / scale;
        const h = coords[coordIdx++] / scale;
        d += `M ${x.toFixed(2)} ${y.toFixed(2)} `;
        d += `L ${(x + w).toFixed(2)} ${y.toFixed(2)} `;
        d += `L ${(x + w).toFixed(2)} ${(y + h).toFixed(2)} `;
        d += `L ${x.toFixed(2)} ${(y + h).toFixed(2)} Z `;
        break;
      }
      case OPS.closePath:
        d += 'Z ';
        break;
    }
  }
  
  return d.trim();
}

/**
 * Converts RGB values (0-1) to hex color
 */
function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => {
    const val = Math.round(Math.min(1, Math.max(0, n)) * 255);
    return val.toString(16).padStart(2, '0');
  };
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Creates an SVG document from path groups
 */
function createSvgDocument(
  groups: PathGroup[],
  viewport: { width: number; height: number }
): string {
  // Filter out empty paths
  const validGroups = groups.filter(g => g.d.trim().length > 0);
  
  if (validGroups.length === 0) {
    return '';
  }
  
  // Calculate bounds from all paths (in PDF coordinate space)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const g of validGroups) {
    if (g.bounds.minX < Infinity) minX = Math.min(minX, g.bounds.minX);
    if (g.bounds.minY < Infinity) minY = Math.min(minY, g.bounds.minY);
    if (g.bounds.maxX > -Infinity) maxX = Math.max(maxX, g.bounds.maxX);
    if (g.bounds.maxY > -Infinity) maxY = Math.max(maxY, g.bounds.maxY);
  }
  
  // Use actual content bounds for viewBox
  const contentWidth = maxX - minX;
  const contentHeight = maxY - minY;
  
  // Scale to reasonable output size (aim for ~2000px width max)
  const scale = contentWidth > 2000 ? 2000 / contentWidth : 1;
  const outputWidth = Math.round(contentWidth * scale);
  const outputHeight = Math.round(contentHeight * scale);
  
  const paths = validGroups.map(g => {
    const attrs = [`d="${g.d}"`];
    if (g.fill && g.fill !== 'none') attrs.push(`fill="${g.fill}"`);
    else attrs.push('fill="none"');
    if (g.stroke && g.stroke !== 'none') attrs.push(`stroke="${g.stroke}"`);
    if (g.strokeWidth > 0) attrs.push(`stroke-width="${g.strokeWidth.toFixed(2)}"`);
    return `    <path ${attrs.join(' ')} />`;
  }).join('\n');
  
  // Use content bounds for viewBox, flip Y axis with transform
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" 
     viewBox="${minX} ${minY} ${contentWidth} ${contentHeight}" 
     width="${outputWidth}" 
     height="${outputHeight}">
  <g transform="translate(0, ${maxY + minY}) scale(1, -1)">
${paths}
  </g>
</svg>`;
}

/**
 * Checks if operator list contains meaningful vector graphics
 */
export function hasVectorContent(operatorList: { fnArray: number[] }): boolean {
  let constructPathCount = 0;
  
  for (const op of operatorList.fnArray) {
    if (op === OPS.constructPath) {
      constructPathCount++;
    }
  }
  
  // Consider it vector content if there are at least 10 path constructions
  return constructPathCount >= 10;
}
