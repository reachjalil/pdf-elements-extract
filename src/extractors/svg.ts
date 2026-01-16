import { createCanvas } from 'canvas';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

const OPS = pdfjsLib.OPS;

/**
 * NodeCanvasFactory adapted for pdfjs-dist
 * Needed to provide a canvas context for PDF rendering
 */
class NodeCanvasFactory {
  create(width: number, height: number) {
    // requesting 'svg' surface creates an SVG context
    const canvas = createCanvas(width, height, 'svg'); 
    const context = canvas.getContext('2d');
    return {
      canvas,
      context,
    };
  }

  reset(canvasAndContext: any, width: number, height: number) {
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }

  destroy(canvasAndContext: any) {
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  }
}

/**
 * Extracts SVG content from a PDF page using node-canvas SVG surface
 * This provides high-fidelity extraction including text, clipping paths, and complex shapes
 * that manual operator parsing would miss.
 */
export async function extractSvgFromPage(
  page: any, // PDFPageProxy
): Promise<string[]> {
  const viewport = page.getViewport({ scale: 1.0 });
  const canvasFactory = new NodeCanvasFactory();
  const { canvas, context } = canvasFactory.create(viewport.width, viewport.height);

  // Monkey-patch drawImage to ignore images
  // We extract images separately using the image extractor
  // Providing images here causes errors in node-canvas SVG mode and we want pure vectors anyway
  const originalDrawImage = context.drawImage;
  context.drawImage = function(...args: any[]) {
    try {
      // Intentionally skip image drawing to avoid crashes and keep SVG vector-only
      // console.warn('Skipping embedded image in SVG render');
    } catch (e) {
      // warning suppressed
    }
  } as any;

  // Render the page to the SVG canvas
  await page.render({
    canvasContext: context,
    viewport: viewport,
    canvasFactory: canvasFactory
  }).promise;

  // Convert the canvas content to SVG Buffer and then string
  const svgBuffer = canvas.toBuffer();
  
  // node-canvas returns a Buffer, we return it as a string
  return [svgBuffer.toString('utf-8')];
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
