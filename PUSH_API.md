# AI GEO Monitor — 数据推送接口规范

> 版本:v1
> 用途:Chrome 扩展在每次监测任务结束后(手动或定时),把结构化结果 POST 给后端服务持久化。
> 目标读者:后端接口 & 数据库建表方。
> 生效端:`lib/push-client.js`(前端)。

---

## 1. 总览

| 项 | 值 |
|---|---|
| 协议 | HTTPS |
| 方法 | `POST` |
| Content-Type | `application/json; charset=utf-8` |
| 幂等键 | `batch_id`(UUID,前端生成,重试保持一致) |
| 编码 | UTF-8 |
| 单次最大 body | 建议 ≤ 8 MB(超出前端会分片) |
| 鉴权 | 三选一:`Bearer Token` / `X-API-Key` / HMAC-SHA256 |
| 重试 | 前端指数退避:1s / 4s / 16s,最多 3 次,`5xx` / 网络错误 / `429` 才重试 |

---

## 2. Endpoints

### 2.1 主上报接口

```
POST {baseUrl}/api/v1/geo/batches
```

一次调用 = 一批监测结果(一次 runMonitoring 产出),包含**汇总 metrics + 逐条 raw results**。后端应按 `batch_id` 做幂等去重。

### 2.2 健康检查(可选,前端"测试连接"按钮用)

```
GET {baseUrl}/api/v1/geo/ping
```

期望返回 `200 { "ok": true, "server_time": "..." }`。

### 2.3 分片上传(可选,body 过大时用)

```
POST {baseUrl}/api/v1/geo/batches/{batch_id}/chunks
```

只在单次结果 > 8 MB 时使用。前端把 `raw_results` 拆多次 POST,最后一片带 `finalize: true`。**MVP 阶段可以先不实现**,前端会先把整批一次发。

---

## 3. Headers

| Header | 必填 | 说明 |
|---|---|---|
| `Content-Type` | ✅ | `application/json; charset=utf-8` |
| `Authorization` | 条件 | `Bearer <token>` 模式时使用 |
| `X-API-Key` | 条件 | 简单 apiKey 模式时使用 |
| `X-Client` | ✅ | 固定 `ai-geo-monitor-ext` |
| `X-Client-Version` | ✅ | 扩展版本号,如 `1.0.0` |
| `X-Batch-Id` | ✅ | 与 body.batch_id 一致,方便日志/幂等 |
| `X-Timestamp` | 条件 | HMAC 模式必填,秒级 Unix 时间戳,如 `1731412800` |
| `X-Signature` | 条件 | HMAC 模式必填,见 §5 |
| `X-Trace-Id` | ⛔ | 可选,前端 UUID,便于串日志 |

---

## 4. 请求 Body(JSON Schema)

### 4.1 顶层结构

```jsonc
{
  "batch_id": "b_20260714T093000_5f8a",   // 唯一 id,幂等键
  "batch_time": "2026-07-14T09:30:00+08:00", // 本批开始时间(ISO 8601)
  "finished_at": "2026-07-14T10:12:45+08:00",// 本批结束时间
  "trigger": "schedule",                     // manual | schedule | api
  "schedule_key": "daily-09:00",             // 可空;定时触发时给出 kind-time 组合
  "client": {
    "extension_version": "1.0.0",
    "user_agent": "Chrome/126.0",
    "tz": "Asia/Shanghai",
    "tz_offset": 480                         // 分钟
  },
  "workspace": {                             // 项目/租户信息(可选,后端多租户时用)
    "tenant_id": "default",
    "workspace_name": "鹰瞳-哺光仪-2026Q3"
  },
  "config_snapshot": { /* §4.2 */ },
  "summary": { /* §4.3 */ },
  "metrics": { /* §4.4 */ },
  "raw_results": [ /* §4.5 */ ]
}
```

### 4.2 config_snapshot(触发本批时的配置快照)

保存关键配置,方便后端还原"当时按哪些关键词/问题跑的"。

```jsonc
{
  "platforms": ["baidu", "doubao", "deepseek", "qianwen", "yuanbao"],
  "global_brand_keywords": ["鹰瞳PBM", "鹰瞳"],
  "global_competitor_keywords": ["艾尔兴", "叶黄素"],
  "stages": [
    {
      "id": "category",
      "name": "品类认知",
      "analysis_focus": "exposure",        // exposure|scenario|sentiment|ranking|conversion
      "enabled": true,
      "questions": ["孩子近视了怎么办", "..."],
      "extra_brand_keywords": [],
      "extra_competitor_keywords": []
    }
  ],
  "llm": {                                 // 只发元信息,绝不发 apiKey
    "base_url": "https://api.deepseek.com/",
    "model": "deepseek-v4-flash"
  },
  "task_interval_sec": 30
}
```

