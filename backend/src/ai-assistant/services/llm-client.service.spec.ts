import { ConfigService } from '@nestjs/config';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { AiToolRegistryService } from './ai-tool-registry.service';
import { LlmClientService } from './llm-client.service';

describe('LlmClientService Gemini Schema Sanitization', () => {
  it('converts all registered AiToolRegistry schemas into valid Gemini Schema objects', () => {
    const llm = new LlmClientService({
      get: jest.fn(),
    } as unknown as ConfigService);

    const registry = new AiToolRegistryService(
      {} as any,
      {} as any,
      {} as any,
      { isConfigured: () => true } as any,
      {} as any,
    );

    const defs = registry.getDefinitionsForContext({
      userId: 'u1',
      userName: 'Test',
      userEmail: 'test@example.com',
      conversationId: 'c1',
      workspaceId: 'w1',
      workspaceName: 'WS',
      workspaceRole: WorkspaceRole.OWNER,
      timeZone: 'UTC',
    });

    expect(defs.length).toBeGreaterThanOrEqual(11);

    const assertValidGeminiNode = (node: any) => {
      expect(typeof node.type).toBe('string');
      expect(Array.isArray(node.type)).toBe(false);
      expect(node.$schema).toBeUndefined();
      expect(node.additionalProperties).toBeUndefined();
      expect(node.pattern).toBeUndefined();
      if (node.format !== undefined) {
        expect([
          'enum',
          'date-time',
          'int32',
          'int64',
          'float',
          'double',
        ]).toContain(node.format);
      }
      if (node.properties) {
        for (const prop of Object.values(node.properties)) {
          assertValidGeminiNode(prop);
        }
      }
      if (node.items) {
        assertValidGeminiNode(node.items);
      }
    };

    for (const def of defs) {
      const sanitized = llm.sanitizeGeminiSchema(def.parametersJsonSchema);
      assertValidGeminiNode(sanitized);
    }

    const updateTask = defs.find((d) => d.name === 'update_task')!;
    const sanitizedUpdate = llm.sanitizeGeminiSchema(
      updateTask.parametersJsonSchema,
    );
    expect(sanitizedUpdate.properties.dueDate).toEqual(
      expect.objectContaining({ type: 'STRING', nullable: true }),
    );
  });
});
