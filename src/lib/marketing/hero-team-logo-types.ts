export interface HeroTeamLogo {
  workspaceId: string
  workspaceName: string
  logoUrl: string
}

export interface HeroTeamLogoSnapshot {
  dateKey: string
  timezone: string
  strategy: 'latest' | 'fallback'
  refreshedAt: string
  workspaceIds: string[]
  logos: HeroTeamLogo[]
}

