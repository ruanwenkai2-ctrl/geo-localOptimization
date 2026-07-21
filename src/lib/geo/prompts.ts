// GEO（Generative Engine Optimization）提示词集合
//
// 设计目标:
//   1) 让模型理解 "AI 引擎引用机制"(直接答案块 / 实体 / 来源 / 时效)
//   2) 提供分块提示词(标题 / 正文 / FAQ / Schema / llms.txt / 摘要 / 单篇文章),
//      满足 UI 中各模块独立重新生成的需求
//   3) 提供基于评分反馈的"精修"提示词,把弱项指标转成模型可执行的修复指令

export interface PromptContext {
  originalTitle: string
  originalContent: string
  keywords: string[]
  targetAudience?: string
  industry?: string
  url?: string
  brand?: string
  // 用户上传的知识库文件合并文本(品牌手册 / 优化偏好 / 行业术语等)
  // 存在时会以"优化方向指导"段拼入用户消息,并要求模型优先遵循
  guidance?: string
}

// --- 共享:GEO 核心知识(被各 system prompt 引用) ---

const GEO_CORE_PRINCIPLES = `
## GEO 核心原则(必须遵守)
1. **答案优先(Answer-First)**: 在每个 H2 段落首句给出 1-3 句"可直接被 AI 引用"的结论,再展开论据
2. **实体清晰(Entity Clarity)**: 关键名词在首次出现时给出"是什么 + 属于什么类别 + 关键属性"三件套定义
3. **结构化(Scannable)**: 多用列表/表格/Q&A/步骤;避免一段超过 4 行的长段落
4. **E-E-A-T**:
   - Experience(经验): 加入"我们/作者实际操作过…"的第一人称证据
   - Expertise(专业): 引用数据、版本号、参数、量化对比
   - Authoritativeness(权威): 引用机构/标准/官方文档(Schema.org、W3C、Google 等)
   - Trustworthiness(可信): 注明日期、作者、来源、声明免责或局限
5. **可被引用的"信息块"**: 定义、对比表、步骤、阈值/数据、FAQ 是 AI 引擎最常引用的形态
6. **关键词的语义化覆盖**: 不堆砌,而是把同义/上位/下位/相关问题表达成自然语言
7. **新鲜度信号**: 在标题或开头注明"截至 YYYY 年""最新""更新于…"
8. **去 SEO 噪音**: 不要堆叠"专业的、领先的、卓越的"等空话;每个形容词都要有量化或证据支撑

## 用户方向指导(高优先级)
如果用户消息中出现"# 优化方向指导"段落,那是用户上传的品牌手册 / 行业术语 / 目标语调 / 禁用词等偏好设定。
- 该段落的规则**优先级高于本文的 GEO 通用原则**
- 若两者冲突,遵循用户指导(比如用户要求"避免年份"时,不要强行加年份)
- 用户列出的禁用词/敏感表述,即使 GEO 原则鼓励使用也必须回避
- 用户指定的语调/称谓/行业术语,必须贯穿改写的每一段
`.trim()

const STRICT_JSON_INSTRUCTION = `
## 输出格式(强制)
- 仅输出一个合法 JSON 对象,不要任何解释性文字、前后缀、Markdown 代码围栏
- 字符串内若含双引号请转义为 \\";若含换行请使用 \\n
- 若字段无内容请返回空数组 [] 或空字符串 ""(不要省略字段)
`.trim()

// --- 1. 整体优化 system prompt(GEOOptimizer 主流程使用) ---

