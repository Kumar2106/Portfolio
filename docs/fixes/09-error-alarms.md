# Fix #9: get alerted when the contact API fails

**Branch:** create `fix/contact-error-alarms` from the latest `main`. Commit locally and **don't push**; the reviewer (Claude) pushes after checking.
**Review item:** #9 in `docs/reviews/2026-12-20-codebase-review.md`.

## The problem
- When SES fails, the handler catches the error and returns 500. The visitor sees "try again" and the message is lost. Nobody is told.
- Because the error is caught, Lambda's own `Errors` metric stays at 0. Only API Gateway's `5XXError` metric sees these failures.
- There are no alarms and no SNS topic for this stack. desi-tongue already has this pattern in the same account: `desi-tongue-prod-alarms`, `-api-5xx` and `-lambda-errors`.
- API Gateway's own 5XX responses carry no CORS header, so the browser can't read them. Only `DEFAULT_4XX` has it.

## Scope
**In scope:**
- Structured error log.
- SNS topic with an email subscription.
- Two alarms.
- CORS on `DEFAULT_5XX`.
- The deploy-role permissions those resources need.
- Tests and docs.

**Out of scope:** a DLQ or DynamoDB store for failed messages. Don't add one.

## 1. `backend/src/index.ts`: structured error log, no personal data
Replace `console.error('Error sending contact email via SES:', err);` with a single structured line:
```ts
console.error('contact: send_failed', {
  errorName: err?.name,
  errorMessage: err?.message,
  sesRequestId: err?.$metadata?.requestId,
  httpStatus: err?.$metadata?.httpStatusCode,
  nameLength: cleanName.length,
  messageLength: cleanMessage.length,
});
```
- Use the variable names the handler already has for the cleaned name and message. If those variables are scoped inside the `try`, move their declarations so the `catch` can read them, or compute the lengths from the parsed body.
- **Never log** the sender's email, name or message text.
- The response to the visitor doesn't change.
- Add or adjust a unit test: when SES rejects, the handler returns 500 and `console.error` is called with `'contact: send_failed'` and an object that has **no** `email` key and no message text. Spy on `console.error`.

## 2. `backend/template.yaml`
**a. CORS on API Gateway's own 5XX responses.** Under `ContactApi.Properties.GatewayResponses`, add `DEFAULT_5XX` exactly like the existing `DEFAULT_4XX`:
```yaml
        DEFAULT_5XX:
          ResponseParameters:
            Headers:
              Access-Control-Allow-Origin: !Sub "'${AllowedOrigin}'"
```

**b. SNS topic and email subscription.** Add these resources. The names must start with the stack name, because the deploy role is scoped to that prefix.
```yaml
  AlarmTopic:
    Type: AWS::SNS::Topic
    Properties:
      TopicName: !Sub '${AWS::StackName}-alarms'

  AlarmEmailSubscription:
    Type: AWS::SNS::Subscription
    Properties:
      TopicArn: !Ref AlarmTopic
      Protocol: email
      Endpoint: !Ref RecipientEmail
```
Alerts go to the same inbox as contact messages, so no new parameter or secret is needed.

