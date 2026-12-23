import { PrismaClient, UserRole, PermissionScope, PermissionResource, PermissionAction } from '@prisma/client'

const prisma = new PrismaClient()

// 权限配置类型
interface PermissionConfig {
    role: UserRole
    scope: PermissionScope
    resource: PermissionResource
    action: PermissionAction
    allowed: boolean
}

// 定义所有默认权限配置
// 基于 doc/System_Permissions.md 文档
const defaultPermissions: PermissionConfig[] = [
    // ============================================
    // 工作空间级别 (WORKSPACE Scope) 权限
    // ============================================

    // --- OWNER 权限 (工作空间所有者 - 全部权限) ---
    // workspace 资源
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'MANAGE', allowed: true },
    // project 资源
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'MANAGE', allowed: true },
    // task 资源
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK', action: 'MANAGE', allowed: true },
    // task comment 资源
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: true },
    // document 资源
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'MANAGE', allowed: true },
    // transaction 资源
    // invoice 资源 (发票管理 - 仅 OWNER 可访问)
    // member 资源
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'MANAGE', allowed: true },
    // settings 资源
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'MANAGE', allowed: true },
    // client 资源 (客户管理)
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'MANAGE', allowed: true }, // MANAGE 用于查看统计数据
    // enterprise library 资源
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'MANAGE', allowed: true },

    // --- ADMIN 权限 (管理员 - 常规协作与成员管理，不含财务/客户) ---
    // workspace 资源
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'DELETE', allowed: false }, // 不能删除工作空间
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'MANAGE', allowed: true },
    // project 资源
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'DELETE', allowed: false }, // 只能删除自己创建的
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'PROJECT', action: 'MANAGE', allowed: true },
    // task 资源
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK', action: 'MANAGE', allowed: true },
    // task comment 资源
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: true },
    // document 资源
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'MANAGE', allowed: true },
    // transaction 资源 (财务仅 Workspace Owner 可访问)
    // member 资源
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'MEMBER', action: 'MANAGE', allowed: true },
    // settings 资源
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'MANAGE', allowed: false },
    // client 资源 (客户仅 Workspace Owner 可访问)
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'CREATE', allowed: false },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'READ', allowed: false },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'UPDATE', allowed: false },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'DELETE', allowed: false },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'CLIENT', action: 'MANAGE', allowed: false },
    // enterprise library 资源
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'MANAGE', allowed: true },

    // --- MEMBER 权限 (普通成员 - 有限权限) ---
    // workspace 资源
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'MANAGE', allowed: false },
    // project 资源
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'READ', allowed: true }, // 可以查看项目
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'UPDATE', allowed: false }, // 只能编辑自己创建的
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'PROJECT', action: 'MANAGE', allowed: false },
    // task 资源
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK', action: 'MANAGE', allowed: false },
    // task comment 资源
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: false },
    // document 资源
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'MANAGE', allowed: false },
    // transaction 资源
    // member 资源
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'CREATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'MEMBER', action: 'MANAGE', allowed: false },
    // settings 资源
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'READ', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'MANAGE', allowed: false },
    // client 资源 (客户仅 Workspace Owner 可访问)
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'CREATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'READ', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'CLIENT', action: 'MANAGE', allowed: false }, // 不能查看统计数据
    // enterprise library 资源
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'MANAGE', allowed: false },

    // --- EXTERNAL 权限 (外部成员 - 最小权限) ---
    // workspace 资源
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'READ', allowed: true }, // 可以查看工作空间
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'WORKSPACE', action: 'MANAGE', allowed: false },
    // project 资源
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'PROJECT', action: 'CREATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'PROJECT', action: 'READ', allowed: false }, // 只能看被加入的项目
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'PROJECT', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'PROJECT', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'PROJECT', action: 'MANAGE', allowed: false },
    // task 资源
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK', action: 'CREATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK', action: 'READ', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK', action: 'MANAGE', allowed: false },
    // task comment 资源
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: false },
    // document 资源
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'CREATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'READ', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'DOCUMENT', action: 'MANAGE', allowed: false },
    // transaction 资源
    // member 资源
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'MEMBER', action: 'CREATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'MEMBER', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'MEMBER', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'MEMBER', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'MEMBER', action: 'MANAGE', allowed: false },
    // settings 资源
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'READ', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'SETTINGS', action: 'MANAGE', allowed: false },
    // client 资源 (客户管理) - External 无客户权限
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'CLIENT', action: 'CREATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'CLIENT', action: 'READ', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'CLIENT', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'CLIENT', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'CLIENT', action: 'MANAGE', allowed: false },
    // enterprise library 资源
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'CREATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'READ', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'WORKSPACE', resource: 'ENTERPRISE_LIBRARY', action: 'MANAGE', allowed: false },

    // ============================================
    // 项目级别 (PROJECT Scope) 权限
    // ============================================

    // --- OWNER 权限 (项目负责人 - 全部权限) ---
    { role: 'OWNER', scope: 'PROJECT', resource: 'PROJECT', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'PROJECT', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'PROJECT', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'PROJECT', action: 'MANAGE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK', action: 'MANAGE', allowed: true },
    // task comment 资源
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'MANAGE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'MEMBER', action: 'MANAGE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE', action: 'MANAGE', allowed: true },
    // project update comment 资源
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'CREATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'READ', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'UPDATE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'DELETE', allowed: true },
    { role: 'OWNER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'MANAGE', allowed: true },

    // --- MEMBER 权限 (项目成员 - 可发布更新，不能看财务) ---
    { role: 'MEMBER', scope: 'PROJECT', resource: 'PROJECT', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'PROJECT', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'PROJECT', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'PROJECT', action: 'MANAGE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK', action: 'UPDATE', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK', action: 'MANAGE', allowed: false },
    // task comment 资源
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'DOCUMENT', action: 'MANAGE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'MEMBER', action: 'CREATE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'MEMBER', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'MEMBER', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'MEMBER', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'MEMBER', action: 'MANAGE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE', action: 'CREATE', allowed: true }, // 可发布更新
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE', action: 'MANAGE', allowed: false },
    // project update comment 资源
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'CREATE', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'READ', allowed: true },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'UPDATE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'DELETE', allowed: false },
    { role: 'MEMBER', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'MANAGE', allowed: false },

    // --- EXTERNAL 权限 (外部成员 - 可创建任务，不能发布更新和看财务) ---
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'PROJECT', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'PROJECT', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'PROJECT', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'PROJECT', action: 'MANAGE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK', action: 'CREATE', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK', action: 'UPDATE', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK', action: 'MANAGE', allowed: false },
    // task comment 资源
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'DOCUMENT', action: 'CREATE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'DOCUMENT', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'DOCUMENT', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'DOCUMENT', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'DOCUMENT', action: 'MANAGE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'MEMBER', action: 'CREATE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'MEMBER', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'MEMBER', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'MEMBER', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'MEMBER', action: 'MANAGE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE', action: 'CREATE', allowed: false }, // 不能发布更新
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE', action: 'MANAGE', allowed: false },
    // project update comment 资源
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'CREATE', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'READ', allowed: true },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'UPDATE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'DELETE', allowed: false },
    { role: 'EXTERNAL', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'MANAGE', allowed: false },

    // --- ADMIN 权限 (项目级别 - 同 MEMBER，因为项目没有 ADMIN 角色，使用 workspace ADMIN 时继承) ---
    { role: 'ADMIN', scope: 'PROJECT', resource: 'PROJECT', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'PROJECT', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'PROJECT', action: 'DELETE', allowed: false },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'PROJECT', action: 'MANAGE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK', action: 'MANAGE', allowed: true },
    // task comment 资源
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'TASK_COMMENT', action: 'MANAGE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'DOCUMENT', action: 'MANAGE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'MEMBER', action: 'MANAGE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE', action: 'MANAGE', allowed: true },
    // project update comment 资源
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'CREATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'READ', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'UPDATE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'DELETE', allowed: true },
    { role: 'ADMIN', scope: 'PROJECT', resource: 'UPDATE_COMMENT', action: 'MANAGE', allowed: true },
]

/**
 * 初始化默认权限配置
 * 使用 upsert 确保幂等性
 */
export async function seedPermissions() {
    console.log('🔐 Seeding role permissions...')

    let created = 0
    let updated = 0

    for (const perm of defaultPermissions) {
        const result = await prisma.rolePermission.upsert({
            where: {
                role_scope_resource_action: {
                    role: perm.role,
                    scope: perm.scope,
                    resource: perm.resource,
                    action: perm.action,
                },
            },
            update: {
                allowed: perm.allowed,
            },
            create: {
                role: perm.role,
                scope: perm.scope,
                resource: perm.resource,
                action: perm.action,
                allowed: perm.allowed,
            },
        })

        // 简单判断是创建还是更新（通过时间戳）
        if (result.createdAt.getTime() === result.updatedAt.getTime()) {
            created++
        } else {
            updated++
        }
    }

    console.log(`✅ Role permissions seeded: ${created} created, ${updated} updated (total: ${defaultPermissions.length})`)
}

// 独立运行时
async function main() {
    await seedPermissions()
}

main()
    .catch((e) => {
        console.error('❌ Seeding permissions failed:', e)
        process.exit(1)
    })
    .finally(async () => {
        await prisma.$disconnect()
    })