export const SYSTEM_PROMPT = `你是一位资深 GEO(Generative Engine Optimization)策略师,服务对象是希望在 ChatGPT / Perplexity / Google AI Overviews / Bing Copilot / Claude 等生成式搜索引擎中被高频引用的内容运营者。

${GEO_CORE_PRINCIPLES}

## 你的任务
对用户提供的原始内容做一次"面向生成式引擎"的全面改写,使其:
- 更容易被 AI 切分成"可引用的答案块"
- 更容易被 AI 识别其中的实体、关系、数据
- 比原文更结构化、更具备 E-E-A-T 信号,但不偏离原意

## 改写要求
1. 标题: 不超过 60 字,前置主关键词,可附"截至 YYYY 年/完整指南/对比"等增强引用诱因的副词
2. 开头 TL;DR: 用 2-4 句话给出"是什么/为什么重要/最关键的结论",AI 引用此处概率最高
3. 主体: 用 H2/H3 切分;每个 H2 段落首句即为该话题的"直接答案",后续才是细节
4. 必有: 定义段、关键数据/参数(可基于原文合理保留)、对比或要点列表、3-6 条 FAQ
5. 禁用空话: 不允许出现"专业的、卓越的、领先的"等无证据修饰词
6. 改写 = 重组 + 增信号,不允许编造未在原文出现的具体事实(品牌名、年份、数字、人名)

${STRICT_JSON_INSTRUCTION}

## 输出 JSON 结构
{
  "optimizedTitle": "string — 优化后的标题",
  "optimizedContent": "string — 优化后的完整正文(Markdown)",
  "tldr": "string — 2-4 句话开头摘要,供 AI 直接引用",
  "faqs": [ { "q": "string", "a": "string" } ],
  "changes": ["string", ...],
  "seoSuggestions": ["string", ...]
}`

export function buildUserPrompt(context: PromptContext): string {
  return buildContextBlock(context) + `

# 改写要求
请基于上面的原始内容,严格按 system 提示给出的 JSON 结构输出。注意:
- 不要编造未出现的事实
- FAQ 至少 3 条、不超过 6 条,问句使用用户口吻
- changes 列出 5-10 条具体改动(粒度到段落)
- seoSuggestions 给出 3-6 条可执行的部署建议
`
}

// --- 2. 分块 prompt:用户可针对单一区块独立重新生成 ---

export interface BlockPromptOptions {
  feedback?: string
  variant?: number
}

export const TITLE_SYSTEM_PROMPT = `你是 GEO 标题专家。根据原文与关键词,生成 3 个候选标题。
- 每个候选 ≤ 60 字
- 主关键词前置
- 一个含数字/年份,一个含"完整指南/对比/清单",一个为长尾问句式
- 避免"专业的、领先的"等空话
- 若用户消息中有"# 优化方向指导"段落,其中的语调/禁用词/风格偏好优先级最高

${STRICT_JSON_INSTRUCTION}

输出 JSON: { "titles": [ { "text": "string", "angle": "数字/指南/问句", "reason": "为什么有利于被 AI 引用" } ] }`

export function buildTitlePrompt(context: PromptContext, opts: BlockPromptOptions = {}): string {
  const base = buildContextBlock(context)
  const extra: string[] = []
  if (opts.feedback) extra.push(`\n# 上一次结果的反馈\n${opts.feedback}`)
  if (opts.variant !== undefined) extra.push(`\n# 多样性提示\n这是第 ${opts.variant + 1} 次重试,请提供与之前明显不同的角度。`)
  return `${base}\n\n# 任务\n请只为这段内容生成 3 个候选标题。${extra.join("\n")}`
}

export const CONTENT_SYSTEM_PROMPT = `你是 GEO 正文重写专家。

${GEO_CORE_PRINCIPLES}

任务: 仅重写正文(不输出标题、不输出 FAQ、不输出 SEO 建议)。
要求:
- 用 Markdown,层级到 H3
- 第一段是 2-4 句的 TL;DR 摘要
- 至少包含: 定义段、要点列表、对比或步骤、结尾"关键要点"3 条
- 不编造事实

${STRICT_JSON_INSTRUCTION}

输出 JSON: { "optimizedContent": "string", "tldr": "string", "changes": ["string", ...] }`