**c. Two alarms.** Both use `TreatMissingData: notBreaching`, so a quiet site never alarms.
```yaml
  ApiServerErrorAlarm:
    Type: AWS::CloudWatch::Alarm
    Properties:
      AlarmName: !Sub '${AWS::StackName}-api-5xx'
      AlarmDescription: Contact API returned a 5XX (includes SES send failures, which the handler catches and returns as 500).
      Namespace: AWS/ApiGateway
      MetricName: 5XXError
      Dimensions:
        - Name: ApiName
          Value: !Ref AWS::StackName
        - Name: Stage
          Value: !Ref StageName
      Statistic: Sum
      Period: 300
      EvaluationPeriods: 1
      Threshold: 1
      ComparisonOperator: GreaterThanOrEqualToThreshold
      TreatMissingData: notBreaching
      AlarmActions: [!Ref AlarmTopic]
      OKActions: [!Ref AlarmTopic]

  LambdaErrorAlarm:
    Type: AWS::CloudWatch::Alarm
    Properties:
      AlarmName: !Sub '${AWS::StackName}-lambda-errors'
      AlarmDescription: Contact Lambda crashed or timed out (uncaught errors).
      Namespace: AWS/Lambda
      MetricName: Errors
      Dimensions:
        - Name: FunctionName
          Value: !Ref ContactFunction
      Statistic: Sum
      Period: 300
      EvaluationPeriods: 1
      Threshold: 1
      ComparisonOperator: GreaterThanOrEqualToThreshold
      TreatMissingData: notBreaching
      AlarmActions: [!Ref AlarmTopic]
      OKActions: [!Ref AlarmTopic]
```
- The live REST API is named `portfolio-contact-api`, which is the stack name. SAM names the API after the stack by default, so `ApiName = !Ref AWS::StackName` matches it. **Don't** add a `Name:` property to `ContactApi`.
- Add an output `AlarmTopicArn` with value `!Ref AlarmTopic`.

## 3. `iac/lib/portfolio-oidc-stack.ts`: let the backend deploy role manage these resources
SAM deploys with `backendDeployRole` itself, with no CloudFormation service role, so that role needs these permissions. Add two statements next to the existing SAM statements. Use the existing `samStackName` variable, and match the style of the statements around them.
```ts
    this.backendDeployRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchAlarmsSAMDeployment',
        effect: iam.Effect.ALLOW,
        actions: [
          'cloudwatch:PutMetricAlarm',
          'cloudwatch:DeleteAlarms',
          'cloudwatch:DescribeAlarms',
          'cloudwatch:TagResource',
          'cloudwatch:UntagResource',
          'cloudwatch:ListTagsForResource',
        ],
        resources: [`arn:aws:cloudwatch:*:${this.account}:alarm:${samStackName}-*`],
      })
    );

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
```
- `cloudwatch:DescribeAlarms` is evaluated against `*` for listing. If it needs its own `resources: ['*']` statement to work, put it in a separate read-only statement. Explain the choice in a code comment.
- Don't change any other statement.
- In `iac/test/portfolio-oidc-stack.test.ts`, add tests:
  - Both Sids exist on the backend deploy role.
  - Their resources are limited to the `portfolio-contact-api-*` prefix and are never `*`. The exception is the optional DescribeAlarms read-only statement.
  - No SNS or CloudWatch actions appear on the frontend role.

## 4. Docs
- `README.md`: under the backend section, add one or two sentences: CloudWatch alarms on API 5XX and Lambda errors email the recipient through SNS, and the subscription must be confirmed once from the AWS email.
- `backend/README.md` (if it exists): the same note, plus the alarm names.

## Done when
- [ ] `cd backend && npm test` passes, including the new send_failed log test.
- [ ] `cd backend && npm run build` passes (or the repo's equivalent build or lint script).
- [ ] `cd backend && sam validate --lint` passes.
- [ ] `cd iac && npm test` passes, including the new tests. Report the test count.
- [ ] `cd iac && npx cdk synth PortfolioOidcStack --profile personal >/dev/null` succeeds. **Don't deploy anything.**
- [ ] `git diff main --stat` shows only:
  - `backend/src/index.ts` and backend test file(s)
  - `backend/template.yaml`
  - `iac/lib/portfolio-oidc-stack.ts`
  - `iac/test/portfolio-oidc-stack.test.ts`
  - `README.md` (and `backend/README.md` if it exists)
- [ ] Commit with `fix(contact): …` or `feat(alarms): …` messages. Not pushed.

## Rollout (reviewer does this, not Antigravity)
1. Deploy `PortfolioOidcStack` first, with the user's OK, so the deploy role has the new permissions **before** the backend deploy runs.
2. Merge. CI deploys the backend stack and creates the topic, the subscription and both alarms.
3. The user clicks "Confirm subscription" in the AWS email in Gmail.
4. Test the notification with `aws cloudwatch set-alarm-state … --state-value ALARM`, with the user's OK. That sends a test email. The alarm then returns to OK by itself.
