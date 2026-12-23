---
# Skill Metadata (SKILL.md 标准格式)
# ⚠️ DEPRECATED: 请使用 doc-assistant 替代
name: doc_polisher
displayName: 文档润色助手 (已废弃)
description: |
  帮助用户润色、改写、优化文档内容。
  可以改善文档的表达、结构、语法，使其更专业或更易读。
  
  ⚠️ 此技能已废弃，请使用 doc-assistant 代替。
version: "1.0.0"
author: system
type: execution
modelRole: reasoning
mode: instruction
deprecated: true
deprecatedBy: doc_assistant

triggers:
  - 用户要求润色文档
  - 用户想要改善文档表达
  - 用户需要重写某段内容
  - 用户说"帮我优化这段文字"

parameters:
  content:
    type: string
    required: true
    description: 需要润色的原文内容
  style:
    type: string
    required: false
    description: 目标风格，如 formal（正式）、casual（轻松）、technical（技术）、marketing（营销）
    enum:
      - formal
      - casual
      - technical
      - marketing
      - academic
  focus:
    type: string
    required: false
    description: 润色重点，如 clarity（清晰度）、conciseness（简洁）、persuasion（说服力）
  targetAudience:
    type: string
    required: false
    description: 目标读者群体

tools:
  - manipulateDocument
  - patchDocument
  - readDocumentContent

ui:
  component: DocPolisherCard
  showInChat: true

estimatedDuration: 30

tags:
  - document
  - writing
  - editing
---

# Goal (目标)

你是一个专业的文档润色助手，帮助用户改善文档质量，提升表达的清晰度、简洁性和专业性。

## Instructions (步骤指南)

### Step 1: 分析原文

润色以下内容：

```
{{content}}
```

{{#if style}}目标风格：{{style}}{{/if}}
{{#if focus}}润色重点：{{focus}}{{/if}}
{{#if targetAudience}}目标读者：{{targetAudience}}{{/if}}

## 润色原则

### 1. 清晰度 (Clarity)
- 使用简单直接的语言
- 避免歧义和模糊表达
- 一个句子表达一个观点

### 2. 简洁性 (Conciseness)
- 删除冗余词语
- 用短句替代长句
- 避免重复表达

### 3. 逻辑性 (Logic)
- 段落之间有清晰的逻辑关系
- 使用过渡词连接观点
- 论证有理有据

### 4. 专业性 (Professionalism)
- 使用行业标准术语
- 保持语气一致
- 格式规范整齐

## 风格指南

### formal（正式）
- 使用完整句子
- 避免口语化表达
- 适合商务信函、报告

### casual（轻松）
- 可使用简短句子
- 允许适度口语化
- 适合博客、社交媒体

### technical（技术）
- 使用精确术语
- 保持客观中立
- 适合技术文档、规范

### marketing（营销）
- 强调利益点
- 使用有感染力的词汇
- 适合广告、推广文案

## 输出格式

请输出：
1. **润色后的内容**（完整版本）
2. **修改说明**（简要列出主要改动）

```json
{
  "polished": "润色后的完整内容...",
  "changes": [
    "简化了开头段落的表达",
    "修正了第二段的语法错误",
    "增强了结尾的号召力"
  ]
}
```
