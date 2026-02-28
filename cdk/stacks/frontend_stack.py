"""
FrontendStack — S3 + CloudFront for the React PWA

The React app is deployed as a static site on S3, served via CloudFront.
CloudFront handles HTTPS, caching, and SPA routing (404 → index.html).
"""
import aws_cdk as cdk
from aws_cdk import (
    Stack,
    aws_s3 as s3,
    aws_cloudfront as cloudfront,
    aws_cloudfront_origins as origins,
    RemovalPolicy,
)
from constructs import Construct


class FrontendStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        api_url: str,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # ── S3 Bucket — React app ──────────────────────────────────────────
        self.website_bucket = s3.Bucket(
            self, "RemyWebsite",
            bucket_name=f"remy-frontend-{self.account}",
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            versioned=False,
            removal_policy=RemovalPolicy.DESTROY,
            auto_delete_objects=True,  # OK for frontend — easily redeployed
        )

        # ── CloudFront Origin Access Control ──────────────────────────────
        oac = cloudfront.S3OriginAccessControl(
            self, "RemyOAC",
            description="Remy frontend OAC",
        )

        # ── CloudFront Distribution ────────────────────────────────────────
        self.distribution = cloudfront.Distribution(
            self, "RemyDistribution",
            comment="Remy Meal Planner PWA",
            default_root_object="index.html",
            default_behavior=cloudfront.BehaviorOptions(
                origin=origins.S3BucketOrigin.with_origin_access_control(
                    self.website_bucket,
                    origin_access_control=oac,
                ),
                viewer_protocol_policy=cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
                cache_policy=cloudfront.CachePolicy.CACHING_OPTIMIZED,
                origin_request_policy=cloudfront.OriginRequestPolicy.CORS_S3_ORIGIN,
                response_headers_policy=cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
            ),
            error_responses=[
                # SPA routing: redirect all 404s to index.html
                cloudfront.ErrorResponse(
                    http_status=403,
                    response_http_status=200,
                    response_page_path="/index.html",
                    ttl=cdk.Duration.seconds(0),
                ),
                cloudfront.ErrorResponse(
                    http_status=404,
                    response_http_status=200,
                    response_page_path="/index.html",
                    ttl=cdk.Duration.seconds(0),
                ),
            ],
            price_class=cloudfront.PriceClass.PRICE_CLASS_100,  # US/EU only — lowest cost
        )

        # Grant CloudFront read access to S3
        self.website_bucket.add_to_resource_policy(
            cdk.aws_iam.PolicyStatement(
                sid="AllowCloudFrontServicePrincipal",
                effect=cdk.aws_iam.Effect.ALLOW,
                principals=[cdk.aws_iam.ServicePrincipal("cloudfront.amazonaws.com")],
                actions=["s3:GetObject"],
                resources=[f"{self.website_bucket.bucket_arn}/*"],
                conditions={
                    "StringEquals": {
                        "AWS:SourceArn": f"arn:aws:cloudfront::{self.account}:distribution/{self.distribution.distribution_id}"
                    }
                },
            )
        )

        # ── Outputs ────────────────────────────────────────────────────────
        cdk.CfnOutput(self, "CloudFrontUrl",
                      value=f"https://{self.distribution.distribution_domain_name}")
        cdk.CfnOutput(self, "WebsiteBucketName",
                      value=self.website_bucket.bucket_name)
        cdk.CfnOutput(self, "DistributionId",
                      value=self.distribution.distribution_id)
