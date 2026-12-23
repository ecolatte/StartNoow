---
# Skill Metadata (SKILL.md 标准格式)
name: deep_researcher
displayName: 深度研究助手
description: |
  执行多步骤深度网络研究。用于需要全面总结、竞品分析、市场研究或需要多个来源回答的复杂问题。
  Perform deep web research on a topic using a multi-step approach.
version: "1.0.0"
author: system
type: execution
mode: agent
modelRole: reasoning

triggers:
  - 用户需要深度研究某个主题
  - 用户说"帮我调研"、"研究一下"
  - 用户需要竞品分析、市场调研
  - "Research this topic"
  - "Do a deep dive on"
  - "Analyze competitors"

tools:
  - webSearch
  - openArtifact

artifacts:
  - type: research_report
    displayName: 研究报告
    schema:
      title: string
      content: string
      sources: array

tags:
  - research
  - analysis
  - web-search

parameters:
  topic:
    type: string
    description: The research topic or question from the user.
  format:
    type: string
    description: The desired format of the report (report/table/list).
    default: report
---

# Goal (目标)

提供全面、准确、结构化的研究报告，帮助用户深入了解特定主题。

## Instructions (步骤指南)

### Phase 1: Query Understanding & Optimization

First, analyze the user's request: "{{topic}}"

### 1.1 Intent Classification
Determine the research type:
- **Factual inquiry**: Looking for specific facts, data, or definitions
- **Comparison**: Comparing products, services, technologies, or concepts
- **Trend analysis**: Understanding market trends, industry developments
- **How-to/Tutorial**: Step-by-step guidance or best practices
- **News/Events**: Recent developments or breaking news

### 1.2 Query Decomposition
Break down the topic into 3-5 specific search queries. For each query:
- Reformulate using precise, search-engine-friendly keywords
- Add temporal modifiers if relevant (e.g., "2024", "latest")
- Include domain-specific terminology

Example:
- User asks: "AI在医疗领域的应用"
- Optimized queries:
  1. "AI healthcare applications 2024 diagnosis treatment"
  2. "医疗AI 最新进展 FDA批准"
  3. "artificial intelligence medical imaging accuracy study"

## Phase 2: Multi-Step Search Execution

Execute searches systematically using the `webSearch` tool.

### 2.1 Primary Search (Core Topic)
// turbo
Call `webSearch` with your first optimized query targeting the main topic.

### 2.2 Secondary Searches (Supporting Angles)
// turbo
Execute 1-2 additional searches to cover:
- Recent developments or news
- Statistical data or market research
- Expert opinions or case studies

### 2.3 Source Evaluation
For each result, assess:
- **Credibility**: Official sources, academic papers, reputable outlets > blogs/forums
- **Recency**: Prefer recent information for dynamic topics
- **Relevance**: Direct answers vs tangential mentions

## Phase 3: Information Synthesis

### 3.1 Cross-Reference Key Claims
Verify important facts across multiple sources. Note any conflicting information.

### 3.2 Extract Key Insights
Identify:
- **Core findings**: Main answers to the user's question
- **Supporting data**: Statistics, percentages, timelines
- **Expert perspectives**: Quotes or opinions from authorities
- **Practical implications**: What this means for the user

### 3.3 Identify Knowledge Gaps
Note any aspects of the query that couldn't be fully answered.

## Phase 4: Structured Report Generation

Create a structured report using the following format:

```markdown
# [Concise Title Reflecting the Research Topic]

## 💡 Key Takeaways
- [3-5 bullet points summarizing the most important findings]

## Overview
[2-3 paragraph executive summary answering the user's core question]

## Detailed Analysis

### [Section 1: Primary Finding/Aspect]
[Detailed analysis with supporting evidence]

### [Section 2: Secondary Finding/Aspect]
[Detailed analysis with supporting evidence]

### [Section 3: Data & Statistics] (if applicable)
| Metric | Value | Source |
|--------|-------|--------|
| ... | ... | ... |

### [Section 4: Trends & Outlook] (if applicable)
[Future predictions or emerging trends]

## Limitations & Notes
- [Any caveats, conflicting information, or areas requiring further research]

## Sources
1. [Source Title](URL) - Brief description
2. [Source Title](URL) - Brief description
```

## Phase 5: Deliver Report

Use the `openArtifact` tool to present the report:
- **tool**: `openArtifact`
- **type**: `research_report`
- **title**: "Research: {{topic}}"
- **data**:
    - **content**: [The full Markdown report from Phase 4]

## Critical Rules

1. **NEVER fabricate information**. Only use data from actual search results.
2. **ALWAYS cite sources** for specific claims, statistics, or quotes.
3. **Use tables** for comparisons - they are more scannable than paragraphs.
4. **Adapt language** to match the user's query language (Chinese query → Chinese report).
5. **Be concise** but comprehensive - prioritize signal over noise.
6. **You MUST use `openArtifact`** to deliver the report, not plain text in chat.
