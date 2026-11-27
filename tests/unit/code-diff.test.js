const assert = require('assert');
const { buildCodeDiff } = require('../../src/shared/code-diff.js');

function types(result) {
  return result.rows.map(r => r.type);
}

// 完全一致
{
  const r = buildCodeDiff('a\nb\n', 'a\nb\n');
  assert.deepStrictEqual(types(r), ['equal', 'equal']);
  assert.strictEqual(r.stats.unchanged, 2);
  assert.strictEqual(r.stats.added + r.stats.removed + r.stats.modified, 0);
  assert.strictEqual(r.stats.leftTotal, 2);
  assert.strictEqual(r.stats.rightTotal, 2);
}

// 末尾换行差异不应产生幻影行
{
  const r = buildCodeDiff('a\n', 'a');
  assert.deepStrictEqual(types(r), ['equal']);
  assert.strictEqual(r.rows[0].leftText, 'a');
  assert.strictEqual(r.rows[0].rightText, 'a');
}

// 纯新增（尾部追加）
{
  const r = buildCodeDiff('a\nb', 'a\nb\nc');
  assert.deepStrictEqual(types(r), ['equal', 'equal', 'add']);
  assert.strictEqual(r.rows[2].rightNum, 3);
  assert.strictEqual(r.rows[2].leftNum, null);
  assert.strictEqual(r.rows[2].rightText, 'c');
  assert.strictEqual(r.stats.added, 1);
}

// 纯删除（中间行，后随相同行，不与新增配对）
{
  const r = buildCodeDiff('a\nx\nb', 'a\nb');
  assert.deepStrictEqual(types(r), ['equal', 'del', 'equal']);
  assert.strictEqual(r.rows[1].leftNum, 2);
  assert.strictEqual(r.rows[1].rightNum, null);
  assert.strictEqual(r.rows[1].leftText, 'x');
  assert.strictEqual(r.stats.removed, 1);
}

// 单行修改：词级片段精确标出改动 token
{
  const r = buildCodeDiff('const port = 3000;', 'const port = 8080;');
  assert.deepStrictEqual(types(r), ['mod']);
  const row = r.rows[0];
  assert.strictEqual(row.leftNum, 1);
  assert.strictEqual(row.rightNum, 1);
  const leftChanged = row.leftSegs.filter(s => s.changed).map(s => s.text).join('');
  const rightChanged = row.rightSegs.filter(s => s.changed).map(s => s.text).join('');
  assert.strictEqual(leftChanged, '3000');
  assert.strictEqual(rightChanged, '8080');
  assert.strictEqual(row.leftSegs.map(s => s.text).join(''), 'const port = 3000;');
  assert.strictEqual(row.rightSegs.map(s => s.text).join(''), 'const port = 8080;');
  assert.strictEqual(r.stats.modified, 1);
}

// 不等长块替换：相似行配对为修改，多出的删除行保留为删除
{
  const left = 'function old1() {}\nfunction old2() {}\ntail';
  const right = 'function new1() {}\ntail';
  const r = buildCodeDiff(left, right);
  assert.deepStrictEqual(types(r), ['mod', 'del', 'equal']);
  assert.strictEqual(r.rows[1].leftText, 'function old2() {}');
  assert.strictEqual(r.stats.modified, 1);
  assert.strictEqual(r.stats.removed, 1);
  assert.strictEqual(r.stats.unchanged, 1);
}

// 相邻但内容不相似：判为独立 删除 + 新增，而非修改
{
  const r = buildCodeDiff('alpha beta gamma', 'console.log(42)');
  assert.deepStrictEqual(types(r), ['del', 'add']);
  assert.strictEqual(r.stats.modified, 0);
  assert.strictEqual(r.stats.removed, 1);
  assert.strictEqual(r.stats.added, 1);
}

// 纯缩进变化视为修改（相似度忽略空白）
{
  const r = buildCodeDiff('  return a;', '    return a;');
  assert.deepStrictEqual(types(r), ['mod']);
}

// ignoreWhitespace 选项
{
  const left = '  a\nb';
  const right = 'a\nb';
  const strict = buildCodeDiff(left, right);
  assert.deepStrictEqual(types(strict), ['mod', 'equal']);
  const loose = buildCodeDiff(left, right, { ignoreWhitespace: true });
  assert.deepStrictEqual(types(loose), ['equal', 'equal']);
  // 显示仍保留两侧原始文本
  assert.strictEqual(loose.rows[0].leftText, '  a');
  assert.strictEqual(loose.rows[0].rightText, 'a');
}

// 块内错位：新增行插在修改行之前，应识别为 新增 + 修改（而非 删除 + 新增 + 新增）
{
  const left = '  return http.get(url).then(res => res.data);';
  const right = '  const timeout = 3000;\n  return http.get(url, { timeout }).then(res => res.data);';
  const r = buildCodeDiff(left, right);
  assert.deepStrictEqual(types(r), ['add', 'mod']);
  assert.strictEqual(r.rows[0].rightText, '  const timeout = 3000;');
  assert.strictEqual(r.stats.added, 1);
  assert.strictEqual(r.stats.modified, 1);
  assert.strictEqual(r.stats.removed, 0);
}

// 块内错位：删除行在修改行之前，应识别为 删除 + 修改
{
  const left = '  const legacy = true;\n  return http.get(url).then(res => res.data);';
  const right = '  return http.get(url, { timeout }).then(res => res.data);';
  const r = buildCodeDiff(left, right);
  assert.deepStrictEqual(types(r), ['del', 'mod']);
  assert.strictEqual(r.stats.removed, 1);
  assert.strictEqual(r.stats.modified, 1);
  assert.strictEqual(r.stats.added, 0);
}

// 空输入
{
  const both = buildCodeDiff('', '');
  assert.deepStrictEqual(both.rows, []);
  assert.strictEqual(both.stats.leftTotal, 0);

  const onlyRight = buildCodeDiff('', 'x\ny');
  assert.deepStrictEqual(types(onlyRight), ['add', 'add']);
  assert.strictEqual(onlyRight.stats.rightTotal, 2);

  const onlyLeft = buildCodeDiff('x', '');
  assert.deepStrictEqual(types(onlyLeft), ['del']);
}

// CRLF 归一化
{
  const r = buildCodeDiff('a\r\nb\r\n', 'a\nb\n');
  assert.deepStrictEqual(types(r), ['equal', 'equal']);
  assert.strictEqual(r.rows[0].leftText, 'a');
}

// 混合场景的行号连续性
{
  const left = 'head\nlet count = 1;\nmid\nold\nend';
  const right = 'head\nlet count = 2;\nmid\nnew\nend';
  const r = buildCodeDiff(left, right);
  assert.deepStrictEqual(types(r), ['equal', 'mod', 'equal', 'del', 'add', 'equal']);
  const del = r.rows[3];
  const add = r.rows[4];
  assert.strictEqual(del.leftNum, 4);
  assert.strictEqual(del.leftText, 'old');
  assert.strictEqual(add.rightNum, 4);
  assert.strictEqual(add.rightText, 'new');
  assert.strictEqual(r.rows[5].leftNum, 5);
  assert.strictEqual(r.rows[5].rightNum, 5);
  assert.strictEqual(r.stats.leftTotal, 5);
  assert.strictEqual(r.stats.rightTotal, 5);
}

// 空行增删
{
  const r = buildCodeDiff('a\n\nb', 'a\nb');
  assert.deepStrictEqual(types(r), ['equal', 'del', 'equal']);
  assert.strictEqual(r.rows[1].leftText, '');
}

console.log('code-diff.test.js: all assertions passed');