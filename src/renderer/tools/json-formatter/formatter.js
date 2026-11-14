import { notify } from '../../components/toast.js';
import { icon } from '../../components/icons.js';

export const html = `
  <div class="tool-panel active" id="json-formatter-panel">
    <div class="tool-header">
      <span class="tool-icon">${icon('braces', 22)}</span>
      <div class="tool-title-wrap">
        <h2>JSON 格式化</h2>
        <div class="tool-subtitle">格式化 · 压缩 · 校验 · 树形浏览</div>
      </div>
    </div>
    <div class="formatter-container">
      <div class="formatter-side">
        <h3>输入</h3>
        <textarea id="fmt-input" placeholder="粘贴 JSON …"></textarea>
      </div>
      <div class="formatter-side">
        <div class="output-header">
          <h3>输出</h3>
          <div class="search-box">
            <input type="text" id="fmt-search" placeholder="搜索…" />
            <span class="search-stats" id="fmt-search-stats"></span>
          </div>
        </div>
        <div id="fmt-output-wrapper" class="output-wrapper">
          <pre id="fmt-output" class="output-pre"></pre>
        </div>
      </div>
    </div>
    <div>
      <button id="fmt-format">格式化</button>
      <button id="fmt-minify" class="secondary">压缩</button>
      <button id="fmt-validate" class="secondary">校验</button>
      <button id="fmt-clear" class="secondary">清空</button>
    </div>
    <div id="fmt-error-context" class="error-context hidden"></div>
  </div>
`;

