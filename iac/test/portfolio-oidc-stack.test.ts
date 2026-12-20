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

function resourceToString(resource: unknown): string {
  if (typeof resource === 'string') return resource;
  if (resource && typeof resource === 'object') {
    const obj = resource as Record<string, unknown>;
    if (typeof obj['Fn::Sub'] === 'string') return obj['Fn::Sub'];
    if (Array.isArray(obj['Fn::Join']) && Array.isArray(obj['Fn::Join'][1])) {
      return obj['Fn::Join'][1].map((part) => (typeof part === 'string' ? part : '*')).join('');
    }
  }
  return JSON.stringify(resource);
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

  it('enforces iam:PermissionsBoundary on every Allow statement managing roles or policies', () => {
    expect(boundaryEntry).toBeDefined();
    const [boundaryLogicalId] = boundaryEntry!;
    const expectedBoundaryRef = { Ref: boundaryLogicalId };

    const boundaryConditionedActions = new Set([
      'iam:CreateRole',
      'iam:PutRolePolicy',
      'iam:DeleteRolePolicy',
      'iam:AttachRolePolicy',
      'iam:DetachRolePolicy',
      'iam:DeleteRole',
      'iam:PutRolePermissionsBoundary',
    ]);

    const matchingStatements = backendPolicyStatements.filter((stmt) => {
      if (stmt.Effect !== 'Allow') return false;
      return toArray(stmt.Action).some((action) => boundaryConditionedActions.has(action));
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

  it('explicitly denies modifying or deleting the boundary policy', () => {
    expect(boundaryEntry).toBeDefined();
    const [boundaryLogicalId] = boundaryEntry!;
    const expectedBoundaryRef = { Ref: boundaryLogicalId };

    const requiredDeniedActions = [
      'iam:CreatePolicyVersion',
      'iam:DeletePolicy',
      'iam:SetDefaultPolicyVersion',
    ];

    const denyModifyBoundary = backendPolicyStatements.filter(
      (stmt) =>
        stmt.Effect === 'Deny' &&
        requiredDeniedActions.every((action) => toArray(stmt.Action).includes(action))
    );

    expect(denyModifyBoundary.length).toBeGreaterThan(0);
    for (const stmt of denyModifyBoundary) {
      expect(toArray(stmt.Resource)).toContainEqual(expectedBoundaryRef);
    }
  });

  it('scopes backend IAM role, Lambda, CloudFormation, and S3 resources strictly to the SAM stack', () => {
    const allowStatements = backendPolicyStatements.filter((stmt) => stmt.Effect === 'Allow');
    expect(allowStatements.length).toBeGreaterThan(0);

    for (const stmt of allowStatements) {
      for (const rawRes of toArray(stmt.Resource ?? [])) {
        const res = resourceToString(rawRes);
        expect(res).not.toContain(':role/Portfolio');
        expect(res).not.toContain(':function:Portfolio');
        expect(res).not.toContain(':role/portfolio-*');
        expect(res).not.toContain(':function:portfolio-*');
        expect(res).not.toContain(':stack/Portfolio');
        expect(res).not.toContain(':stack/portfolio-*');

        if (res.includes(':role/')) {
          expect(res).toMatch(/:role\/portfolio-contact-api-/);
        }
        if (res.includes(':function:')) {
          expect(res).toMatch(/:function:portfolio-contact-api-/);
        }
        if (res.includes(':stack/')) {
          expect(res).toMatch(/:stack\/(portfolio-contact-api|aws-sam-cli-managed-default)\/\*/);
        }
        if (res.startsWith('arn:aws:s3:::')) {
          expect(res.toLowerCase()).not.toContain('portfolio');
        }
      }
    }
  });
});
