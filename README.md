# PDF Elements Extractor

Extract SVG graphics, tables, and other elements from PDF files using TypeScript and Bun.

## Quick Start

```bash
# Install dependencies
pnpm install

# Drop PDF files into input/
cp your-file.pdf input/

# Run extraction
bun run extract
```

## Output Structure

```
output/
└── your-file/
    ├── page-001/
    │   ├── svg-001.svg
    │   ├── svg-002.svg
    │   └── table-001.csv
    ├── page-002/
    │   └── svg-001.svg
    └── metadata.json
```

## CLI Options

```bash
bun run extract                  # Process all PDFs in input/
bun run extract file.pdf         # Process specific file
bun run extract --no-svg         # Skip SVG extraction
bun run extract --no-tables      # Skip table extraction
bun run extract -v               # Verbose output
```

## Features

- **SVG Extraction**: Reconstructs vector graphics from PDF path operators
- **Table Detection**: Identifies tabular data and exports as CSV
- **Strict Naming**: `{type}-{3-digit-index}.{ext}` for easy sorting
- **Metadata**: JSON file with extraction summary per PDF

## Tech Stack

- **Runtime**: Bun
- **Package Manager**: pnpm
- **PDF Parsing**: pdfjs-dist
- **CLI**: Commander + Chalk