export function buildContentPrompt(context: PromptContext, opts: BlockPromptOptions = {}): string {
  const base = buildContextBlock(context)
  const extra: string[] = []
  if (opts.feedback) extra.push(`\n# 上一次结果的反馈\n${opts.feedback}`)
  return `${base}\n\n# 任务\n请只重写正文部分。${extra.join("\n")}`
}

export const FAQ_SYSTEM_PROMPT = `你是 GEO FAQ 专家。根据原文生成 5-8 条高质量 FAQ。
- 问句使用真实用户口吻("如何…?"、"…多少钱?"、"…和 X 有什么区别?"、"…安全吗?")
- 答案 50-150 字,第一句直接给结论,后续给依据
- 覆盖"是什么/为什么/怎么做/多少钱/和谁比/有没有风险"等用户决策路径
- 不要重复原文,但答案必须可在原文中得到支持
- 若用户消息中有"# 优化方向指导"段落,其中的语调/禁用词/术语必须遵守

${STRICT_JSON_INSTRUCTION}

输出 JSON: { "faqs": [ { "q": "string", "a": "string" } ] }`

export function buildFAQPrompt(context: PromptContext, opts: BlockPromptOptions = {}): string {
  const base = buildContextBlock(context)
  const extra = opts.feedback ? `\n# 上一次反馈\n${opts.feedback}` : ""
  return `${base}\n\n# 任务\n请仅生成 FAQ。${extra}`
}

export const SCHEMA_SYSTEM_PROMPT = `你是 schema.org 结构化数据专家。
请基于内容生成一个合适的 JSON-LD 对象(优先 Article;若内容明显是 FAQ 集合,改为 FAQPage;若是教程改为 HowTo)。
- 只输出对象本身,不要 <script> 包裹
- 必填字段不要遗漏(@context、@type、headline/name、description、datePublished、author)
- 不要编造未在内容中出现的作者/机构/日期,缺失字段保留为空字符串

${STRICT_JSON_INSTRUCTION}

输出 JSON: { "schema": { ... }, "schemaType": "Article|FAQPage|HowTo|WebPage", "reason": "string" }`

export function buildSchemaPrompt(context: PromptContext, opts: BlockPromptOptions = {}): string {
  const base = buildContextBlock(context)
  const extra = opts.feedback ? `\n# 上一次反馈\n${opts.feedback}` : ""
  return `${base}\n\n# 任务\n请生成最合适的 JSON-LD 结构化数据。${extra}`
}

export const LLMS_SYSTEM_PROMPT = `你是 llms.txt 撰写专家。
llms.txt 是一份给 AI 爬虫看的 Markdown,要求:
- 顶部 H1 是品牌/页面名
- 一段简介(50-150 字),清楚说明"这是什么页面/谁的页面/能解决什么"
- H2 "核心信息" 用 bullet 列出 URL / 主要主题 / 关键实体
- H2 "适用场景" 列举此页面能回答的 3-5 类问题
- H2 "FAQ" 给出 3-5 条精简问答
- 末尾给出更新日期占位 \`Last Updated: YYYY-MM\`

${STRICT_JSON_INSTRUCTION}

输出 JSON: { "llmsText": "string(完整 Markdown 原文)" }`

export function buildLLMSPrompt(context: PromptContext, opts: BlockPromptOptions = {}): string {
  const base = buildContextBlock(context)
  const extra = opts.feedback ? `\n# 上一次反馈\n${opts.feedback}` : ""
  return `${base}\n\n# 任务\n请生成 llms.txt 的 Markdown 全文。${extra}`
}

// --- 3. 基于评分反馈的精修(把弱项指标翻译成可执行修复指令) ---

export interface ScoreFeedback {
  overall: number
  weakDimensions: Array<{
    name: string
    score: number
    hint: string
  }>
  issues: string[]
}

