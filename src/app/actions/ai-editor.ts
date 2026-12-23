"use server";

import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { selectModel } from "@/lib/ai/model-router";

type AIEditorCommand = "polish" | "translate" | "expand" | "shorten";

const COMMAND_PROMPTS: Record<AIEditorCommand, string> = {
    polish: "润色以下文本，使其更加流畅、专业，保持原意不变",
    translate: "将以下文本翻译成英文（如果是英文则翻译成中文）",
    expand: "扩写以下文本，增加更多细节和内容，使其更加丰富完整",
    shorten: "精简以下文本，保留核心内容，使其更加简洁",
};

export async function processEditorText(
    command: string,
    text: string
): Promise<{ success: boolean; result?: string; error?: string }> {
    if (!text.trim()) {
        return { success: false, error: "请选择要处理的文本" };
    }

    try {
        const modelConfig = selectModel(command === "translate" ? "翻译" : "润色");

        const openai = createOpenAI({
            baseURL: modelConfig.baseURL,
            apiKey: process.env[modelConfig.apiKeyEnv] || "",
        });

        const systemPrompt = `你是一个专业的文档助手。请根据指令修改文本。
规则：
1. 直接输出修改后的结果，不要添加任何解释或前缀
2. 保持原文的格式（如果有标点、换行等）
3. 不要输出"以下是修改后的文本"之类的话`;

        const commandPrompt =
            COMMAND_PROMPTS[command as AIEditorCommand] || "处理以下文本";
        const userPrompt = `指令：${commandPrompt}

原文：
${text}

请直接输出修改后的文本：`;

        const { text: result } = await generateText({
            model: openai(modelConfig.model),
            system: systemPrompt,
            prompt: userPrompt,
        });

        const cleanedResult = result
            .trim()
            .replace(/^["']|["']$/g, "")
            .replace(/^修改后的文本[：:]\s*/i, "")
            .replace(/^以下是.*[：:]\s*/i, "");

        return { success: true, result: cleanedResult };
    } catch (error) {
        console.error("AI Editor Error:", error);
        return {
            success: false,
            error: error instanceof Error ? error.message : "处理失败，请稍后重试",
        };
    }
}

export async function aiContinueWriting(
    context: string
): Promise<{ success: boolean; result?: string; error?: string }> {
    if (!context.trim()) {
        return { success: false, error: "请先输入一些内容" };
    }

    try {
        const modelConfig = selectModel("写作");

        const openai = createOpenAI({
            baseURL: modelConfig.baseURL,
            apiKey: process.env[modelConfig.apiKeyEnv] || "",
        });

        const systemPrompt = `你是一个专业的写作助手。请根据用户提供的上下文，自然地续写内容。
规则：
1. 直接输出续写的内容，不要添加任何解释或前缀
2. 保持与上下文一致的风格和语气
3. 续写内容应该自然流畅，与上文衔接紧密
4. 续写长度适中，约 100-200 字`;

        const userPrompt = `请根据以下上下文续写：

${context}

请直接续写：`;

        const { text: result } = await generateText({
            model: openai(modelConfig.model),
            system: systemPrompt,
            prompt: userPrompt,
        });

        return { success: true, result: result.trim() };
    } catch (error) {
        console.error("AI Continue Error:", error);
        return {
            success: false,
            error: error instanceof Error ? error.message : "AI 续写失败，请稍后重试",
        };
    }
}
