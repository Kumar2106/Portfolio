import * as cdk from 'aws-cdk-lib';
import { aws_iam as iam } from 'aws-cdk-lib';
import { Construct } from 'constructs';

export interface PortfolioOidcStackProps extends cdk.StackProps {
  /**
   * GitHub repository in 'owner/repo' format.
   * @default 'Kumar2106/Portfolio'
   */
  readonly githubRepo?: string;

  /**
   * Whether the GitHub OIDC Identity Provider already exists in this AWS account.
   * If true, imports the existing provider; if false, creates a new one.
   * @default false
   */
  readonly existingOidcProvider?: boolean;

  /**
   * Target branch filter for OIDC role assumption.
   * @default 'refs/heads/main'
   */
  readonly branchFilter?: string;

  /**
   * Existing S3 site bucket name for PortfolioCdkResourceBoundary.
   */
  readonly siteBucketName?: string;

  /**
   * Existing CloudFront distribution ID for PortfolioCdkResourceBoundary.
   */
  readonly distributionId?: string;

  /**
   * ARN of the WAF web ACL attached to the distribution (context: distributionWebAclArn).
   * When set, PortfolioCdkExecPolicy may read it, so a CloudFormation update that resubmits
   * the distribution's config can't fail on a WAF read check.
   */
  readonly distributionWebAclArn?: string;

  /**
   * ARN of the ACM certificate on the distribution (context: distributionCertificateArn).
   * When set, PortfolioCdkExecPolicy may describe it, for the same reason as the web ACL.
   */
  readonly distributionCertificateArn?: string;
}

export class PortfolioOidcStack extends cdk.Stack {
  public readonly oidcProvider: iam.IOpenIdConnectProvider;
  public readonly frontendDeployRole: iam.Role;
  public readonly backendDeployRole: iam.Role;
  public readonly lambdaBoundary: iam.ManagedPolicy;
  public readonly cdkResourceBoundary: iam.ManagedPolicy;
  public readonly cdkExecPolicy: iam.ManagedPolicy;
  /** Alias pointing to frontendDeployRole for backward compatibility */
  public readonly deployRole: iam.Role;