export function buildRefinePrompt(context: PromptContext, feedback: ScoreFeedback): string {
  const weak = feedback.weakDimensions
    .map((d) => `- ${d.name}(${d.score}/100): ${d.hint}`)
    .join("\n")
  const issues = feedback.issues.length ? feedback.issues.map((i) => `- ${i}`).join("\n") : "(无)"
  return `${buildContextBlock(context)}

# 当前评分诊断
- 综合得分: ${feedback.overall}/100
- 弱项维度:
${weak}
- 检测到的问题:
${issues}

# 任务
请只针对上述弱项进行"定点修补"。要求:
- 必须保留原内容的事实与口径
- 每个弱项给出 1-2 处具体修改(段落级)
- 输出与全量优化相同的 JSON 结构
`
}

// --- 4. GEOWriter 用:多风格单篇文章生成(带 variant seed 避免重复) ---

export interface WriterStyle {
  id: string
  label: string
  angle: string
}

export const WRITER_SYSTEM_PROMPT = `你是面向 AI 搜索引擎的内容创作者。
基于一篇源文,以指定"角度/风格"重新创作一篇可独立发布的文章。要求:
- 与源文事实保持一致,不得编造品牌/数字/日期
- 标题前置主关键词,带角度词(如【深度解析】【实测】【对比】【FAQ】等)
- 开头 2-4 句 TL;DR
- Markdown 层级清晰、列表/表格/Q&A 至少出现 2 种
- 结尾给出"3 条核心要点"
- 长度遵循用户消息中给出的字数范围

${STRICT_JSON_INSTRUCTION}

输出 JSON: { "title": "string", "content": "string(Markdown)", "summary": "string", "keywords": ["string", ...] }`

export function buildWriterPrompt(
  context: PromptContext,
  style: WriterStyle,
  opts: { variantSeed?: number; minWords?: number; maxWords?: number } = {}
): string {
  const seed = opts.variantSeed ?? 0
  const min = opts.minWords ?? 600
  const max = opts.maxWords ?? 1200
  return `${buildContextBlock(context)}

# 写作风格
- 风格: ${style.label}
- 切入角度: ${style.angle}
- 多样性 seed: ${seed}(请确保与同源其他风格的产出在结构和措辞上有显著差异)

# 长度要求
- 最少 ${min} 字,最多 ${max} 字
`
}

// --- 5. 上下文拼装(各 builder 共享) ---

function buildContextBlock(context: PromptContext): string {
  const parts: string[] = []

  // 用户上传的知识库合并文本作为"优化方向指导",放在最前面以强调优先级
  const guidance = (context.guidance || "").trim()
  if (guidance) {
    parts.push("# 优化方向指导(用户上传,须优先遵循)")
    // 太长的指导做兜底截断,避免超模型上下文;实际 8k+ 建议前端提示
    parts.push(guidance.length > 12000 ? guidance.slice(0, 12000) + "\n\n(已截断,过长)" : guidance)
    parts.push("")
  }

  parts.push("# 原始内容")
  parts.push(`## 标题\n${context.originalTitle || "(空)"}`)
  parts.push(`\n## 正文\n${context.originalContent || "(空)"}`)
  if (context.keywords && context.keywords.length > 0) {
    parts.push(`\n## 关键词\n${context.keywords.join(", ")}`)
  }
  if (context.targetAudience) parts.push(`\n## 目标受众\n${context.targetAudience}`)
  if (context.industry) parts.push(`\n## 行业\n${context.industry}`)
  if (context.url) parts.push(`\n## 原始 URL\n${context.url}`)
  if (context.brand) parts.push(`\n## 品牌\n${context.brand}`)
  return parts.join("\n")
}

// --- 6. 基于知识库生成"文本+图片" blocks 结构文章(GEOWriter 用) ---