### 4.3 summary(顶层看板值,后端可直接落库)

```jsonc
{
  "total_platforms": 5,
  "total_stages": 5,
  "total_questions": 25,
  "total_results": 125,           // 阶段数 × 问题数 × 平台数
  "success_count": 121,
  "error_count": 4,
  "duration_sec": 2565,
  "funnel": [                     // 与仪表盘漏斗一致
    { "stage_id": "category",        "stage_name": "品类认知", "focus": "exposure",   "label": "品牌曝光率", "value": 0.62 },
    { "stage_id": "brand_recommend", "stage_name": "品牌推荐", "focus": "scenario",   "label": "推荐率",     "value": 0.48 },
    { "stage_id": "brand_eval",      "stage_name": "品牌评估", "focus": "sentiment",  "label": "情感评分",   "value": 0.32 },
    { "stage_id": "competitive",     "stage_name": "竞品对比", "focus": "ranking",    "label": "平均排名",   "value": 1.8 },
    { "stage_id": "conversion",      "stage_name": "行动转化", "focus": "conversion", "label": "引导率",     "value": 0.44 }
  ]
}
```

### 4.4 metrics(逐阶段 × 逐关键词聚合)

这块是 `lib/metrics.js` `calculateMetrics()` 输出的透传,包含 `byStage` + `crossStage`,后端可完整存 JSON,也可拆表。

```jsonc
{
  "by_stage": {
    "category": {
      "stage_id": "category",
      "stage_name": "品类认知",
      "analysis_focus": "exposure",
      "total_questions": 5,
      "total_results": 25,
      "keyword_metrics": {
        "鹰瞳PBM": {
          "keyword": "鹰瞳PBM",
          "type": "brand",                 // brand | competitor
          "total_questions": 25,
          "exposure_count": 15,
          "exposure_rate": 0.60,
          // 维度相关字段(取决于 analysis_focus):
          "position_breakdown":  { "opening": 3, "middle": 8, "closing": 4 },
          "context_breakdown":   { "direct_recommendation": 5, "category_listing": 6, "comparison": 2, "passing_mention": 2 },
          "first_mentioned_count": 4,
          "first_mentioned_rate": 0.27
          // scenario 维度会有:recommend_count/recommend_rate/strength_breakdown/relevance_breakdown/strong_rate
          // sentiment 维度会有:sentiment_breakdown/positive_rate/avg_trust_signals/avg_risk_signals/tone_breakdown
          // ranking 维度会有:recommend_count/recommend_rate/avg_rank/avg_advantages/avg_disadvantages/fairness_breakdown
          // conversion 维度会有:guidance_count/guidance_rate/avg_channels/accuracy_breakdown/clarity_breakdown
        }
        // ...其他关键词
      },
      "stage_specific": {                  // 阶段级 stage_metrics 聚合
        "avg_position_score": 2.1
      },
      "funnel": { "label": "品牌曝光率", "value": 0.62 }
    }
    // ...其他阶段
  },
  "cross_stage": {
    "stages": [
      { "stage_id": "category", "stage_name": "品类认知", "analysis_focus": "exposure",
        "funnel_label": "品牌曝光率", "funnel_value": 0.62 }
      // ...
    ]
  }
}
```

> **建表建议**:
> - `geo_batch(batch_id PK, ...)`
> - `geo_batch_funnel(batch_id, stage_id, focus, label, value)`
> - `geo_batch_keyword_metric(batch_id, stage_id, keyword, type, exposure_rate, recommend_rate, avg_rank, positive_rate, guidance_rate, extra JSONB)`
> - `geo_result(batch_id, result_id, ...)`(见 4.5)
> - `geo_result_keyword_analysis(result_id, keyword, mentioned, sentiment, is_recommended, recommendation_rank, ...)`
> - JSONB 存原始 breakdown / stage_metrics / citations,方便扩展新维度不改表结构。

### 4.5 raw_results(逐条问答明细)

每个"阶段 × 问题 × 平台"一条记录。数组长度 = summary.total_results。

