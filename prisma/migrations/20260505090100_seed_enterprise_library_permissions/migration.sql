-- Enterprise Library RBAC seed.
-- Kept separate from ALTER TYPE because PostgreSQL cannot use a new enum value
-- in the same transaction where it was added.

INSERT INTO "role_permissions" ("id", "role", "scope", "resource", "action", "allowed", "createdAt", "updatedAt")
VALUES
    (gen_random_uuid(), 'OWNER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'CREATE', true, NOW(), NOW()),
    (gen_random_uuid(), 'OWNER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'READ', true, NOW(), NOW()),
    (gen_random_uuid(), 'OWNER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'UPDATE', true, NOW(), NOW()),
    (gen_random_uuid(), 'OWNER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'DELETE', true, NOW(), NOW()),
    (gen_random_uuid(), 'OWNER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'MANAGE', true, NOW(), NOW()),
    (gen_random_uuid(), 'ADMIN', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'CREATE', true, NOW(), NOW()),
    (gen_random_uuid(), 'ADMIN', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'READ', true, NOW(), NOW()),
    (gen_random_uuid(), 'ADMIN', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'UPDATE', true, NOW(), NOW()),
    (gen_random_uuid(), 'ADMIN', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'DELETE', true, NOW(), NOW()),
    (gen_random_uuid(), 'ADMIN', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'MANAGE', true, NOW(), NOW()),
    (gen_random_uuid(), 'MEMBER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'CREATE', true, NOW(), NOW()),
    (gen_random_uuid(), 'MEMBER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'READ', true, NOW(), NOW()),
    (gen_random_uuid(), 'MEMBER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'UPDATE', false, NOW(), NOW()),
    (gen_random_uuid(), 'MEMBER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'DELETE', false, NOW(), NOW()),
    (gen_random_uuid(), 'MEMBER', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'MANAGE', false, NOW(), NOW()),
    (gen_random_uuid(), 'EXTERNAL', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'CREATE', false, NOW(), NOW()),
    (gen_random_uuid(), 'EXTERNAL', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'READ', false, NOW(), NOW()),
    (gen_random_uuid(), 'EXTERNAL', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'UPDATE', false, NOW(), NOW()),
    (gen_random_uuid(), 'EXTERNAL', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'DELETE', false, NOW(), NOW()),
    (gen_random_uuid(), 'EXTERNAL', 'WORKSPACE', 'ENTERPRISE_LIBRARY', 'MANAGE', false, NOW(), NOW())
ON CONFLICT ("role", "scope", "resource", "action") DO UPDATE
SET "allowed" = EXCLUDED."allowed", "updatedAt" = NOW();