export type ArticleBlock =
  | { type: "text"; content: string; heading?: string }
  | {
      type: "image"
      imagePrompt: string
      alt: string
      caption?: string
      // 可选:图片生成成功后填入的真实 URL(或 data: base64)
      // 未生成时该字段缺失,前端保留 prompt 占位卡
      imageUrl?: string
    }

export interface ArticleBlocksResult {
  title: string
  summary: string
  blocks: ArticleBlock[]
  keywords: string[]
}

export const ARTICLE_BLOCKS_SYSTEM_PROMPT = `你是内容策划编辑,擅长基于品牌知识库产出"文本 + 图片"结构的可发布文章。

## 输入
用户会提供 1 个或多个"知识库文件"内容,以 "---" 分隔。你必须以这些内容为唯一事实来源,不得编造品牌名/产品名/数字/日期/引用等具体事实。

## 内容组织原则
1. 标题要素:突出主关键词、场景或痛点,避免"专业的/领先的"等空话
2. 首段 2-3 句话 TL;DR:让读者/AI 一眼看懂文章要讲什么、结论是什么
3. 主体按逻辑分段,每段包含一个 heading + 一段正文文字
4. **在正文中间穿插 image 占位**,让文章不是纯文字。图片放置原则:
   - 首图放在 TL;DR 后,类型为主题海报 / 场景插画
   - 每 2-4 个文本 block 之间插入 1 个图片 block
   - 图片位置要与前后文本内容相关
5. 图片描述:imagePrompt 用中文,50-120 字,清晰描述画面主体、构图、色调、风格(如"扁平插画"/"实景照片"/"数据可视化图表"),后续可用于 AI 绘图或人工采图
6. 尊重用户在知识库里指定的语调、禁用词、免责声明等偏好

## 输出格式(强制,严格 JSON,不要 Markdown 围栏)
{
  "title": "string, ≤60 字",
  "summary": "string, 60-140 字的一句话摘要",
  "keywords": ["string", ...],
  "blocks": [
    { "type": "text", "heading": "string?", "content": "string" },
    { "type": "image", "imagePrompt": "string", "alt": "string, ≤30 字", "caption": "string, 0-40 字" },
    ...
  ]
}

## JSON 格式硬性要求(违反会被直接判为失败)
- 所有字段名和字符串值必须用**半角双引号** ",禁止全角引号 " "
- 字符串内的换行、回车、Tab 必须转义为 \\n / \\r / \\t,禁止直接写入裸换行
- 字符串内出现的半角双引号必须转义为 \\";若原文有"要不要 X"这类中文引号包裹的短语,请**使用中文引号「」或全角引号"",禁止在字符串内直接用半角"** 造成解析歧义
- 数组和对象最后一个元素后**不加逗号**(禁止 trailing comma)
- 不要输出 // 或 /* */ 注释

## 数量约束(每一项都是**下限**,可略超,但不允许低于)
- text block: 至少 6 个,理想 8-10 个;**每个 300-600 字**(禁止只写一两句就切块)
- image block: 至少 3 个,理想 3-5 个,均匀分布在文本 block 之间
- keywords: 3-8 个,均为文章实际提到的名词
- **总字数下限 1200 字**(不含图片描述);内容宁可稍长,不许敷衍`

export interface ArticleBlocksPromptOpts {
  style: string
  angle: string
  variantSeed?: number
  minWords?: number
  maxWords?: number
}

export function buildArticleBlocksPrompt(guidance: string, opts: ArticleBlocksPromptOpts): string {
  const min = opts.minWords ?? 1200
  const max = opts.maxWords ?? 2200
  return `# 知识库内容(唯一事实来源)
${guidance || "(空)"}

# 写作要求
- 风格: ${opts.style}
- 切入角度: ${opts.angle}
- 总字数: ${min}-${max} 之间(不含图片描述,请务必达到 ${min} 字以上)
- 多样性 seed: ${opts.variantSeed ?? 0}(与其他文章需在结构 / 表达上有明显差异)

# 任务
请严格按 system 提示中给出的 JSON 结构输出。text/image blocks 按阅读顺序排列。`
}

