import * as fs from 'fs';
import * as path from 'path';
import { parse } from 'yaml';
import { describe, it, expect } from 'vitest';

interface BootstrapStatement {
  Sid?: string;
  Effect: string;
  Action: string | string[];
  Resource?: unknown;
}

function toArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

function resourceToString(resource: unknown): string {
  if (typeof resource === 'string') return resource;
  if (resource && typeof resource === 'object') {
    const obj = resource as Record<string, unknown>;
    if (typeof obj['Fn::Sub'] === 'string') return obj['Fn::Sub'];
  }
  return JSON.stringify(resource);
}

function isCloudFormationWriteAction(action: string): boolean {
  if (!action.startsWith('cloudformation:')) return false;
  const op = action.slice('cloudformation:'.length);
  return !op.startsWith('Describe') && !op.startsWith('Get') && !op.startsWith('List');
}

describe('portfolio-bootstrap.yaml', () => {
  const templatePath = path.join(__dirname, '../bootstrap/portfolio-bootstrap.yaml');
  const template = parse(fs.readFileSync(templatePath, 'utf8'));
  const deploymentRole = template?.Resources?.DeploymentActionRole;
  const statements: BootstrapStatement[] =
    deploymentRole?.Properties?.Policies?.[0]?.PolicyDocument?.Statement ?? [];

  it('defines DeploymentActionRole with policy statements', () => {
    expect(deploymentRole).toBeDefined();
    expect(statements.length).toBeGreaterThan(0);
  });

  it('scopes all cloudformation write actions in DeploymentActionRole to PortfolioStack or changeSet', () => {
    const cfWriteStatements = statements.filter((stmt) =>
      toArray(stmt.Action).some(isCloudFormationWriteAction)
    );

    expect(cfWriteStatements.length).toBeGreaterThan(0);

    for (const stmt of cfWriteStatements) {
      const resources = toArray(stmt.Resource ?? []);
      expect(resources.length).toBeGreaterThan(0);

      for (const rawRes of resources) {
        const res = resourceToString(rawRes);
        expect(res).not.toBe('*');
        expect(res).toMatch(/stack\/PortfolioStack\/|changeSet\//);
      }
    }
  });

  it('removes the Refactor statement from DeploymentActionRole', () => {
    const refactorStmt = statements.find((stmt) => stmt.Sid === 'Refactor');
    expect(refactorStmt).toBeUndefined();
  });
});
