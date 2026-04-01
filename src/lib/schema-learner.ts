/**
 * Schema Learner: automatically learns the structure of API responses
 * and detects when the schema changes.
 */

export interface SchemaField {
  type: string; // 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array'
  children?: Record<string, SchemaField>;
  arrayItemType?: SchemaField;
  seen: number;
}

export interface ContractViolation {
  endpoint: string;
  method: string;
  field: string;
  expected: string;
  actual: string;
  type: 'missing_field' | 'type_change' | 'new_field';
  timestamp: string;
}

export function learnSchema(data: unknown, existing?: SchemaField): SchemaField {
  const type = getType(data);
  const field: SchemaField = { type, seen: (existing?.seen || 0) + 1 };

  if (type === 'object' && data && typeof data === 'object' && !Array.isArray(data)) {
    field.children = {};
    const obj = data as Record<string, unknown>;
    for (const [key, value] of Object.entries(obj)) {
      field.children[key] = learnSchema(value, existing?.children?.[key]);
    }
    // Keep fields from existing schema that aren't in this sample
    if (existing?.children) {
      for (const [key, existingField] of Object.entries(existing.children)) {
        if (!field.children[key]) {
          field.children[key] = existingField;
        }
      }
    }
  }

  if (type === 'array' && Array.isArray(data) && data.length > 0) {
    field.arrayItemType = learnSchema(data[0], existing?.arrayItemType);
  }

  return field;
}

export function validateAgainstSchema(data: unknown, schema: SchemaField, path = ''): ContractViolation[] {
  const violations: ContractViolation[] = [];
  const type = getType(data);

  // Type mismatch
  if (type !== schema.type && schema.seen > 2) {
    violations.push({
      endpoint: '', method: '', field: path || '(root)',
      expected: schema.type, actual: type,
      type: 'type_change', timestamp: new Date().toISOString(),
    });
  }

  if (type === 'object' && schema.children && data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;

    // Check for missing fields
    for (const [key, fieldSchema] of Object.entries(schema.children)) {
      if (!(key in obj) && fieldSchema.seen > 3) {
        violations.push({
          endpoint: '', method: '', field: path ? `${path}.${key}` : key,
          expected: fieldSchema.type, actual: 'missing',
          type: 'missing_field', timestamp: new Date().toISOString(),
        });
      }
    }

    // Check for new fields
    for (const key of Object.keys(obj)) {
      if (!schema.children[key] && schema.seen > 3) {
        violations.push({
          endpoint: '', method: '', field: path ? `${path}.${key}` : key,
          expected: 'not present', actual: getType(obj[key]),
          type: 'new_field', timestamp: new Date().toISOString(),
        });
      }
    }

    // Recurse into known fields
    for (const [key, value] of Object.entries(obj)) {
      if (schema.children[key]) {
        const childViolations = validateAgainstSchema(value, schema.children[key], path ? `${path}.${key}` : key);
        violations.push(...childViolations);
      }
    }
  }

  return violations;
}

function getType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/**
 * Schema store: maintains learned schemas per endpoint
 */
export class SchemaStore {
  private schemas = new Map<string, SchemaField>();

  learn(endpointKey: string, responseBody: string): ContractViolation[] {
    let data: unknown;
    try {
      data = JSON.parse(responseBody);
    } catch {
      return [];
    }

    const existing = this.schemas.get(endpointKey);
    const newSchema = learnSchema(data, existing);
    this.schemas.set(endpointKey, newSchema);

    // Only validate after we have seen at least 3 responses
    if (existing && existing.seen >= 3) {
      return validateAgainstSchema(data, existing);
    }

    return [];
  }

  getSchema(endpointKey: string): SchemaField | undefined {
    return this.schemas.get(endpointKey);
  }

  getAllSchemas(): Map<string, SchemaField> {
    return this.schemas;
  }
}
