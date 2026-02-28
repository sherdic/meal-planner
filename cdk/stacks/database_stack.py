"""
DatabaseStack — DynamoDB single-table design + S3 assets bucket
"""
import aws_cdk as cdk
from aws_cdk import (
    Stack,
    aws_dynamodb as dynamodb,
    aws_s3 as s3,
    RemovalPolicy,
)
from constructs import Construct


class DatabaseStack(Stack):
    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # ── DynamoDB Single-Table ──────────────────────────────────────────
        self.table = dynamodb.Table(
            self, "RemyTable",
            table_name="remy-main",
            partition_key=dynamodb.Attribute(
                name="PK", type=dynamodb.AttributeType.STRING
            ),
            sort_key=dynamodb.Attribute(
                name="SK", type=dynamodb.AttributeType.STRING
            ),
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            removal_policy=RemovalPolicy.RETAIN,  # Never destroy data
            point_in_time_recovery=True,
            time_to_live_attribute="ttl",  # Enable TTL for temporary records
        )

        # GSI1: meal_type + last_used_date — for diversity queries
        self.table.add_global_secondary_index(
            index_name="GSI1",
            partition_key=dynamodb.Attribute(
                name="GSI1PK", type=dynamodb.AttributeType.STRING
            ),
            sort_key=dynamodb.Attribute(
                name="GSI1SK", type=dynamodb.AttributeType.STRING
            ),
            projection_type=dynamodb.ProjectionType.ALL,
        )

        # GSI2: rating + meal_type — for preference-weighted selection
        self.table.add_global_secondary_index(
            index_name="GSI2",
            partition_key=dynamodb.Attribute(
                name="GSI2PK", type=dynamodb.AttributeType.STRING
            ),
            sort_key=dynamodb.Attribute(
                name="GSI2SK", type=dynamodb.AttributeType.STRING
            ),
            projection_type=dynamodb.ProjectionType.ALL,
        )

        # ── S3 Bucket: meal images, recipe cache, exports ─────────────────
        self.assets_bucket = s3.Bucket(
            self, "RemyAssets",
            bucket_name=f"remy-assets-{self.account}",
            versioned=False,
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            removal_policy=RemovalPolicy.RETAIN,
            lifecycle_rules=[
                s3.LifecycleRule(
                    id="DeleteOldExports",
                    prefix="exports/",
                    expiration=cdk.Duration.days(30),
                ),
            ],
        )

        # ── Secrets Manager — placeholder secrets (values set by bootstrap.sh) ─
        # Secrets are created by bootstrap.sh; here we just output their names.
        # One JSON secret per service to minimise cost ($0.40/secret/month).
        self._secret_names = [
            "remy/anthropic",    # {api_key}
            "remy/slack",        # {bot_token, signing_secret, user_id}
            "remy/edamam",       # {app_id, app_key}
            "remy/kroger",       # {client_id, client_secret, store_id, user_refresh_token}
            "remy/garmin",       # {email, password, session_token}
            "remy/hellofresh",   # {email, password, session_cookies}
        ]

        # Outputs
        cdk.CfnOutput(self, "TableName", value=self.table.table_name)
        cdk.CfnOutput(self, "TableArn", value=self.table.table_arn)
        cdk.CfnOutput(self, "AssetsBucketName", value=self.assets_bucket.bucket_name)
