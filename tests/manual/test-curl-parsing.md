# cURL 解析测试用例

## 测试 1: 简单 POST 请求（JSON 数据）
```bash
curl 'https://api.example.com/users' \
  -X POST \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer token123' \
  --data-raw '{"name":"John","age":30}'
```

**期望结果：**
- URL: `https://api.example.com/users`
- Method: `POST`
- Headers: 
  - `Content-Type: application/json`
  - `Authorization: Bearer token123`
- Body: `{"name":"John","age":30}`

---

## 测试 2: POST 请求（表单数据）
```bash
curl 'https://api.example.com/login' \
  -X POST \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data 'username=admin&password=12345'
```

**期望结果：**
- URL: `https://api.example.com/login`
- Method: `POST`
- Body: `username=admin&password=12345`

---

## 测试 3: POST 请求（多行 JSON）
```bash
curl "https://api.example.com/data" \
  -X POST \
  -H "Content-Type: application/json" \
  --data-raw '{
  "user": {
    "name": "Alice",
    "email": "alice@example.com"
  },
  "settings": {
    "theme": "dark"
  }
}'
```

**期望结果：**
- Body 应该包含完整的多行 JSON

---

## 测试 4: GET 请求（带查询参数）
```bash
curl 'https://api.example.com/search?q=test&page=1&limit=10' \
  -H 'Accept: application/json'
```

**期望结果：**
- URL: `https://api.example.com/search?q=test&page=1&limit=10`
- Method: `GET`
- Params 应该自动解析为：
  - `q: test`
  - `page: 1`
  - `limit: 10`

---

## 测试 5: POST 请求（转义字符）
```bash
curl 'https://api.example.com/message' \
  -X POST \
  --data-raw $'{"text":"Hello\\nWorld\\t!"}'
```

**期望结果：**
- Body: `{"text":"Hello\nWorld\t!"}` (转义字符应该被正确处理)

---

## 如何测试

1. 复制上面任意一个 curl 命令
2. 打开 AlienTestTools 的 Request 模块
3. 粘贴到输入框
4. 点击"解析 cURL"按钮
5. 检查各字段是否正确填充
