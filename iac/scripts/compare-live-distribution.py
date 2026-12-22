#!/usr/bin/env python3
# Compare the live distribution with the synthesized template, field by field.
# Usage: aws cloudfront get-distribution-config --id E2GV3YO0H8G1TK --profile personal > /tmp/live.json
#        npx cdk synth PortfolioStack --profile personal -o /tmp/out --quiet
#        python3 scripts/compare-live-distribution.py /tmp/live.json /tmp/out/PortfolioStack.template.json
import json,sys
live=json.load(open(sys.argv[1]))['DistributionConfig']
tpl=json.load(open(sys.argv[2]))
r=tpl['Resources']['PortfolioLiveDistribution']
print('Type',r['Type'],'DeletionPolicy',r.get('DeletionPolicy'),'UpdateReplacePolicy',r.get('UpdateReplacePolicy'))
c=r['Properties']['DistributionConfig']; tags=r['Properties'].get('Tags')
def items(x): return (x or {}).get('Items',[]) or []
o=live['Origins']['Items'][0]; to=c['Origins'][0]
d=live['DefaultCacheBehavior']; td=c['DefaultCacheBehavior']
e=live['CustomErrorResponses']['Items'][0]; te=c['CustomErrorResponses'][0]
v=live['ViewerCertificate']; tv=c['ViewerCertificate']
rows=[
('Aliases',items(live['Aliases']),c.get('Aliases')),
('DefaultRootObject',live['DefaultRootObject'],c.get('DefaultRootObject')),
('Comment',live['Comment'],c.get('Comment')),
('Enabled',live['Enabled'],c.get('Enabled')),
('HttpVersion',live['HttpVersion'],c.get('HttpVersion')),
('IsIPV6Enabled/IPV6Enabled',live['IsIPV6Enabled'],c.get('IPV6Enabled')),
('PriceClass',live['PriceClass'],c.get('PriceClass')),
('WebACLId',live['WebACLId'],c.get('WebACLId')),
('Staging',live['Staging'],c.get('Staging')),
('ContinuousDeploymentPolicyId',live['ContinuousDeploymentPolicyId'] or None,c.get('ContinuousDeploymentPolicyId')),
('Logging.Enabled',live['Logging']['Enabled'],'Logging' in c),
('OriginGroups.Quantity',live['OriginGroups']['Quantity'],len(c.get('OriginGroups',{}).get('Items',[]))),
('CacheBehaviors.Quantity',live['CacheBehaviors']['Quantity'],len(c.get('CacheBehaviors',[]))),
('Origin.Id',o['Id'],to['Id']),
('Origin.DomainName',o['DomainName'],to['DomainName']),
('Origin.OriginPath',o['OriginPath'],to.get('OriginPath')),
('Origin.OriginAccessControlId',o['OriginAccessControlId'],to.get('OriginAccessControlId')),
('Origin.S3OriginConfig.OriginAccessIdentity',o['S3OriginConfig']['OriginAccessIdentity'],to['S3OriginConfig'].get('OriginAccessIdentity')),
('Origin.S3OriginConfig.OriginReadTimeout',o['S3OriginConfig']['OriginReadTimeout'],to['S3OriginConfig'].get('OriginReadTimeout')),
('Origin.ConnectionAttempts',o['ConnectionAttempts'],to.get('ConnectionAttempts')),
('Origin.ConnectionTimeout',o['ConnectionTimeout'],to.get('ConnectionTimeout')),
('Origin.OriginShield.Enabled',o['OriginShield']['Enabled'],to.get('OriginShield',{}).get('Enabled')),
('Origin.CustomHeaders.Quantity',o['CustomHeaders']['Quantity'],len(to.get('OriginCustomHeaders',[]))),
('DCB.TargetOriginId',d['TargetOriginId'],td['TargetOriginId']),
('DCB.ViewerProtocolPolicy',d['ViewerProtocolPolicy'],td['ViewerProtocolPolicy']),
('DCB.AllowedMethods',sorted(items(d['AllowedMethods'])),sorted(td['AllowedMethods'])),
('DCB.CachedMethods',sorted(d['AllowedMethods']['CachedMethods']['Items']),sorted(td['CachedMethods'])),
('DCB.Compress',d['Compress'],td.get('Compress')),
('DCB.CachePolicyId',d['CachePolicyId'],td.get('CachePolicyId')),
('DCB.SmoothStreaming',d['SmoothStreaming'],td.get('SmoothStreaming')),
('DCB.FieldLevelEncryptionId',d['FieldLevelEncryptionId'] or None,td.get('FieldLevelEncryptionId')),
('DCB.FunctionAssociations',d['FunctionAssociations']['Quantity'],len(td.get('FunctionAssociations',[]))),
('DCB.LambdaFunctionAssociations',d['LambdaFunctionAssociations']['Quantity'],len(td.get('LambdaFunctionAssociations',[]))),
('DCB.TrustedSigners',d['TrustedSigners']['Quantity'],len(td.get('TrustedSigners',[]))),
('DCB.TrustedKeyGroups',d['TrustedKeyGroups']['Quantity'],len(td.get('TrustedKeyGroups',[]))),
('DCB.GrpcConfig.Enabled',d['GrpcConfig']['Enabled'],td.get('GrpcConfig',{}).get('Enabled',False)),
('DCB.ResponseHeadersPolicyId',d.get('ResponseHeadersPolicyId'),td.get('ResponseHeadersPolicyId')),
('Err.ErrorCode',e['ErrorCode'],te['ErrorCode']),
('Err.ResponseCode',int(e['ResponseCode']),te['ResponseCode']),
('Err.ResponsePagePath',e['ResponsePagePath'],te['ResponsePagePath']),
('Err.ErrorCachingMinTTL',e['ErrorCachingMinTTL'],te['ErrorCachingMinTTL']),
('Err.count',live['CustomErrorResponses']['Quantity'],len(c['CustomErrorResponses'])),
('VC.ACMCertificateArn',v['ACMCertificateArn'],tv.get('AcmCertificateArn')),
('VC.SSLSupportMethod',v['SSLSupportMethod'],tv.get('SslSupportMethod')),
('VC.MinimumProtocolVersion',v['MinimumProtocolVersion'],tv.get('MinimumProtocolVersion')),
('VC.CloudFrontDefaultCertificate',v['CloudFrontDefaultCertificate'],tv.get('CloudFrontDefaultCertificate',False)),
('Restrictions.Geo',live['Restrictions']['GeoRestriction']['RestrictionType'],c['Restrictions']['GeoRestriction']['RestrictionType']),
]
bad=0
for n,a,b in rows:
    ok = a==b
    bad+= not ok
    print(f"{'OK ' if ok else 'DIFF'} {n}: live={a!r} template={b!r}")
print('Tags template',tags)
print('mismatches',bad)
