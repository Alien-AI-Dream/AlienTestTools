const Diff = require('diff');

// 低于该相似度的相邻 删除/新增 行视为独立改动，而非“修改”
const MOD_SIMILARITY_THRESHOLD = 0.35;

function normalize(text) {
  let t = (text || '').replace(/\r\n/g, '\n');
  if (t && !t.endsWith('\n')) t += '\n';
  return t;
}

function splitLines(text) {
  if (!text) return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function nonWsLen(s) {
  return s.replace(/\s+/g, '').length;
}

// 词级配对：返回左右两侧的高亮片段与相似度（忽略空白，避免纯缩进变化被判为独立改动）
function wordPair(a, b) {
  const parts = Diff.diffWordsWithSpace(a, b);
  const leftSegs = [];
  const rightSegs = [];
  let common = 0;
  for (const part of parts) {
    if (part.added) {
      rightSegs.push({ text: part.value, changed: true });
    } else if (part.removed) {
      leftSegs.push({ text: part.value, changed: true });
    } else {
      common += nonWsLen(part.value);
      leftSegs.push({ text: part.value, changed: false });
      rightSegs.push({ text: part.value, changed: false });
    }
  }
  const similarity = common / Math.max(nonWsLen(a), nonWsLen(b), 1);
  return { similarity, leftSegs, rightSegs };
}

function buildCodeDiff(left, right, options = {}) {
  const leftText = normalize(left);
  const rightText = normalize(right);
  const leftLines = splitLines(leftText);
  const rightLines = splitLines(rightText);

  const chunks = Diff.diffLines(leftText, rightText, {
    ignoreWhitespace: Boolean(options.ignoreWhitespace),
  });

  const rows = [];
  const stats = { added: 0, removed: 0, modified: 0, unchanged: 0 };
  let leftNum = 0;
  let rightNum = 0;

  const pushEqual = () => {
    rows.push({
      type: 'equal',
      leftNum: leftNum + 1,
      rightNum: rightNum + 1,
      leftText: leftLines[leftNum],
      rightText: rightLines[rightNum],
      leftSegs: null,
      rightSegs: null,
    });
    leftNum += 1;
    rightNum += 1;
    stats.unchanged += 1;
  };

  const pushDel = () => {
    rows.push({
      type: 'del',
      leftNum: leftNum + 1,
      rightNum: null,
      leftText: leftLines[leftNum],
      rightText: null,
      leftSegs: null,
      rightSegs: null,
    });
    leftNum += 1;
    stats.removed += 1;
  };

  const pushAdd = () => {
    rows.push({
      type: 'add',
      leftNum: null,
      rightNum: rightNum + 1,
      leftText: null,
      rightText: rightLines[rightNum],
      leftSegs: null,
      rightSegs: null,
    });
    rightNum += 1;
    stats.added += 1;
  };

  const pushMod = (pair) => {
    rows.push({
      type: 'mod',
      leftNum: leftNum + 1,
      rightNum: rightNum + 1,
      leftText: leftLines[leftNum],
      rightText: rightLines[rightNum],
      leftSegs: pair.leftSegs,
      rightSegs: pair.rightSegs,
    });
    leftNum += 1;
    rightNum += 1;
    stats.modified += 1;
  };

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    const count = splitLines(chunk.value).length;

    if (chunk.added) {
      for (let k = 0; k < count; k += 1) pushAdd();
    } else if (chunk.removed) {
      const next = chunks[i + 1];
      if (next && next.added) {
        const removedLines = leftLines.slice(leftNum, leftNum + count);
        const addedLines = rightLines.slice(rightNum, rightNum + splitLines(next.value).length);
        let ri = 0;
        let ai = 0;
        while (ri < removedLines.length && ai < addedLines.length) {
          const a = removedLines[ri];
          const b = addedLines[ai];
          const pair = wordPair(a, b);
          if (pair.similarity >= MOD_SIMILARITY_THRESHOLD) {
            pushMod(pair);
            ri += 1;
            ai += 1;
            continue;
          }
          // 块内错位：新增行插在修改行之前（或反之）时，先放行独立增/删行
          const simAddAhead = ai + 1 < addedLines.length
            ? wordPair(a, addedLines[ai + 1]).similarity : 0;
          const simDelAhead = ri + 1 < removedLines.length
            ? wordPair(removedLines[ri + 1], b).similarity : 0;
          if (simAddAhead >= MOD_SIMILARITY_THRESHOLD && simAddAhead >= simDelAhead) {
            pushAdd();
            ai += 1;
          } else if (simDelAhead >= MOD_SIMILARITY_THRESHOLD) {
            pushDel();
            ri += 1;
          } else {
            pushDel();
            pushAdd();
            ri += 1;
            ai += 1;
          }
        }
        while (ri < removedLines.length) { pushDel(); ri += 1; }
        while (ai < addedLines.length) { pushAdd(); ai += 1; }
        i += 1;
      } else {
        for (let k = 0; k < count; k += 1) pushDel();
      }
    } else {
      for (let k = 0; k < count; k += 1) pushEqual();
    }
  }

  stats.leftTotal = leftNum;
  stats.rightTotal = rightNum;
  return { rows, stats };
}

module.exports = { buildCodeDiff, MOD_SIMILARITY_THRESHOLD };