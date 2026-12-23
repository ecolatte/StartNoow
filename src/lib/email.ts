import Dm20151123, { SingleSendMailRequest, SingleSendMailRequestTemplate } from '@alicloud/dm20151123'
import * as OpenApi from '@alicloud/openapi-client'
import * as Util from '@alicloud/tea-util'
import { getNotificationConfig } from '@/lib/config'

interface SendEmailResult {
    success: boolean
    message: string
}

/**
 * 创建阿里云邮件推送客户端
 */
function createClient(): Dm20151123 {
    const accessKeyId = process.env.ALIYUN_ACCESS_KEY_ID
    const accessKeySecret = process.env.ALIYUN_ACCESS_KEY_SECRET

    if (!accessKeyId || !accessKeySecret) {
        throw new Error('阿里云邮件推送配置不完整')
    }

    const config = new OpenApi.Config({
        accessKeyId,
        accessKeySecret,
    })
    config.endpoint = 'dm.aliyuncs.com'
    return new Dm20151123(config)
}

/**
 * 发送激活码邮件(使用阿里云邮件模板)
 */
export async function sendActivationCodeEmail(email: string, code: string): Promise<SendEmailResult> {
    const accountName = process.env.ALIYUN_EMAIL_ACCOUNT_NAME
    const templateId = process.env.ALIYUN_EMAIL_ACTIVATION_TEMPLATE_ID

    if (!accountName || !templateId) {
        console.error('阿里云邮件推送配置不完整: 缺少 ALIYUN_EMAIL_ACCOUNT_NAME 或 ALIYUN_EMAIL_ACTIVATION_TEMPLATE_ID')
        return { success: false, message: '邮件服务配置错误' }
    }

    try {
        const client = createClient()

        const templateTemplateData = {
            code: code,
        }

        const template = new SingleSendMailRequestTemplate({
            templateData: templateTemplateData,
            templateId: templateId,
        })

        const singleSendMailRequest = new SingleSendMailRequest({
            template: template,
            accountName: accountName,
            addressType: 1,
            tagName: 'activation',
            replyToAddress: false,
            toAddress: email,
            subject: '您的激活码',
        })

        const runtime = new Util.RuntimeOptions({})

        await client.singleSendMailWithOptions(singleSendMailRequest, runtime)

        return { success: true, message: '激活码邮件已发送' }
    } catch (error: unknown) {
        const err = error as { message?: string; data?: { Recommend?: string } }
        console.error('激活码邮件发送异常:', err.message)
        if (err.data?.Recommend) {
            console.error('诊断地址:', err.data.Recommend)
        }
        return { success: false, message: '激活码邮件发送失败,请稍后重试' }
    }
}

/**
 * 发送邮箱验证码
 * 开发环境下直接打印验证码，不真正发送邮件
 */
export async function sendEmailVerificationCode(email: string, code: string): Promise<SendEmailResult> {
    // 开发环境下不真发邮件，直接打印
    if (process.env.NODE_ENV === 'development') {
        console.log(`[DEV] 邮箱验证码发送到 ${email}: ${code}`)
        return { success: true, message: '验证码已发送（开发模式）' }
    }

    const accountName = process.env.ALIYUN_EMAIL_ACCOUNT_NAME
    const templateId = process.env.ALIYUN_EMAIL_TEMPLATE_ID

    if (!accountName || !templateId) {
        console.error('阿里云邮件推送配置不完整: 缺少 ALIYUN_EMAIL_ACCOUNT_NAME 或 ALIYUN_EMAIL_TEMPLATE_ID')
        return { success: false, message: '邮件服务配置错误' }
    }

    try {
        const client = createClient()

        // 使用模板发送 - templateData 直接传对象，不是 JSON 字符串
        const templateTemplateData = {
            time: '10',
            code: code,
        }

        const template = new SingleSendMailRequestTemplate({
            templateData: templateTemplateData,
            templateId: templateId,
        })

        const singleSendMailRequest = new SingleSendMailRequest({
            template: template,
            accountName: accountName,
            addressType: 1,
            tagName: 'reg',
            replyToAddress: false,
            toAddress: email,
            subject: '注册验证码',
        })

        const runtime = new Util.RuntimeOptions({})

        await client.singleSendMailWithOptions(singleSendMailRequest, runtime)

        return { success: true, message: '验证码已发送到您的邮箱' }
    } catch (error: unknown) {
        const err = error as { message?: string; data?: { Recommend?: string } }
        console.error('邮件发送异常:', err.message)
        if (err.data?.Recommend) {
            console.error('诊断地址:', err.data.Recommend)
        }
        return { success: false, message: '邮件发送失败，请稍后重试' }
    }
}

/**
 * 发送通用邮件（HTML 内容）
 */
export async function sendEmail(
    toAddress: string,
    subject: string,
    htmlBody: string
): Promise<SendEmailResult> {
    // 检查邮件通知是否启用
    const notificationConfig = await getNotificationConfig()
    if (!notificationConfig.emailEnabled) {
        console.log(`[CONFIG] 邮件通知已禁用，跳过发送到 ${toAddress}`)
        return { success: true, message: '邮件通知已禁用' }
    }

    // 开发环境下不真发邮件，直接打印
    if (process.env.NODE_ENV === 'development') {
        console.log(`[DEV] 邮件发送到 ${toAddress}`)
        console.log(`[DEV] 主题: ${subject}`)
        console.log(`[DEV] 内容: ${htmlBody}`)
        return { success: true, message: '邮件已发送（开发模式）' }
    }

    const accountName = process.env.ALIYUN_EMAIL_ACCOUNT_NAME

    if (!accountName) {
        console.error('阿里云邮件推送配置不完整: 缺少 ALIYUN_EMAIL_ACCOUNT_NAME')
        return { success: false, message: '邮件服务配置错误' }
    }

    try {
        const client = createClient()

        const singleSendMailRequest = new SingleSendMailRequest({
            accountName: accountName,
            addressType: 1,
            replyToAddress: false,
            toAddress: toAddress,
            subject: subject,
            htmlBody: htmlBody,
        })

        const runtime = new Util.RuntimeOptions({})

        await client.singleSendMailWithOptions(singleSendMailRequest, runtime)

        return { success: true, message: '邮件已发送' }
    } catch (error: unknown) {
        const err = error as { message?: string; data?: { Recommend?: string } }
        console.error('邮件发送异常:', err.message)
        if (err.data?.Recommend) {
            console.error('诊断地址:', err.data.Recommend)
        }
        return { success: false, message: '邮件发送失败，请稍后重试' }
    }
}
