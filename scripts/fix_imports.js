#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

function walk(dir, cb) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(dirent => {
    const full = path.join(dir, dirent.name);
    if (dirent.isDirectory()) {
      walk(full, cb);
    } else if (/\.(js|ts|tsx|jsx)$/.test(dirent.name)) {
      cb(full);
    }
  });
}

const importVersionRegex = /(?<=['"`])(@?[^'"`]+?)@(\d+(?:\.\d+)+)(?=['"`])/g;

let changedFiles = 0;

walk(path.join(root, 'src'), file => {
  let src = fs.readFileSync(file, 'utf8');
  const newSrc = src.replace(importVersionRegex, (m, pkg) => {
    // If pkg already contains a slash and starts with @ (scoped), keep the leading @ in the package name
    return pkg;
  });
  if (newSrc !== src) {
    fs.writeFileSync(file, newSrc, 'utf8');
    changedFiles++;
    console.log('Updated imports in', path.relative(root, file));
  }
});

console.log(`Done. Updated ${changedFiles} files.`);
