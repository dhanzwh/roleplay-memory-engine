#!/usr/bin/env node
'use strict';

/**
 * Repository integrity audit.
 *
 * Checks the checked-out repository for byte-identical files and repeated
 * substantial TypeScript/JavaScript function bodies. It intentionally does
 * not flag repeated short expressions, test assertions, public type names,
 * or similar algorithms that have different executable implementations.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const IGNORED_DIRECTORIES = new Set(['.git', 'node_modules', 'dist', 'coverage']);
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.cjs', '.mjs']);
const MIN_BODY_TOKENS = 40;
const MIN_BODY_STATEMENTS = 3;

function walk(directory, output = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && IGNORED_DIRECTORIES.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(absolute, output);
    else if (entry.isFile()) output.push(absolute);
  }
  return output;
}

function relative(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function tokenFingerprint(bodyText) {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    true,
    ts.LanguageVariant.Standard,
    bodyText,
  );
  const parts = [];
  for (;;) {
    const token = scanner.scan();
    if (token === ts.SyntaxKind.EndOfFileToken) break;
    parts.push(String(token), scanner.getTokenText());
  }
  return parts.join('\u0000');
}

function namedBody(node, sourceFile) {
  if (!node.body || !node.name) return null;
  const body = node.body;
  if (!ts.isBlock(body) || body.statements.length < MIN_BODY_STATEMENTS) return null;
  const text = body.getText(sourceFile);
  const fingerprint = tokenFingerprint(text);
  if (fingerprint.length < MIN_BODY_TOKENS) return null;

  const name = ts.isIdentifier(node.name) || ts.isPrivateIdentifier(node.name)
    ? node.name.text
    : node.name.getText(sourceFile);
  return { name, fingerprint };
}

function collectFunctionBodies(file, sourceText, results) {
  const sourceFile = ts.createSourceFile(
    file,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  function visit(node) {
    let candidate = null;

    if (
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isConstructorDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node)
    ) {
      candidate = namedBody(node, sourceFile);
    } else if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
    ) {
      candidate = namedBody({ name: node.name, body: node.initializer.body }, sourceFile);
    }

    if (candidate) {
      const key = sha256(Buffer.from(candidate.fingerprint, 'utf8'));
      const list = results.get(key) || [];
      list.push({ file: relative(file), name: candidate.name });
      results.set(key, list);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

const files = walk(ROOT).sort();
const duplicateFiles = new Map();
const duplicateBodies = new Map();
const codeFiles = [];

for (const file of files) {
  const bytes = fs.readFileSync(file);
  const digest = sha256(bytes);
  const same = duplicateFiles.get(digest) || [];
  same.push(relative(file));
  duplicateFiles.set(digest, same);

  if (SOURCE_EXTENSIONS.has(path.extname(file))) {
    codeFiles.push(file);
    collectFunctionBodies(file, bytes.toString('utf8'), duplicateBodies);
  }
}

const identicalFileGroups = [...duplicateFiles.values()].filter(group => group.length > 1);
const repeatedBodyGroups = [...duplicateBodies.values()].filter(group => group.length > 1);

if (identicalFileGroups.length || repeatedBodyGroups.length) {
  console.error('Repository audit failed.');
  for (const group of identicalFileGroups) {
    console.error(`Identical file contents: ${group.join(', ')}`);
  }
  for (const group of repeatedBodyGroups) {
    console.error('Repeated substantial function body:');
    for (const item of group) console.error(`  - ${item.file} :: ${item.name}`);
  }
  process.exitCode = 1;
} else {
  console.log(
    `Repository audit passed: ${files.length} files scanned, ${codeFiles.length} code files parsed; no byte-identical files or repeated substantial function bodies found.`,
  );
}
