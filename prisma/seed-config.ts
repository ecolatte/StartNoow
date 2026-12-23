import { PrismaClient } from "@prisma/client"

const prisma = new PrismaClient()

const PRESET_CONFIGS = [
  // AI 配置
  { key: "ai.default_model", value: "gpt-4o-mini", description: "默认 AI 模型", category: "ai", isPublic: true },
  { key: "ai.token_limit_free", value: "10000", description: "免费版 Token 限额/月", category: "ai", isPublic: true },
  { key: "ai.token_limit_pro", value: "1000000", description: "专业版 Token 限额/月", category: "ai", isPublic: true },
  { key: "ai.token_limit_team", value: "5000000", description: "团队版 Token 限额/月", category: "ai", isPublic: true },

  // 套餐配置
  { key: "plan.free.price", value: "0", description: "免费版价格", category: "plan", isPublic: true },
  { key: "plan.free.workspace_limit", value: "1", description: "免费版工作区数量", category: "plan", isPublic: true },
  { key: "plan.free.member_limit", value: "1", description: "免费版成员数量", category: "plan", isPublic: true },
  { key: "plan.free.token_limit", value: "10000", description: "免费版 Token 限额/月", category: "plan", isPublic: true },
  { key: "plan.free.features", value: "1 个工作区,基础 AI 助手,10K Token/月,社区支持", description: "免费版功能特性", category: "plan", isPublic: true },
  { key: "plan.pro.price", value: "199", description: "专业版价格", category: "plan", isPublic: true },
  { key: "plan.pro.workspace_limit", value: "3", description: "专业版工作区数量", category: "plan", isPublic: true },
  { key: "plan.pro.member_limit", value: "1", description: "专业版成员数量", category: "plan", isPublic: true },
  { key: "plan.pro.token_limit", value: "1000000", description: "专业版 Token 限额/月", category: "plan", isPublic: true },
  { key: "plan.pro.features", value: "3 个工作区,进阶 AI 助手与自动化,1M Token/月,优先支持", description: "专业版功能特性", category: "plan", isPublic: true },
  { key: "plan.team.price", value: "399", description: "团队版价格", category: "plan", isPublic: true },
  { key: "plan.team.workspace_limit", value: "15", description: "团队版工作区数量", category: "plan", isPublic: true },
  { key: "plan.team.member_limit", value: "5", description: "团队版成员数量", category: "plan", isPublic: true },
  { key: "plan.team.token_limit", value: "5000000", description: "团队版 Token 限额/月", category: "plan", isPublic: true },
  { key: "plan.team.features", value: "15 个工作区,5 个成员,5M Token/月,团队协作与共享空间", description: "团队版功能特性", category: "plan", isPublic: true },
  { key: "plan.custom.price", value: "-1", description: "定制版价格", category: "plan", isPublic: true },
  { key: "plan.custom.workspace_limit", value: "-1", description: "定制版工作区数量", category: "plan", isPublic: true },
  { key: "plan.custom.member_limit", value: "-1", description: "定制版成员数量", category: "plan", isPublic: true },
  { key: "plan.custom.token_limit", value: "-1", description: "定制版 Token 限额/月", category: "plan", isPublic: true },
  { key: "plan.custom.features", value: "专属部署,SLA 保障,不限成员与 Token,专属成功经理", description: "定制版功能特性", category: "plan", isPublic: true },
  
  // 注册配置
  { key: "registration.open", value: "true", description: "是否开放注册", category: "registration", isPublic: true },
  { key: "registration.require_invite", value: "false", description: "是否需要邀请码", category: "registration", isPublic: true },
  
  // 功能开关
  { key: "feature.maintenance_mode", value: "false", description: "维护模式", category: "feature", isPublic: true },
  { key: "feature.new_feature_enabled", value: "false", description: "新功能开关", category: "feature", isPublic: false },
  
  // 通知配置
  { key: "notification.email_enabled", value: "true", description: "邮件通知开关", category: "notification", isPublic: false },
  { key: "notification.sms_enabled", value: "true", description: "短信通知开关", category: "notification", isPublic: false },
  
  // 通用配置
  { key: "general.site_name", value: "StartNoow", description: "网站名称", category: "general", isPublic: true },
  { key: "general.support_email", value: process.env.SUPPORT_EMAIL || "", description: "客服邮箱", category: "general", isPublic: true },
  { key: "general.support_phone", value: "", description: "客服电话", category: "general", isPublic: true },
]

async function main() {
  console.log("开始初始化全局配置...")

  for (const config of PRESET_CONFIGS) {
    const existing = await prisma.systemConfig.findUnique({
      where: { key: config.key },
    })

    if (existing) {
      console.log(`跳过已存在的配置: ${config.key}`)
      continue
    }

    await prisma.systemConfig.create({
      data: config,
    })
    console.log(`创建配置: ${config.key} = ${config.value}`)
  }

  console.log("全局配置初始化完成!")
}

main()
  .catch((e) => {
    console.error("初始化失败:", e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
