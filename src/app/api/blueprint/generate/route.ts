import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { streamObject } from "ai";
import { BlueprintSchema } from "@/app/actions/blueprint";
import { getModelConfig } from "@/lib/ai/model-router";
import { auth } from "@/auth";

export const maxDuration = 60;

export async function POST(request: Request) {
    try {
        // 验证用户登录
        const session = await auth();
        if (!session?.user) {
            return new Response(
                JSON.stringify({ error: "请先登录" }),
                { status: 401, headers: { "Content-Type": "application/json" } }
            );
        }

        const { description } = await request.json();

        if (!description?.trim()) {
            return new Response(
                JSON.stringify({ error: "请提供项目描述" }),
                { status: 400, headers: { "Content-Type": "application/json" } }
            );
        }

        // 使用 Deepseek 模型（JSON 生成更稳定）
        const modelConfig = getModelConfig("deepseek");

        const apiKey = process.env[modelConfig.apiKeyEnv] || "";
        const provider = createOpenAICompatible({
            name: "deepseek",
            baseURL: modelConfig.baseURL,
            headers: {
                Authorization: `Bearer ${apiKey}`,
            },
        });

        const systemPrompt = `你是一个专业的项目管理专家。请根据用户提供的项目描述，生成一个详细的项目工作分解结构（WBS）。

要求：
1. 将项目分解为 3-6 个主要阶段（Phase）
2. 每个阶段包含 2-5 个具体任务（Task）
3. 每个任务可以有 0-4 个子任务（Subtask）
4. 阶段和任务的命名要专业、清晰
5. 描述要简洁明了，突出关键点
6. 结构要符合项目管理最佳实践

输出格式：严格按照 JSON Schema 输出，不要添加任何额外说明。`;

        const userPrompt = `请为以下项目生成详细的 WBS 工作分解结构：

${description}`;

        const result = streamObject({
            model: provider.chatModel(modelConfig.model),
            schema: BlueprintSchema,
            system: systemPrompt,
            prompt: userPrompt,
        });

        return result.toTextStreamResponse();
    } catch (error) {
        console.error("[Blueprint Generate] Error:", error);
        return new Response(
            JSON.stringify({ 
                error: error instanceof Error ? error.message : "生成失败，请稍后重试" 
            }),
            { status: 500, headers: { "Content-Type": "application/json" } }
        );
    }
}
