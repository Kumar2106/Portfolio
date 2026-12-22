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

  describe('CloudFront permissions for the imported distribution', () => {
    const WEB_ACL =
      'arn:aws:wafv2:us-east-1:123456789012:global/webacl/CreatedByCloudFront-x/abc';
    const CERT = 'arn:aws:acm:us-east-1:123456789012:certificate/abc';

    function execStatements(props: Record<string, string> = {}): PolicyStatementJson[] {
      const s = new PortfolioOidcStack(new cdk.App(), 'CfStack', {
        siteBucketName: 'kumar-aditya-portfolio',
        distributionId: 'E2GV3YO0H8G1TK',
        ...props,
      });
      const policies = Template.fromStack(s).findResources('AWS::IAM::ManagedPolicy');
      const exec = Object.values(policies).find(
        (res) => res.Properties?.ManagedPolicyName === 'PortfolioCdkExecPolicy'
      );
      return (exec!.Properties.PolicyDocument.Statement ?? []) as PolicyStatementJson[];
    }

    const statements = execStatements({
      distributionWebAclArn: WEB_ACL,
      distributionCertificateArn: CERT,
    });
    const cloudfrontStatements = statements.filter((stmt) =>
      toArray(stmt.Action).some((a) => a.startsWith('cloudfront:'))
    );

    it('lets CloudFormation read and update only the configured distribution', () => {
      const stmt = statements.find((s) => s.Sid === 'PortfolioDistributionReadUpdate');
      expect(stmt?.Effect).toBe('Allow');
      expect(toArray(stmt!.Action).sort()).toEqual([
        'cloudfront:GetDistribution',
        'cloudfront:GetDistributionConfig',
        'cloudfront:ListTagsForResource',
        'cloudfront:TagResource',
        'cloudfront:UntagResource',
        'cloudfront:UpdateDistribution',
      ]);
      const resources = toArray(stmt!.Resource ?? []).map(resourceToString);
      expect(resources).toHaveLength(1);
      expect(resources[0]).toMatch(/:distribution\/E2GV3YO0H8G1TK$/);
    });

    it('never allows creating a distribution and denies deleting this one', () => {
      for (const stmt of statements.filter((s) => s.Effect === 'Allow')) {
        for (const action of toArray(stmt.Action)) {
          expect(['cloudfront:createdistribution', 'cloudfront:createdistributionwithtags',
            'cloudfront:deletedistribution', 'cloudfront:*']).not.toContain(action.toLowerCase());
        }
      }
      const deny = statements.find((s) => s.Sid === 'DenyDeletePortfolioDistribution');
      expect(deny?.Effect).toBe('Deny');
      expect(toArray(deny!.Action)).toEqual(['cloudfront:DeleteDistribution']);
      expect(resourceToString(toArray(deny!.Resource)[0])).toMatch(/:distribution\/E2GV3YO0H8G1TK$/);
    });

    it('uses a wildcard resource only for CreateResponseHeadersPolicy', () => {
      for (const stmt of cloudfrontStatements.filter((s) => s.Effect === 'Allow')) {
        const resources = toArray(stmt.Resource ?? []).map(resourceToString);
        if (resources.includes('*')) {
          expect(toArray(stmt.Action)).toEqual(['cloudfront:CreateResponseHeadersPolicy']);
        }
        for (const res of resources.filter((r) => r !== '*')) {
          expect(res).toMatch(/^arn:aws:cloudfront::\$\{AWS::AccountId\}:/);
        }
      }
    });

    it('allows exactly this set of CloudFront actions, each on exactly these resources', () => {
      // Any new CloudFront grant must be added here on purpose. Catches wildcard actions
      // (cloudfront:Create*, cloudfront:*Distribution) and wider resources (distribution/*).
      const expected: Record<string, string[]> = {
        'cloudfront:GetDistribution': ['distribution/E2GV3YO0H8G1TK'],
        'cloudfront:GetDistributionConfig': ['distribution/E2GV3YO0H8G1TK'],
        'cloudfront:UpdateDistribution': ['distribution/E2GV3YO0H8G1TK'],
        'cloudfront:ListTagsForResource': ['distribution/E2GV3YO0H8G1TK'],
        'cloudfront:TagResource': ['distribution/E2GV3YO0H8G1TK'],
        'cloudfront:UntagResource': ['distribution/E2GV3YO0H8G1TK'],
        'cloudfront:GetVpcOrigin': ['vpcorigin/*'],
        'cloudfront:GetConnectionGroup': ['connection-group/*'],
        'cloudfront:CreateResponseHeadersPolicy': ['*'],
        'cloudfront:GetResponseHeadersPolicy': ['response-headers-policy/*'],
        'cloudfront:UpdateResponseHeadersPolicy': ['response-headers-policy/*'],
        'cloudfront:DeleteResponseHeadersPolicy': ['response-headers-policy/*'],
      };
      const prefix = 'arn:aws:cloudfront::${AWS::AccountId}:';
      const granted: Record<string, string[]> = {};
      for (const stmt of statements.filter((s) => s.Effect === 'Allow')) {
        const resources = toArray(stmt.Resource ?? [])
          .map(resourceToString)
          .map((r) => (r.startsWith(prefix) ? r.slice(prefix.length) : r));
        for (const action of toArray(stmt.Action)) {
          if (!action.toLowerCase().startsWith('cloudfront:')) continue;
          expect(action).not.toContain('*');
          // Each action may appear in one statement only, with only that statement's resources.
          expect(granted[action]).toBeUndefined();
          granted[action] = [...resources].sort();
        }
      }
      expect(granted).toEqual(expected);
    });

    it('reads the exact web ACL and certificate, and nothing else of WAF or ACM', () => {
      const waf = statements.find((s) => s.Sid === 'PortfolioDistributionWebAclRead');
      expect(toArray(waf!.Action)).toEqual(['wafv2:GetWebACL']);
      expect(toArray(waf!.Resource)).toEqual([WEB_ACL]);
      const acm = statements.find((s) => s.Sid === 'PortfolioDistributionCertificateRead');
      expect(toArray(acm!.Action)).toEqual(['acm:DescribeCertificate']);
      expect(toArray(acm!.Resource)).toEqual([CERT]);
      const others = statements.filter(
        (s) => s !== waf && s !== acm &&
          toArray(s.Action).some((a) => /^(wafv2|waf|acm):/.test(a))
      );
      expect(others).toEqual([]);
    });

    it('leaves the WAF and certificate reads out when their ARNs are not configured', () => {
      const sids = execStatements().map((s) => s.Sid);
      expect(sids).not.toContain('PortfolioDistributionWebAclRead');
      expect(sids).not.toContain('PortfolioDistributionCertificateRead');
      expect(sids).toContain('PortfolioDistributionReadUpdate');
    });

    it('keeps CloudFront write actions off the frontend deploy role', () => {
      const frontend = Object.values(iamPolicies)
        .filter((res) =>
          toArray(res.Properties?.Roles ?? []).some(
            (r: { Ref?: string }) => r.Ref?.startsWith('GitHubActionsFrontendDeployRole')
          )
        )
        .flatMap((res) => res.Properties.PolicyDocument.Statement as PolicyStatementJson[]);
      for (const stmt of frontend) {
        for (const action of toArray(stmt.Action)) {
          expect(action.toLowerCase().startsWith('cloudfront:')).toBe(false);
        }
      }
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