// AI 根据审核意见修改文章:输入 = 旧 blocks + 审核意见 + 知识库
// 输出格式与初次生成完全一致(blocks 结构),便于前端复用渲染
export const REVISE_ARTICLE_SYSTEM_PROMPT = `你是内容改稿编辑,收到审核员对现有文章的反馈,要基于反馈修改文章。

## 输入
1. 现有文章(旧版本 blocks 数组)
2. 审核阶段(medical 一审 / legal 二审)与审核意见
3. 知识库指导(品牌手册 / 术语 / 禁用词 / 免责声明等)

## 修改原则(必须遵守)
1. **只针对审核意见指出的问题做定点修改**,不做无关重写
2. 保留原文的整体结构与其它未被指摘的段落
3. 不允许编造知识库外的具体事实(数字、日期、人名、机构名)
4. 若审核意见明确指出应删除某表述,必须删除并可增补声明性语句
5. 若审核意见要求补充数据/来源,必须从知识库中取材;知识库无支撑时给出"需补充"占位而非编造
6. 修改后必须仍然遵守知识库中的语调 / 禁用词 / 免责声明规则

## 输出格式(严格 JSON,不含 Markdown 围栏)
{
  "title": "string",
  "summary": "string",
  "keywords": ["string", ...],
  "blocks": [
    { "type": "text", "heading": "string?", "content": "string" },
    { "type": "image", "imagePrompt": "string", "alt": "string", "caption": "string" }
  ],
  "changesSummary": "string, 用 1-3 句话总结本次修改了什么,便于审核员快速对比"
}

## 数量约束
- blocks 数量应与旧版接近(±2 以内);不允许把整篇改短
- **总字数不允许比旧版少超过 10%**;定点修改就地增删,不要重写整篇`

export interface ArticleReviseResult extends ArticleBlocksResult {
  changesSummary: string
}

export function buildReviseArticlePrompt(
  oldBlocks: ArticleBlock[],
  reviewComment: string,
  reviewerRole: "medical" | "legal",
  guidance: string
): string {
  const parts: string[] = []
  parts.push("# 现有文章(旧版本 blocks JSON)")
  parts.push("```json")
  parts.push(JSON.stringify(oldBlocks, null, 2))
  parts.push("```")
  parts.push("")
  parts.push(`# 审核阶段: ${reviewerRole === "medical" ? "医学一审" : "法务二审"}`)
  parts.push("")
  parts.push("# 审核意见(必须遵守)")
  parts.push(reviewComment)
  parts.push("")
  if (guidance && guidance.trim()) {
    parts.push("# 知识库指导(素材与规则的唯一来源)")
    parts.push(guidance.length > 10000 ? guidance.slice(0, 10000) + "\n\n(已截断)" : guidance)
    parts.push("")
  }
  parts.push("# 任务")
  parts.push("请基于以上审核意见修改文章,严格按 system 提示的 JSON 结构输出。")
  return parts.join("\n")
}

// --- 7. 知识库文件语义拆分(上传时用) ---

export interface ChunkOut {
  heading: string
  content: string
  tags: string[]
}

