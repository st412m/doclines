import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { extract } from '../src/index.js';
import { tmpDir, zip } from './helpers.js';

const declaration = '<?xml version="1.0" encoding="UTF-8"?>';
const book = (text = 'Chapter text') => '<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0">' +
  '<description><title-info><book-title>Story</book-title></title-info></description>' +
  `<body><section><p>${text}</p></section></body></FictionBook>`;

const cases = [
  ['no DOCTYPE', '', 'book.fb2'],
  ['bare DOCTYPE', '<!DOCTYPE FictionBook>', 'book.fb2'],
  ['SYSTEM id', '<!DOCTYPE FictionBook SYSTEM "book.dtd">', 'book.fb2'],
  ['PUBLIC id', '<!DOCTYPE FictionBook PUBLIC "-//Example//DTD Book//EN" "book.dtd">', 'book.fb2'],
  ['internal subset with quoted > and commented ]>', '<!DOCTYPE FictionBook [<!ENTITY note "A > B"><!-- ]> -->]>', 'book.fb2'],
  ['internal subset longer than the sniff probe', `<!DOCTYPE FictionBook [<!-- ${'x'.repeat(2048)} -->]>`, 'book.fb2'],
  ['comment before the DOCTYPE', '<!-- preface --><!DOCTYPE FictionBook>', 'book.fb2'],
  ['DOCTYPE with .xml extension', '<!DOCTYPE FictionBook>', 'book.xml'],
  ['DOCTYPE without a file extension', '<!DOCTYPE FictionBook>', 'book'],
];

for (const [label, prolog, name] of cases) {
  test(`FB2: ${label}`, async () => {
    const r = await extract(Buffer.from(declaration + prolog + book()), { name });
    assert.equal(r.format, 'fb2');
    assert.deepEqual(r.lines, ['Story', 'Chapter text']);
  });
}

const markup = 'a>b<FictionBook/>';
const trickyDoctypes = [
  ['internal subset', `<!DOCTYPE FictionBook [<!ENTITY note "${markup}"><!-- ]> -->]>`],
  ['SYSTEM id', `<!DOCTYPE FictionBook SYSTEM "${markup}">`],
  ['PUBLIC id', `<!DOCTYPE FictionBook PUBLIC "-//Example//DTD Book//EN" '${markup}'>`],
];

for (const [label, prolog] of trickyDoctypes) {
  for (const name of ['book.fb2', 'book.fb2.zip']) {
    test(`FB2: markup inside a quoted ${label} value in ${name}`, async () => {
      const data = declaration + prolog + book();
      const input = name.endsWith('.zip') ? zip([{ name: 'book.fb2', data, deflate: true }]) : Buffer.from(data);
      const r = await extract(input, { name });
      assert.equal(r.format, 'fb2');
      assert.deepEqual(r.lines, ['Story', 'Chapter text']);
    });
  }
}

test('FB2: DOCTYPE after a windows-1251 declaration', async () => {
  const prolog = '<?xml version="1.0" encoding="windows-1251"?><!DOCTYPE FictionBook>';
  const text = Buffer.from([0xca, 0xed, 0xe8, 0xe3, 0xe0]);
  const r = await extract(Buffer.from(prolog + book(text.toString('latin1')), 'latin1'), { name: 'book.fb2' });
  assert.equal(r.format, 'fb2');
  assert.equal(r.charset, 'windows-1251');
  assert.deepEqual(r.lines, ['Story', '\u041a\u043d\u0438\u0433\u0430']);
});

test('FB2: preserves literal references to entities declared in the subset', async () => {
  const data = '<!DOCTYPE FictionBook [<!ENTITY note "Internal marker">]>' + book('Chapter &note; text');
  const r = await extract(Buffer.from(data), { name: 'book.fb2' });
  assert.equal(r.format, 'fb2');
  assert.deepEqual(r.lines, ['Story', 'Chapter &note; text']);
});

test('FB2: skips a SYSTEM entity declaration that names a local file', async () => {
  const file = path.join(tmpDir(), 'entity.txt');
  fs.writeFileSync(file, 'External marker');
  const prolog = `<!DOCTYPE FictionBook [<!ENTITY note SYSTEM "${pathToFileURL(file).href}">]>`;
  const r = await extract(Buffer.from(prolog + book()), { name: 'book.fb2' });
  assert.equal(r.format, 'fb2');
  assert.deepEqual(r.lines, ['Story', 'Chapter text']);
});

test('a different DOCTYPE name stays plain XML even with a FictionBook root', async () => {
  const data = '<!DOCTYPE FictionBookExtra>\n' + book();
  const r = await extract(Buffer.from(data), { name: 'book.xml' });
  assert.equal(r.format, 'text');
  assert.deepEqual(r.lines, data.split('\n'));
});

for (const prolog of ['<!doctype html>', '<!DOCTYPE html [<!ENTITY note "A > B"><!-- ]> -->]>']) {
  test(`HTML: extracts body text after ${prolog}`, async () => {
    const data = `${prolog}<html><body><p>Page text</p></body></html>`;
    const r = await extract(Buffer.from(data), { name: 'page' });
    assert.equal(r.format, 'html');
    assert.deepEqual(r.lines, ['Page text']);
  });
}
