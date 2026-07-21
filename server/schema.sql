-- geo_toolkit 数据库 schema
-- 用 utf8mb4 以支持 emoji / 中文 / 各类符号

CREATE DATABASE IF NOT EXISTS geo_toolkit CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE geo_toolkit;

-- 主表:一次 GEO 优化运行的概要
-- 记录原始来源、6 维评分对比、最终标题摘要、关键词,以及"使用模式"等可检索字段
CREATE TABLE IF NOT EXISTS optimization_records (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source_url VARCHAR(1024)   NOT NULL DEFAULT '',
  input_mode ENUM('url','manual') NOT NULL DEFAULT 'url',
  original_title VARCHAR(512) NOT NULL DEFAULT '',
  optimized_title VARCHAR(512) NOT NULL DEFAULT '',
  keywords VARCHAR(1024) NOT NULL DEFAULT '',
  ai_provider VARCHAR(64) NOT NULL DEFAULT 'cc',
  use_ai TINYINT(1) NOT NULL DEFAULT 0,

  -- 分数对比(0-100,允许 NULL 表示未评)
  original_score TINYINT UNSIGNED NULL,
  optimized_score TINYINT UNSIGNED NULL,
  delta_score SMALLINT NULL,

  -- 6 维诊断(优化后)
  completeness   TINYINT UNSIGNED NULL,
  richness       TINYINT UNSIGNED NULL,
  freshness      TINYINT UNSIGNED NULL,
  authority      TINYINT UNSIGNED NULL,
  compatibility  TINYINT UNSIGNED NULL,
  ai_readability TINYINT UNSIGNED NULL,

  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  deleted_at DATETIME NULL COMMENT '逻辑删除时间',
  PRIMARY KEY (id),
  KEY idx_created_at (created_at),
  KEY idx_source_url (source_url(255)),
  KEY idx_is_deleted (is_deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='GEO 优化运行主记录';

-- 分块表:把一次优化的各产出(标题候选 / 优化正文 / TL;DR / FAQ / Schema / llms.txt / 改动点 / SEO 建议)
-- 拆开存储以便单独读取与重生成时增量更新
-- block_kind:title | content | tldr | faqs | schema | llms | changes | suggestions
-- payload:JSON 序列化的内容(对象 / 数组 / 字符串 均可)
CREATE TABLE IF NOT EXISTS optimization_blocks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  record_id BIGINT UNSIGNED NOT NULL,
  block_kind VARCHAR(32) NOT NULL,
  payload LONGTEXT NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_record_block (record_id, block_kind),
  CONSTRAINT fk_block_record FOREIGN KEY (record_id) REFERENCES optimization_records (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='一次优化的各分块内容(JSON 序列化)';

-- 反馈表:用户对该次优化的实际效果反馈,供后续大模型读取学习
-- effect_rating:1-5;use_for_training:是否同意作为模型训练样本
CREATE TABLE IF NOT EXISTS optimization_feedbacks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  record_id BIGINT UNSIGNED NOT NULL,
  effect_rating TINYINT UNSIGNED NULL,
  effect_note TEXT NOT NULL,
  use_for_training TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_record_id (record_id),
  CONSTRAINT fk_feedback_record FOREIGN KEY (record_id) REFERENCES optimization_records (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='用户对该次优化的实际效果反馈(供后续大模型读取)';

-- 知识库文件:用户上传的 md/txt/docx,内容会以"优化方向指导"注入到提示词
-- extracted_text 是解析后的纯文本(全文快照);is_active 控制是否参与拼接
-- is_deleted 用于逻辑删除;强制删除(?hard=1)才走物理 DELETE + 磁盘清理
CREATE TABLE IF NOT EXISTS knowledge_files (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  filename VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(128) NOT NULL DEFAULT '',
  file_ext VARCHAR(16) NOT NULL DEFAULT '',
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  storage_path VARCHAR(1024) NOT NULL,
  extracted_text LONGTEXT NOT NULL,
  char_count INT UNSIGNED NOT NULL DEFAULT 0,
  chunk_count INT UNSIGNED NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0 COMMENT '逻辑删除标记',
  deleted_at DATETIME NULL COMMENT '逻辑删除时间',
  note VARCHAR(512) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_is_active (is_active),
  KEY idx_created_at (created_at),
  KEY idx_kf_is_deleted (is_deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='GEO 优化知识库文件(md/txt/docx),启用后拼入提示词';

-- 知识库分块:每个文件按标题/段落拆成若干片段
-- 后续可做:向量检索、按标签定向注入(只挑"禁用词"块给 Schema 阶段等)
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  file_id BIGINT UNSIGNED NOT NULL,
  seq INT UNSIGNED NOT NULL COMMENT '文件内顺序',
  heading VARCHAR(512) NOT NULL DEFAULT '' COMMENT '所属标题',
  content TEXT NOT NULL COMMENT '分块正文',
  char_count INT UNSIGNED NOT NULL DEFAULT 0,
  tags VARCHAR(255) NOT NULL DEFAULT '' COMMENT '逗号分隔标签',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_kc_file_id (file_id),
  KEY idx_kc_file_seq (file_id, seq),
  CONSTRAINT fk_kc_file FOREIGN KEY (file_id) REFERENCES knowledge_files (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='知识库文件解析后的分块内容';

-- ============================================================================
-- 文章审核系统
-- ============================================================================

-- users:审核系统账号,角色决定可见/可操作范围
--   medical → 一审(pending → medical_approved / medical_rejected)
--   legal   → 二审(medical_approved → legal_approved / legal_rejected)
--   pr      → 只读,只能看已过任意一审的文章
--   admin   → 预留
CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(64) NOT NULL,
  display_name VARCHAR(64) NOT NULL DEFAULT '',
  role ENUM('medical','legal','pr','admin') NOT NULL,
  password_hash VARCHAR(255) NOT NULL COMMENT 'scrypt: <salt>:<hash>',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='审核系统用户表';

-- user_sessions:登录 token(避免上 jwt 依赖,简单够用)
CREATE TABLE IF NOT EXISTS user_sessions (
  token VARCHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (token),
  KEY idx_us_user (user_id),
  KEY idx_us_expires (expires_at),
  CONSTRAINT fk_us_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='登录 token';

-- articles:文章知识库主表
-- 状态机: pending → medical_approved → legal_approved
--          \→ medical_rejected     \→ legal_rejected
-- is_valid 冗余,只有 legal_approved 时 = 1,方便外部只查有效文章
-- content_blocks: JSON 数组 [{type:"text",content} | {type:"image",imagePrompt,alt,caption}]
CREATE TABLE IF NOT EXISTS articles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(512) NOT NULL,
  summary VARCHAR(1024) NOT NULL DEFAULT '',
  content_blocks LONGTEXT NOT NULL COMMENT 'JSON: 文本+图片 blocks(当前版本快照)',
  current_revision_id BIGINT UNSIGNED NULL COMMENT '当前生效版本 → article_revisions.id',
  revision_count INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '版本总数',
  keywords VARCHAR(1024) NOT NULL DEFAULT '',
  style VARCHAR(64) NOT NULL DEFAULT '',
  angle VARCHAR(256) NOT NULL DEFAULT '',
  source_file_ids VARCHAR(512) NOT NULL DEFAULT '' COMMENT '逗号分隔的 knowledge_files id',
  status ENUM('pending','medical_approved','medical_rejected','legal_approved','legal_rejected')
    NOT NULL DEFAULT 'pending',
  is_valid TINYINT(1) NOT NULL DEFAULT 0,
  created_by VARCHAR(64) NOT NULL DEFAULT 'system',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_a_status (status),
  KEY idx_a_valid (is_valid),
  KEY idx_a_created (created_at),
  KEY idx_a_current_rev (current_revision_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='文章知识库主表';

-- 文章版本历史:每次 AI 修改产生一个新 revision
-- revision_no 从 1 开始,revision 1 = 初始版本(创建时插入)
CREATE TABLE IF NOT EXISTS article_revisions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  article_id BIGINT UNSIGNED NOT NULL,
  revision_no INT UNSIGNED NOT NULL COMMENT '文章内递增版本号,从 1 开始',
  title VARCHAR(512) NOT NULL,
  summary VARCHAR(1024) NOT NULL DEFAULT '',
  content_blocks LONGTEXT NOT NULL,
  reason ENUM('initial','ai_revise','manual_edit') NOT NULL DEFAULT 'initial',
  reason_comment TEXT NOT NULL COMMENT '本次改版的说明(通常是审核意见)',
  created_by_user_id BIGINT UNSIGNED NULL,
  created_by VARCHAR(64) NOT NULL DEFAULT 'system',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_article_revno (article_id, revision_no),
  KEY idx_arv_article (article_id),
  KEY idx_arv_created (created_at),
  CONSTRAINT fk_arv_article FOREIGN KEY (article_id) REFERENCES articles (id) ON DELETE CASCADE,
  CONSTRAINT fk_arv_user FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='文章版本历史';

-- article_reviews:每次审核动作留痕
-- action:approve / reject / revise(revise = 意见触发了 AI 修改)
-- triggered_revision_id:如果本次意见触发了新版本,记录版本 id
CREATE TABLE IF NOT EXISTS article_reviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  article_id BIGINT UNSIGNED NOT NULL,
  reviewer_id BIGINT UNSIGNED NOT NULL,
  reviewer_role ENUM('medical','legal','pr','admin') NOT NULL,
  stage ENUM('medical','legal') NOT NULL,
  action ENUM('approve','reject','revise') NOT NULL,
  comment TEXT NOT NULL,
  from_status VARCHAR(32) NOT NULL,
  to_status VARCHAR(32) NOT NULL,
  triggered_revision_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ar_article (article_id),
  KEY idx_ar_reviewer (reviewer_id),
  KEY idx_ar_trig_rev (triggered_revision_id),
  CONSTRAINT fk_ar_article FOREIGN KEY (article_id) REFERENCES articles (id) ON DELETE CASCADE,
  CONSTRAINT fk_ar_reviewer FOREIGN KEY (reviewer_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_ar_trig_rev FOREIGN KEY (triggered_revision_id) REFERENCES article_revisions (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='审核动作留痕';

-- ============================================================================
-- AI GEO Monitor 推送接口(PUSH_API.md v1)
-- ============================================================================

-- 主表:一次批次推送
-- batch_id 是业务幂等键;重试同 batch_id 只入库一次
CREATE TABLE IF NOT EXISTS geo_batches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id VARCHAR(128) NOT NULL,
  batch_time DATETIME NOT NULL,
  finished_at DATETIME NULL,
  trigger_kind ENUM('manual','schedule','api','other') NOT NULL DEFAULT 'other',
  schedule_key VARCHAR(128) NOT NULL DEFAULT '',
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'default',
  workspace_name VARCHAR(255) NOT NULL DEFAULT '',
  extension_version VARCHAR(32) NOT NULL DEFAULT '',
  user_agent VARCHAR(255) NOT NULL DEFAULT '',
  tz VARCHAR(64) NOT NULL DEFAULT '',
  tz_offset INT NOT NULL DEFAULT 0,
  total_platforms INT UNSIGNED NOT NULL DEFAULT 0,
  total_stages INT UNSIGNED NOT NULL DEFAULT 0,
  total_questions INT UNSIGNED NOT NULL DEFAULT 0,
  total_results INT UNSIGNED NOT NULL DEFAULT 0,
  success_count INT UNSIGNED NOT NULL DEFAULT 0,
  error_count INT UNSIGNED NOT NULL DEFAULT 0,
  duration_sec INT UNSIGNED NOT NULL DEFAULT 0,
  config_snapshot LONGTEXT NULL,
  summary_json LONGTEXT NULL,
  metrics_json LONGTEXT NULL,
  client_ip VARCHAR(64) NOT NULL DEFAULT '',
  trace_id VARCHAR(128) NOT NULL DEFAULT '',
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_batch_id (batch_id),
  KEY idx_batch_time (batch_time),
  KEY idx_tenant (tenant_id),
  KEY idx_trigger (trigger_kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='GEO 推送批次主表';

CREATE TABLE IF NOT EXISTS geo_batch_funnel (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id VARCHAR(128) NOT NULL,
  stage_id VARCHAR(64) NOT NULL,
  stage_name VARCHAR(128) NOT NULL DEFAULT '',
  focus VARCHAR(32) NOT NULL DEFAULT '',
  label VARCHAR(128) NOT NULL DEFAULT '',
  value DOUBLE NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_bf_batch_stage (batch_id, stage_id),
  KEY idx_bf_batch (batch_id),
  CONSTRAINT fk_bf_batch FOREIGN KEY (batch_id) REFERENCES geo_batches (batch_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='GEO 批次漏斗';

CREATE TABLE IF NOT EXISTS geo_batch_keyword_metrics (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id VARCHAR(128) NOT NULL,
  stage_id VARCHAR(64) NOT NULL,
  keyword VARCHAR(255) NOT NULL,
  keyword_type ENUM('brand','competitor','other') NOT NULL DEFAULT 'other',
  total_questions INT UNSIGNED NOT NULL DEFAULT 0,
  exposure_count INT UNSIGNED NOT NULL DEFAULT 0,
  exposure_rate DOUBLE NULL,
  recommend_count INT UNSIGNED NULL,
  recommend_rate DOUBLE NULL,
  avg_rank DOUBLE NULL,
  positive_rate DOUBLE NULL,
  guidance_rate DOUBLE NULL,
  first_mentioned_rate DOUBLE NULL,
  extra_json LONGTEXT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_bkm (batch_id, stage_id, keyword),
  KEY idx_bkm_batch (batch_id),
  KEY idx_bkm_keyword (keyword),
  CONSTRAINT fk_bkm_batch FOREIGN KEY (batch_id) REFERENCES geo_batches (batch_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='GEO 批次 × 阶段 × 关键词聚合';

CREATE TABLE IF NOT EXISTS geo_results (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id VARCHAR(128) NOT NULL,
  result_id VARCHAR(128) NOT NULL,
  stage_id VARCHAR(64) NOT NULL,
  stage_name VARCHAR(128) NOT NULL DEFAULT '',
  analysis_focus VARCHAR(32) NOT NULL DEFAULT '',
  platform_key VARCHAR(64) NOT NULL DEFAULT '',
  platform_name VARCHAR(128) NOT NULL DEFAULT '',
  question TEXT NOT NULL,
  search_query TEXT NULL,
  answer LONGTEXT NULL,
  answer_length INT UNSIGNED NULL,
  search_results_json LONGTEXT NULL,
  stage_metrics_json LONGTEXT NULL,
  citations_json LONGTEXT NULL,
  timestamp DATETIME NULL,
  error_message TEXT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_batch_result (batch_id, result_id),
  KEY idx_gr_batch (batch_id),
  KEY idx_gr_stage (batch_id, stage_id),
  KEY idx_gr_platform (batch_id, platform_key),
  CONSTRAINT fk_gr_batch FOREIGN KEY (batch_id) REFERENCES geo_batches (batch_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='GEO 逐条问答结果';

CREATE TABLE IF NOT EXISTS geo_result_keyword_analysis (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id VARCHAR(128) NOT NULL,
  result_id VARCHAR(128) NOT NULL,
  keyword VARCHAR(255) NOT NULL,
  keyword_type ENUM('brand','competitor','other') NOT NULL DEFAULT 'other',
  mentioned TINYINT(1) NOT NULL DEFAULT 0,
  mention_count INT UNSIGNED NOT NULL DEFAULT 0,
  mention_position VARCHAR(32) NOT NULL DEFAULT '',
  is_first_mentioned TINYINT(1) NOT NULL DEFAULT 0,
  mention_context VARCHAR(64) NOT NULL DEFAULT '',
  is_recommended TINYINT(1) NULL,
  recommendation_strength VARCHAR(32) NULL,
  scenario_relevance VARCHAR(32) NULL,
  sentiment VARCHAR(32) NULL,
  factual_accuracy VARCHAR(32) NULL,
  tone VARCHAR(32) NULL,
  recommendation_rank INT NULL,
  comparison_fairness VARCHAR(32) NULL,
  action_guidance TINYINT(1) NULL,
  information_accuracy VARCHAR(32) NULL,
  next_step_clarity VARCHAR(32) NULL,
  context TEXT NULL,
  extra_json LONGTEXT NULL,
  PRIMARY KEY (id),
  KEY idx_grka_result (batch_id, result_id),
  KEY idx_grka_keyword (keyword),
  CONSTRAINT fk_grka_batch FOREIGN KEY (batch_id) REFERENCES geo_batches (batch_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='GEO 结果级 × 关键词分析';

-- 文章知识库:审核通过且被显式启用的文章的快照
-- 独立于 articles(审核流水),用于 GEOWriter 混合注入
CREATE TABLE IF NOT EXISTS article_kb (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source_article_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(512) NOT NULL,
  summary VARCHAR(1024) NOT NULL DEFAULT '',
  content_blocks LONGTEXT NOT NULL,
  keywords VARCHAR(1024) NOT NULL DEFAULT '',
  char_count INT UNSIGNED NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at DATETIME NULL,
  added_by_user_id BIGINT UNSIGNED NULL,
  added_by VARCHAR(64) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_source (source_article_id),
  KEY idx_akb_is_active (is_active),
  KEY idx_akb_deleted (is_deleted),
  CONSTRAINT fk_akb_article FOREIGN KEY (source_article_id) REFERENCES articles (id) ON DELETE CASCADE,
  CONSTRAINT fk_akb_user FOREIGN KEY (added_by_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='文章知识库:审核通过并启用的文章,供 GEOWriter 混合注入';

-- AI 生成图片元数据(磁盘文件在 server/generated-images/)
CREATE TABLE IF NOT EXISTS generated_images (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  filename VARCHAR(255) NOT NULL,
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ext VARCHAR(16) NOT NULL DEFAULT '.png',
  source VARCHAR(16) NOT NULL DEFAULT 'b64' COMMENT 'b64 | url',
  note VARCHAR(512) NOT NULL DEFAULT '',
  -- OSS:storage='oss' 时 url 为 CDN 绝对地址,oss_key 为 object key;storage='local' 时走本地静态托管
  storage VARCHAR(8) NOT NULL DEFAULT 'local' COMMENT 'local | oss',
  oss_key VARCHAR(512) NOT NULL DEFAULT '' COMMENT 'OSS object key(storage=oss 时有值)',
  url VARCHAR(1024) NOT NULL DEFAULT '' COMMENT '绝对访问 URL(OSS CDN);本地存储时为空',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_filename (filename),
  KEY idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='AI 生成图片元数据';

-- 图片资源库(用户上传的公司图例 / 设备图 / 素材)
-- 与 generated_images 分开:后者是模型跑出来的即时图,前者是运营手工维护的固定素材
-- 磁盘文件在 server/asset-images/
CREATE TABLE IF NOT EXISTS asset_images (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL DEFAULT '' COMMENT '展示名(默认为原始文件名)',
  filename VARCHAR(255) NOT NULL COMMENT '磁盘上的实际文件名(带前缀)',
  ext VARCHAR(16) NOT NULL DEFAULT '.png',
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  mime VARCHAR(64) NOT NULL DEFAULT '',
  width INT UNSIGNED NOT NULL DEFAULT 0,
  height INT UNSIGNED NOT NULL DEFAULT 0,
  tags VARCHAR(255) NOT NULL DEFAULT '' COMMENT '逗号分隔标签,便于筛选',
  note VARCHAR(512) NOT NULL DEFAULT '',
  -- OSS:storage='oss' 时 url 为 CDN 绝对地址,oss_key 为 object key;storage='local' 时走本地静态托管
  storage VARCHAR(8) NOT NULL DEFAULT 'local' COMMENT 'local | oss',
  oss_key VARCHAR(512) NOT NULL DEFAULT '' COMMENT 'OSS object key(storage=oss 时有值)',
  url VARCHAR(1024) NOT NULL DEFAULT '' COMMENT '绝对访问 URL(OSS CDN);本地存储时为空',
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_asset_filename (filename),
  KEY idx_asset_deleted (is_deleted),
  KEY idx_asset_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='图片资源库:公司图例 / 设备图 / 品牌素材';