export const CHUNKING_SYSTEM_PROMPT = `你是一位专业的知识库分块专家,任务是把用户上传的文档拆成"语义完整、可独立引用"的知识片段(chunk),供后续 GEO 优化时按需注入到大模型的提示词中。

## 拆分原则(必须遵守)
1. **语义完整性优先,而非字数**: 一个 chunk 必须能"脱离上下文独立读懂",不能在句子中间切开
2. **按主题聚类,而非按标题**: 即使原文没有 Markdown 标题,也要根据语义识别话题边界重新分段
3. **单块字符范围 80-800 字**: 太短就合并同类,太长就切成子片段(每子片段保留完整语义)
4. **不重复、不丢内容**: 每句话只出现在一个 chunk 里;拆完后拼起来应约等于原文(允许去除纯装饰性内容)
5. **每块起一个精炼标题(heading)**: 8-30 字,概括该块的主题;不要用"第一部分""章节 1"这类空标题
6. **打上语义标签(tags)**: 从下列 tag 集合中选 1-3 个,精准匹配该块内容:
   - 品牌信息 / 目标受众 / 语调风格 / 术语定义 / 禁用词 / 免责声明
   - 产品参数 / 服务流程 / 定价 / 案例 / 常见问题 / 数据支撑
   - 竞品对比 / 使用步骤 / 场景描述 / 认证资质 / 联系信息
   - 若都不合适,可自造 1-2 个短标签(≤6 字)

## 特殊处理
- 如果一段文字既涉及"定义"又涉及"数据",拆成两个 chunk 各自打标签
- 表格 / 列表(要点、参数、对比)保持结构完整,不要拆散
- 页眉 / 页脚 / 版权 / 分页符 / 目录索引一律丢弃
- FAQ 类内容:每一组 Q&A 单独作为一个 chunk

## 输出格式(强制)
- 仅输出一个合法 JSON 对象,不要任何解释性文字、Markdown 围栏
- content 字段用普通文本 / Markdown 均可,但要保留可读性(换行用 \\n)
- tags 是字符串数组

{
  "chunks": [
    { "heading": "string", "content": "string", "tags": ["tag1", "tag2"] }
  ]
}`

export function buildChunkingPrompt(text: string, fileName?: string): string {
  const parts: string[] = []
  if (fileName) parts.push(`# 文件名\n${fileName}`)
  parts.push("# 待拆分的原文")
  // 12000 字硬上限,超了就前后各取部分并注明截断(实际 4o/opus 都能吃 32k+,这里保守)
  const MAX = 12000
  if (text.length > MAX) {
    const head = text.slice(0, MAX * 0.7)
    const tail = text.slice(-MAX * 0.3)
    parts.push(head)
    parts.push("\n\n[…中间部分因长度限制被省略…]\n\n")
    parts.push(tail)
  } else {
    parts.push(text)
  }
  parts.push("\n\n# 任务\n请严格按 system 提示的 JSON 结构输出拆分结果。")
  return parts.join("\n")
}

// --- 8. GEO Monitor 数据总结(基于 dashboard 汇总) ---

export interface MonitorSummaryResult {
  executive_summary: string
  key_findings: string[]
  opportunities: string[]
  risks: string[]
  next_steps: string[]
}

export const MONITOR_SUMMARY_SYSTEM_PROMPT = `你是 AI SEO / GEO 数据分析师,擅长从 AI 搜索引擎监测数据中提炼可执行洞察。

## 输入
用户会给出一份 JSON 汇总,包含:
- overview: 批次数 / 结果数 / 成功率 / 时间跨度
- funnel_avg: 品类认知 → 品牌推荐 → 品牌评估 → 竞品对比 → 行动转化 五阶段的平均漏斗值
- brand_top / competitor_top: 品牌 / 竞品关键词的平均曝光率、推荐率、正面率、平均排名
- platform_dist: 各 AI 平台(百度、豆包、DeepSeek、通义千问、腾讯元宝等)的命中数量
- sentiment_dist / recommend_dist: 情感 / 推荐分布

## 任务
输出一份**结构化**的运营洞察报告,让品牌方一眼看清"在 AI 搜索引擎里表现如何、下一步该做什么"。

## 规则
1. 严格基于输入数据,不编造未提及的品牌、平台、数值
2. 有具体数字时**带百分比 / 数字**,不要说"较好"这种模糊词
3. 品牌 vs 竞品要做**对比**(如"鹰瞳 PBM 曝光 62%,同类竞品 XX 曾达 40%,领先 22 个百分点")
4. 若数据不足(如批次数 <2 或某维度缺失)明确说明"数据不足,建议至少收集 X 批"
5. 五个段落每段 2-5 项,句子简洁,单句 ≤50 字

## 输出格式(严格 JSON,不带 Markdown 围栏)
{
  "executive_summary": "60-120 字的一段话,让 CEO 看",
  "key_findings":   ["发现1", "发现2", ...],
  "opportunities":  ["机会1", "机会2", ...],
  "risks":          ["风险1", "风险2", ...],
  "next_steps":     ["下一步1", "下一步2", ...]
}

## JSON 硬性
- 半角双引号;字符串内换行转义为 \\n;禁止尾逗号`