export function mount(container) {
  const input = container.querySelector('#fmt-input');
  const output = container.querySelector('#fmt-output');
  const outputWrapper = container.querySelector('#fmt-output-wrapper');
  const errorContext = container.querySelector('#fmt-error-context');
  const searchInput = container.querySelector('#fmt-search');
  const searchStats = container.querySelector('#fmt-search-stats');

  let currentMatches = [];
  let currentMatchIndex = -1;

  async function run(fn, useTreeView = false) {
    console.log('[JSON Formatter] run() called, useTreeView:', useTreeView);
    try {
      const result = await fn(input.value);
      console.log('[JSON Formatter] API result:', result);

      errorContext.classList.add('hidden');
      errorContext.innerHTML = '';

      if (result && typeof result === 'object') {
        if (result.success) {
          console.log('[JSON Formatter] Success, calling renderOutput with useTreeView:', useTreeView);
          renderOutput(result.result || result.message || 'OK', useTreeView);
          notify('success', result.message || 'OK');
        } else {
          output.style.display = 'block';
          const oldTree = outputWrapper.querySelector('.json-viewer');
          if (oldTree) oldTree.remove();
          output.textContent = `错误: ${result.error}`;
          notify('error', result.error);

          if (result.errorContext && result.errorLine) {
            showErrorContext(errorContext, result);
          }
        }
      } else {
        renderOutput(result, useTreeView);
        notify('success', 'OK');
      }
    } catch (err) {
      output.style.display = 'block';
      const oldTree = outputWrapper.querySelector('.json-viewer');
      if (oldTree) oldTree.remove();
      output.textContent = `错误: ${err.message}`;
      notify('error', err.message);
      errorContext.classList.add('hidden');
    }
  }

  function renderOutput(text, isJsonTree = false) {
    console.log('[JSON Formatter] renderOutput called, isJsonTree:', isJsonTree);
    if (isJsonTree) {
      try {
        console.log('[JSON Formatter] Parsing JSON for tree view...');
        const jsonObj = JSON.parse(text);
        console.log('[JSON Formatter] JSON parsed successfully, creating tree...');

        output.style.display = 'none';
        const oldTree = outputWrapper.querySelector('.json-viewer');
        if (oldTree) oldTree.remove();

        const tree = createJsonViewer(jsonObj);
        console.log('[JSON Formatter] Tree created');
        outputWrapper.appendChild(tree);
        console.log('[JSON Formatter] Tree appended to wrapper');
      } catch (e) {
        console.error('[JSON Formatter] Failed to parse JSON:', e);
        output.style.display = 'block';
        const oldTree = outputWrapper.querySelector('.json-viewer');
        if (oldTree) oldTree.remove();
        output.textContent = text;
      }
    } else {
      console.log('[JSON Formatter] Using plain text mode');
      output.style.display = 'block';
      const oldTree = outputWrapper.querySelector('.json-viewer');
      if (oldTree) oldTree.remove();
      output.textContent = text;
    }
    clearSearchHighlights();
  }

  function createJsonViewer(data) {
    const viewer = document.createElement('div');
    viewer.className = 'json-viewer';

    let lineNum = 1;

    function createLine(content, indent = 0) {
      const line = document.createElement('div');
      line.className = 'jv-line';

      const num = document.createElement('span');
      num.className = 'jv-line-num';
      num.textContent = lineNum++;
      line.appendChild(num);

      const contentDiv = document.createElement('div');
      contentDiv.className = 'jv-content';
      contentDiv.style.paddingLeft = `${indent * 16}px`;
      contentDiv.innerHTML = content;
      line.appendChild(contentDiv);

      return line;
    }

    function renderValue(val, depth, key = null) {
      const lines = [];

      if (val === null) {
        const content = key
          ? `<span class="jv-key">${escapeHtml(key)}</span><span class="jv-colon">:</span> <span class="jv-null">null</span>`
          : `<span class="jv-null">null</span>`;
        lines.push(createLine(content, depth));
      }
      else if (typeof val === 'boolean') {
        const content = key
          ? `<span class="jv-key">${escapeHtml(key)}</span><span class="jv-colon">:</span> <span class="jv-boolean">${val}</span>`
          : `<span class="jv-boolean">${val}</span>`;
        lines.push(createLine(content, depth));
      }
      else if (typeof val === 'number') {
        const content = key
          ? `<span class="jv-key">${escapeHtml(key)}</span><span class="jv-colon">:</span> <span class="jv-number">${val}</span>`
          : `<span class="jv-number">${val}</span>`;
        lines.push(createLine(content, depth));
      }
      else if (typeof val === 'string') {
        const content = key
          ? `<span class="jv-key">${escapeHtml(key)}</span><span class="jv-colon">:</span> <span class="jv-string">"${escapeHtml(val)}"</span>`
          : `<span class="jv-string">"${escapeHtml(val)}"</span>`;
        lines.push(createLine(content, depth));
      }
      else if (Array.isArray(val)) {
        const isEmpty = val.length === 0;
        const openLine = createLine(
          (key ? `<span class="jv-key">${escapeHtml(key)}</span><span class="jv-colon">:</span> ` : '') +
          `<span class="jv-toggle">−</span><span class="jv-bracket">[</span>` +
          (isEmpty ? `<span class="jv-bracket">]</span>` : `<span class="jv-size">${val.length} items</span>`),
          depth
        );
        lines.push(openLine);

        if (!isEmpty) {
          const childContainer = document.createElement('div');
          childContainer.className = 'jv-children';

          val.forEach((item, i) => {
            const childLines = renderValue(item, depth + 1);
            childLines.forEach(line => childContainer.appendChild(line));
            if (i < val.length - 1) {
              const lastLine = childContainer.lastChild;
              lastLine.querySelector('.jv-content').innerHTML += '<span class="jv-comma">,</span>';
            }
          });

          const closeLine = createLine(`<span class="jv-bracket">]</span>`, depth);
          childContainer.appendChild(closeLine);

          const toggle = openLine.querySelector('.jv-toggle');
          toggle.onclick = () => {
            if (childContainer.style.display === 'none') {
              childContainer.style.display = 'block';
              toggle.textContent = '−';
              toggle.classList.remove('collapsed');
              openLine.querySelector('.jv-size').style.display = 'none';
            } else {
              childContainer.style.display = 'none';
              toggle.textContent = '+';
              toggle.classList.add('collapsed');
              openLine.querySelector('.jv-size').style.display = 'inline';
            }
          };

          lines.push(childContainer);
        }
      }
      else if (typeof val === 'object') {
        const keys = Object.keys(val);
        const isEmpty = keys.length === 0;

        const openLine = createLine(
          (key ? `<span class="jv-key">${escapeHtml(key)}</span><span class="jv-colon">:</span> ` : '') +
          `<span class="jv-toggle">−</span><span class="jv-bracket">{</span>` +
          (isEmpty ? `<span class="jv-bracket">}</span>` : `<span class="jv-size">${keys.length} keys</span>`),
          depth
        );
        lines.push(openLine);

        if (!isEmpty) {
          const childContainer = document.createElement('div');
          childContainer.className = 'jv-children';

          keys.forEach((k, i) => {
            const childLines = renderValue(val[k], depth + 1, k);
            childLines.forEach(line => childContainer.appendChild(line));
            if (i < keys.length - 1) {
              const lastLine = childContainer.lastChild;
              if (lastLine.classList && lastLine.classList.contains('jv-line')) {
                lastLine.querySelector('.jv-content').innerHTML += '<span class="jv-comma">,</span>';
              } else {
                // 是 container，找最后一个实际行
                const actualLines = lastLine.querySelectorAll('.jv-line');
                if (actualLines.length > 0) {
                  actualLines[actualLines.length - 1].querySelector('.jv-content').innerHTML += '<span class="jv-comma">,</span>';
                }
              }
            }
          });

          const closeLine = createLine(`<span class="jv-bracket">}</span>`, depth);
          childContainer.appendChild(closeLine);

          const toggle = openLine.querySelector('.jv-toggle');
          toggle.onclick = () => {
            if (childContainer.style.display === 'none') {
              childContainer.style.display = 'block';
              toggle.textContent = '−';
              toggle.classList.remove('collapsed');
              openLine.querySelector('.jv-size').style.display = 'none';
            } else {
              childContainer.style.display = 'none';
              toggle.textContent = '+';
              toggle.classList.add('collapsed');
              openLine.querySelector('.jv-size').style.display = 'inline';
            }
          };

          lines.push(childContainer);
        }
      }

      return lines;
    }

    const lines = renderValue(data, 0);
    lines.forEach(line => viewer.appendChild(line));

    return viewer;
  }

  function clearSearchHighlights() {
    // 清除纯文本模式的高亮
    const highlights = output.querySelectorAll('.search-highlight');
    highlights.forEach(h => {
      h.outerHTML = h.textContent;
    });

    // 清除树形视图的高亮
    const treeHighlights = outputWrapper.querySelectorAll('.jv-search-highlight');
    treeHighlights.forEach(el => {
      const parent = el.parentNode;
      while (el.firstChild) {
        parent.insertBefore(el.firstChild, el);
      }
      parent.removeChild(el);
    });

    currentMatches = [];
    currentMatchIndex = -1;
    searchStats.textContent = '';
  }

  searchInput.addEventListener('input', () => {
    clearSearchHighlights();
    const query = searchInput.value.trim();
    if (!query) return;

    const viewer = outputWrapper.querySelector('.json-viewer');

    if (viewer) {
      // 树形视图搜索
      searchInTreeView(viewer, query);
    } else if (output.style.display !== 'none') {
      // 纯文本搜索
      searchInPlainText(query);
    }
  });

  function searchInTreeView(viewer, query) {
    const regex = new RegExp(escapeRegex(query), 'gi');
    const matches = [];

    // 对每一行的 .jv-content 进行搜索
    viewer.querySelectorAll('.jv-content').forEach(content => {
      const fullText = content.textContent;

      // 检查整行文本是否包含搜索词
      if (!regex.test(fullText)) return;
      regex.lastIndex = 0;

      // 收集所有文本节点及其在整行中的偏移量
      const textNodes = [];
      let offset = 0;

      function collectTextNodes(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent;
          if (text) {
            textNodes.push({ node, start: offset, end: offset + text.length, text });
            offset += text.length;
          }
        } else {
          Array.from(node.childNodes).forEach(child => collectTextNodes(child));
        }
      }

      collectTextNodes(content);

      // 找出所有匹配位置
      let match;
      regex.lastIndex = 0;
      while ((match = regex.exec(fullText)) !== null) {
        const matchStart = match.index;
        const matchEnd = match.index + match[0].length;

        // 找到匹配跨越的所有文本节点
        const affectedNodes = textNodes.filter(tn =>
          !(tn.end <= matchStart || tn.start >= matchEnd)
        );

        affectedNodes.forEach((tn, idx) => {
          const nodeMatchStart = Math.max(0, matchStart - tn.start);
          const nodeMatchEnd = Math.min(tn.text.length, matchEnd - tn.start);

          if (nodeMatchStart >= nodeMatchEnd) return;

          const before = tn.text.slice(0, nodeMatchStart);
          const matched = tn.text.slice(nodeMatchStart, nodeMatchEnd);
          const after = tn.text.slice(nodeMatchEnd);

          const fragment = document.createDocumentFragment();

          if (before) {
            fragment.appendChild(document.createTextNode(before));
          }

          const mark = document.createElement('mark');
          mark.className = 'jv-search-highlight';
          mark.textContent = matched;
          fragment.appendChild(mark);

          // 只在第一个节点添加到 matches（避免重复）
          if (idx === 0) {
            matches.push(mark);
          }

          if (after) {
            fragment.appendChild(document.createTextNode(after));
          }

          tn.node.parentNode.replaceChild(fragment, tn.node);
        });
      }
    });

    if (matches.length > 0) {
      currentMatches = matches;
      currentMatchIndex = 0;
      currentMatches[0].classList.add('current');
      currentMatches[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
      searchStats.textContent = `${currentMatchIndex + 1} / ${currentMatches.length}`;
    }
  }

  function searchInPlainText(query) {
    const text = output.textContent;
    const regex = new RegExp(escapeRegex(query), 'gi');
    let match;
    const matches = [];

    while ((match = regex.exec(text)) !== null) {
      matches.push(match.index);
    }

    if (matches.length > 0) {
      const highlighted = text.replace(regex, '<mark class="search-highlight">$&</mark>');
      output.innerHTML = highlighted;

      currentMatches = Array.from(output.querySelectorAll('.search-highlight'));
      currentMatchIndex = 0;
      if (currentMatches[0]) {
        currentMatches[0].classList.add('current');
        currentMatches[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
      }

      searchStats.textContent = `${currentMatchIndex + 1} / ${currentMatches.length}`;
    }
  }

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (currentMatches.length === 0) return;

      currentMatches[currentMatchIndex].classList.remove('current');
      if (e.shiftKey) {
        currentMatchIndex = (currentMatchIndex - 1 + currentMatches.length) % currentMatches.length;
      } else {
        currentMatchIndex = (currentMatchIndex + 1) % currentMatches.length;
      }
      currentMatches[currentMatchIndex].classList.add('current');
      currentMatches[currentMatchIndex].scrollIntoView({ block: 'center', behavior: 'smooth' });
      searchStats.textContent = `${currentMatchIndex + 1} / ${currentMatches.length}`;
    }
  });

  container.querySelector('#fmt-format').onclick = () => run(v => window.alienAPI.formatJSON(v, 2), true);
  container.querySelector('#fmt-minify').onclick = () => run(v => window.alienAPI.minifyJSON(v), false);
  container.querySelector('#fmt-validate').onclick = () => run(v => window.alienAPI.validateJSON(v), false);
  container.querySelector('#fmt-clear').onclick = () => {
    input.value = '';
    output.style.display = 'block';
    output.textContent = '';
    const oldTree = outputWrapper.querySelector('.json-viewer');
    if (oldTree) oldTree.remove();
    searchInput.value = '';
    searchStats.textContent = '';
    errorContext.classList.add('hidden');
    errorContext.innerHTML = '';
    clearSearchHighlights();
    notify('success', '已清空');
  };

  return () => {};
}