```jsonc
{
  "result_id": "r_1731412500_ab12",
  "stage_id": "category",
  "stage_name": "品类认知",
  "analysis_focus": "exposure",
  "platform_key": "baidu",                // baidu | doubao | deepseek | qianwen | yuanbao
  "platform_name": "百度文心",
  "question": "孩子近视了怎么办",
  "search_query": "儿童近视防控 方法",     // AI 平台实际搜索用的查询(可能与 question 不同)
  "answer": "……AI 回答完整原文……",
  "answer_length": 1245,
  "search_results": [
    {
      "url": "https://example.com/a",
      "title": "近视防控指南",
      "snippet": "……",
      "site_name": "医学网"
    }
  ],
  "keywords_analysis": [
    {
      "keyword": "鹰瞳PBM",
      "type": "brand",
      "mentioned": true,
      "mention_count": 3,
      "mention_position": "opening",       // opening | middle | closing
      "is_first_mentioned": true,
      "context": "……原文句子……",
      // 以下字段取决于阶段 analysis_focus,LLM 生成
      "mention_context": "direct_recommendation",
      "is_recommended": true,
      "recommendation_strength": "strong",
      "scenario_relevance": "direct",
      "sentiment": "positive",
      "trust_signals": ["临床数据", "三甲医院背书"],
      "risk_signals": [],
      "factual_accuracy": "accurate",
      "tone": "endorsing",
      "recommendation_rank": 1,
      "advantages_mentioned": ["安全", "有效"],
      "disadvantages_mentioned": [],
      "comparison_fairness": "fair",
      "action_guidance": true,
      "channels_mentioned": ["官方旗舰店", "医院合作"],
      "information_accuracy": "accurate",
      "next_step_clarity": "clear"
    }
  ],
  "stage_metrics": {                       // LLM 输出的阶段级补充指标
    "position_score": 1                    // 1=前段, 2=中段, 3=后段, 0=未出现
    // 其他阶段会有:solution_completeness_score / overall_sentiment_score /
    //          total_competitors_mentioned / win_rate / conversion_path_complete
  },
  "citations": [
    { "source": "医学网", "url": "https://...", "type": "media" }
  ],
  "timestamp": "2026-07-14T09:35:12+08:00",
  "error": null                            // 有错时填错误消息,前端仍会推送这条记录
}
```

---

## 5. 鉴权(三选一,options 页可选)

### 5.1 Bearer Token(推荐,最简单)

```
Authorization: Bearer <token>
```

### 5.2 API Key

```
X-API-Key: <api-key>
```

### 5.3 HMAC-SHA256(推荐用于生产)

前端计算:

```
signBase = X-Timestamp + "\n" + method + "\n" + path + "\n" + sha256Hex(body)
X-Signature = "sha256=" + hmacSha256Hex(secret, signBase)
```

后端校验:同样算法 + 拒绝 `abs(now - X-Timestamp) > 300s`。

---

## 6. 响应

### 6.1 成功

```
HTTP/1.1 200 OK
Content-Type: application/json
```

```json
{
  "ok": true,
  "batch_id": "b_20260714T093000_5f8a",
  "accepted_at": "2026-07-14T10:12:46+08:00",
  "duplicated": false
}
```

`duplicated: true` = 已收到过同 batch_id,后端幂等丢弃,前端视为成功。

### 6.2 已接受但异步处理

```
HTTP/1.1 202 Accepted
```

前端同样视为成功。

### 6.3 错误

```
HTTP/1.1 4xx/5xx
```

```json
{ "ok": false, "error": { "code": "INVALID_SIGNATURE", "message": "..." } }
```

| Code | HTTP | 前端行为 |
|---|---|---|
| `INVALID_JSON` | 400 | 停止重试,记录并展示 |
| `MISSING_FIELD` | 400 | 停止重试 |
| `UNAUTHORIZED` | 401 | 停止重试 |
| `INVALID_SIGNATURE` | 401 | 停止重试 |
| `PAYLOAD_TOO_LARGE` | 413 | 走分片上报(§2.3);未实现则停止 |
| `RATE_LIMITED` | 429 | 指数退避,读 `Retry-After` header |
| `SERVER_ERROR` | 5xx | 指数退避重试 |

---

## 7. 前端行为约定

- 触发点:
  - 手动:options 页"立即推送"按钮
  - 自动:每次 `runMonitoring` 完成后,若 `push.enabled && push.autoPushOnFinish` 就推
  - 定时器:`schedule.kind` 支持 `interval / daily / weekly / monthly`,支持独立的"仅推送不跑监测"模式
- 幂等:同一次监测生成同一个 `batch_id`;重试保持一致
- 失败:落 `chrome.storage.local.pushHistory[]` (batch_id, status, attempts, lastError, ts),options 页可以看
- 敏感字段:`llm.api_key` **绝不推送**;`user_agent` 只发浏览器族/版本

---

## 8. Curl 样例(供后端调试)

```bash
curl -X POST https://api.yourhost.com/api/v1/geo/batches \
  -H "Content-Type: application/json; charset=utf-8" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "X-Client: ai-geo-monitor-ext" \
  -H "X-Client-Version: 1.0.0" \
  -H "X-Batch-Id: b_20260714T093000_5f8a" \
  --data @batch.json
```

---

## 9. 版本演进

- v1(2026-07-14)首版
- 新增字段以 additive 方式,后端应忽略未知字段
- 破坏性变更需 bump 到 v2:`/api/v2/geo/batches`

---
