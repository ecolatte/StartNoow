import { z } from 'zod/v4'
import type { JSONObject, SharedV3ProviderOptions } from '@ai-sdk/provider'
import type { ModelExecutionProfile } from './config'

type JsonProviderOptions = SharedV3ProviderOptions & {
  openaiCompatible?: JSONObject
  openai?: JSONObject
  deepseek?: JSONObject
  qwen?: JSONObject
  doubao?: JSONObject
}

export function withJsonObjectResponseFormat(providerOptions?: JsonProviderOptions): SharedV3ProviderOptions {
  return {
    ...providerOptions,
    openaiCompatible: {
      ...(providerOptions?.openaiCompatible ?? {}),
      response_format: { type: 'json_object' },
    },
    openai: {
      ...(providerOptions?.openai ?? {}),
      response_format: { type: 'json_object' },
    },
    deepseek: {
      ...(providerOptions?.deepseek ?? {}),
      response_format: { type: 'json_object' },
    },
    qwen: {
      ...(providerOptions?.qwen ?? {}),
      response_format: { type: 'json_object' },
    },
    doubao: {
      ...(providerOptions?.doubao ?? {}),
      response_format: { type: 'json_object' },
    },
  }
}

export function withJsonOutputProfile(
  profile?: Pick<ModelExecutionProfile, 'providerOptions' | 'jsonOutputMode'>
): SharedV3ProviderOptions | undefined {
  if (!profile || profile.jsonOutputMode === 'prompt_only') {
    return profile?.providerOptions
  }

  if (profile.jsonOutputMode === 'json_schema') {
    return profile.providerOptions
  }

  return withJsonObjectResponseFormat(profile.providerOptions)
}

export async function generateJsonObject<T>(
  generate: () => Promise<{ text: string }>,
  schema: z.ZodType<T>,
  fallbackLabel: string
): Promise<T> {
  const result = await generate()
  try {
    return schema.parse(JSON.parse(result.text))
  } catch (error) {
    throw new Error(`${fallbackLabel} returned invalid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
}