function showErrorContext(container, errorInfo) {
  container.classList.remove('hidden');

  const header = document.createElement('div');
  header.className = 'error-header';
  header.innerHTML = icon('alert-triangle', 16);
  const headerText = document.createElement('span');
  headerText.textContent = `错误位置：第 ${errorInfo.errorLine} 行，第 ${errorInfo.errorColumn} 列`;
  header.appendChild(headerText);
  container.appendChild(header);

  const codeBlock = document.createElement('div');
  codeBlock.className = 'error-code';

  errorInfo.errorContext.forEach(line => {
    const lineDiv = document.createElement('div');
    lineDiv.className = line.isError ? 'code-line error-line' : 'code-line';

    const lineNum = document.createElement('span');
    lineNum.className = 'line-num';
    lineNum.textContent = line.lineNum;

    const lineContent = document.createElement('span');
    lineContent.className = 'line-content';
    lineContent.textContent = line.content;

    lineDiv.appendChild(lineNum);
    lineDiv.appendChild(lineContent);
    codeBlock.appendChild(lineDiv);

    if (line.isError && line.errorColumn !== null) {
      const indicator = document.createElement('div');
      indicator.className = 'error-indicator';
      const spaces = ' '.repeat(String(line.lineNum).length + line.errorColumn);
      indicator.textContent = spaces + '^ 这里有问题';
      codeBlock.appendChild(indicator);
    }
  });

  container.appendChild(codeBlock);
}

export function unmount() {}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