  constructor(scope: Construct, id: string, props?: PortfolioOidcStackProps) {
    super(scope, id, props);

    const githubRepo = props?.githubRepo || 'Kumar2106/Portfolio';
    const branchFilter = props?.branchFilter || 'refs/heads/main';

    // 1. GitHub OpenID Connect (OIDC) Identity Provider
    // AWS accounts can only have ONE OIDC provider for token.actions.githubusercontent.com
    if (props?.existingOidcProvider) {
      this.oidcProvider = iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(
        this,
        'GitHubOidcProvider',
        `arn:aws:iam::${this.account}:oidc-provider/token.actions.githubusercontent.com`
      );
    } else {
      this.oidcProvider = new iam.OpenIdConnectProvider(this, 'GitHubOidcProvider', {
        url: 'https://token.actions.githubusercontent.com',
        clientIds: ['sts.amazonaws.com'],
      });
    }

    // 2. OIDC Federated Principal with repository & branch claim conditions
    const isWildcardBranch = branchFilter.includes('*');
    const subVal = `repo:${githubRepo}:${branchFilter.startsWith('refs/') ? `ref:${branchFilter}` : branchFilter}`;

    const stringEqualsConditions: Record<string, string> = {
      'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
    };
    const stringLikeConditions: Record<string, string> = {};

    if (isWildcardBranch) {
      stringLikeConditions['token.actions.githubusercontent.com:sub'] = subVal;
    } else {
      stringEqualsConditions['token.actions.githubusercontent.com:sub'] = subVal;
    }

    const conditions: Record<string, Record<string, string>> = {
      StringEquals: stringEqualsConditions,
    };
    if (Object.keys(stringLikeConditions).length > 0) {
      conditions.StringLike = stringLikeConditions;
    }

    const oidcPrincipal = new iam.OpenIdConnectPrincipal(this.oidcProvider, conditions);

    // =========================================================================
    // 3. FRONTEND DEPLOYMENT ROLE (AWS CDK, qualifier: portfolio)
    // =========================================================================
    const siteBucketName = props?.siteBucketName || this.node.tryGetContext('bucketName');
    const distributionId =
      props?.distributionId || this.node.tryGetContext('distributionId');

    if (!siteBucketName || !distributionId) {
      throw new Error(
        'Both siteBucketName (context: bucketName) and distributionId (context: distributionId) must be provided for PortfolioCdkResourceBoundary.'
      );
    }

    const distributionArn = `arn:aws:cloudfront::${this.account}:distribution/${distributionId}`;
    const webAclArn: string | undefined =
      props?.distributionWebAclArn || this.node.tryGetContext('distributionWebAclArn');
    const certificateArn: string | undefined =
      props?.distributionCertificateArn || this.node.tryGetContext('distributionCertificateArn');
    // Read-only access to the exact web ACL and certificate on the distribution. The docs name no
    // such check on UpdateDistribution, so this is insurance: a failed update can fail its rollback too.
    const distributionDependencyReads: iam.PolicyStatement[] = [];
    if (webAclArn) {
      distributionDependencyReads.push(
        new iam.PolicyStatement({
          sid: 'PortfolioDistributionWebAclRead',
          effect: iam.Effect.ALLOW,
          actions: ['wafv2:GetWebACL'],
          resources: [webAclArn],
        })
      );
    }
    if (certificateArn) {
      distributionDependencyReads.push(
        new iam.PolicyStatement({
          sid: 'PortfolioDistributionCertificateRead',
          effect: iam.Effect.ALLOW,
          actions: ['acm:DescribeCertificate'],
          resources: [certificateArn],
        })
      );
    }

    this.cdkResourceBoundary = new iam.ManagedPolicy(this, 'PortfolioCdkResourceBoundary', {
      managedPolicyName: 'PortfolioCdkResourceBoundary',
      description: 'Permissions boundary capping IAM roles created by PortfolioStack',
      statements: [
        new iam.PolicyStatement({
          sid: 'FrontendLambdaLogsAccess',
          effect: iam.Effect.ALLOW,
          actions: [
            'logs:CreateLogGroup',
            'logs:CreateLogStream',
            'logs:PutLogEvents',
          ],
          resources: [
            `arn:aws:logs:*:${this.account}:log-group:/aws/lambda/PortfolioStack-*`,
            `arn:aws:logs:*:${this.account}:log-group:/aws/lambda/PortfolioStack-*:*`,
          ],
        }),
        new iam.PolicyStatement({
          sid: 'CdkPortfolioAssetsRead',
          effect: iam.Effect.ALLOW,
          actions: [
            's3:GetObject',
            's3:ListBucket',
            's3:GetBucketLocation',
          ],
          resources: [
            `arn:aws:s3:::cdk-portfolio-assets-${this.account}-*`,
            `arn:aws:s3:::cdk-portfolio-assets-${this.account}-*/*`,
          ],
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioSiteBucketAccess',
          effect: iam.Effect.ALLOW,
          actions: [
            's3:GetObject',
            's3:ListBucket',
            's3:GetBucketLocation',
            's3:PutObject',
            's3:DeleteObject',
          ],
          resources: [
            `arn:aws:s3:::${siteBucketName}`,
            `arn:aws:s3:::${siteBucketName}/*`,
          ],
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioDistributionInvalidation',
          effect: iam.Effect.ALLOW,
          actions: [
            'cloudfront:CreateInvalidation',
            'cloudfront:GetInvalidation',
          ],
          resources: [distributionArn],
        }),
      ],
    });

    const portfolioStackRoleResources = [
      `arn:aws:iam::${this.account}:role/PortfolioStack-*`,
    ];

    this.cdkExecPolicy = new iam.ManagedPolicy(this, 'PortfolioCdkExecPolicy', {
      managedPolicyName: 'PortfolioCdkExecPolicy',
      description: 'Least-privilege CloudFormation execution policy for the portfolio CDK bootstrap',
      statements: [
        new iam.PolicyStatement({
          sid: 'PortfolioStackIAMReadAndTag',
          effect: iam.Effect.ALLOW,
          actions: [
            'iam:GetRole',
            'iam:GetRolePolicy',
            'iam:ListRolePolicies',
            'iam:ListAttachedRolePolicies',
            'iam:TagRole',
            'iam:UntagRole',
          ],
          resources: portfolioStackRoleResources,
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioStackIAMRoleManagement',
          effect: iam.Effect.ALLOW,
          actions: [
            'iam:CreateRole',
            'iam:DeleteRole',
            'iam:PutRolePolicy',
            'iam:DeleteRolePolicy',
            'iam:AttachRolePolicy',
            'iam:DetachRolePolicy',
            'iam:PutRolePermissionsBoundary',
          ],
          resources: portfolioStackRoleResources,
          conditions: {
            StringEquals: {
              'iam:PermissionsBoundary': this.cdkResourceBoundary.managedPolicyArn,
            },
          },
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioStackIAMPassRole',
          effect: iam.Effect.ALLOW,
          actions: ['iam:PassRole'],
          resources: portfolioStackRoleResources,
          conditions: {
            StringEquals: {
              'iam:PassedToService': 'lambda.amazonaws.com',
            },
          },
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioStackLambdaManagement',
          effect: iam.Effect.ALLOW,
          actions: [
            'lambda:CreateFunction',
            'lambda:DeleteFunction',
            'lambda:GetFunction',
            'lambda:GetFunctionConfiguration',
            'lambda:UpdateFunctionCode',
            'lambda:UpdateFunctionConfiguration',
            'lambda:TagResource',
            'lambda:UntagResource',
            'lambda:ListTags',
            'lambda:InvokeFunction',
          ],
          resources: [
            `arn:aws:lambda:*:${this.account}:function:PortfolioStack-*`,
          ],
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioStackLambdaLayerManagement',
          effect: iam.Effect.ALLOW,
          actions: [
            'lambda:PublishLayerVersion',
            'lambda:DeleteLayerVersion',
            'lambda:GetLayerVersion',
          ],
          // One layer per BucketDeployment in PortfolioStack, named after its construct id
          resources: ['DeployFrontendAssets', 'DeployHashedAssets'].flatMap((id) => [
            `arn:aws:lambda:*:${this.account}:layer:${id}AwsCliLayer*`,
            `arn:aws:lambda:*:${this.account}:layer:${id}AwsCliLayer*:*`,
          ]),
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioStackAssetsRead',
          effect: iam.Effect.ALLOW,
          actions: ['s3:GetObject'],
          resources: [
            `arn:aws:s3:::cdk-portfolio-assets-${this.account}-*/*`,
          ],
        }),
        new iam.PolicyStatement({
          sid: 'ReadPortfolioBootstrapVersion',
          effect: iam.Effect.ALLOW,
          actions: ['ssm:GetParameter', 'ssm:GetParameters'],
          resources: [
            `arn:aws:ssm:${this.region}:${this.account}:parameter/cdk-bootstrap/portfolio/version`,
          ],
        }),
        // The live distribution is imported into PortfolioStack (review item #1), so CloudFormation
        // reads it (import, drift) and updates it in place. It may update this one distribution
        // only, and never create or delete one: there is no CreateDistribution grant, and
        // DeleteDistribution is denied below.
        new iam.PolicyStatement({
          sid: 'PortfolioDistributionReadUpdate',
          effect: iam.Effect.ALLOW,
          actions: [
            'cloudfront:GetDistribution',
            'cloudfront:GetDistributionConfig',
            'cloudfront:UpdateDistribution',
            'cloudfront:ListTagsForResource',
            'cloudfront:TagResource',
            'cloudfront:UntagResource',
          ],
          resources: [distributionArn],
        }),
        // Read-only calls the AWS::CloudFront::Distribution update handler lists. This distribution
        // uses no VPC origins or connection groups, but if the handler makes these calls anyway,
        // a missing grant would fail the update and then its rollback.
        new iam.PolicyStatement({
          sid: 'PortfolioDistributionHandlerVpcOriginRead',
          effect: iam.Effect.ALLOW,
          actions: ['cloudfront:GetVpcOrigin'],
          resources: [`arn:aws:cloudfront::${this.account}:vpcorigin/*`],
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioDistributionHandlerConnectionGroupRead',
          effect: iam.Effect.ALLOW,
          actions: ['cloudfront:GetConnectionGroup'],
          resources: [`arn:aws:cloudfront::${this.account}:connection-group/*`],
        }),
        // Security response headers (review item #2): a response headers policy attached to the
        // distribution. Create takes no resource ARN; the others are scoped to policies of this type.
        new iam.PolicyStatement({
          sid: 'PortfolioResponseHeadersPolicyCreate',
          effect: iam.Effect.ALLOW,
          actions: ['cloudfront:CreateResponseHeadersPolicy'],
          resources: ['*'],
        }),
        new iam.PolicyStatement({
          sid: 'PortfolioResponseHeadersPolicyManage',
          effect: iam.Effect.ALLOW,
          actions: [
            'cloudfront:GetResponseHeadersPolicy',
            'cloudfront:UpdateResponseHeadersPolicy',
            'cloudfront:DeleteResponseHeadersPolicy',
          ],
          resources: [`arn:aws:cloudfront::${this.account}:response-headers-policy/*`],
        }),
        ...distributionDependencyReads,
        new iam.PolicyStatement({
          sid: 'DenyDeletePortfolioDistribution',
          effect: iam.Effect.DENY,
          actions: ['cloudfront:DeleteDistribution'],
          resources: [distributionArn],
        }),
        new iam.PolicyStatement({
          sid: 'DenyDeletePortfolioRoleBoundary',
          effect: iam.Effect.DENY,
          actions: ['iam:DeleteRolePermissionsBoundary'],
          resources: ['*'],
        }),
      ],
    });

    this.cdkExecPolicy.addStatements(
      new iam.PolicyStatement({
        sid: 'DenyModifyPortfolioCdkPolicies',
        effect: iam.Effect.DENY,
        actions: [
          'iam:CreatePolicyVersion',
          'iam:DeletePolicy',
          'iam:SetDefaultPolicyVersion',
        ],
        resources: [
          this.cdkResourceBoundary.managedPolicyArn,
          `arn:aws:iam::${this.account}:policy/PortfolioCdkExecPolicy`,
        ],
      })
    );

    this.frontendDeployRole = new iam.Role(this, 'GitHubActionsFrontendDeployRole', {
      roleName: 'GitHubActionsPortfolioFrontendDeployRole',
      description: `Role assumed by GitHub Actions (${githubRepo}) for frontend AWS CDK deployments`,
      assumedBy: oidcPrincipal,
      maxSessionDuration: cdk.Duration.hours(1),
    });
    this.deployRole = this.frontendDeployRole;

    // Permissions to assume CDK bootstrap roles (portfolio qualifier only)
    this.frontendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CDKBootstrapRoleAssumption',
        effect: iam.Effect.ALLOW,
        actions: ['sts:AssumeRole'],
        resources: [
          `arn:aws:iam::${this.account}:role/cdk-portfolio-deploy-role-${this.account}-*`,
          `arn:aws:iam::${this.account}:role/cdk-portfolio-file-publishing-role-${this.account}-*`,
          `arn:aws:iam::${this.account}:role/cdk-portfolio-lookup-role-${this.account}-*`,
        ],
      })
    );

    // SSM bootstrap version lookup (portfolio qualifier only)
    this.frontendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'SSMBootstrapLookup',
        effect: iam.Effect.ALLOW,
        actions: ['ssm:GetParameter', 'ssm:GetParameters'],
        resources: [
          `arn:aws:ssm:*:${this.account}:parameter/cdk-bootstrap/portfolio/*`,
        ],
      })
    );

    // =========================================================================
    // 4. BACKEND DEPLOYMENT ROLE (AWS SAM, Lambda, API Gateway, Amazon SES)
    // =========================================================================
    const samStackName = 'portfolio-contact-api';

    this.lambdaBoundary = new iam.ManagedPolicy(this, 'PortfolioLambdaBoundary', {
      managedPolicyName: 'PortfolioLambdaBoundary',
      description: 'Permissions boundary capping IAM roles created for portfolio backend Lambdas',
      statements: [
        new iam.PolicyStatement({
          sid: 'LambdaLogsAccess',
          effect: iam.Effect.ALLOW,
          actions: [
            'logs:CreateLogGroup',
            'logs:CreateLogStream',
            'logs:PutLogEvents',
          ],
          resources: [
            `arn:aws:logs:*:${this.account}:log-group:/aws/lambda/${samStackName}-*`,
            `arn:aws:logs:*:${this.account}:log-group:/aws/lambda/${samStackName}-*:*`,
          ],
        }),
        new iam.PolicyStatement({
          sid: 'SESSendEmailAccess',
          effect: iam.Effect.ALLOW,
          actions: ['ses:SendEmail'],
          resources: [`arn:aws:ses:*:${this.account}:identity/*`],
        }),
      ],
    });

    this.backendDeployRole = new iam.Role(this, 'GitHubActionsBackendDeployRole', {
      roleName: 'GitHubActionsPortfolioBackendDeployRole',
      description: `Role assumed by GitHub Actions (${githubRepo}) for backend AWS SAM deployments`,
      assumedBy: oidcPrincipal,
      maxSessionDuration: cdk.Duration.hours(1),
    });

    // CloudFormation permissions for Backend SAM stack
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudFormationBackendDeployStatus',
        effect: iam.Effect.ALLOW,
        actions: [
          'cloudformation:DescribeStacks',
          'cloudformation:DescribeStackEvents',
          'cloudformation:DescribeStackResources',
          'cloudformation:DescribeStackResource',
          'cloudformation:GetTemplate',
          'cloudformation:GetTemplateSummary',
          'cloudformation:ListStackResources',
          'cloudformation:CreateStack',
          'cloudformation:UpdateStack',
          'cloudformation:DeleteStack',
          'cloudformation:CreateChangeSet',
          'cloudformation:ExecuteChangeSet',
          'cloudformation:DescribeChangeSet',
          'cloudformation:DeleteChangeSet',
        ],
        resources: [
          `arn:aws:cloudformation:*:${this.account}:stack/${samStackName}/*`,
          `arn:aws:cloudformation:*:${this.account}:stack/aws-sam-cli-managed-default/*`,
          `arn:aws:cloudformation:*:${this.account}:changeSet/*/*`,
          'arn:aws:cloudformation:*:aws:transform/*',
        ],
      })
    );

    // Global CloudFormation template inspection permissions
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudFormationTemplateInspection',
        effect: iam.Effect.ALLOW,
        actions: [
          'cloudformation:GetTemplateSummary',
          'cloudformation:ValidateTemplate',
        ],
        resources: ['*'],
      })
    );

    // S3 SAM packaging bucket creation and cleanup
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'SAMManagedS3BucketLifecycle',
        effect: iam.Effect.ALLOW,
        actions: [
          's3:CreateBucket',
          's3:DeleteBucket',
        ],
        resources: [
          'arn:aws:s3:::aws-sam-cli-managed-*',
        ],
      })
    );

    // S3 SAM packaging bucket management (scoped strictly to own AWS account)
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'SAMManagedS3Packaging',
        effect: iam.Effect.ALLOW,
        actions: [
          's3:GetBucketLocation',
          's3:GetObject',
          's3:PutObject',
          's3:DeleteObject',
          's3:ListBucket',
          's3:PutBucketPolicy',
          's3:GetBucketPolicy',
          's3:PutBucketPublicAccessBlock',
          's3:GetBucketPublicAccessBlock',
          's3:PutBucketVersioning',
          's3:GetBucketVersioning',
          's3:PutEncryptionConfiguration',
          's3:GetEncryptionConfiguration',
          's3:PutBucketTagging',
          's3:GetBucketTagging',
        ],
        resources: [
          'arn:aws:s3:::aws-sam-cli-managed-*',
          'arn:aws:s3:::aws-sam-cli-managed-*/*',
        ],
        conditions: {
          StringEquals: {
            'aws:ResourceAccount': this.account,
          },
        },
      })
    );

    // Lambda deployment permissions
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'LambdaSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: [
          'lambda:CreateFunction',
          'lambda:UpdateFunctionCode',
          'lambda:UpdateFunctionConfiguration',
          'lambda:DeleteFunction',
          'lambda:GetFunction',
          'lambda:GetFunctionConfiguration',
          'lambda:AddPermission',
          'lambda:RemovePermission',
          'lambda:TagResource',
          'lambda:UntagResource',
          'lambda:ListTags',
          'lambda:PublishVersion',
        ],
        resources: [
          `arn:aws:lambda:*:${this.account}:function:${samStackName}-*`,
        ],
      })
    );

    // API Gateway deployment permissions
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'ApiGatewaySAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: [
          'apigateway:POST',
          'apigateway:GET',
          'apigateway:PUT',
          'apigateway:PATCH',
          'apigateway:DELETE',
        ],
        resources: [
          `arn:aws:apigateway:*::/restapis`,
          `arn:aws:apigateway:*::/restapis/*`,
          `arn:aws:apigateway:*::/tags/*`,
        ],
      })
    );

    // CloudWatch alarms for SAM stack
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchAlarmsSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: [
          'cloudwatch:PutMetricAlarm',
          'cloudwatch:DeleteAlarms',
          'cloudwatch:TagResource',
          'cloudwatch:UntagResource',
          'cloudwatch:ListTagsForResource',
        ],
        resources: [`arn:aws:cloudwatch:*:${this.account}:alarm:${samStackName}-*`],
      })
    );

    // CloudFormation calls cloudwatch:DescribeAlarms without an alarm ARN (evaluated against '*')
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchAlarmsReadSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: ['cloudwatch:DescribeAlarms'],
        resources: ['*'],
      })
    );

    // SNS alarm topic and email subscription for SAM stack
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'SNSAlarmTopicSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: [
          'sns:CreateTopic',
          'sns:DeleteTopic',
          'sns:GetTopicAttributes',
          'sns:SetTopicAttributes',
          'sns:Subscribe',
          'sns:Unsubscribe',
          'sns:GetSubscriptionAttributes',
          'sns:SetSubscriptionAttributes',
          'sns:ListSubscriptionsByTopic',
          'sns:TagResource',
          'sns:UntagResource',
          'sns:ListTagsForResource',
        ],
        resources: [`arn:aws:sns:*:${this.account}:${samStackName}-*`],
      })
    );

    // IAM execution role management for Lambda (scoped by permissions boundary)
    const portfolioRoleResources = [
      `arn:aws:iam::${this.account}:role/${samStackName}-*`,
    ];

    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'IAMRoleReadAndTagSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: [
          'iam:GetRole',
          'iam:GetRolePolicy',
          'iam:ListRolePolicies',
          'iam:ListAttachedRolePolicies',
          'iam:TagRole',
          'iam:UntagRole',
        ],
        resources: portfolioRoleResources,
      })
    );

    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'IAMRoleSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: [
          'iam:CreateRole',
          'iam:PutRolePolicy',
          'iam:DeleteRolePolicy',
          'iam:PutRolePermissionsBoundary',
        ],
        resources: portfolioRoleResources,
        conditions: {
          StringEquals: {
            'iam:PermissionsBoundary': this.lambdaBoundary.managedPolicyArn,
          },
        },
      })
    );

    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'IAMAttachRolePolicySAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: [
          'iam:AttachRolePolicy',
          'iam:DetachRolePolicy',
        ],
        resources: portfolioRoleResources,
        conditions: {
          ArnEquals: {
            'iam:PolicyARN': [
              iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole').managedPolicyArn,
              iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaVPCAccessExecutionRole').managedPolicyArn,
            ],
          },
          StringEquals: {
            'iam:PermissionsBoundary': this.lambdaBoundary.managedPolicyArn,
          },
        },
      })
    );

    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'IAMDeleteRoleSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: ['iam:DeleteRole'],
        resources: portfolioRoleResources,
        conditions: {
          StringEquals: {
            'iam:PermissionsBoundary': this.lambdaBoundary.managedPolicyArn,
          },
        },
      })
    );

    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'IAMPassRoleSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: ['iam:PassRole'],
        resources: portfolioRoleResources,
        conditions: {
          StringEquals: {
            'iam:PassedToService': 'lambda.amazonaws.com',
          },
        },
      })
    );

    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'DenyDeleteRolePermissionsBoundary',
        effect: iam.Effect.DENY,
        actions: ['iam:DeleteRolePermissionsBoundary'],
        resources: ['*'],
      })
    );

    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'DenyModifyLambdaBoundaryPolicy',
        effect: iam.Effect.DENY,
        actions: [
          'iam:CreatePolicyVersion',
          'iam:DeletePolicy',
          'iam:SetDefaultPolicyVersion',
        ],
        resources: [this.lambdaBoundary.managedPolicyArn],
      })
    );

    // =========================================================================
    // 5. STACK OUTPUTS
    // =========================================================================
    new cdk.CfnOutput(this, 'FrontendRoleArn', {
      value: this.frontendDeployRole.roleArn,
      description: 'ARN of the IAM Role for Frontend GitHub Actions deployment (AWS_FRONTEND_ROLE_ARN)',
      exportName: `${this.stackName}-FrontendRoleArn`,
    });

    new cdk.CfnOutput(this, 'FrontendRoleName', {
      value: this.frontendDeployRole.roleName,
      description: 'Name of the IAM Role for Frontend GitHub Actions deployment',
      exportName: `${this.stackName}-FrontendRoleName`,
    });

    new cdk.CfnOutput(this, 'BackendRoleArn', {
      value: this.backendDeployRole.roleArn,
      description: 'ARN of the IAM Role for Backend GitHub Actions deployment (AWS_BACKEND_ROLE_ARN)',
      exportName: `${this.stackName}-BackendRoleArn`,
    });

    new cdk.CfnOutput(this, 'BackendRoleName', {
      value: this.backendDeployRole.roleName,
      description: 'Name of the IAM Role for Backend GitHub Actions deployment',
      exportName: `${this.stackName}-BackendRoleName`,
    });

    new cdk.CfnOutput(this, 'RoleArn', {
      value: this.frontendDeployRole.roleArn,
      description: 'Default role ARN (alias to Frontend role for backward compatibility)',
      exportName: `${this.stackName}-RoleArn`,
    });

    new cdk.CfnOutput(this, 'OidcProviderArn', {
      value: this.oidcProvider.openIdConnectProviderArn,
      description: 'ARN of the GitHub OIDC Identity Provider',
      exportName: `${this.stackName}-OidcProviderArn`,
    });

    new cdk.CfnOutput(this, 'LambdaBoundaryArn', {
      value: this.lambdaBoundary.managedPolicyArn,
      description: 'ARN of the IAM ManagedPolicy permissions boundary for backend Lambda roles (LAMBDA_BOUNDARY_ARN)',
      exportName: `${this.stackName}-LambdaBoundaryArn`,
    });

    new cdk.CfnOutput(this, 'CdkExecPolicyArn', {
      value: this.cdkExecPolicy.managedPolicyArn,
      description: 'ARN of the IAM ManagedPolicy CloudFormation execution policy for the portfolio CDK bootstrap',
      exportName: `${this.stackName}-CdkExecPolicyArn`,
    });

    new cdk.CfnOutput(this, 'CdkResourceBoundaryArn', {
      value: this.cdkResourceBoundary.managedPolicyArn,
      description: 'ARN of the IAM ManagedPolicy permissions boundary for roles created by PortfolioStack',
      exportName: `${this.stackName}-CdkResourceBoundaryArn`,
    });
  }
}
