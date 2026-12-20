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
      return obj['Fn::Join'][1]
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && typeof (part as { Ref?: string }).Ref === 'string') {
            return `\${${(part as { Ref: string }).Ref}}`;
          }
          return '*';
        })
        .join('');
    }
  }
  return JSON.stringify(resource);
}

describe('PortfolioOidcStack', () => {
  const app = new cdk.App();
  const stack = new PortfolioOidcStack(app, 'PortfolioOidcStack', {
    siteBucketName: 'kumar-aditya-portfolio',
    distributionId: 'E2GV3YO0H8G1TK',
  });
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

  describe('Frontend CDK bootstrap & execution policies', () => {
    const frontendPolicyStatements: PolicyStatementJson[] = Object.values(iamPolicies)
      .filter((res) =>
        toArray(res.Properties?.Roles ?? []).some(
          (roleRef: { Ref?: string }) =>
            roleRef.Ref && roleRef.Ref.startsWith('GitHubActionsFrontendDeployRole')
        )
      )
      .flatMap((res) => (res.Properties?.PolicyDocument?.Statement ?? []) as PolicyStatementJson[]);

    const cdkResourceBoundaryEntry = Object.entries(managedPolicies).find(
      ([, res]) => res.Properties?.ManagedPolicyName === 'PortfolioCdkResourceBoundary'
    );
    const cdkExecPolicyEntry = Object.entries(managedPolicies).find(
      ([, res]) => res.Properties?.ManagedPolicyName === 'PortfolioCdkExecPolicy'
    );

    it('exports CdkExecPolicyArn and CdkResourceBoundaryArn outputs', () => {
      expect(cdkResourceBoundaryEntry).toBeDefined();
      expect(cdkExecPolicyEntry).toBeDefined();
      expect(templateJson.Outputs?.CdkExecPolicyArn).toBeDefined();
      expect(templateJson.Outputs?.CdkResourceBoundaryArn).toBeDefined();
    });

    it('restricts the frontend role to exactly CDKBootstrapRoleAssumption and SSMBootstrapLookup', () => {
      const sids = frontendPolicyStatements.map((stmt) => stmt.Sid);
      expect(sids).toEqual(['CDKBootstrapRoleAssumption', 'SSMBootstrapLookup']);
    });

    it('contains no cdk-* or hnb659fds in frontend role resources', () => {
      for (const stmt of frontendPolicyStatements) {
        for (const rawRes of toArray(stmt.Resource ?? [])) {
          const res = resourceToString(rawRes);
          expect(res).not.toContain('cdk-*');
          expect(res).not.toContain('hnb659fds');
        }
      }
    });

    it('enforces PortfolioCdkResourceBoundary on all IAM write actions except Get/Tag/Untag/PassRole in PortfolioCdkExecPolicy', () => {
      expect(cdkResourceBoundaryEntry).toBeDefined();
      expect(cdkExecPolicyEntry).toBeDefined();

      const [boundaryLogicalId] = cdkResourceBoundaryEntry!;
      const expectedBoundaryRef = { Ref: boundaryLogicalId };
      const [, execPolicyRes] = cdkExecPolicyEntry!;
      const statements = (execPolicyRes.Properties?.PolicyDocument?.Statement ??
        []) as PolicyStatementJson[];

      const allowedUnboundedIam = new Set([
        'iam:GetRole',
        'iam:GetRolePolicy',
        'iam:ListRolePolicies',
        'iam:ListAttachedRolePolicies',
        'iam:TagRole',
        'iam:UntagRole',
        'iam:PassRole',
      ]);

      const iamWriteStatements = statements.filter((stmt) => {
        if (stmt.Effect !== 'Allow') return false;
        return toArray(stmt.Action).some(
          (action) => action.startsWith('iam:') && !allowedUnboundedIam.has(action)
        );
      });

      expect(iamWriteStatements.length).toBeGreaterThan(0);
      for (const stmt of iamWriteStatements) {
        expect(stmt.Condition?.StringEquals?.['iam:PermissionsBoundary']).toEqual(
          expectedBoundaryRef
        );
      }
    });

    it('limits iam:PassRole in PortfolioCdkExecPolicy to lambda.amazonaws.com', () => {
      expect(cdkExecPolicyEntry).toBeDefined();
      const [, execPolicyRes] = cdkExecPolicyEntry!;
      const statements = (execPolicyRes.Properties?.PolicyDocument?.Statement ??
        []) as PolicyStatementJson[];

      const passRoleStatements = statements.filter(
        (stmt) => stmt.Effect === 'Allow' && toArray(stmt.Action).includes('iam:PassRole')
      );

      expect(passRoleStatements.length).toBeGreaterThan(0);
      for (const stmt of passRoleStatements) {
        expect(stmt.Condition?.StringEquals?.['iam:PassedToService']).toBe(
          'lambda.amazonaws.com'
        );
      }
    });

    it('keeps both new policies free of wildcard service actions', () => {
      expect(cdkResourceBoundaryEntry).toBeDefined();
      expect(cdkExecPolicyEntry).toBeDefined();

      const forbiddenActions = new Set([
        '*',
        'iam:*',
        'sts:*',
        's3:*',
        'lambda:*',
        'cloudformation:*',
      ]);

      for (const [, policyRes] of [cdkResourceBoundaryEntry!, cdkExecPolicyEntry!]) {
        const statements = (policyRes.Properties?.PolicyDocument?.Statement ??
          []) as PolicyStatementJson[];
        expect(statements.length).toBeGreaterThan(0);
        for (const stmt of statements) {
          for (const action of toArray(stmt.Action)) {
            expect(forbiddenActions.has(action.toLowerCase())).toBe(false);
          }
        }
      }
    });

    it('includes both Deny statements in PortfolioCdkExecPolicy', () => {
      expect(cdkResourceBoundaryEntry).toBeDefined();
      expect(cdkExecPolicyEntry).toBeDefined();

      const [boundaryLogicalId] = cdkResourceBoundaryEntry!;
      const [, execPolicyRes] = cdkExecPolicyEntry!;
      const statements = (execPolicyRes.Properties?.PolicyDocument?.Statement ??
        []) as PolicyStatementJson[];

      const denyDeleteBoundary = statements.filter(
        (stmt) =>
          stmt.Effect === 'Deny' &&
          toArray(stmt.Action).includes('iam:DeleteRolePermissionsBoundary')
      );
      expect(denyDeleteBoundary.length).toBeGreaterThan(0);

      const requiredDeniedPolicyActions = [
        'iam:CreatePolicyVersion',
        'iam:DeletePolicy',
        'iam:SetDefaultPolicyVersion',
      ];
      const denyModifyPolicies = statements.filter(
        (stmt) =>
          stmt.Effect === 'Deny' &&
          requiredDeniedPolicyActions.every((action) => toArray(stmt.Action).includes(action))
      );
      expect(denyModifyPolicies.length).toBeGreaterThan(0);
      for (const stmt of denyModifyPolicies) {
        expect(toArray(stmt.Resource)).toContainEqual({ Ref: boundaryLogicalId });
        const resourceStrings = toArray(stmt.Resource ?? []).map(resourceToString);
        expect(
          resourceStrings.some((res) => res.endsWith(':policy/PortfolioCdkExecPolicy'))
        ).toBe(true);
      }
    });

    it('throws if neither props nor context provide siteBucketName and distributionId', () => {
      const emptyApp = new cdk.App();
      expect(() => new PortfolioOidcStack(emptyApp, 'MissingContextStack')).toThrow(
        /siteBucketName.*distributionId/
      );
    });

    it('allows PortfolioCdkExecPolicy to read only the portfolio bootstrap version parameter', () => {
      expect(cdkExecPolicyEntry).toBeDefined();
      const [, execPolicyRes] = cdkExecPolicyEntry!;
      const statements = (execPolicyRes.Properties?.PolicyDocument?.Statement ??
        []) as PolicyStatementJson[];

      const ssmStmt = statements.find((stmt) => stmt.Sid === 'ReadPortfolioBootstrapVersion');
      expect(ssmStmt).toBeDefined();
      expect(ssmStmt!.Effect).toBe('Allow');
      expect(toArray(ssmStmt!.Action)).toEqual(['ssm:GetParameter', 'ssm:GetParameters']);

      const resources = toArray(ssmStmt!.Resource ?? []);
      expect(resources).toHaveLength(1);
      const resStr = resourceToString(resources[0]);
      expect(resStr).toContain(':parameter/cdk-bootstrap/portfolio/version');
      expect(resStr).not.toContain('*');
      expect(resStr).not.toContain('hnb659fds');
    });
  });

  describe('Backend CloudWatch alarm and SNS permissions', () => {
    const frontendPolicyStatements: PolicyStatementJson[] = Object.values(iamPolicies)
      .filter((res) =>
        toArray(res.Properties?.Roles ?? []).some(
          (roleRef: { Ref?: string }) =>
            roleRef.Ref && roleRef.Ref.startsWith('GitHubActionsFrontendDeployRole')
        )
      )
      .flatMap((res) => (res.Properties?.PolicyDocument?.Statement ?? []) as PolicyStatementJson[]);

    it('includes CloudWatchAlarmsSAMDeployment and SNSAlarmTopicSAMDeployment on the backend deploy role', () => {
      const cwStmt = backendPolicyStatements.find(
        (stmt) => stmt.Sid === 'CloudWatchAlarmsSAMDeployment'
      );
      const snsStmt = backendPolicyStatements.find(
        (stmt) => stmt.Sid === 'SNSAlarmTopicSAMDeployment'
      );

      expect(cwStmt).toBeDefined();
      expect(snsStmt).toBeDefined();

      for (const stmt of [cwStmt!, snsStmt!]) {
        expect(stmt.Effect).toBe('Allow');
        const resources = toArray(stmt.Resource ?? []).map(resourceToString);
        expect(resources.length).toBeGreaterThan(0);
        for (const res of resources) {
          expect(res).not.toBe('*');
          expect(res).toMatch(/(:alarm:|:)portfolio-contact-api-\*/);
        }
      }
    });

    it('keeps CloudWatch and SNS actions off the frontend deploy role', () => {
      for (const stmt of frontendPolicyStatements) {
        for (const action of toArray(stmt.Action)) {
          const lower = action.toLowerCase();
          expect(lower.startsWith('cloudwatch:')).toBe(false);
          expect(lower.startsWith('sns:')).toBe(false);
        }
      }
    });
  });
});
