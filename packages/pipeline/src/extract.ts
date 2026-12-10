// Extract - extracts structured data from source content
export interface ExtractionResult {
  entityType: string;
  entityId: string;
  field: string;
  oldValue: unknown;
  newValue: unknown;
  sourceText: string;
  confidence: number;
}

export async function extractFromSnapshot(
  _sourceId: string,
  content: string
): Promise<ExtractionResult[]> {
  // Rule-based extraction first, then LLM-assisted
  // Placeholder implementation
  
  const results: ExtractionResult[] = [];
  
  // Example: extract dates using regex
  const datePatterns = [
    /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4})/gi,
    /(\d{4}-\d{2}-\d{2})/g,
  ];
  
  for (const pattern of datePatterns) {
    const matches = content.matchAll(pattern);
    for (const match of matches) {
      results.push({
        entityType: 'deadline',
        entityId: 'unknown',
        field: 'date',
        oldValue: null,
        newValue: match[1],
        sourceText: match[0],
        confidence: 0.7,
      });
    }
  }
  
  return results;
}

export async function llmExtract(
  _content: string,
  _entityType: string
): Promise<ExtractionResult[]> {
  // LLM-assisted extraction using offline budget
  // Placeholder implementation
  return [];
}