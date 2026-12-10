// Propose - creates pull requests with proposed changes
export interface ProposedChange {
  entityType: string;
  entityId: string;
  field: string;
  oldValue: unknown;
  newValue: unknown;
  sourceUrl: string;
  sourceTitle: string;
  retrievedOn: string;
  riskLabel: 'high-risk' | 'low-risk';
}

export async function createProposals(
  extractions: Array<{
    entityType: string;
    entityId: string;
    field: string;
    oldValue: unknown;
    newValue: unknown;
    sourceText: string;
    confidence: number;
  }>
): Promise<ProposedChange[]> {
  // Convert extractions to proposed changes
  // Placeholder implementation
  return extractions.map(e => ({
    entityType: e.entityType,
    entityId: e.entityId,
    field: e.field,
    oldValue: e.oldValue,
    newValue: e.newValue,
    sourceUrl: '',
    sourceTitle: '',
    retrievedOn: new Date().toISOString(),
    riskLabel: 'high-risk' as const,
  }));
}

export async function openPullRequest(
  changes: ProposedChange[]
): Promise<string | null> {
  // Would use GitHub API to create PR
  // Placeholder implementation
  console.log('Would create PR with changes:', changes.length);
  return null;
}