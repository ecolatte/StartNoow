import { describe, expect, it } from 'vitest'
import {
    excludeInvitationsForExistingMembers,
    getInvitationTargetKey,
    normalizeInvitationEmail,
    selectLatestInvitationPerTarget,
} from '@/lib/workspace-invitations'

describe('workspace invitations helpers', () => {
    it('normalizes email targets before comparison', () => {
        expect(normalizeInvitationEmail('  User@Example.com ')).toBe('user@example.com')
    })

    it('builds stable target keys for email invites', () => {
        expect(getInvitationTargetKey({
            id: 'invite_1',
            workspaceId: 'ws_1',
            email: 'User@Example.com',
            phone: null,
        })).toBe('ws_1:email:user@example.com')
    })

    it('keeps only the newest invitation per workspace target', () => {
        const now = new Date('2026-03-23T10:00:00.000Z')
        const newer = new Date('2026-03-23T11:00:00.000Z')
        const muchNewer = new Date('2026-03-23T12:00:00.000Z')

        const { activeInvitations, duplicateIds } = selectLatestInvitationPerTarget([
            {
                id: 'invite_old',
                workspaceId: 'ws_1',
                email: 'user@example.com',
                phone: null,
                createdAt: now,
                updatedAt: now,
            },
            {
                id: 'invite_new',
                workspaceId: 'ws_1',
                email: 'USER@example.com',
                phone: null,
                createdAt: newer,
                updatedAt: newer,
            },
            {
                id: 'invite_other_workspace',
                workspaceId: 'ws_2',
                email: 'user@example.com',
                phone: null,
                createdAt: muchNewer,
                updatedAt: muchNewer,
            },
        ])

        expect(activeInvitations.map(invitation => invitation.id)).toEqual([
            'invite_other_workspace',
            'invite_new',
        ])
        expect(duplicateIds).toEqual(['invite_old'])
    })

    it('deduplicates phone invitations independently from email invitations', () => {
        const now = new Date('2026-03-23T10:00:00.000Z')
        const later = new Date('2026-03-23T11:00:00.000Z')

        const { activeInvitations, duplicateIds } = selectLatestInvitationPerTarget([
            {
                id: 'phone_old',
                workspaceId: 'ws_1',
                email: null,
                phone: '+1-202-555-0147',
                createdAt: now,
                updatedAt: now,
            },
            {
                id: 'phone_new',
                workspaceId: 'ws_1',
                email: null,
                phone: '+1-202-555-0147',
                createdAt: later,
                updatedAt: later,
            },
            {
                id: 'email_invite',
                workspaceId: 'ws_1',
                email: 'user@example.com',
                phone: null,
                createdAt: later,
                updatedAt: later,
            },
        ])

        expect(activeInvitations.map(invitation => invitation.id)).toEqual([
            'phone_new',
            'email_invite',
        ])
        expect(duplicateIds).toEqual(['phone_old'])
    })

    it('hides pending invitations that already belong to current workspace members', () => {
        const invitations = excludeInvitationsForExistingMembers(
            [
                {
                    id: 'invite_member_email',
                    email: 'member@example.org',
                    phone: null,
                },
                {
                    id: 'invite_member_phone',
                    email: null,
                    phone: '+1-202-555-0147',
                },
                {
                    id: 'invite_pending_other',
                    email: 'other@example.org',
                    phone: null,
                },
            ],
            [
                {
                    email: ' Member@Example.org ',
                    phone: null,
                },
                {
                    email: null,
                    phone: '+1-202-555-0147',
                },
            ]
        )

        expect(invitations.map(invitation => invitation.id)).toEqual(['invite_pending_other'])
    })
})
