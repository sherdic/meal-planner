"""
ComputeStack — Lambda functions for Remy

Functions:
  - main_lambda         : FastAPI app via Mangum (512MB, 30s)
  - weekly_planner_fn   : Wednesday 6 PM meal planning
  - hellofresh_fn       : Wednesday 7 PM HelloFresh selection (container image)
  - kroger_fn           : Thursday 8 PM Kroger cart builder
  - garmin_fn           : Daily 6 AM Garmin sync
  - inventory_fn        : Daily 11 PM inventory depletion
  - reminder_fn         : Configurable reminders
"""
import aws_cdk as cdk
from aws_cdk import (
    Stack,
    Duration,
    aws_lambda as lambda_,
    aws_iam as iam,
    aws_logs as logs,
    aws_dynamodb as dynamodb,
    aws_s3 as s3,
    aws_secretsmanager as secretsmanager,
)
from constructs import Construct
import os


# Absolute path to backend/ (relative to this file: cdk/stacks/ → ../../backend)
_BACKEND_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "backend")
)


def _backend_code() -> lambda_.AssetCode:
    """Return a Lambda Code asset with pip-installed dependencies bundled in."""
    return lambda_.Code.from_asset(
        _BACKEND_DIR,
        bundling=cdk.BundlingOptions(
            image=lambda_.Runtime.PYTHON_3_12.bundling_image,
            user="root",
            command=[
                "bash", "-c",
                "pip install -r requirements.txt -t /asset-output --quiet"
                " --retries 5 --timeout 60"
                " && cp -au . /asset-output",
            ],
        ),
    )


# Secrets that all Lambda functions need read access to
ALL_SECRET_ARNS_PATTERN = "arn:aws:secretsmanager:*:*:secret:remy/*"


def _base_lambda_role(scope: Construct, role_id: str, table: dynamodb.Table,
                      assets_bucket: s3.Bucket) -> iam.Role:
    """Create an IAM role with standard Remy Lambda permissions."""
    role = iam.Role(
        scope, role_id,
        assumed_by=iam.ServicePrincipal("lambda.amazonaws.com"),
        managed_policies=[
            iam.ManagedPolicy.from_aws_managed_policy_name(
                "service-role/AWSLambdaBasicExecutionRole"
            ),
        ],
    )
    # DynamoDB full access to the main table
    table.grant_read_write_data(role)

    # S3 read/write to assets bucket
    assets_bucket.grant_read_write(role)

    # Secrets Manager read access to all remy/* secrets
    role.add_to_policy(iam.PolicyStatement(
        actions=["secretsmanager:GetSecretValue", "secretsmanager:PutSecretValue",
                 "secretsmanager:UpdateSecret"],
        resources=[ALL_SECRET_ARNS_PATTERN],
    ))

    # CloudWatch Logs
    role.add_to_policy(iam.PolicyStatement(
        actions=["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"],
        resources=["arn:aws:logs:*:*:*"],
    ))

    return role


class ComputeStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        table: dynamodb.Table,
        assets_bucket: s3.Bucket,
        cloudfront_domain: str = "",
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        self.table = table
        self.assets_bucket = assets_bucket

        # Common environment variables for all functions
        common_env = {
            "DYNAMODB_TABLE_NAME": table.table_name,
            "ASSETS_BUCKET_NAME": assets_bucket.bucket_name,
            "AWS_REGION_NAME": self.region,
            "LOG_LEVEL": "INFO",
            **({"CLOUDFRONT_DOMAIN": cloudfront_domain} if cloudfront_domain else {}),
        }

        # ── Main FastAPI Lambda ────────────────────────────────────────────
        main_role = _base_lambda_role(self, "MainLambdaRole", table, assets_bucket)
        # Allow invoking other Lambda functions (for async tasks)
        main_role.add_to_policy(iam.PolicyStatement(
            actions=["lambda:InvokeFunction"],
            resources=["*"],
        ))
        # Allow EventBridge Scheduler management (reminder config)
        main_role.add_to_policy(iam.PolicyStatement(
            actions=[
                "scheduler:CreateSchedule",
                "scheduler:UpdateSchedule",
                "scheduler:DeleteSchedule",
                "scheduler:GetSchedule",
                "iam:PassRole",
            ],
            resources=["*"],
        ))
        # CloudWatch cost monitoring
        main_role.add_to_policy(iam.PolicyStatement(
            actions=["ce:GetCostAndUsage"],
            resources=["*"],
        ))

        self.main_lambda = lambda_.Function(
            self, "MainLambda",
            function_name="remy-main",
            runtime=lambda_.Runtime.PYTHON_3_12,
            handler="app.main.handler",
            code=_backend_code(),
            role=main_role,
            memory_size=512,
            timeout=Duration.seconds(30),
            environment=common_env,
            log_retention=logs.RetentionDays.ONE_MONTH,
            description="Remy FastAPI application (Mangum adapter)",
        )

        # ── Weekly Planner Lambda ──────────────────────────────────────────
        planner_role = _base_lambda_role(self, "PlannerRole", table, assets_bucket)
        self.weekly_planner_fn = lambda_.Function(
            self, "WeeklyPlannerFn",
            function_name="remy-weekly-planner",
            runtime=lambda_.Runtime.PYTHON_3_12,
            handler="lambdas.weekly_planner.handler",
            code=_backend_code(),
            role=planner_role,
            memory_size=512,
            timeout=Duration.minutes(5),
            environment=common_env,
            log_retention=logs.RetentionDays.ONE_MONTH,
            description="Weekly meal plan generation (Claude Sonnet)",
        )

        # ── HelloFresh Lambda (container image) ───────────────────────────
        # Playwright + Chromium requires a container image due to size limits.
        # The ECR image is built separately via `scripts/build_hellofresh_image.sh`.
        # On first deploy, we use a placeholder zip function; replace with container
        # after ECR image is pushed.
        hf_role = _base_lambda_role(self, "HelloFreshRole", table, assets_bucket)
        self.hellofresh_fn = lambda_.Function(
            self, "HelloFreshFn",
            function_name="remy-hellofresh-selector",
            runtime=lambda_.Runtime.PYTHON_3_12,
            handler="lambdas.hellofresh_selector.handler",
            code=_backend_code(),
            role=hf_role,
            memory_size=1024,
            timeout=Duration.minutes(10),
            environment=common_env,
            log_retention=logs.RetentionDays.ONE_MONTH,
            description="HelloFresh meal selection (Playwright automation)",
        )

        # ── Kroger Cart Builder ────────────────────────────────────────────
        kroger_role = _base_lambda_role(self, "KrogerRole", table, assets_bucket)
        self.kroger_fn = lambda_.Function(
            self, "KrogerFn",
            function_name="remy-kroger-cart",
            runtime=lambda_.Runtime.PYTHON_3_12,
            handler="lambdas.kroger_cart.handler",
            code=_backend_code(),
            role=kroger_role,
            memory_size=256,
            timeout=Duration.minutes(5),
            environment=common_env,
            log_retention=logs.RetentionDays.ONE_MONTH,
            description="Kroger grocery cart builder",
        )

        # ── Garmin Sync ────────────────────────────────────────────────────
        garmin_role = _base_lambda_role(self, "GarminRole", table, assets_bucket)
        self.garmin_fn = lambda_.Function(
            self, "GarminFn",
            function_name="remy-garmin-sync",
            runtime=lambda_.Runtime.PYTHON_3_12,
            handler="lambdas.garmin_sync.handler",
            code=_backend_code(),
            role=garmin_role,
            memory_size=256,
            timeout=Duration.minutes(3),
            environment=common_env,
            log_retention=logs.RetentionDays.ONE_MONTH,
            description="Daily Garmin Connect activity sync",
        )

        # ── Inventory Depletion ────────────────────────────────────────────
        inv_role = _base_lambda_role(self, "InventoryRole", table, assets_bucket)
        self.inventory_fn = lambda_.Function(
            self, "InventoryFn",
            function_name="remy-inventory-depletion",
            runtime=lambda_.Runtime.PYTHON_3_12,
            handler="lambdas.inventory_depletion.handler",
            code=_backend_code(),
            role=inv_role,
            memory_size=256,
            timeout=Duration.minutes(3),
            environment=common_env,
            log_retention=logs.RetentionDays.ONE_MONTH,
            description="Nightly inventory depletion from prior day meals",
        )

        # ── Reminder Sender ────────────────────────────────────────────────
        reminder_role = _base_lambda_role(self, "ReminderRole", table, assets_bucket)
        self.reminder_fn = lambda_.Function(
            self, "ReminderFn",
            function_name="remy-reminder-sender",
            runtime=lambda_.Runtime.PYTHON_3_12,
            handler="lambdas.reminder_sender.handler",
            code=_backend_code(),
            role=reminder_role,
            memory_size=256,
            timeout=Duration.minutes(1),
            environment=common_env,
            log_retention=logs.RetentionDays.ONE_MONTH,
            description="Configurable reminder sender via Slack",
        )

        # ── Outputs ────────────────────────────────────────────────────────
        cdk.CfnOutput(self, "MainLambdaArn", value=self.main_lambda.function_arn)
        cdk.CfnOutput(self, "WeeklyPlannerArn", value=self.weekly_planner_fn.function_arn)
        cdk.CfnOutput(self, "HelloFreshArn", value=self.hellofresh_fn.function_arn)
        cdk.CfnOutput(self, "KrogerArn", value=self.kroger_fn.function_arn)
        cdk.CfnOutput(self, "GarminArn", value=self.garmin_fn.function_arn)
        cdk.CfnOutput(self, "InventoryArn", value=self.inventory_fn.function_arn)
        cdk.CfnOutput(self, "ReminderArn", value=self.reminder_fn.function_arn)
