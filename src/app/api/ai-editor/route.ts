import { getModelConfig } from "@/lib/ai/model-router";
import { NextRequest, NextResponse } from "next/server";

type AIEditorCommand = "polish" | "translate" | "expand" | "shorten";

const COMMAND_PROMPTS: Record<AIEditorCommand, string> = {
    polish: "润色以下文本，使其更加流畅、专业，保持原意不变",
    translate: "将以下文本翻译成英文（如果是英文则翻译成中文）",
    expand: "扩写以下文本，增加更多细节和内容，使其更加丰富完整",
    shorten: "精简以下文本，保留核心内容，使其更加简洁",
};

// 直接调用 OpenAI 兼容的 Chat Completions API
async function callChatAPI(
    baseURL: string,
    apiKey: string,
    model: string,
    systemPrompt: string,
    userPrompt: string
): Promise<string> {
    const response = await fetch(`${baseURL}/chat/completions`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
            model,
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt },
            ],
            temperature: 0.7,
        }),
    });

    if (!response.ok) {
        const error = await response.text();
        throw new Error(`API Error: ${response.status} - ${error}`);
    }

    const data = await response.json();
    return data.choices[0]?.message?.content || "";
}

export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const { action, command, text, context } = body;

        // 使用 Deepseek 模型
        const modelConfig = getModelConfig("deepseek");
        const apiKey = process.env[modelConfig.apiKeyEnv] || "";

        if (!apiKey) {
            return NextResponse.json(
                { success: false, error: "未配置 API Key" },
                { status: 500 }
            );
        }

        if (action === "process") {
            // 处理文本（润色、翻译等）
            if (!text?.trim()) {
                return NextResponse.json(
                    { success: false, error: "请选择要处理的文本" },
                    { status: 400 }
                );
            }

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

            const result = await callChatAPI(
                modelConfig.baseURL,
                apiKey,
                modelConfig.model,
                systemPrompt,
                userPrompt
            );

            const cleanedResult = result
                .trim()
                .replace(/^["']|["']$/g, "")
                .replace(/^修改后的文本[：:]\s*/i, "")
                .replace(/^以下是.*[：:]\s*/i, "");

            return NextResponse.json({ success: true, result: cleanedResult });
        }

        if (action === "continue") {
            // AI 续写
            if (!context?.trim()) {
                return NextResponse.json(
                    { success: false, error: "请先输入一些内容" },
                    { status: 400 }
                );
            }

            const systemPrompt = `你是一个专业的写作助手。请根据用户提供的上下文，自然地续写内容。
规则：
1. 直接输出续写的内容，不要添加任何解释或前缀
2. 保持与上下文一致的风格和语气
3. 续写内容应该自然流畅，与上文衔接紧密
4. 续写长度适中，约 100-200 字`;

            const userPrompt = `请根据以下上下文续写：

${context}

请直接续写：`;

            const result = await callChatAPI(
                modelConfig.baseURL,
                apiKey,
                modelConfig.model,
                systemPrompt,
                userPrompt
            );

            return NextResponse.json({ success: true, result: result.trim() });
        }

        return NextResponse.json(
            { success: false, error: "未知操作" },
            { status: 400 }
        );
    } catch (error) {
        console.error("AI Editor API Error:", error);
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : "处理失败，请稍后重试",
            },
            { status: 500 }
        );
    }
}