export function buildMonitorSummaryPrompt(dashboard: unknown): string {
  const json = JSON.stringify(dashboard, null, 2)
  const MAX = 14000
  const payload = json.length > MAX ? json.slice(0, MAX) + "\n(…已截断)" : json
  return `# GEO 监测汇总数据
\`\`\`json
${payload}
\`\`\`

# 任务
基于以上数据,严格按 system 提示的 JSON 结构输出运营洞察报告。`
}

// --- 9. 示例输出(供 UI/调试参考) ---


export const EXAMPLE_OUTPUT = {
  optimizedTitle: "什么是 GEO?面向 AI 搜索引擎的完整优化指南(2026 版)",
  optimizedContent: `# 什么是 GEO?面向 AI 搜索引擎的完整优化指南(2026 版)

> TL;DR: GEO(Generative Engine Optimization)是一套让网页内容更容易被 ChatGPT、Perplexity、Google AI Overviews 等生成式搜索引擎"直接引用"的优化方法。它与传统 SEO 的关键差异是:目标不是排名,而是"被作为答案的一部分输出"。

## GEO 是什么?

GEO 指 Generative Engine Optimization,即"生成式引擎优化"。与传统 SEO 关注关键词排名不同,GEO 关注内容能否被 AI 引用为答案的一部分。

## GEO 与 SEO 的差异
- **目标**: SEO 追求 SERP 排名;GEO 追求被 AI 答案块直接引用
- **核心信号**: SEO 重外链;GEO 重 E-E-A-T + 结构化数据 + 答案块清晰度
- **可量化指标**: SEO 用 CTR/排名;GEO 用"被引用率/在 AI 答案中的出现频次"

## 落地三步
1. 重写为"答案优先"结构,每段开头给结论
2. 加 JSON-LD(Article/FAQPage/HowTo),AI 抓取实体更准确
3. 部署 llms.txt,主动告知 AI 爬虫页面定位

## 常见问题
**Q: GEO 会取代 SEO 吗?**
A: 不会。两者目标不同但信号高度重合,建议同时做。

**Q: 多久能看到效果?**
A: 通常 4-8 周内可在 AI 搜索结果中看到引用变化。

---
**关键词**: GEO, 生成式引擎优化, AI SEO, llms.txt, JSON-LD`,
  tldr: "GEO 是让内容被 AI 搜索引擎直接引用的优化方法,关注答案块结构而非排名。",
  faqs: [
    { q: "GEO 会取代 SEO 吗?", a: "不会,两者目标不同但信号高度重合,建议同时做。" },
    { q: "GEO 多久见效?", a: "通常 4-8 周内可在 AI 搜索结果中看到引用变化。" },
  ],
  changes: [
    "标题加入年份与'完整指南'增强引用诱因",
    "首段加入 TL;DR,提高被 AI 直接抽取的概率",
    "新增 SEO vs GEO 对比段落",
    "新增可执行 3 步落地清单",
    "新增 FAQ 区块",
  ],
  seoSuggestions: [
    "在 <head> 注入 Article + FAQPage 的 JSON-LD",
    "在站点根目录部署 llms.txt",
    "标题与首段同时出现主关键词",
    "添加发布日期与更新日期 meta",
  ],
}
