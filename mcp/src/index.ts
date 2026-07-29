#!/usr/bin/env node

const arguments_ = process.argv.slice(2)

if (arguments_.includes('--version')) {
  console.error('aventuras-mcp 0.1.0')
} else if (arguments_.includes('--help')) {
  console.error(`Usage: aventuras-mcp [options]

Options:
  --db <path>   Path to the Aventuras SQLite database
  --read-only   Disable write tools
  --help        Show this help message
  --version     Show the version

Environment:
  AVENTURAS_DB  Path to the Aventuras SQLite database`)
}
