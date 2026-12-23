import * as tencentcloud from 'tencentcloud-sdk-nodejs'
import { getNotificationConfig } from '@/lib/config'

const SmsClient = tencentcloud.sms.v20210111.Client

interface SendSmsResult {
    success: boolean
    message: string
}

/**
 * 发送短信验证码
 * 开发环境下直接打印验证码，不真正发送短信
 */
export async function sendSms(phone: string, code: string): Promise<SendSmsResult> {
    // 检查短信通知是否启用
    const notificationConfig = await getNotificationConfig()
    if (!notificationConfig.smsEnabled) {
        console.log(`[CONFIG] 短信通知已禁用，跳过发送到 ${phone}`)
        return { success: true, message: '短信通知已禁用' }
    }

    // 开发环境下不真发短信，直接打印
    if (process.env.NODE_ENV === 'development') {
        console.log(`[DEV] 验证码发送到 ${phone}: ${code}`)
        return { success: true, message: '验证码已发送（开发模式）' }
    }

    // 生产环境使用腾讯云短信
    const secretId = process.env.TENCENT_SECRET_ID
    const secretKey = process.env.TENCENT_SECRET_KEY
    const sdkAppId = process.env.TENCENT_SMS_SDK_APP_ID
    const signName = process.env.TENCENT_SMS_SIGN_NAME
    const templateId = process.env.TENCENT_SMS_TEMPLATE_ID

    if (!secretId || !secretKey || !sdkAppId || !signName || !templateId) {
        console.error('腾讯云短信配置不完整')
        return { success: false, message: '短信服务配置错误' }
    }

    try {
        const client = new SmsClient({
            credential: {
                secretId,
                secretKey,
            },
            region: 'ap-guangzhou',
            profile: {
                httpProfile: {
                    endpoint: 'sms.tencentcloudapi.com',
                },
            },
        })

        const params = {
            PhoneNumberSet: [`+86${phone}`],
            SmsSdkAppId: sdkAppId,
            SignName: signName,
            TemplateId: templateId,
            TemplateParamSet: [code, '5'], // 验证码和有效期（分钟）
        }

        const response = await client.SendSms(params)

        if (response.SendStatusSet?.[0]?.Code === 'Ok') {
            return { success: true, message: '验证码已发送' }
        } else {
            console.error('短信发送失败:', response.SendStatusSet?.[0]?.Message)
            return { success: false, message: response.SendStatusSet?.[0]?.Message || '发送失败' }
        }
    } catch (error) {
        console.error('短信发送异常:', error)
        return { success: false, message: '短信发送失败' }
    }
}
