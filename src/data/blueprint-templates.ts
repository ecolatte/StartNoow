/**
 * Blueprint Templates - 项目蓝图预设模板
 * 
 * 提供常用项目类型的 WBS 结构模板，帮助用户快速开始项目规划
 */

import type { BlueprintOutput } from '@/app/actions/blueprint'

export interface BlueprintTemplate {
    id: string
    name: string
    icon: string
    description: string
    phases: BlueprintOutput['phases']
}

export const BLUEPRINT_TEMPLATES: BlueprintTemplate[] = [
    {
        id: "software-dev",
        name: "软件开发项目",
        icon: "💻",
        description: "适用于 Web/App 开发项目",
        phases: [
            {
                title: "需求分析",
                description: "收集和分析项目需求",
                tasks: [
                    {
                        title: "需求调研",
                        description: "与客户沟通，收集业务需求",
                        subtasks: [
                            { title: "用户访谈" },
                            { title: "竞品分析" },
                            { title: "需求文档编写" },
                        ],
                    },
                    {
                        title: "需求评审",
                        description: "组织需求评审会议",
                        subtasks: [
                            { title: "准备评审材料" },
                            { title: "召开评审会议" },
                        ],
                    },
                ],
            },
            {
                title: "系统设计",
                description: "完成技术方案设计",
                tasks: [
                    {
                        title: "架构设计",
                        description: "设计系统整体架构",
                        subtasks: [
                            { title: "技术选型" },
                            { title: "架构图绘制" },
                        ],
                    },
                    {
                        title: "数据库设计",
                        description: "设计数据模型和表结构",
                        subtasks: [
                            { title: "ER 图设计" },
                            { title: "表结构定义" },
                        ],
                    },
                    {
                        title: "接口设计",
                        description: "设计 API 接口规范",
                        subtasks: [
                            { title: "API 文档编写" },
                        ],
                    },
                ],
            },
            {
                title: "开发实现",
                description: "编码实现功能模块",
                tasks: [
                    {
                        title: "后端开发",
                        description: "实现服务端功能",
                        subtasks: [
                            { title: "核心模块开发" },
                            { title: "接口开发" },
                            { title: "单元测试" },
                        ],
                    },
                    {
                        title: "前端开发",
                        description: "实现用户界面",
                        subtasks: [
                            { title: "页面开发" },
                            { title: "组件开发" },
                            { title: "联调测试" },
                        ],
                    },
                ],
            },
            {
                title: "测试验收",
                description: "质量保证和验收",
                tasks: [
                    {
                        title: "功能测试",
                        description: "验证功能正确性",
                        subtasks: [
                            { title: "测试用例编写" },
                            { title: "执行测试" },
                            { title: "缺陷修复" },
                        ],
                    },
                    {
                        title: "用户验收",
                        description: "客户验收测试",
                        subtasks: [
                            { title: "验收演示" },
                            { title: "问题收集" },
                        ],
                    },
                ],
            },
            {
                title: "部署上线",
                description: "系统部署和发布",
                tasks: [
                    {
                        title: "环境部署",
                        description: "配置生产环境",
                        subtasks: [
                            { title: "服务器配置" },
                            { title: "数据库部署" },
                        ],
                    },
                    {
                        title: "上线发布",
                        description: "正式发布上线",
                        subtasks: [
                            { title: "发布准备" },
                            { title: "灰度发布" },
                            { title: "全量发布" },
                        ],
                    },
                ],
            },
        ],
    },
    {
        id: "marketing-campaign",
        name: "市场活动",
        icon: "📣",
        description: "适用于营销推广活动",
        phases: [
            {
                title: "活动策划",
                description: "制定活动方案",
                tasks: [
                    {
                        title: "市场调研",
                        description: "分析目标市场和竞争对手",
                        subtasks: [
                            { title: "目标用户分析" },
                            { title: "竞品活动分析" },
                        ],
                    },
                    {
                        title: "方案制定",
                        description: "制定活动策划方案",
                        subtasks: [
                            { title: "活动主题确定" },
                            { title: "预算编制" },
                            { title: "方案评审" },
                        ],
                    },
                ],
            },
            {
                title: "物料准备",
                description: "准备活动所需物料",
                tasks: [
                    {
                        title: "设计制作",
                        description: "设计活动视觉物料",
                        subtasks: [
                            { title: "主视觉设计" },
                            { title: "宣传物料设计" },
                            { title: "H5/落地页制作" },
                        ],
                    },
                    {
                        title: "内容创作",
                        description: "撰写活动文案",
                        subtasks: [
                            { title: "推广文案" },
                            { title: "社交媒体内容" },
                        ],
                    },
                ],
            },
            {
                title: "渠道投放",
                description: "多渠道推广投放",
                tasks: [
                    {
                        title: "线上投放",
                        description: "数字渠道推广",
                        subtasks: [
                            { title: "社交媒体推广" },
                            { title: "广告投放" },
                            { title: "KOL 合作" },
                        ],
                    },
                    {
                        title: "线下推广",
                        description: "线下渠道推广",
                        subtasks: [
                            { title: "门店物料布置" },
                            { title: "地推活动" },
                        ],
                    },
                ],
            },
            {
                title: "活动执行",
                description: "活动现场执行",
                tasks: [
                    {
                        title: "现场管理",
                        description: "活动现场协调",
                        subtasks: [
                            { title: "场地布置" },
                            { title: "人员安排" },
                            { title: "流程把控" },
                        ],
                    },
                    {
                        title: "互动运营",
                        description: "用户互动管理",
                        subtasks: [
                            { title: "用户引导" },
                            { title: "问题处理" },
                        ],
                    },
                ],
            },
            {
                title: "效果评估",
                description: "活动效果分析",
                tasks: [
                    {
                        title: "数据分析",
                        description: "收集分析活动数据",
                        subtasks: [
                            { title: "数据收集" },
                            { title: "效果分析" },
                            { title: "ROI 计算" },
                        ],
                    },
                    {
                        title: "总结报告",
                        description: "撰写活动总结",
                        subtasks: [
                            { title: "经验总结" },
                            { title: "改进建议" },
                        ],
                    },
                ],
            },
        ],
    },
    {
        id: "general-project",
        name: "通用项目",
        icon: "📋",
        description: "适用于一般性项目",
        phases: [
            {
                title: "项目启动",
                description: "项目立项和启动",
                tasks: [
                    {
                        title: "项目立项",
                        description: "完成项目立项流程",
                        subtasks: [
                            { title: "项目背景分析" },
                            { title: "可行性评估" },
                            { title: "立项审批" },
                        ],
                    },
                    {
                        title: "团队组建",
                        description: "组建项目团队",
                        subtasks: [
                            { title: "人员分配" },
                            { title: "职责明确" },
                        ],
                    },
                ],
            },
            {
                title: "规划阶段",
                description: "制定项目计划",
                tasks: [
                    {
                        title: "范围定义",
                        description: "明确项目范围",
                        subtasks: [
                            { title: "需求收集" },
                            { title: "范围说明书" },
                        ],
                    },
                    {
                        title: "计划制定",
                        description: "制定详细计划",
                        subtasks: [
                            { title: "进度计划" },
                            { title: "资源计划" },
                            { title: "风险计划" },
                        ],
                    },
                ],
            },
            {
                title: "执行阶段",
                description: "项目执行实施",
                tasks: [
                    {
                        title: "任务执行",
                        description: "按计划执行任务",
                        subtasks: [
                            { title: "任务分配" },
                            { title: "进度跟踪" },
                            { title: "问题处理" },
                        ],
                    },
                    {
                        title: "沟通协调",
                        description: "项目沟通管理",
                        subtasks: [
                            { title: "周会汇报" },
                            { title: "干系人沟通" },
                        ],
                    },
                ],
            },
            {
                title: "监控阶段",
                description: "项目监控和调整",
                tasks: [
                    {
                        title: "进度监控",
                        description: "监控项目进度",
                        subtasks: [
                            { title: "进度检查" },
                            { title: "偏差分析" },
                        ],
                    },
                    {
                        title: "质量控制",
                        description: "确保交付质量",
                        subtasks: [
                            { title: "质量检查" },
                            { title: "问题整改" },
                        ],
                    },
                ],
            },
            {
                title: "收尾阶段",
                description: "项目收尾和总结",
                tasks: [
                    {
                        title: "项目验收",
                        description: "完成项目验收",
                        subtasks: [
                            { title: "验收准备" },
                            { title: "验收会议" },
                            { title: "签字确认" },
                        ],
                    },
                    {
                        title: "项目总结",
                        description: "总结经验教训",
                        subtasks: [
                            { title: "经验总结" },
                            { title: "文档归档" },
                        ],
                    },
                ],
            },
        ],
    },
]
