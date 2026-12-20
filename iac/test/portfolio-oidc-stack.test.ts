import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { describe, it, expect } from 'vitest';
import { PortfolioOidcStack } from '../lib/portfolio-oidc-stack.ts';

interface PolicyStatementJson {
  Sid?: string;
  Effect: string;
  Action: string | string[];
  Resource?: unknown;
  Condition?: Record<string, Record<string, unknown>>;
}

function toArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

describe('PortfolioOidcStack', () => {
  const app = new cdk.App();
  const stack = new PortfolioOidcStack(app, 'PortfolioOidcStack');
  const template = Template.fromStack(stack);
  const templateJson = template.toJSON();

  const managedPolicies = template.findResources('AWS::IAM::ManagedPolicy');
  const boundaryEntry = Object.entries(managedPolicies).find(
    ([, res]) => res.Properties?.ManagedPolicyName === 'PortfolioLambdaBoundary'
  );

  const iamPolicies = template.findResources('AWS::IAM::Policy');
  const backendPolicyStatements: PolicyStatementJson[] = Object.values(iamPolicies)
    .filter((res) =>
      toArray(res.Properties?.Roles ?? []).some(
        (roleRef: { Ref?: string }) =>
          roleRef.Ref && roleRef.Ref.startsWith('GitHubActionsBackendDeployRole')
      )
    )
    .flatMap((res) => (res.Properties?.PolicyDocument?.Statement ?? []) as PolicyStatementJson[]);

  it('defines the PortfolioLambdaBoundary managed policy and exports its ARN', () => {
    expect(boundaryEntry).toBeDefined();
    expect(templateJson.Outputs?.LambdaBoundaryArn).toBeDefined();
  });

  it('enforces iam:PermissionsBoundary on every Allow statement with iam:CreateRole or iam:PutRolePolicy', () => {
    expect(boundaryEntry).toBeDefined();
    const [boundaryLogicalId] = boundaryEntry!;
    const expectedBoundaryRef = { Ref: boundaryLogicalId };

    const matchingStatements = backendPolicyStatements.filter((stmt) => {
      if (stmt.Effect !== 'Allow') return false;
      const actions = toArray(stmt.Action);
      return actions.includes('iam:CreateRole') || actions.includes('iam:PutRolePolicy');
    });

    expect(matchingStatements.length).toBeGreaterThan(0);
    for (const stmt of matchingStatements) {
      expect(stmt.Condition?.StringEquals?.['iam:PermissionsBoundary']).toEqual(
        expectedBoundaryRef
      );
    }
  });

  it('restricts iam:PassRole to lambda.amazonaws.com', () => {
    const passRoleStatements = backendPolicyStatements.filter((stmt) => {
      if (stmt.Effect !== 'Allow') return false;
      return toArray(stmt.Action).includes('iam:PassRole');
    });

    expect(passRoleStatements.length).toBeGreaterThan(0);
    for (const stmt of passRoleStatements) {
      expect(stmt.Condition?.StringEquals?.['iam:PassedToService']).toBe(
        'lambda.amazonaws.com'
      );
    }
  });

  it('keeps the boundary policy free of iam:*, sts:*, or wildcard "*" actions', () => {
    expect(boundaryEntry).toBeDefined();
    const [, boundaryRes] = boundaryEntry!;
    const statements = (boundaryRes.Properties?.PolicyDocument?.Statement ??
      []) as PolicyStatementJson[];

    expect(statements.length).toBeGreaterThan(0);
    for (const stmt of statements) {
      for (const action of toArray(stmt.Action)) {
        expect(action).not.toBe('*');
        expect(action.toLowerCase()).not.toMatch(/^iam:/);
        expect(action.toLowerCase()).not.toMatch(/^sts:/);
      }
    }
  });

  it('explicitly denies iam:DeleteRolePermissionsBoundary', () => {
    const denyDeleteBoundary = backendPolicyStatements.filter(
      (stmt) =>
        stmt.Effect === 'Deny' &&
        toArray(stmt.Action).includes('iam:DeleteRolePermissionsBoundary')
    );

    expect(denyDeleteBoundary.length).toBeGreaterThan(0);
  });
});
